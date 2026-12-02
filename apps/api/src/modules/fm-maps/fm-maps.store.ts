import type { FastifyInstance } from 'fastify';
import {
  FM_SHOP_FUND_SPECS,
  isCvRookieForMonth,
  type FmBranchCode,
  type FmMapsAuditEntry,
  type FmMapsClaimableOrderItem,
  type FmMapsRosterGroup,
  type FmMapsStaffCandidate,
  type FmMapsStoreConfig,
  type SafeAny,
} from '@mos-lab/shared';

export interface LegacyOrderSummary {
  orderId: number;
  storeId: number;
  orderState: string;
  completedAt: string | null;
  customerId: number;
  customerName: string;
  ccInStaffId: number | null;
  ccOutStaffId: number | null;
  technicianStaffId: number | null;
  technicianName: string | null;
}

export function resolveDefaultReviewUrl(branch: FmBranchCode): string {
  return branch === 'dt'
    ? 'https://search.google.com/local/writereview?placeid=CHIJ_WINGS_DE_THAM'
    : 'https://search.google.com/local/writereview?placeid=CHIJ_WINGS_ESTELLA';
}

export function parseAuditLogJson(raw: unknown): FmMapsAuditEntry[] {
  if (Array.isArray(raw)) return raw as FmMapsAuditEntry[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as FmMapsAuditEntry[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function appendAuditEntry(
  raw: unknown,
  actor: { id: number; name: string },
  action: string,
  note?: string | null
): FmMapsAuditEntry[] {
  const list = parseAuditLogJson(raw);
  return [
    ...list,
    {
      at: new Date().toISOString(),
      actorId: actor.id,
      actorName: actor.name,
      action,
      note: note || null,
    },
  ];
}

export async function getOrDefaultStoreConfig(
  fastify: FastifyInstance,
  branch: FmBranchCode
): Promise<FmMapsStoreConfig> {
  const spec = FM_SHOP_FUND_SPECS[branch];
  const row = await fastify.prisma.crm.crmFmMapsStoreConfig.findUnique({
    where: { branchCode: branch },
  });

  if (!row) {
    return {
      branchCode: branch,
      storeId: spec.storeId,
      storeName: spec.storeName,
      googlePlaceId: null,
      googleReviewUrl: resolveDefaultReviewUrl(branch),
      gbpAccountId: null,
      gbpLocationId: null,
      autoSyncEnabled: false,
      lastSyncedAt: null,
      lastSyncMessage: null,
      updatedAt: null,
      updatedBy: null,
    };
  }

  return {
    branchCode: branch,
    storeId: row.storeId,
    storeName: spec.storeName,
    googlePlaceId: row.googlePlaceId,
    googleReviewUrl: row.googleReviewUrl,
    gbpAccountId: row.gbpAccountId,
    gbpLocationId: row.gbpLocationId,
    autoSyncEnabled: row.autoSyncEnabled,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    lastSyncMessage: row.lastSyncMessage,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    updatedBy: row.updatedBy,
  };
}

export async function resolveCvStartDates(
  fastify: FastifyInstance,
  legacyStaffIds: number[]
): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  const cleanIds = Array.from(
    new Set(legacyStaffIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0))
  );
  if (cleanIds.length === 0) return map;

  try {
    const crmRows = await fastify.prisma.crm.crmStaff.findMany({
      where: { legacyStaffId: { in: cleanIds } },
      select: { legacyStaffId: true, joinedAt: true, contractStartDate: true, createdAt: true },
    });
    for (const row of crmRows || []) {
      if (!row.legacyStaffId) continue;
      const start = row.joinedAt || row.contractStartDate || row.createdAt;
      if (start) {
        map.set(Number(row.legacyStaffId), start.toISOString().slice(0, 10));
      }
    }
  } catch (err) {
    fastify.log?.warn?.({ err }, 'resolveCvStartDates crmStaff fallback');
  }

  return map;
}

export async function loadBranchRosterGroups(
  fastify: FastifyInstance,
  branch: FmBranchCode,
  monthKey: string,
  graceDays = 45
): Promise<FmMapsRosterGroup[]> {
  const spec = FM_SHOP_FUND_SPECS[branch];
  const groups = await fastify.prisma.crm.crmFmGroup.findMany({
    where: { branchCode: branch, isActive: true },
    include: { members: { where: { isActive: true }, orderBy: { id: 'asc' } } },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });

  const allMemberIds: number[] = [];
  for (const g of groups) {
    for (const m of g.members) {
      allMemberIds.push(m.legacyStaffId);
    }
  }
  const startDates = await resolveCvStartDates(fastify, allMemberIds);

  return groups.map((g) => {
    const members = g.members.map((m) => {
      const startDate = startDates.get(m.legacyStaffId) || null;
      const rookie = isCvRookieForMonth(startDate, monthKey, graceDays);
      return {
        id: m.id,
        groupId: g.id,
        legacyStaffId: m.legacyStaffId,
        staffName: m.staffName,
        staffRole: m.staffRole,
        startDate,
        isRookie45Days: rookie,
        isActive: m.isActive,
      };
    });
    const totalCvs = members.length;
    const rookieCvs = members.filter((m) => m.isRookie45Days).length;
    const matureCvs = Math.max(0, totalCvs - rookieCvs);

    return {
      id: g.id,
      branchCode: branch,
      storeId: spec.storeId,
      fmLegacyStaffId: g.fmLegacyStaffId,
      fmName: g.fmName,
      groupName: g.groupName,
      sortOrder: g.sortOrder,
      isActive: g.isActive,
      members,
      totalCvs,
      rookieCvs,
      matureCvs,
    };
  });
}

export async function lookupLegacyOrderById(
  fastify: FastifyInstance,
  orderId: number
): Promise<LegacyOrderSummary | null> {
  const safeId = Math.round(Number(orderId));
  if (!Number.isFinite(safeId) || safeId <= 0) return null;

  try {
    const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `
      SELECT
        o.id AS orderId,
        o.client_store_id AS storeId,
        TRIM(o.order_state) AS orderState,
        o.user_id AS customerId,
        COALESCE(cust.full_name, CONCAT('Khách #', o.user_id)) AS customerName,
        COALESCE(ro.actual_booking_date_end, ro.actual_booking_date_start, o.date_updated, o.booking_date_end, o.booking_date_start, o.date_created) AS completedAt,
        (
          SELECT os.check_in_staff_id
          FROM order_service os
          WHERE os.order_id = o.id AND os.check_in_staff_id IS NOT NULL AND os.check_in_staff_id > 0
          ORDER BY os.id ASC
          LIMIT 1
        ) AS ccInStaffId,
        (
          SELECT os.check_out_staff_id
          FROM order_service os
          WHERE os.order_id = o.id AND os.check_out_staff_id IS NOT NULL AND os.check_out_staff_id > 0
          ORDER BY os.id ASC
          LIMIT 1
        ) AS ccOutStaffId,
        (
          SELECT os.assigned_staff_id
          FROM order_service os
          WHERE os.order_id = o.id AND os.assigned_staff_id IS NOT NULL AND os.assigned_staff_id > 0
          ORDER BY os.id ASC
          LIMIT 1
        ) AS technicianStaffId
      FROM \`order\` o
      LEFT JOIN report_order ro ON ro.order_id = o.id
      LEFT JOIN user_profile cust ON cust.user_id = o.user_id
      WHERE o.id = ${safeId}
      LIMIT 1
      `
    );

    const row = rows?.[0];
    if (!row) return null;

    let technicianName: string | null = null;
    const techId = row.technicianStaffId ? Number(row.technicianStaffId) : null;
    if (techId) {
      const techRows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
        `SELECT full_name AS fullName FROM user_profile WHERE user_id = ${techId} LIMIT 1`
      );
      technicianName = techRows?.[0]?.fullName ? String(techRows[0].fullName) : null;
    }

    const completedRaw = row.completedAt ? new Date(row.completedAt) : null;
    return {
      orderId: Number(row.orderId),
      storeId: Number(row.storeId),
      orderState: String(row.orderState || ''),
      completedAt: completedRaw && !Number.isNaN(completedRaw.getTime()) ? completedRaw.toISOString() : null,
      customerId: Number(row.customerId || 0),
      customerName: String(row.customerName || `Khách #${row.customerId || 0}`),
      ccInStaffId: row.ccInStaffId ? Number(row.ccInStaffId) : null,
      ccOutStaffId: row.ccOutStaffId ? Number(row.ccOutStaffId) : null,
      technicianStaffId: techId,
      technicianName,
    };
  } catch (err) {
    fastify.log?.warn?.({ err, orderId: safeId }, 'lookupLegacyOrderById failed');
    return null;
  }
}

