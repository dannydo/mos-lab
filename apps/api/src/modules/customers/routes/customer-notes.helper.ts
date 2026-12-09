import { FastifyInstance } from 'fastify';
import { IosNoteAuthorRole, normalizeCvFeatherRole, SafeAny } from '@mos-lab/shared';

export type CustomerNoteSource = 'user_note' | 'loca_touchpoint' | 'campaign_touchpoint' | 'call_log' | 'booking_note';

export interface CustomerNoteItem {
  id: number;
  orderId?: number | null;
  note: string;
  noteFieldKey: string;
  authorRole?: IosNoteAuthorRole | null;
  isSticky: boolean;
  isIssue: boolean;
  dateCreated: string | null;
  staffName: string;
  staffAvatar: string | null;
  source: CustomerNoteSource;
  touchpointKey?: string | null;
  touchpointLabel?: string | null;
  status?: string | null;
  callType?: string | null;
  callResult?: string | null;
  outcome?: string | null;
  orderState?: string | null;
}

const LOCA_TOUCHPOINT_LABELS: Record<string, string> = {
  '24h': 'LoCa 24h',
  '17': 'LoCa Dặm mi 17d',
  '19': 'LoCa Dặm mi 19d',
  '21': 'LoCa Dặm mi 21d',
  '23': 'LoCa Dặm mi 23d',
  '25': 'LoCa Dặm mi 25d',
  '30': 'LoCa Dặm mi 30d',
  '30plus': 'LoCa >30d',
};

/**
 * Safely convert a database timestamp to an ISO string, preserving VN wall-clock offsets when needed.
 */
export function toSafeNoteIsoDate(value: unknown, treatAsVnLocal = false): string | null {
  if (!value) return null;
  let parsed: Date;
  if (value instanceof Date) {
    parsed = value;
  } else if (typeof value === 'string') {
    parsed = new Date(value.replace(' ', 'T'));
  } else {
    parsed = new Date(value as SafeAny);
  }
  if (isNaN(parsed.getTime())) return null;
  const iso = parsed.toISOString();
  return treatAsVnLocal ? iso.replace('Z', '+07:00') : iso;
}

export async function resolveCrmStaffNoteRolesBatch(
  fastify: FastifyInstance,
  staffIds: number[]
): Promise<Map<number, IosNoteAuthorRole>> {
  const roleMap = new Map<number, IosNoteAuthorRole>();
  const uniqueIds = Array.from(new Set(staffIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)));
  if (uniqueIds.length === 0 || !fastify.prisma?.crm?.crmStaff?.findMany) {
    return roleMap;
  }

  try {
    const staffRows = await fastify.prisma.crm.crmStaff.findMany({
      where: { legacyStaffId: { in: uniqueIds } },
      select: { legacyStaffId: true, role: true },
    });
    for (const s of staffRows) {
      const legacyId = Number(s.legacyStaffId || 0);
      if (!legacyId) continue;
      const feather = normalizeCvFeatherRole(s.role);
      if (feather) {
        roleMap.set(legacyId, feather);
      } else if (
        String(s.role || '')
          .trim()
          .toLowerCase() === 'cc'
      ) {
        roleMap.set(legacyId, 'CC');
      }
    }
  } catch {
    // Non-blocking fallback when crmStaff table is unavailable
  }

  return roleMap;
}

