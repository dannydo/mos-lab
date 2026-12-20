import { FastifyInstance } from 'fastify';
import { SafeAny } from '@mos-lab/shared';
import { computeBkOrderCheckins, resolveStaffScope } from './bk-salary.service.js';
import {
  actualCheckinQueryParams,
  buildActualCheckinOrdersCte,
  buildOrderCustomerTipSubquery,
} from '../routes/cv-tip-routes/cv-tip.helpers.js';
import { BkSwrCacheState, parseBkDateRangeParts, resolveWithBkSwrCache } from '../routes/bk-routes/bk-route.helpers.js';

export interface StaffTipSummaryData {
  totalBookingsCount: number;
  tippedBookingsCount: number;
  totalSingleCustomerTip: number;
  totalComboCustomerTip: number;
  totalCustomerTip: number;
  totalTipBonus: number;
}

export interface StaffTipLeaderboardItem {
  rank: number;
  staffId: number;
  displayName: string;
  avatar: string | null;
  store: string;
  totalBookingsCount: number;
  tippedBookingsCount: number;
  singleCustomerTip: number;
  comboCustomerTip: number;
  totalCustomerTip: number;
  totalTipBonus: number;
}

export interface StaffTipDetailItem {
  orderId: number;
  customerId?: number;
  checkinTime: string;
  clientName: string;
  clientAvatar: string | null;
  store: string;
  staffId?: number;
  staffName: string;
  staffAvatar: string | null;
  totalCustomerTip: number;
  tipAmount: number;
  tipPercentage: number;
  isCombo: boolean;
  bookingCategory: 'SINGLE' | 'COMBO';
}

export function createEmptyStaffTipSummary(): StaffTipSummaryData {
  return {
    totalBookingsCount: 0,
    tippedBookingsCount: 0,
    totalSingleCustomerTip: 0,
    totalComboCustomerTip: 0,
    totalCustomerTip: 0,
    totalTipBonus: 0,
  };
}

function buildNormalizedStoreFilter(storeId?: string): string {
  if (!storeId || storeId === 'ALL') return '';
  const trimmed = storeId.trim().toUpperCase();
  const mappedKey = trimmed === 'DT' ? 'DE-THAM' : trimmed === 'EP' ? 'ESTELLA-PLACE' : trimmed;
  if (!/^[A-Z0-9_-]+$/.test(mappedKey)) return '';
  return `AND UPPER(cs.client_store_key) = '${mappedKey}'`;
}

function buildComboOrderIdSet(
  comboSoldOrderRows: SafeAny[],
  orderCheckinMap: ReadonlyMap<number, { isCombo: boolean }>
): Set<number> {
  const comboOrderIdSet = new Set<number>();
  comboSoldOrderRows.forEach((r) => comboOrderIdSet.add(Number(r.order_id)));
  orderCheckinMap.forEach((checkin, ordId) => {
    if (checkin.isCombo) comboOrderIdSet.add(ordId);
  });
  return comboOrderIdSet;
}

