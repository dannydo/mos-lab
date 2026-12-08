import mysql from 'mysql2/promise';
import { FastifyInstance } from 'fastify';
import {
  IosBookingAssignableStaffOption,
  IosStaffOverlapConflictItem,
  normalizeCvFeatherRole,
  SafeAny,
} from '@mos-lab/shared';
import { getLegacyPool } from './db-pools.js';
import { resolveStaffAvatar } from './ios-bookings-formatters.js';
import { formatSqlDateTimeRange, normalizeTimeHm } from './ios-booking-create-lookup.helper.js';

const ALLOWED_BOOKING_CHANNELS = new Set(['WalkIn', 'CC', 'Hotline', 'Zalo', 'FB', 'GB']);

const FALLBACK_ASSIGNABLE_STAFF: IosBookingAssignableStaffOption[] = [
  { staffId: 13783, displayName: 'Khanh Cao', tier: 'CVL', storeId: 6 },
  { staffId: 46272, displayName: 'Thảo Ly', tier: 'CVL', storeId: 6 },
  { staffId: 52648, displayName: 'Hân Em Bé', tier: 'CVL', storeId: 6 },
  { staffId: 37790, displayName: 'Diễm Hương', tier: 'CC', storeId: 6 },
  { staffId: 34295, displayName: 'Thục Nghi', tier: 'CC', storeId: 16 },
];

export function normalizeIosBookingChannel(raw: unknown, fallback: string): string {
  const cleaned = String(raw || '').trim();
  if (ALLOWED_BOOKING_CHANNELS.has(cleaned)) {
    return cleaned;
  }
  return ALLOWED_BOOKING_CHANNELS.has(fallback) ? fallback : 'WalkIn';
}

function sortAssignableStaff(
  items: IosBookingAssignableStaffOption[],
  storeId?: number
): IosBookingAssignableStaffOption[] {
  const tierOrder: Record<IosBookingAssignableStaffOption['tier'], number> = {
    CVLL: 0,
    CVL: 1,
    CV: 2,
    CC: 3,
  };
  return [...items].sort((a, b) => {
    if (storeId && storeId > 0) {
      const aMatch = Number(a.storeId) === Number(storeId) ? 0 : 1;
      const bMatch = Number(b.storeId) === Number(storeId) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    if (tierOrder[a.tier] !== tierOrder[b.tier]) return tierOrder[a.tier] - tierOrder[b.tier];
    return a.displayName.localeCompare(b.displayName, 'vi');
  });
}

export async function listIosAssignableSpecialists(
  fastify: FastifyInstance | null,
  storeId?: number
): Promise<IosBookingAssignableStaffOption[]> {
  if (!fastify) {
    return sortAssignableStaff(FALLBACK_ASSIGNABLE_STAFF, storeId);
  }

  try {
    const [legacySpecialists, crmStaffs, progressions] = await Promise.all([
      fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
        `SELECT DISTINCT user_id, full_name, client_store_id, avatar
         FROM user_profile
         WHERE provider = 'Staff'
           AND user_group_id = 4
           AND is_disabled = 0
           AND is_leaved = 0
           AND is_deleted = 0`
      ),
      fastify.prisma.crm.crmStaff.findMany({
        where: { isActive: true, legacyStaffId: { not: null } },
        select: { id: true, legacyStaffId: true, displayName: true, role: true, avatarUrl: true },
      }),
      fastify.prisma.crm.crmCareerProgression.findMany({
        select: { staffId: true, currentRole: true },
      }),
    ]);

    const progByCrmId = new Map<number, string>();
    for (const p of progressions) {
      progByCrmId.set(Number(p.staffId), String(p.currentRole || ''));
    }

    const crmByLegacyId = new Map<
      number,
      { displayName?: string; tier: IosBookingAssignableStaffOption['tier']; avatar?: string }
    >();
    for (const s of crmStaffs) {
      const legacyId = Number(s.legacyStaffId || 0);
      if (legacyId <= 0) continue;
      const progRole = progByCrmId.get(Number(s.id));
      const feather = normalizeCvFeatherRole(progRole) || normalizeCvFeatherRole(s.role);
      const tier: IosBookingAssignableStaffOption['tier'] =
        feather === 'CVLL' ? 'CVLL' : feather === 'CVL' ? 'CVL' : 'CV';
      crmByLegacyId.set(legacyId, {
        displayName: s.displayName || undefined,
        tier,
        avatar: s.avatarUrl || undefined,
      });
    }

    const byStaffId = new Map<number, IosBookingAssignableStaffOption>();
    for (const row of legacySpecialists) {
      const staffId = Number(row.user_id || 0);
      if (staffId <= 0) continue;
      const crmMeta = crmByLegacyId.get(staffId);
      const effStoreId = row.client_store_id ? Number(row.client_store_id) : undefined;
      byStaffId.set(staffId, {
        staffId,
        displayName: String(crmMeta?.displayName || row.full_name || `Chuyên Viên #${staffId}`).trim(),
        tier: crmMeta?.tier || 'CV',
        storeId: effStoreId,
        avatar: crmMeta?.avatar || resolveStaffAvatar(row.avatar),
      });
    }

    // Union active CVL/CVLL in CRM in case legacy user_group_id differs
    const missingCrmLegacyIds = Array.from(crmByLegacyId.entries())
      .filter(([legacyId, meta]) => !byStaffId.has(legacyId) && (meta.tier === 'CVL' || meta.tier === 'CVLL'))
      .map(([legacyId]) => legacyId);

    if (missingCrmLegacyIds.length > 0) {
      const extraProfiles = await fastify.prisma.legacy.user_profile.findMany({
        where: { user_id: { in: missingCrmLegacyIds }, is_disabled: false, is_leaved: false, is_deleted: false },
        select: { user_id: true, full_name: true, client_store_id: true, avatar: true },
      });
      for (const row of extraProfiles) {
        const staffId = Number(row.user_id || 0);
        const crmMeta = crmByLegacyId.get(staffId);
        if (staffId <= 0 || !crmMeta) continue;
        byStaffId.set(staffId, {
          staffId,
          displayName: String(crmMeta.displayName || row.full_name || `Chuyên Viên #${staffId}`).trim(),
          tier: crmMeta.tier,
          storeId: row.client_store_id ? Number(row.client_store_id) : undefined,
          avatar: crmMeta.avatar || resolveStaffAvatar(row.avatar),
        });
      }
    }

    const all = Array.from(byStaffId.values());
    if (all.length === 0) {
      return sortAssignableStaff(FALLBACK_ASSIGNABLE_STAFF, storeId);
    }

    if (storeId && storeId > 0) {
      const storeMatched = all.filter((item) => Number(item.storeId) === Number(storeId));
      if (storeMatched.length > 0) {
        return sortAssignableStaff(storeMatched, storeId);
      }
    }
    return sortAssignableStaff(all, storeId);
  } catch {
    return sortAssignableStaff(FALLBACK_ASSIGNABLE_STAFF, storeId);
  }
}