export async function fetchLegacyUserNotes(fastify: FastifyInstance, customerId: number): Promise<CustomerNoteItem[]> {
  const notesSql = `
    SELECT 
      un.id,
      un.order_id as orderId,
      un.note,
      un.note_field_key as noteFieldKey,
      un.is_sticky as isSticky,
      un.is_issue as isIssue,
      un.created_staff_id as staffId,
      un.date_created as dateCreated,
      COALESCE(up.full_name, 'System') as staffName,
      up.avatar as staffAvatar
    FROM user_note un
    LEFT JOIN user_profile up ON un.created_staff_id = up.user_id
    WHERE un.user_id = ? AND (un.is_disabled = 0 OR un.note_field_key = 'order_note')
    ORDER BY un.date_created DESC
  `;

  const notesRaw = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(notesSql, customerId);
  const staffIds = notesRaw.map((n) => Number(n.staffId || 0)).filter((id) => id > 0);
  const staffRolesMap = await resolveCrmStaffNoteRolesBatch(fastify, staffIds);

  return notesRaw.map((n) => {
    const noteFieldKey = n.noteFieldKey || 'note';
    const staffId = n.staffId ? Number(n.staffId) : 0;
    const authorRole: IosNoteAuthorRole | null =
      (staffId ? staffRolesMap.get(staffId) : undefined) ??
      (noteFieldKey === 'cvl_note' ? 'CVL' : noteFieldKey === 'order_note' ? 'CC' : null);

    return {
      id: Number(n.id),
      orderId: n.orderId ? Number(n.orderId) : null,
      note: n.note || '',
      noteFieldKey,
      ...(authorRole ? { authorRole } : {}),
      isSticky: Boolean(n.isSticky),
      isIssue: Boolean(n.isIssue),
      dateCreated: toSafeNoteIsoDate(n.dateCreated),
      staffName: n.staffName,
      staffAvatar: n.staffAvatar || null,
      source: 'user_note',
    };
  });
}

export async function fetchLocaTouchpointNotes(
  fastify: FastifyInstance,
  customerId: number
): Promise<CustomerNoteItem[]> {
  try {
    if (!fastify.prisma.crm?.crmLocaTouchpoint?.findMany) return [];
    const locaTouchpoints = await fastify.prisma.crm.crmLocaTouchpoint.findMany({
      where: {
        legacyUserId: customerId,
        note: { not: null },
      },
    });
    return locaTouchpoints
      .filter((tp) => tp.note && tp.note.trim() !== '')
      .map((loca) => {
        const safeDate = loca.checkedAt
          ? loca.checkedAt.toISOString()
          : loca.updatedAt
            ? loca.updatedAt.toISOString()
            : loca.createdAt.toISOString();

        return {
          id: 10000000 + Number(loca.id),
          note: loca.note || '',
          noteFieldKey: 'touchpoint_note',
          isSticky: false,
          isIssue: false,
          dateCreated: safeDate,
          staffName: loca.checkedByStaffName || 'Staff',
          staffAvatar: null,
          source: 'loca_touchpoint',
          touchpointKey: loca.touchpointKey,
          touchpointLabel: LOCA_TOUCHPOINT_LABELS[loca.touchpointKey] || `LoCa ${loca.touchpointKey}`,
          status: loca.status || (loca.isChecked ? 'SUCCESS' : null),
        };
      });
  } catch (locaErr) {
    fastify.log.warn(locaErr, 'Failed to fetch loca touchpoint notes for customer');
    return [];
  }
}

export async function fetchCampaignTouchpointNotes(
  fastify: FastifyInstance,
  customerId: number
): Promise<CustomerNoteItem[]> {
  try {
    if (!fastify.prisma.crm?.crmCampaignTouchpointLog?.findMany) return [];
    const campaignTouchpoints = await fastify.prisma.crm.crmCampaignTouchpointLog.findMany({
      where: {
        campaignCustomer: {
          legacyUserId: customerId,
        },
        note: { not: null },
      },
      include: {
        touchpoint: {
          include: {
            campaign: { select: { name: true } },
          },
        },
      },
    });
    return campaignTouchpoints
      .filter((camp) => camp.note && camp.note.trim() !== '')
      .map((camp) => {
        const safeDate = camp.completedAt ? camp.completedAt.toISOString() : new Date().toISOString();
        const cName = camp.touchpoint?.campaign?.name || 'Chiến dịch';
        const tpLabel = camp.touchpoint?.label || camp.touchpoint?.key || 'Điểm chạm';

        return {
          id: 20000000 + Number(camp.id),
          note: camp.note || '',
          noteFieldKey: 'touchpoint_note',
          isSticky: false,
          isIssue: false,
          dateCreated: safeDate,
          staffName: camp.completedByStaffName || 'Staff',
          staffAvatar: null,
          source: 'campaign_touchpoint',
          touchpointKey: camp.touchpoint?.key || null,
          touchpointLabel: `${cName} - ${tpLabel}`,
          status: camp.status || (camp.isChecked ? 'SUCCESS' : null),
        };
      });
  } catch (campErr) {
    fastify.log.warn(campErr, 'Failed to fetch campaign touchpoint notes for customer');
    return [];
  }
}