async function queryComboSoldOrderRows(fastify: FastifyInstance, orderIds: number[]): Promise<SafeAny[]> {
  if (orderIds.length === 0) return [];
  return fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
    SELECT DISTINCT order_id FROM order_service_combo WHERE order_id IN (${orderIds.join(',')})
  `);
}

/**
 * Computes tip leaderboard for any roster whose bookings are attributed via `order.created_staff_id`
 * (e.g. BK Telesales or BK_CS Customer Service).
 */
export async function computeCreatedStaffTipLeaderboard(params: {
  fastify: FastifyInstance;
  activeStaffIds: number[];
  tipsPercent: number;
  dateFrom?: string;
  dateTo?: string;
  storeId?: string;
  cacheKeyPrefix: string;
  swrState: BkSwrCacheState;
  logTag: string;
  defaultDisplayPrefix: string;
}): Promise<{ leaderboard: StaffTipLeaderboardItem[]; summary: StaffTipSummaryData }> {
  const {
    fastify,
    activeStaffIds,
    tipsPercent,
    dateFrom,
    dateTo,
    storeId,
    cacheKeyPrefix,
    swrState,
    logTag,
    defaultDisplayPrefix,
  } = params;

  if (activeStaffIds.length === 0) {
    return {
      leaderboard: [],
      summary: createEmptyStaffTipSummary(),
    };
  }

  const { startPart, endPart } = parseBkDateRangeParts(dateFrom, dateTo);
  const staffIdsStr = activeStaffIds.join(',');
  const storeFilter = buildNormalizedStoreFilter(storeId);
  const cacheKey = `${cacheKeyPrefix}:leaderboard:v2:${startPart}:${endPart}:${storeId || 'ALL'}`;

  return resolveWithBkSwrCache({
    fastify,
    cacheKey,
    state: swrState,
    freshTtlMs: 120_000,
    cacheTtlMs: 600_000,
    logTag,
    compute: async () => {
      const checkinCte = buildActualCheckinOrdersCte();
      const checkinParams = actualCheckinQueryParams(startPart, endPart);
      const orderTipSubquery = buildOrderCustomerTipSubquery(
        'JOIN filtered_orders fo_tip ON fo_tip.orderId = st_svc.order_id',
        'WHERE st_svc.tip_amount > 0'
      );

      const profilesSql = `
        SELECT 
          up.user_id as bookerId,
          up.full_name as displayName,
          up.avatar as avatar,
          UPPER(COALESCE(cs.client_store_key, 'PXL')) as store
        FROM \`user_profile\` up
        LEFT JOIN \`client_store\` cs ON cs.id = up.client_store_id
        WHERE up.user_id IN (${staffIdsStr})
      `;

      const tippedOrdersSql = `
        ${checkinCte}
        SELECT 
          fo.orderId as orderId,
          o.created_staff_id as bookerId,
          MAX(ord_tip.customer_tip_100) as customer_tip_100
        FROM filtered_orders fo
        JOIN \`order\` o ON o.id = fo.orderId
        JOIN (
          ${orderTipSubquery}
        ) ord_tip ON ord_tip.order_id = fo.orderId
        LEFT JOIN \`client_store\` cs ON cs.id = o.client_store_id
        WHERE o.created_staff_id IN (${staffIdsStr})
          ${storeFilter}
        GROUP BY fo.orderId, o.created_staff_id
      `;

      const [rows, tippedOrders, { orderCheckinMap, singleDoneMap, comboLiveDoneMap }] = await Promise.all([
        fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(profilesSql),
        fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(tippedOrdersSql, ...checkinParams),
        computeBkOrderCheckins(fastify, startPart, endPart, activeStaffIds, storeFilter),
      ]);

      const tippedOrderIds = tippedOrders.map((to) => Number(to.orderId));
      const comboSoldOrderRows = await queryComboSoldOrderRows(fastify, tippedOrderIds);
      const comboOrderIdSet = buildComboOrderIdSet(comboSoldOrderRows, orderCheckinMap);

      const tippedBookingsByStaff = new Map<number, number>();
      const singleTipByStaff = new Map<number, number>();
      const comboTipByStaff = new Map<number, number>();

      tippedOrders.forEach((to) => {
        const sId = Number(to.bookerId);
        const oId = Number(to.orderId);
        const tip = Number(to.customer_tip_100 || 0);
        if (tip > 0) {
          tippedBookingsByStaff.set(sId, (tippedBookingsByStaff.get(sId) || 0) + 1);
        }
        if (comboOrderIdSet.has(oId)) {
          comboTipByStaff.set(sId, (comboTipByStaff.get(sId) || 0) + tip);
        } else {
          singleTipByStaff.set(sId, (singleTipByStaff.get(sId) || 0) + tip);
        }
      });

      let grandTotalBookings = 0;
      let grandTippedBookings = 0;
      let grandTotalSingleCustomerTip = 0;
      let grandTotalComboCustomerTip = 0;
      let grandTotalCustomerTip = 0;
      let grandTotalTipBonus = 0;

      const leaderboard: StaffTipLeaderboardItem[] = rows
        .map((r) => {
          const staffId = Number(r.bookerId);
          const tippedBookingsCount = tippedBookingsByStaff.get(staffId) || 0;
          const doneCountForStaff = (singleDoneMap?.get(staffId) || 0) + (comboLiveDoneMap?.get(staffId) || 0);
          const totalBookingsCount = Math.max(tippedBookingsCount, doneCountForStaff);
          const singleCustomerTip = Math.round(singleTipByStaff.get(staffId) || 0);
          const comboCustomerTip = Math.round(comboTipByStaff.get(staffId) || 0);
          const totalCustomerTip = singleCustomerTip + comboCustomerTip;
          const totalTipBonus = Math.round((totalCustomerTip * tipsPercent) / 100);

          grandTotalBookings += totalBookingsCount;
          grandTippedBookings += tippedBookingsCount;
          grandTotalSingleCustomerTip += singleCustomerTip;
          grandTotalComboCustomerTip += comboCustomerTip;
          grandTotalCustomerTip += totalCustomerTip;
          grandTotalTipBonus += totalTipBonus;

          return {
            rank: 0,
            staffId,
            displayName: String(r.displayName || `${defaultDisplayPrefix} #${staffId}`),
            avatar: r.avatar ? String(r.avatar) : null,
            store: String(r.store || 'PXL'),
            totalBookingsCount,
            tippedBookingsCount,
            singleCustomerTip,
            comboCustomerTip,
            totalCustomerTip,
            totalTipBonus,
          };
        })
        .sort((a, b) => b.totalCustomerTip - a.totalCustomerTip)
        .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

      return {
        leaderboard,
        summary: {
          totalBookingsCount: grandTotalBookings,
          tippedBookingsCount: grandTippedBookings,
          totalSingleCustomerTip: grandTotalSingleCustomerTip,
          totalComboCustomerTip: grandTotalComboCustomerTip,
          totalCustomerTip: grandTotalCustomerTip,
          totalTipBonus: grandTotalTipBonus,
        },
      };
    },
  });
}

