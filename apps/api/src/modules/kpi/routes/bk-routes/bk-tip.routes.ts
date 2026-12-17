import { FastifyInstance } from 'fastify';
import { BkTipLeaderboardEntry, BkTipRecord, SafeAny } from '@mos-lab/shared';
import { requireAuth } from '../../../../middlewares/auth.js';
import {
  computeBkOrderCheckins,
  getActiveBkTelesalesIds,
  getBkSalaryConfig,
  resolveBkTelesalesStaffScope,
} from '../../services/bk-salary.service.js';
import {
  actualCheckinQueryParams,
  buildActualCheckinOrdersCte,
  buildOrderCustomerTipSubquery,
} from '../cv-tip-routes/cv-tip.helpers.js';
import {
  buildBkStoreFilter,
  createBkSwrCacheState,
  parseBkDateRangeParts,
  resolveWithBkSwrCache,
} from './bk-route.helpers.js';

const tipLeaderboardSwrState = createBkSwrCacheState();
const tipDetailsSwrState = createBkSwrCacheState();

function createEmptyTipSummary() {
  return {
    totalBookingsCount: 0,
    tippedBookingsCount: 0,
    totalSingleCustomerTip: 0,
    totalComboCustomerTip: 0,
    totalCustomerTip: 0,
    totalBkTipBonus: 0,
  };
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

export function registerBkTipRoutes(fastify: FastifyInstance) {
  // 3. BK Tip Leaderboard
  fastify.get('/kpi/bk/tip/leaderboard', { preHandler: [requireAuth] }, async (request, reply) => {
    const { dateFrom, dateTo, storeId } = request.query as {
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
    };

    const { startPart, endPart } = parseBkDateRangeParts(dateFrom, dateTo);

    try {
      const [config, activeTelesalesIds] = await Promise.all([
        getBkSalaryConfig(fastify),
        getActiveBkTelesalesIds(fastify),
      ]);
      if (activeTelesalesIds.length === 0) {
        return reply.send({
          leaderboard: [],
          summary: createEmptyTipSummary(),
        });
      }

      const bkIdsStr = activeTelesalesIds.join(',');
      const storeFilter = buildBkStoreFilter(storeId);
      const cacheKey = `bk:tip:leaderboard:v2:${startPart}:${endPart}:${storeId || 'ALL'}`;

      return await resolveWithBkSwrCache({
        fastify,
        cacheKey,
        state: tipLeaderboardSwrState,
        freshTtlMs: 120_000,
        cacheTtlMs: 600_000,
        logTag: '[BkTipLeaderboard]',
        compute: async () => {
          const checkinCte = buildActualCheckinOrdersCte();
          const checkinParams = actualCheckinQueryParams(startPart, endPart);
          const bkOrderTipSubquery = buildOrderCustomerTipSubquery(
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
            WHERE up.user_id IN (${bkIdsStr})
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
              ${bkOrderTipSubquery}
            ) ord_tip ON ord_tip.order_id = fo.orderId
            LEFT JOIN \`client_store\` cs ON cs.id = o.client_store_id
            WHERE o.created_staff_id IN (${bkIdsStr})
              ${storeFilter}
            GROUP BY fo.orderId, o.created_staff_id
          `;

          const [rows, tippedOrders, { orderCheckinMap, singleDoneMap, comboLiveDoneMap }] = await Promise.all([
            fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(profilesSql),
            fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(tippedOrdersSql, ...checkinParams),
            computeBkOrderCheckins(fastify, startPart, endPart, activeTelesalesIds, storeFilter),
          ]);

          const tippedOrderIds = tippedOrders.map((to) => Number(to.orderId));
          const comboSoldOrderRows = await queryComboSoldOrderRows(fastify, tippedOrderIds);
          const comboOrderIdSet = buildComboOrderIdSet(comboSoldOrderRows, orderCheckinMap);

          const tippedBookingsByBooker = new Map<number, number>();
          const singleTipByBooker = new Map<number, number>();
          const comboTipByBooker = new Map<number, number>();

          tippedOrders.forEach((to) => {
            const bId = Number(to.bookerId);
            const oId = Number(to.orderId);
            const tip = Number(to.customer_tip_100 || 0);
            if (tip > 0) {
              tippedBookingsByBooker.set(bId, (tippedBookingsByBooker.get(bId) || 0) + 1);
            }
            if (comboOrderIdSet.has(oId)) {
              comboTipByBooker.set(bId, (comboTipByBooker.get(bId) || 0) + tip);
            } else {
              singleTipByBooker.set(bId, (singleTipByBooker.get(bId) || 0) + tip);
            }
          });

          let grandTotalBookings = 0;
          let grandTippedBookings = 0;
          let grandTotalSingleCustomerTip = 0;
          let grandTotalComboCustomerTip = 0;
          let grandTotalCustomerTip = 0;
          let grandTotalBkTipBonus = 0;

          const leaderboard: BkTipLeaderboardEntry[] = rows
            .map((r) => {
              const bookerId = Number(r.bookerId);
              const tippedBookingsCount = tippedBookingsByBooker.get(bookerId) || 0;
              const doneCountForBooker = (singleDoneMap?.get(bookerId) || 0) + (comboLiveDoneMap?.get(bookerId) || 0);
              const totalBookingsCount = Math.max(tippedBookingsCount, doneCountForBooker);
              const singleCustomerTip = Math.round(singleTipByBooker.get(bookerId) || 0);
              const comboCustomerTip = Math.round(comboTipByBooker.get(bookerId) || 0);
              const totalCustomerTip = singleCustomerTip + comboCustomerTip;
              const totalBkTipBonus = Math.round((totalCustomerTip * (config.tipsPercent || 7)) / 100);

              grandTotalBookings += totalBookingsCount;
              grandTippedBookings += tippedBookingsCount;
              grandTotalSingleCustomerTip += singleCustomerTip;
              grandTotalComboCustomerTip += comboCustomerTip;
              grandTotalCustomerTip += totalCustomerTip;
              grandTotalBkTipBonus += totalBkTipBonus;

              return {
                rank: 0,
                bookerId,
                displayName: String(r.displayName || `BK #${r.bookerId}`),
                avatar: r.avatar ? String(r.avatar) : null,
                store: String(r.store || 'PXL'),
                totalBookingsCount,
                tippedBookingsCount,
                singleCustomerTip,
                comboCustomerTip,
                totalCustomerTip,
                totalBkTipBonus,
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
              totalBkTipBonus: grandTotalBkTipBonus,
            },
          };
        },
      });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching BK tip leaderboard');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Lỗi tải Leaderboard BK Tip.' });
    }
  });

  // 3.2 BK Tip Details
  fastify.get('/kpi/bk/tip/details', { preHandler: [requireAuth] }, async (request, reply) => {
    const { bookerId, dateFrom, dateTo, storeId } = request.query as {
      bookerId?: string;
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
    };

    const { startPart, endPart } = parseBkDateRangeParts(dateFrom, dateTo);

    try {
      const [config, activeTelesalesIds] = await Promise.all([
        getBkSalaryConfig(fastify),
        getActiveBkTelesalesIds(fastify),
      ]);
      const targetBkIds = resolveBkTelesalesStaffScope(activeTelesalesIds, bookerId);
      if (targetBkIds.length === 0) {
        return reply.send({
          data: [],
          total: 0,
          summary: createEmptyTipSummary(),
        });
      }

      const bookerFilter = `AND o.created_staff_id IN (${targetBkIds.join(',')})`;
      const storeFilter = buildBkStoreFilter(storeId);
      const cacheKey = `bk:tip:details:v2:${startPart}:${endPart}:${bookerId || 'ALL'}:${storeId || 'ALL'}`;

      return await resolveWithBkSwrCache({
        fastify,
        cacheKey,
        state: tipDetailsSwrState,
        freshTtlMs: 120_000,
        cacheTtlMs: 600_000,
        logTag: '[BkTipDetails]',
        compute: async () => {
          const checkinCte = buildActualCheckinOrdersCte();
          const checkinParams = actualCheckinQueryParams(startPart, endPart);
          const bkDetailsTipSubquery = buildOrderCustomerTipSubquery(
            'JOIN filtered_orders fo_tip ON fo_tip.orderId = st_svc.order_id',
            'WHERE st_svc.tip_amount > 0'
          );

          const sql = `
            ${checkinCte}
            SELECT 
              o.id as orderId,
              o.user_id as customerId,
              fo.checkinTime as checkinTime,
              COALESCE(up_c.full_name, 'Khách hàng') as clientName,
              up_c.avatar as clientAvatar,
              UPPER(COALESCE(cs.client_store_key, 'PXL')) as store,
              COALESCE(up_b.full_name, 'Booker') as bookerName,
              up_b.avatar as bookerAvatar,
              COALESCE(MAX(ord_tip.customer_tip_100), 0) as totalCustomerTip
            FROM filtered_orders fo
            JOIN \`order\` o ON o.id = fo.orderId
            JOIN (
              ${bkDetailsTipSubquery}
            ) ord_tip ON ord_tip.order_id = fo.orderId
            LEFT JOIN \`user_profile\` up_c ON up_c.user_id = o.user_id
            LEFT JOIN \`user_profile\` up_b ON up_b.user_id = o.created_staff_id
            LEFT JOIN \`client_store\` cs ON cs.id = o.client_store_id
            WHERE 1=1
              ${bookerFilter}
              ${storeFilter}
            GROUP BY o.id, o.user_id, fo.checkinTime, up_c.full_name, up_c.avatar, cs.client_store_key, up_b.full_name, up_b.avatar
            ORDER BY checkinTime DESC
            LIMIT 500
          `;

          const [rows, { orderCheckinMap }] = await Promise.all([
            fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(sql, ...checkinParams),
            computeBkOrderCheckins(fastify, startPart, endPart, targetBkIds, storeFilter),
          ]);
          const orderIds = rows.map((r) => Number(r.orderId));
          const comboSoldOrderRows = await queryComboSoldOrderRows(fastify, orderIds);
          const comboOrderIdSet = buildComboOrderIdSet(comboSoldOrderRows, orderCheckinMap);

          let totalCustomerTipSum = 0;
          let totalSingleCustomerTipSum = 0;
          let totalComboCustomerTipSum = 0;
          let totalBkTipBonusSum = 0;

          const data: BkTipRecord[] = rows.map((r) => {
            const ordId = Number(r.orderId);
            const totalCustomerTip = Number(r.totalCustomerTip || 0);
            const bkTipAmount = Math.round((totalCustomerTip * (config.tipsPercent || 7)) / 100);
            const isCombo = comboOrderIdSet.has(ordId);

            totalCustomerTipSum += totalCustomerTip;
            if (isCombo) {
              totalComboCustomerTipSum += totalCustomerTip;
            } else {
              totalSingleCustomerTipSum += totalCustomerTip;
            }
            totalBkTipBonusSum += bkTipAmount;

            return {
              orderId: ordId,
              customerId: r.customerId ? Number(r.customerId) : undefined,
              checkinTime: r.checkinTime ? new Date(r.checkinTime).toISOString() : '',
              clientName: String(r.clientName),
              clientAvatar: r.clientAvatar ? String(r.clientAvatar) : null,
              store: String(r.store),
              bookerName: String(r.bookerName),
              bookerAvatar: r.bookerAvatar ? String(r.bookerAvatar) : null,
              totalCustomerTip,
              bkTipAmount,
              bkTipPercentage: config.tipsPercent || 7,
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
              totalBkTipBonus: totalBkTipBonusSum,
            },
          };
        },
      });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching BK tip details');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Lỗi tải chi tiết BK Tip.' });
    }
  });
}