export async function fetchCustomerCallNotes(
  fastify: FastifyInstance,
  customerId: number
): Promise<CustomerNoteItem[]> {
  try {
    if (!fastify.prisma.crm?.crmCallLog?.findMany) return [];
    const logs = await fastify.prisma.crm.crmCallLog.findMany({
      where: {
        legacyUserId: customerId,
        note: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });

    const nonEmptyLogs = logs.filter((log) => log.note && log.note.trim() !== '');
    if (nonEmptyLogs.length === 0) return [];

    const staffIds = Array.from(new Set(nonEmptyLogs.map((l) => l.staffId).filter(Boolean)));
    const staffList =
      staffIds.length > 0 && fastify.prisma.crm?.crmStaff?.findMany
        ? await fastify.prisma.crm.crmStaff.findMany({
            where: { id: { in: staffIds } },
            select: { id: true, displayName: true, avatarUrl: true },
          })
        : [];
    const staffMap = new Map(staffList.map((s) => [s.id, s]));

    return nonEmptyLogs.map((log) => {
      const staff = staffMap.get(log.staffId);
      return {
        id: 30000000 + Number(log.id),
        note: String(log.note || '').trim(),
        noteFieldKey: 'call_note',
        isSticky: false,
        isIssue: false,
        dateCreated: log.createdAt ? log.createdAt.toISOString() : null,
        staffName: staff?.displayName || 'CSKH',
        staffAvatar: staff?.avatarUrl || null,
        source: 'call_log',
        callType: log.callType || null,
        callResult: log.callResult || null,
        outcome: log.outcome || null,
      };
    });
  } catch (callErr) {
    fastify.log.warn(callErr, 'Failed to fetch call log notes for customer');
    return [];
  }
}

export async function fetchCustomerBookingNotes(
  fastify: FastifyInstance,
  customerId: number
): Promise<CustomerNoteItem[]> {
  try {
    const bookingNotesSql = `
      SELECT
        o.id,
        o.booking_date_start as bookingDate,
        o.date_created as dateCreated,
        o.booking_note as bookingNote,
        o.order_state as orderState,
        COALESCE(up.full_name, 'Đặt trực tuyến') as staffName,
        up.avatar as staffAvatar
      FROM \`order\` o
      LEFT JOIN user_profile up ON o.created_staff_id = up.user_id
      WHERE o.user_id = ?
        AND o.booking_note IS NOT NULL
        AND TRIM(o.booking_note) != ''
      ORDER BY COALESCE(o.booking_date_start, o.date_created) DESC
    `;

    const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(bookingNotesSql, customerId);
    return rows
      .filter((row) => row.bookingNote && String(row.bookingNote).trim() !== '')
      .map((row) => ({
        id: 40000000 + Number(row.id),
        orderId: Number(row.id),
        note: String(row.bookingNote).trim(),
        noteFieldKey: 'booking_note',
        isSticky: false,
        isIssue: false,
        dateCreated: toSafeNoteIsoDate(row.bookingDate || row.dateCreated, true),
        staffName: row.staffName && row.staffName !== 'Unknown' ? String(row.staffName) : 'Đặt trực tuyến',
        staffAvatar: row.staffAvatar || null,
        source: 'booking_note',
        orderState: row.orderState || null,
      }));
  } catch (bookingErr) {
    fastify.log.warn(bookingErr, 'Failed to fetch booking notes for customer');
    return [];
  }
}
