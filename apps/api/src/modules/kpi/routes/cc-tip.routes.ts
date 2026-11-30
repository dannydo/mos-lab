import { FastifyInstance } from 'fastify';
import { requireAuth } from '../../../middlewares/auth.js';
import {
  CcTipLeaderboardEntry,
  CcTipLeaderboardResponse,
  CcTipRecord,
  CcTipResponse,
  CvlTrainingMentorshipPair,
  ReportComparisonMode,
  SafeAny,
  TIP_SYSTEM_CONFIG,
} from '@mos-lab/shared';
import { TeamService } from '../../teams/team.service.js';
import { cachedOrCompute } from '../../../plugins/cache.js';
import { getPreviousReportPeriod } from '../services/report-period-comparison.js';
import {
  buildExcludeTrainingCvlOrderSql,
  createFastifyLegacyTipExecutor,
  CvlTrainingMentorshipService,
} from '../services/cvl-training-mentorship.service.js';
import { buildOrderCustomerTipSubquery } from './cv-tip-routes/cv-tip.helpers.js';

async function getActiveCcIds(fastify: FastifyInstance): Promise<number[]> {
  const ids = await TeamService.getActiveStaffIdsWithFallback(fastify, 'CC', 'ACTIVE_CC_STAFF_CONFIG');
  return ids.length > 0 ? ids : [37790, 34295, 46092, 51659, 48026, 48997];
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LAST_TIP_RECONCILE_AT = new WeakMap<FastifyInstance, number>();
const TIP_RECONCILE_COOLDOWN_MS = 60_000;

function resolveMappedStoreId(storeId?: string): number | null {
  if (!storeId || storeId === 'ALL') return null;
  const normalized = storeId.trim().toLowerCase();
  if (/^\d+$/.test(normalized)) return Number(normalized);
  if (normalized.includes('đề thám') || normalized.includes('de tham') || normalized === 'dt') return 6;
  if (normalized.includes('estella') || normalized === 'es') return 16;
  if (normalized.includes('phan xích long') || normalized.includes('phan xich long') || normalized === 'pxl') return 2;
  return null;
}

function triggerTrainingTipReconcileAsync(
  fastify: FastifyInstance,
  activeTrainingPairs: CvlTrainingMentorshipPair[]
): void {
  if (activeTrainingPairs.length === 0) return;
  const now = Date.now();
  const lastAt = LAST_TIP_RECONCILE_AT.get(fastify) || 0;
  if (now - lastAt < TIP_RECONCILE_COOLDOWN_MS) return;
  LAST_TIP_RECONCILE_AT.set(fastify, now);
  void CvlTrainingMentorshipService.reconcileTrainingCvlStaffTips(
    createFastifyLegacyTipExecutor(fastify),
    activeTrainingPairs
  ).catch((err) => {
    fastify.log?.warn?.({ err }, '[cc-tip] Async training CVL tip reconcile failed');
  });
}

function normalizeDatePart(value: string | undefined, fallback: string): string {
  const datePart = value?.includes('T') ? value.split('T')[0] : value;
  return datePart && ISO_DATE_PATTERN.test(datePart) ? datePart : fallback;
}

function buildActualCheckinOrdersCte(activeTrainingPairs: CvlTrainingMentorshipPair[] = []): string {
  const excludeActualSql = buildExcludeTrainingCvlOrderSql(activeTrainingPairs, 'o.id', 'ro.actual_booking_date_start');
  const excludeBookingSql = buildExcludeTrainingCvlOrderSql(activeTrainingPairs, 'o.id', 'o.booking_date_start');
  return `
    WITH filtered_orders AS (
      SELECT ro.order_id AS orderId, ro.actual_booking_date_start AS checkinTime
      FROM report_order ro
      INNER JOIN \`order\` o ON o.id = ro.order_id
      WHERE o.order_state = 'Completed'
        AND ro.actual_booking_date_start >= ?
        AND ro.actual_booking_date_start <= ?
        ${excludeActualSql}

      UNION ALL

      SELECT o.id AS orderId, o.booking_date_start AS checkinTime
      FROM \`order\` o
      LEFT JOIN report_order ro ON ro.order_id = o.id
      WHERE o.order_state = 'Completed'
        AND ro.actual_booking_date_start IS NULL
        AND o.booking_date_start >= ?
        AND o.booking_date_start <= ?
        ${excludeBookingSql}
    )
  `;
}

function actualCheckinQueryParams(startPart: string, endPart: string): string[] {
  const start = startPart.includes(' ') ? startPart : `${startPart} 00:00:00`;
  const end = endPart.includes(' ') ? endPart : `${endPart} 23:59:59`;
  return [start, end, start, end];
}

function buildCcStaffTipSubquery(userFilterSql: string): string {
  return `
    SELECT
      svc.order_id,
      svc.user_id,
      SUM(svc.svc_tip_amount) AS tip_amount,
      SUM(svc.svc_customer_tip) AS customer_tip_100,
      ROUND(SUM(svc.svc_tip_amount) * 100 / NULLIF(SUM(svc.svc_customer_tip), 0)) AS tip_percentage
    FROM (
      SELECT
        st_raw.order_id,
        st_raw.user_id,
        COALESCE(st_raw.order_service_id, 0) AS order_service_id,
        SUM(st_raw.tip_amount) AS svc_tip_amount,
        MAX(
          CASE
            WHEN st_raw.tip_percentage > 0 THEN ROUND(st_raw.tip_amount * 100 / st_raw.tip_percentage)
            ELSE st_raw.tip_amount
          END
        ) AS svc_customer_tip
      FROM staff_tip st_raw
      JOIN filtered_orders tip_orders ON tip_orders.orderId = st_raw.order_id
      WHERE ${userFilterSql}
      GROUP BY st_raw.order_id, st_raw.user_id, COALESCE(st_raw.order_service_id, 0)
    ) svc
    GROUP BY svc.order_id, svc.user_id
  `;
}

function buildCcOrderBonusSubquery(userFilterSql: string): string {
  return `
    SELECT
      st_raw.order_id,
      SUM(st_raw.tip_amount) AS tip_amount
    FROM staff_tip st_raw
    JOIN filtered_orders tip_orders ON tip_orders.orderId = st_raw.order_id
    WHERE ${userFilterSql}
    GROUP BY st_raw.order_id
  `;
}

async function getCcTipSummaryForPeriod(
  fastify: FastifyInstance,
  options: { activeCcIds: number[]; dateFrom: string; endAt: string; storeId?: string }
) {
  const activeCcStr = options.activeCcIds.join(',') || '0';
  let storeFilterClause = '';
  const storeQueryParams: (string | number)[] = [];
  if (options.storeId && options.storeId !== 'ALL') {
    const mappedId = resolveMappedStoreId(options.storeId);
    if (mappedId !== null) {
      storeFilterClause = 'AND o.client_store_id = ?';
      storeQueryParams.push(mappedId);
    } else {
      storeFilterClause = 'AND csl.client_store_name LIKE ?';
      storeQueryParams.push(`%${options.storeId}%`);
    }
  }

  const activeTrainingPairs = await CvlTrainingMentorshipService.getActivePairsForRange(
    fastify,
    options.dateFrom.slice(0, 10),
    options.endAt.slice(0, 10)
  );
  triggerTrainingTipReconcileAsync(fastify, activeTrainingPairs);
  const filteredOrdersCte = buildActualCheckinOrdersCte(activeTrainingPairs);
  const dateQueryParams = actualCheckinQueryParams(options.dateFrom, options.endAt);

  const [summaryRows, ccBonusRows] = await Promise.all([
    fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `
      ${filteredOrdersCte}
      SELECT
        COUNT(DISTINCT fo.orderId) as totalVisits,
        COUNT(DISTINCT CASE WHEN st.customer_tip_100 >= ${TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT} THEN fo.orderId END) as totalTippedVisits,
        COALESCE(SUM(st.customer_tip_100), 0) as totalCustomerTip
      FROM filtered_orders fo
      JOIN \`order\` o ON o.id = fo.orderId
      JOIN client_store_language csl ON o.client_store_id = csl.client_store_id AND csl.language_id = 1
      LEFT JOIN (
        ${buildOrderCustomerTipSubquery('JOIN filtered_orders tip_orders ON tip_orders.orderId = st_svc.order_id')}
      ) st ON st.order_id = fo.orderId
      WHERE 1 = 1
        ${storeFilterClause}
    `,
      ...dateQueryParams,
      ...storeQueryParams
    ),
    fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `
      ${filteredOrdersCte}
      SELECT COALESCE(SUM(st.tip_amount), 0) as totalCcTipBonus
      FROM staff_tip st
      JOIN filtered_orders fo ON fo.orderId = st.order_id
      JOIN \`order\` o ON o.id = fo.orderId
      JOIN client_store_language csl ON o.client_store_id = csl.client_store_id AND csl.language_id = 1
      WHERE st.user_id IN (${activeCcStr})
        ${storeFilterClause}
    `,
      ...dateQueryParams,
      ...storeQueryParams
    ),
  ]);

  const summary = summaryRows[0] || {};
  return {
    totalVisits: Number(summary.totalVisits || 0),
    totalTippedVisits: Number(summary.totalTippedVisits || 0),
    totalCustomerTip: Math.round(Number(summary.totalCustomerTip || 0)),
    totalCcTipBonus: Math.round(Number(ccBonusRows[0]?.totalCcTipBonus || 0)),
  };
}