/**
 * Computes itemized tipped orders for any roster whose bookings are attributed via `order.created_staff_id`.
 */
export async function computeCreatedStaffTipDetails(params: {
  fastify: FastifyInstance;
  activeStaffIds: number[];
  requestedStaffId?: string;
  tipsPercent: number;
  dateFrom?: string;
  dateTo?: string;
  storeId?: string;
  cacheKeyPrefix: string;
  swrState: BkSwrCacheState;
  logTag: string;
  defaultStaffLabel: string;
}): Promise<{ data: StaffTipDetailItem[]; total: number; summary: StaffTipSummaryData }> {
  const {
    fastify,
    activeStaffIds,
    requestedStaffId,
    tipsPercent,
    dateFrom,
    dateTo,
    storeId,
    cacheKeyPrefix,
    swrState,
    logTag,
    defaultStaffLabel,
  } = params;

  const targetStaffIds = resolveStaffScope(activeStaffIds, requestedStaffId);
  if (targetStaffIds.length === 0) {
    return {
      data: [],
      total: 0,
      summary: createEmptyStaffTipSummary(),
    };
  }

  const { startPart, endPart } = parseBkDateRangeParts(dateFrom, dateTo);
  const staffFilter = `AND o.created_staff_id IN (${targetStaffIds.join(',')})`;
  const storeFilter = buildNormalizedStoreFilter(storeId);
  const cacheKey = `${cacheKeyPrefix}:details:v2:${startPart}:${endPart}:${requestedStaffId || 'ALL'}:${storeId || 'ALL'}`;

  return resolveWithBkSwrCache({
    fastify,
    cacheKey,
    state: swrState,
    freshTtlMs: 120_000,
    cacheTtlMs: 600_000,
    logTag,
    compute: async () => {
      const checkinCte = buildActualCheckinOrdersCte();
      const checkinParams = actualCheckinQueryParams(startPart, endPart);
      const detailsTipSubquery = buildOrderCustomerTipSubquery(
        'JOIN filtered_orders fo_tip ON fo_tip.orderId = st_svc.order_id',
        'WHERE st_svc.tip_amount > 0'
      );

      const sql = `
        ${checkinCte}
        SELECT 
          o.id as orderId,
          o.user_id as customerId,
          o.created_staff_id as staffId,
          fo.checkinTime as checkinTime,
          COALESCE(up_c.full_name, 'Khách hàng') as clientName,
          up_c.avatar as clientAvatar,
          UPPER(COALESCE(cs.client_store_key, 'PXL')) as store,
          COALESCE(up_b.full_name, '${defaultStaffLabel}') as bookerName,
          up_b.avatar as bookerAvatar,
          COALESCE(MAX(ord_tip.customer_tip_100), 0) as totalCustomerTip
        FROM filtered_orders fo
        JOIN \`order\` o ON o.id = fo.orderId
        JOIN (
          ${detailsTipSubquery}
        ) ord_tip ON ord_tip.order_id = fo.orderId
        LEFT JOIN \`user_profile\` up_c ON up_c.user_id = o.user_id
        LEFT JOIN \`user_profile\` up_b ON up_b.user_id = o.created_staff_id
        LEFT JOIN \`client_store\` cs ON cs.id = o.client_store_id
        WHERE 1=1
          ${staffFilter}
          ${storeFilter}
        GROUP BY o.id, o.user_id, o.created_staff_id, fo.checkinTime, up_c.full_name, up_c.avatar, cs.client_store_key, up_b.full_name, up_b.avatar
        ORDER BY checkinTime DESC
        LIMIT 500
      `;

      const [rows, { orderCheckinMap }] = await Promise.all([
        fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(sql, ...checkinParams),
        computeBkOrderCheckins(fastify, startPart, endPart, targetStaffIds, storeFilter),
      ]);
      const orderIds = rows.map((r) => Number(r.orderId));
      const comboSoldOrderRows = await queryComboSoldOrderRows(fastify, orderIds);
      const comboOrderIdSet = buildComboOrderIdSet(comboSoldOrderRows, orderCheckinMap);

      let totalCustomerTipSum = 0;
      let totalSingleCustomerTipSum = 0;
      let totalComboCustomerTipSum = 0;
      let totalTipBonusSum = 0;

      const data: StaffTipDetailItem[] = rows.map((r) => {
        const ordId = Number(r.orderId);
        const totalCustomerTip = Number(r.totalCustomerTip || 0);
        const tipAmount = Math.round((totalCustomerTip * tipsPercent) / 100);
        const isCombo = comboOrderIdSet.has(ordId);

        totalCustomerTipSum += totalCustomerTip;
        if (isCombo) {
          totalComboCustomerTipSum += totalCustomerTip;
        } else {
          totalSingleCustomerTipSum += totalCustomerTip;
        }
        totalTipBonusSum += tipAmount;

        return {
          orderId: ordId,
          customerId: r.customerId ? Number(r.customerId) : undefined,
          checkinTime: r.checkinTime ? new Date(r.checkinTime).toISOString() : '',
          clientName: String(r.clientName),
          clientAvatar: r.clientAvatar ? String(r.clientAvatar) : null,
          store: String(r.store),
          staffId: r.staffId ? Number(r.staffId) : undefined,
          staffName: String(r.bookerName),
          staffAvatar: r.bookerAvatar ? String(r.bookerAvatar) : null,
          totalCustomerTip,
          tipAmount,
          tipPercentage: tipsPercent,
          isCombo,
          bookingCategory: isCombo ? 'COMBO' : 'SINGLE',
        };
      });

      return {
        data,
        total: data.length,
        summary: {
          totalBookingsCount: data.length,
          tippedBookingsCount: data.length,
          totalSingleCustomerTip: totalSingleCustomerTipSum,
          totalComboCustomerTip: totalComboCustomerTipSum,
          totalCustomerTip: totalCustomerTipSum,
          totalTipBonus: totalTipBonusSum,
        },
      };
    },
  });
}