export async function resolveLegacyStaffDisplayName(
  fastify: FastifyInstance | null,
  staffId: number
): Promise<string | null> {
  if (!staffId || staffId <= 0) return null;
  if (!fastify) {
    const found = FALLBACK_ASSIGNABLE_STAFF.find((s) => s.staffId === staffId);
    return found ? found.displayName : null;
  }
  try {
    const crm = await fastify.prisma.crm.crmStaff.findFirst({
      where: { legacyStaffId: staffId, isActive: true },
      select: { displayName: true },
    });
    if (crm?.displayName) return crm.displayName;
    const legacy = await fastify.prisma.legacy.user_profile.findFirst({
      where: { user_id: staffId },
      select: { full_name: true },
    });
    return legacy?.full_name || null;
  } catch {
    return null;
  }
}

export async function checkIosStaffScheduleConflicts(
  fastify: FastifyInstance | null,
  params: {
    storeId: number;
    staffId: number;
    date: string;
    timeSlot: string;
    durationMinute: number;
  }
): Promise<IosStaffOverlapConflictItem[]> {
  if (!params.staffId || params.staffId <= 0 || !params.date) {
    return [];
  }

  let pool: mysql.Pool;
  try {
    pool = getLegacyPool();
  } catch {
    return [];
  }
  if (!fastify && !pool) return [];

  try {
    const hm = normalizeTimeHm(params.timeSlot);
    const { startDate } = formatSqlDateTimeRange(params.date, hm, Math.max(15, params.durationMinute || 60));
    const reqStartMs = startDate.getTime();
    const reqEndMs = reqStartMs + Math.max(15, params.durationMinute || 60) * 60_000;

    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT
         o.id AS bookingId,
         o.order_key AS orderKey,
         DATE_FORMAT(o.booking_date_start, '%H:%i') AS startHm,
         COALESCE(o.booking_duration_minute, os.duration_minute, 60) AS durationMinute,
         COALESCE(up.full_name, CONCAT('Khách #', o.user_id)) AS customerName,
         COALESCE(sl.service_name, s.service_key, 'Làm mi') AS serviceName
       FROM \`order\` o
       INNER JOIN order_service os ON os.order_id = o.id
       LEFT JOIN user_profile up ON up.user_id = o.user_id
       LEFT JOIN service s ON s.id = os.service_id
       LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
       WHERE DATE(o.booking_date_start) = ?
         AND os.assigned_staff_id = ?
         AND o.order_state NOT IN ('Cancel', 'Deleted', 'Completed', 'Done')
       ORDER BY o.booking_date_start ASC
       LIMIT 30`,
      [params.date.slice(0, 10), params.staffId]
    );

    const conflicts: IosStaffOverlapConflictItem[] = [];
    for (const r of rows) {
      const startHm = String(r.startHm || '09:00');
      const dur = Math.max(15, Number(r.durationMinute || 60));
      const existingRange = formatSqlDateTimeRange(params.date.slice(0, 10), startHm, dur);
      const exStartMs = existingRange.startDate.getTime();
      const exEndMs = exStartMs + dur * 60_000;
      if (reqStartMs < exEndMs && exStartMs < reqEndMs) {
        conflicts.push({
          bookingId: Number(r.bookingId),
          orderNumber: `#${r.bookingId}`,
          customerName: String(r.customerName || 'Khách hàng'),
          timeSlot: `${startHm} (${dur}m)`,
          serviceName: String(r.serviceName || 'Làm mi'),
        });
      }
    }
    return conflicts;
  } catch {
    return [];
  }
}