export async function searchLegacyOrdersForBranch(
  fastify: FastifyInstance,
  storeId: number,
  query: string,
  daysBack = 14
): Promise<FmMapsClaimableOrderItem[]> {
  const safeStoreId = Math.round(Number(storeId));
  const safeDays = Math.max(1, Math.min(30, Math.round(daysBack)));
  const cleanQuery = String(query || '').trim();
  const numericId = /^\d+$/.test(cleanQuery) ? Number(cleanQuery) : null;
  const escapedText = cleanQuery.replace(/['\\%_]/g, '');

  const whereSearch = numericId
    ? `AND (o.id = ${numericId} OR cust.full_name LIKE '%${escapedText}%')`
    : escapedText
      ? `AND cust.full_name LIKE '%${escapedText}%'`
      : '';

  try {
    const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `
      SELECT
        o.id AS orderId,
        o.user_id AS customerId,
        COALESCE(cust.full_name, CONCAT('Khách #', o.user_id)) AS customerName,
        COALESCE(ro.actual_booking_date_start, o.booking_date_start, o.date_created) AS completedAt,
        (
          SELECT os.check_in_staff_id FROM order_service os
          WHERE os.order_id = o.id AND os.check_in_staff_id > 0 LIMIT 1
        ) AS ccInStaffId,
        (
          SELECT os.check_out_staff_id FROM order_service os
          WHERE os.order_id = o.id AND os.check_out_staff_id > 0 LIMIT 1
        ) AS ccOutStaffId,
        (
          SELECT os.assigned_staff_id FROM order_service os
          WHERE os.order_id = o.id AND os.assigned_staff_id > 0 LIMIT 1
        ) AS technicianStaffId,
        (
          SELECT up.full_name FROM order_service os
          JOIN user_profile up ON up.user_id = os.assigned_staff_id
          WHERE os.order_id = o.id AND os.assigned_staff_id > 0 LIMIT 1
        ) AS technicianName
      FROM \`order\` o
      LEFT JOIN report_order ro ON ro.order_id = o.id
      LEFT JOIN user_profile cust ON cust.user_id = o.user_id
      WHERE o.client_store_id = ${safeStoreId}
        AND o.order_state = 'Completed'
        AND COALESCE(ro.actual_booking_date_start, o.booking_date_start, o.date_created) >= DATE_SUB(NOW(), INTERVAL ${safeDays} DAY)
        ${whereSearch}
      ORDER BY o.id DESC
      LIMIT 25
      `
    );

    const orderIds = (rows || []).map((r) => Number(r.orderId)).filter((id) => id > 0);
    const existing =
      orderIds.length > 0
        ? await fastify.prisma.crm.crmFmGoogleMapsReview.findMany({
            where: { orderId: { in: orderIds }, status: { not: 'REJECTED' } },
            select: { orderId: true },
          })
        : [];
    const claimedSet = new Set(existing.map((e) => Number(e.orderId)));

    return (rows || []).map((r) => {
      const completedDate = r.completedAt ? new Date(r.completedAt) : new Date();
      return {
        orderId: Number(r.orderId),
        customerId: Number(r.customerId || 0),
        customerName: String(r.customerName || `Khách #${r.customerId || 0}`),
        completedAt: Number.isNaN(completedDate.getTime()) ? new Date().toISOString() : completedDate.toISOString(),
        ccInStaffId: r.ccInStaffId ? Number(r.ccInStaffId) : null,
        ccOutStaffId: r.ccOutStaffId ? Number(r.ccOutStaffId) : null,
        technicianStaffId: r.technicianStaffId ? Number(r.technicianStaffId) : null,
        technicianName: r.technicianName ? String(r.technicianName) : null,
        alreadyClaimed: claimedSet.has(Number(r.orderId)),
      };
    });
  } catch (err) {
    fastify.log?.warn?.({ err, storeId: safeStoreId }, 'searchLegacyOrdersForBranch failed');
    return [];
  }
}

export async function listBranchStaffCandidates(
  fastify: FastifyInstance,
  storeId: number,
  monthKey: string,
  graceDays = 45
): Promise<FmMapsStaffCandidate[]> {
  try {
    const safeStoreId = Number(storeId);
    const legacyUsers = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `
      SELECT
        up.user_id AS legacyStaffId,
        up.client_store_id AS homeStoreId,
        COALESCE(up.full_name, CONCAT('NV #', up.user_id)) AS fullName,
        COALESCE(ugl.user_group_name, 'CV') AS groupName
      FROM user_profile up
      LEFT JOIN user_group_language ugl ON ugl.user_group_id = up.user_group_id AND ugl.language_id = 1
      WHERE up.client_store_id IN (6, 16)
        AND up.is_disabled = 0
        AND up.is_leaved = 0
        AND up.is_deleted = 0
        AND up.user_group_id NOT IN (1, 3, 9, 19)
        AND (
          up.user_group_id IN (4, 5, 12)
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%technician%'
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%consultant%'
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%chuyên viên%'
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%tư vấn%'
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%thợ%'
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%cv%'
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%fm%'
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%manager%'
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%quản lý%'
          OR LOWER(COALESCE(ugl.user_group_name, '')) LIKE '%cc%'
        )
      ORDER BY CASE WHEN up.client_store_id = ${safeStoreId} THEN 0 ELSE 1 END, up.full_name ASC
      LIMIT 150
      `
    );

    const legacyIds = (legacyUsers || []).map((u) => Number(u.legacyStaffId)).filter((id) => id > 0);
    const [crmRows, startDates] = await Promise.all([
      legacyIds.length > 0
        ? fastify.prisma.crm.crmStaff.findMany({
            where: { legacyStaffId: { in: legacyIds } },
            select: { legacyStaffId: true, displayName: true, role: true },
          })
        : Promise.resolve([]),
      resolveCvStartDates(fastify, legacyIds),
    ]);

    const crmByLegacyId = new Map(crmRows.map((c) => [Number(c.legacyStaffId), c]));

    return (legacyUsers || []).map((u) => {
      const lid = Number(u.legacyStaffId);
      const homeStoreId = Number(u.homeStoreId);
      const crm = crmByLegacyId.get(lid);
      const startDate = startDates.get(lid) || null;
      const baseRole = String(crm?.role || u.groupName || 'CV');
      const branchTag = homeStoreId === 6 ? 'ĐT' : homeStoreId === 16 ? 'EP' : '';
      const role = homeStoreId !== safeStoreId && branchTag ? `${baseRole} · ${branchTag}` : baseRole;
      return {
        legacyStaffId: lid,
        displayName: String(crm?.displayName || u.fullName || `NV #${lid}`),
        role,
        startDate,
        isRookie45Days: isCvRookieForMonth(startDate, monthKey, graceDays),
      };
    });
  } catch (err) {
    fastify.log?.warn?.({ err, storeId }, 'listBranchStaffCandidates failed');
    return [];
  }
}