export async function registerCcTipRoutes(fastify: FastifyInstance) {
  // GET /api/kpi/cc-tip/leaderboard
  fastify.get('/kpi/cc-tip/leaderboard', { preHandler: [requireAuth] }, async (request, reply) => {
    const { dateFrom, dateTo, storeId, comparisonMode } = request.query as {
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
      comparisonMode?: ReportComparisonMode;
    };

    const startPart = normalizeDatePart(
      dateFrom,
      new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toLocaleDateString('en-CA')
    );
    const endPart = normalizeDatePart(dateTo, new Date().toLocaleDateString('en-CA'));

    const cacheKey = `kpi:cc-tip:leaderboard:${startPart}:${endPart}:${storeId || 'ALL'}:${comparisonMode || 'none'}`;

    try {
      const response = await cachedOrCompute<CcTipLeaderboardResponse>(
        fastify,
        cacheKey,
        30_000,
        async () => {
          const activeCcIds = (await getActiveCcIds(fastify)) || [37790, 34295, 46092, 51659, 48026, 48997];
          const activeCcStr = activeCcIds.join(',');
          const comparisonWindow = comparisonMode ? getPreviousReportPeriod(startPart, endPart, comparisonMode) : null;
          const comparisonPromise = comparisonWindow
            ? getCcTipSummaryForPeriod(fastify, {
                activeCcIds,
                dateFrom: comparisonWindow.dateFrom,
                endAt: comparisonWindow.endAt,
                storeId,
              })
            : null;

          let storeFilterClause = '';
          const storeQueryParams: (string | number)[] = [];
          if (storeId && storeId !== 'ALL') {
            const mappedId = resolveMappedStoreId(storeId);
            if (mappedId !== null) {
              storeFilterClause = 'AND o.client_store_id = ?';
              storeQueryParams.push(mappedId);
            } else {
              storeFilterClause = 'AND csl.client_store_name LIKE ?';
              storeQueryParams.push(`%${storeId}%`);
            }
          }

          const activeTrainingPairs = await CvlTrainingMentorshipService.getActivePairsForRange(
            fastify,
            startPart,
            endPart
          );
          triggerTrainingTipReconcileAsync(fastify, activeTrainingPairs);
          const filteredOrdersCte = buildActualCheckinOrdersCte(activeTrainingPairs);
          const dateQueryParams = actualCheckinQueryParams(startPart, endPart);

          const summarySql = `
        ${filteredOrdersCte}
        SELECT 
          COUNT(DISTINCT fo.orderId) as totalVisits,
          COUNT(DISTINCT CASE WHEN st.customer_tip_100 >= ${TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT} THEN fo.orderId END) as totalTippedVisits,
          COALESCE(SUM(st.customer_tip_100), 0) as totalCustomerTip
        FROM filtered_orders fo
        JOIN \`order\` o ON o.id = fo.orderId
        JOIN client_store_language csl ON o.client_store_id = csl.client_store_id AND csl.language_id = 1
        LEFT JOIN (
          ${buildOrderCustomerTipSubquery('JOIN filtered_orders tip_orders ON tip_orders.orderId = st_svc.order_id')}
        ) st ON st.order_id = fo.orderId
        WHERE 1 = 1
          ${storeFilterClause}
      `;

          const rawSql = `
        ${filteredOrdersCte}
        SELECT 
          cc.user_id as staffId,
          up.full_name as displayName,
          up.avatar as avatar,
          UPPER(COALESCE(cs.client_store_key, 'PXL')) as store,
          COUNT(DISTINCT cc.order_id) as totalVisits,
          COUNT(DISTINCT CASE WHEN st.order_id IS NOT NULL AND st.customer_tip_100 >= ${TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT} THEN cc.order_id END) as tippedVisits,
          COALESCE(SUM(st.tip_amount), 0) as totalCcTipBonus,
          COALESCE(SUM(st.customer_tip_100), 0) as totalCustomerTipAmount
        FROM (
          SELECT DISTINCT os.check_in_staff_id as user_id, os.order_id 
          FROM filtered_orders fo
          JOIN order_service os ON os.order_id = fo.orderId
          WHERE os.check_in_staff_id IN (${activeCcStr})
          UNION
          SELECT DISTINCT os.check_out_staff_id as user_id, os.order_id 
          FROM filtered_orders fo
          JOIN order_service os ON os.order_id = fo.orderId
          WHERE os.check_out_staff_id IN (${activeCcStr})
        ) cc
        JOIN user_profile up ON up.user_id = cc.user_id
        LEFT JOIN client_store cs ON cs.id = up.client_store_id
        JOIN \`order\` o ON o.id = cc.order_id
        JOIN client_store_language csl ON o.client_store_id = csl.client_store_id AND csl.language_id = 1
        LEFT JOIN (
          ${buildCcStaffTipSubquery(`st_raw.user_id IN (${activeCcStr})`)}
        ) st ON st.order_id = o.id AND st.user_id = cc.user_id
        WHERE 1 = 1
          ${storeFilterClause}
        GROUP BY cc.user_id, up.full_name, up.avatar, store
        ORDER BY totalCcTipBonus DESC
      `;

          const [summaryRows, dbRows] = await Promise.all([
            fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(summarySql, ...dateQueryParams, ...storeQueryParams),
            fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(rawSql, ...dateQueryParams, ...storeQueryParams),
          ]);

          const summaryRow = summaryRows[0] || {};
          const grandTotalVisits = Number(summaryRow.totalVisits || 0);
          const grandTippedVisits = Number(summaryRow.totalTippedVisits || 0);
          const grandTotalCustomerTip = Math.round(Number(summaryRow.totalCustomerTip || 0));

          let grandTotalCcTipBonus = 0;

          const leaderboard: CcTipLeaderboardEntry[] = dbRows.map((r, index) => {
            const totalVisits = Number(r.totalVisits || 0);
            const tippedVisits = Number(r.tippedVisits || 0);
            const tipRatePercent = totalVisits > 0 ? Math.min(100, Math.round((tippedVisits / totalVisits) * 100)) : 0;
            const totalCcTipBonus = Math.round(Number(r.totalCcTipBonus || 0));
            const totalCustomerTipAmount = Math.round(Number(r.totalCustomerTipAmount || 0));

            grandTotalCcTipBonus += totalCcTipBonus;

            return {
              rank: index + 1,
              consultantId: Number(r.staffId),
              displayName: String(r.displayName || ''),
              avatar: String(r.avatar || '') || null,
              store: String(r.store || 'PXL'),
              totalVisits,
              tippedVisits,
              tipRatePercent,
              totalCustomerTipAmount,
              totalCcTipBonus,
              targetCompletionRate: tipRatePercent,
            };
          });

          return {
            leaderboard,
            summary: {
              totalCcTipBonus: grandTotalCcTipBonus,
              totalCustomerTip: grandTotalCustomerTip,
              avgTipRatePercent:
                grandTotalVisits > 0 ? Math.min(100, Math.round((grandTippedVisits / grandTotalVisits) * 100)) : 0,
              totalTippedVisits: grandTippedVisits,
              totalVisits: grandTotalVisits,
              comparison:
                comparisonWindow && comparisonMode && comparisonPromise
                  ? await comparisonPromise
                      .then((comparison) => ({
                        mode: comparisonMode,
                        dateFrom: comparisonWindow.dateFrom,
                        dateTo: comparisonWindow.dateTo,
                        ...comparison,
                      }))
                      .catch((error: unknown) => {
                        fastify.log.warn(error, 'Unable to load CC Tip comparison period');
                        return undefined;
                      })
                  : undefined,
            },
          };
        },
        { swrMs: 60_000 }
      );

      return reply.send(response);
    } catch (err) {
      fastify.log.error(err as Error, 'Error fetching CC Tip leaderboard');
      return reply
        .status(500)
        .send({ error: 'Internal Server Error', message: 'Không thể lấy dữ liệu CC Tip Leaderboard.' });
    }
  });

  // GET /api/kpi/cc-tip/records
  fastify.get('/kpi/cc-tip/records', { preHandler: [requireAuth] }, async (request, reply) => {
    const {
      dateFrom,
      dateTo,
      storeId,
      consultantId,
      tipFilter = 'ALL',
      page = 1,
      limit = 3000,
    } = request.query as {
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
      consultantId?: string;
      tipFilter?: 'ALL' | 'TIPPED' | 'SMALL_CHANGE' | 'NO_TIP';
      page?: number;
      limit?: number;
    };

    const startPart = normalizeDatePart(
      dateFrom,
      new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toLocaleDateString('en-CA')
    );
    const endPart = normalizeDatePart(dateTo, new Date().toLocaleDateString('en-CA'));
    const cacheKey = `kpi:cc-tip:records:${startPart}:${endPart}:${storeId || 'ALL'}:${consultantId || 'ALL'}:${tipFilter}:${page}:${limit}`;

    try {
      const response = await cachedOrCompute<CcTipResponse>(
        fastify,
        cacheKey,
        30_000,
        async () => {
          const [activeCcIdsRaw, activeTrainingPairs] = await Promise.all([
            getActiveCcIds(fastify),
            CvlTrainingMentorshipService.getActivePairsForRange(fastify, startPart, endPart),
          ]);
          triggerTrainingTipReconcileAsync(fastify, activeTrainingPairs);
          const activeCcIds = activeCcIdsRaw || [37790, 34295, 46092, 51659, 48026, 48997];
          const activeCcStr = activeCcIds.join(',');

          const whereConditions: string[] = [];
          const whereParams: Array<string | number> = [];
          let ccTipUserFilter = `st_raw.user_id IN (${activeCcStr})`;
          const ccTipParams: Array<string | number> = [];

          if (consultantId && consultantId !== 'ALL') {
            const numId = Number(consultantId);
            if (!isNaN(numId)) {
              whereConditions.push('(os.check_in_staff_id = ? OR os.check_out_staff_id = ?)');
              whereParams.push(numId, numId);
              ccTipUserFilter = 'st_raw.user_id = ?';
              ccTipParams.push(numId);
            } else {
              const namePattern = `%${consultantId}%`;
              whereConditions.push(
                `((os.check_in_staff_id IN (${activeCcStr}) AND checkin_p.full_name LIKE ?) OR (os.check_out_staff_id IN (${activeCcStr}) AND checkout_p.full_name LIKE ?))`
              );
              whereParams.push(namePattern, namePattern);
              ccTipUserFilter = `st_raw.user_id IN (${activeCcStr}) AND EXISTS (SELECT 1 FROM user_profile st_up WHERE st_up.user_id = st_raw.user_id AND st_up.full_name LIKE ?)`;
              ccTipParams.push(namePattern);
            }
          } else {
            whereConditions.push(
              `(os.check_in_staff_id IN (${activeCcStr}) OR os.check_out_staff_id IN (${activeCcStr}))`
            );
          }

          if (storeId && storeId !== 'ALL') {
            const mappedId = resolveMappedStoreId(storeId);
            if (mappedId !== null) {
              whereConditions.push('o.client_store_id = ?');
              whereParams.push(mappedId);
            } else {
              whereConditions.push('csl.client_store_name LIKE ?');
              whereParams.push(`%${storeId}%`);
            }
          }

          const filteredOrdersCte = buildActualCheckinOrdersCte(activeTrainingPairs);
          const dateQueryParams = actualCheckinQueryParams(startPart, endPart);
          const ordTipSubquery = buildOrderCustomerTipSubquery(
            'JOIN filtered_orders tip_orders ON tip_orders.orderId = st_svc.order_id'
          );
          const ccTipSubquery = buildCcOrderBonusSubquery(ccTipUserFilter);
          const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

          const rawSql = `
            ${filteredOrdersCte}
        SELECT 
          o.id as orderId,
          MIN(os.id) as serviceId,
          DATE_FORMAT(fo.checkinTime, '%Y-%m-%d %H:%i:%s') as checkinTime,
          COALESCE(MAX(client_p.full_name), '') as clientName,
          COALESCE(MAX(csl.client_store_name), '') as store,
          COALESCE(
            GROUP_CONCAT(DISTINCT COALESCE(sl.service_name, s.service_key) ORDER BY os.id ASC SEPARATOR ' + '),
            ''
          ) as serviceName,
          COALESCE(MAX(checkin_p.full_name), '') as ccInName,
          COALESCE(MAX(checkout_p.full_name), '') as ccOutName,
          MAX(COALESCE(NULLIF(checkin_p.avatar, ''), NULLIF(checkin_p.avatar_internal, ''))) as ccInAvatar,
          MAX(COALESCE(NULLIF(checkout_p.avatar, ''), NULLIF(checkout_p.avatar_internal, ''))) as ccOutAvatar,
          COALESCE(MAX(checkin_p.full_name), MAX(checkout_p.full_name), '') as consultantName,
          COALESCE(MAX(cc_tip.tip_amount), 0) as ccTipAmount,
          COALESCE(ROUND(MAX(cc_tip.tip_amount) * 100 / NULLIF(MAX(ord_tip.customer_tip_100), 0)), 0) as ccTipPercentage,
          COALESCE(MAX(ord_tip.customer_tip_100), 0) as totalCustomerTip
        FROM filtered_orders fo
        JOIN \`order\` o ON o.id = fo.orderId
        JOIN order_service os ON os.order_id = o.id
        JOIN client_store_language csl ON o.client_store_id = csl.client_store_id AND csl.language_id = 1
        JOIN service s ON os.service_id = s.id
        LEFT JOIN service_language sl ON s.id = sl.service_id AND sl.language_id = 1
        LEFT JOIN user_profile client_p ON o.user_id = client_p.user_id
        LEFT JOIN user_profile checkin_p ON os.check_in_staff_id = checkin_p.user_id
        LEFT JOIN user_profile checkout_p ON os.check_out_staff_id = checkout_p.user_id
        LEFT JOIN (
          ${ordTipSubquery}
        ) ord_tip ON ord_tip.order_id = o.id
        LEFT JOIN (
          ${ccTipSubquery}
        ) cc_tip ON cc_tip.order_id = o.id
        ${whereClause}
        GROUP BY o.id, fo.checkinTime
        ORDER BY fo.checkinTime DESC, o.id DESC
      `;

          const dbRows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            rawSql,
            ...dateQueryParams,
            ...ccTipParams,
            ...whereParams
          );

          const allRecords: CcTipRecord[] = dbRows.map((row) => {
            const ccTipAmount = Math.round(Number(row.ccTipAmount || 0));
            const totalCustomerTip = Math.round(Number(row.totalCustomerTip || 0));
            let tipStatus: 'Tipped' | 'Small Change' | 'No Tip' = 'No Tip';
            if (totalCustomerTip >= TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT) {
              tipStatus = 'Tipped';
            } else if (totalCustomerTip > 0) {
              tipStatus = 'Small Change';
            }
            return {
              orderId: Number(row.orderId),
              serviceId: Number(row.serviceId),
              checkinTime: String(row.checkinTime || ''),
              clientName: String(row.clientName || ''),
              store: String(row.store || 'PXL'),
              serviceName: String(row.serviceName || ''),
              ccInName: String(row.ccInName || ''),
              ccOutName: String(row.ccOutName || ''),
              ccInAvatar: row.ccInAvatar ? String(row.ccInAvatar) : null,
              ccOutAvatar: row.ccOutAvatar ? String(row.ccOutAvatar) : null,
              consultantName: String(row.consultantName || ''),
              totalCustomerTip,
              ccTipAmount,
              ccTipPercentage: Number(row.ccTipPercentage || 0),
              tipStatus,
            };
          });

          let filteredRecords = allRecords;
          if (tipFilter === 'TIPPED') {
            filteredRecords = allRecords.filter((r) => r.tipStatus === 'Tipped');
          } else if (tipFilter === 'SMALL_CHANGE') {
            filteredRecords = allRecords.filter((r) => r.tipStatus === 'Small Change');
          } else if (tipFilter === 'NO_TIP') {
            filteredRecords = allRecords.filter((r) => r.tipStatus === 'No Tip');
          }

          // Group by orderId to sum the unique tip amounts per order and count unique visits
          const uniqueOrderTipsMap = new Map<number, { customerTip: number; ccTip: number; isTipped: boolean }>();
          allRecords.forEach((r) => {
            if (!uniqueOrderTipsMap.has(r.orderId)) {
              uniqueOrderTipsMap.set(r.orderId, {
                customerTip: r.totalCustomerTip,
                ccTip: r.ccTipAmount,
                isTipped: r.tipStatus === 'Tipped',
              });
            }
          });

          const totalVisits = uniqueOrderTipsMap.size;
          let tippedVisits = 0;
          let totalCcTipBonus = 0;
          let totalCustomerTip = 0;

          uniqueOrderTipsMap.forEach((val) => {
            if (val.isTipped) {
              tippedVisits += 1;
            }
            totalCcTipBonus += val.ccTip;
            totalCustomerTip += val.customerTip;
          });

          const nonTippedVisits = totalVisits - tippedVisits;
          const tipRatePercent = totalVisits > 0 ? Math.min(100, Math.round((tippedVisits / totalVisits) * 100)) : 0;

          const paginatedData = filteredRecords.slice((page - 1) * limit, page * limit);

          return {
            data: paginatedData,
            total: filteredRecords.length,
            summary: {
              totalVisits,
              tippedVisits,
              nonTippedVisits,
              tipRatePercent,
              totalCustomerTip,
              totalCcTipBonus,
            },
          };
        },
        { swrMs: 60_000 }
      );

      return reply.send(response);
    } catch (err) {
      fastify.log.error(err as Error, 'Error fetching CC Tip records');
      return reply
        .status(500)
        .send({ error: 'Internal Server Error', message: 'Không thể lấy danh sách chi tiết CC Tip.' });
    }
  });
}
