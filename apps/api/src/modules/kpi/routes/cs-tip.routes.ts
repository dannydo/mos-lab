import { FastifyInstance } from 'fastify';
import { requireAuth } from '../../../middlewares/auth.js';
import {
  CsStaffTipDetailsResponse,
  CsStaffTipLeaderboardEntry,
  CsStaffTipLeaderboardResponse,
  CsStaffTipRecord,
  CsTipGroupMetrics,
  CsTipQueryParams,
  CsTipRecord,
  CsTipResponse,
  CsTipStoreBreakdown,
  CsTipSummary,
  SafeAny,
  TIP_SYSTEM_CONFIG,
} from '@mos-lab/shared';
import { buildComboLiveAtBookingSql } from '../../customers/services/combo-recognition.service.js';
import { buildOrderCustomerTipSubquery } from './cv-tip-routes/cv-tip.helpers.js';
import { getActiveBkCsIds, getBkSalaryConfig } from '../services/bk-salary.service.js';
import {
  computeCreatedStaffTipDetails,
  computeCreatedStaffTipLeaderboard,
  StaffTipSummaryData,
} from '../services/staff-tip-report.service.js';
import { createBkSwrCacheState } from './bk-routes/bk-route.helpers.js';

const csStaffTipLeaderboardSwrState = createBkSwrCacheState();
const csStaffTipDetailsSwrState = createBkSwrCacheState();

function mapCsStaffTipSummary(summary: StaffTipSummaryData) {
  return {
    totalBookingsCount: summary.totalBookingsCount,
    tippedBookingsCount: summary.tippedBookingsCount,
    totalSingleCustomerTip: summary.totalSingleCustomerTip,
    totalComboCustomerTip: summary.totalComboCustomerTip,
    totalCustomerTip: summary.totalCustomerTip,
    totalCsTipBonus: summary.totalTipBonus,
  };
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function normalizeDatePart(value: string | undefined, fallback: string): string {
  const datePart = value?.includes('T') ? value.split('T')[0] : value;
  return datePart && ISO_DATE_PATTERN.test(datePart) ? datePart : fallback;
}

function buildActualCheckinOrdersWithLiveCte(comboLiveSql: string): string {
  return `
    WITH filtered_orders AS (
      SELECT ro.order_id AS orderId, ro.actual_booking_date_start AS checkinTime
      FROM report_order ro
      INNER JOIN \`order\` o ON o.id = ro.order_id
      WHERE o.order_state = 'Completed'
        AND ro.actual_booking_date_start >= ?
        AND ro.actual_booking_date_start <= ?

      UNION ALL

      SELECT o.id AS orderId, o.booking_date_start AS checkinTime
      FROM \`order\` o
      LEFT JOIN report_order ro ON ro.order_id = o.id
      WHERE o.order_state = 'Completed'
        AND ro.actual_booking_date_start IS NULL
        AND o.booking_date_start >= ?
        AND o.booking_date_start <= ?
    ),
    orders_with_live AS (
      SELECT
        fo.orderId,
        fo.checkinTime,
        o.user_id,
        o.client_store_id,
        CASE WHEN (${comboLiveSql}) THEN 1 ELSE 0 END AS is_combo_live
      FROM filtered_orders fo
      JOIN \`order\` o ON o.id = fo.orderId
    )
  `;
}

function actualCheckinQueryParams(startPart: string, endPart: string): string[] {
  const start = startPart.includes(' ') ? startPart : `${startPart} 00:00:00`;
  const end = endPart.includes(' ') ? endPart : `${endPart} 23:59:59`;
  return [start, end, start, end];
}

function calculateGroupMetrics(
  visits: number,
  tippedVisits: number,
  customerTip: number,
  totalCustomerTip: number
): CsTipGroupMetrics {
  const roundedTip = Math.round(customerTip);
  return {
    totalCustomerTip: roundedTip,
    csTipBonus: Math.round(roundedTip * 0.03),
    totalVisits: visits,
    tippedVisits,
    tipRatePercent: visits > 0 ? Math.round((tippedVisits / visits) * 1000) / 10 : 0,
    avgTipPerVisit: visits > 0 ? Math.round(roundedTip / visits) : 0,
    avgTipPerTippedVisit: tippedVisits > 0 ? Math.round(roundedTip / tippedVisits) : 0,
    sharePercent: totalCustomerTip > 0 ? Math.round((roundedTip / totalCustomerTip) * 1000) / 10 : 0,
  };
}

export async function registerCsTipRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/kpi/cs-tip', { preHandler: [requireAuth] }, async (request, reply) => {
    const query = request.query as CsTipQueryParams;
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const dateFrom = normalizeDatePart(query.dateFrom, todayStr);
    const dateTo = normalizeDatePart(query.dateTo, todayStr);
    const storeId = query.storeId || 'ALL';
    const customerType = query.customerType || 'ALL';
    const tipFilter = query.tipFilter || 'ALL';
    const search = query.search?.trim();
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const offset = (page - 1) * limit;

    const cacheKey = `kpi:cs-tip:${dateFrom}:${dateTo}:${storeId}:${customerType}:${tipFilter}:${search || ''}:${page}:${limit}`;
    const cached = fastify.cache?.get<CsTipResponse>(cacheKey);
    if (cached) {
      return reply.send(cached);
    }

    const comboLiveSql = buildComboLiveAtBookingSql('o');
    const filteredOrdersWithLiveCte = buildActualCheckinOrdersWithLiveCte(comboLiveSql);
    const dateQueryParams = actualCheckinQueryParams(dateFrom, dateTo);
    const csOrderTipSubquery = buildOrderCustomerTipSubquery(
      'JOIN filtered_orders tip_orders ON tip_orders.orderId = st_svc.order_id',
      'WHERE st_svc.tip_amount > 0'
    );

    let storeFilterClause = '';
    const storeQueryParams: string[] = [];
    if (storeId && storeId !== 'ALL') {
      storeFilterClause = 'AND (csl.client_store_name LIKE ? OR cs.client_store_key LIKE ?)';
      storeQueryParams.push(`%${storeId}%`, `%${storeId}%`);
    }

    // 1. Query Summary Metrics
    const summarySql = `
      ${filteredOrdersWithLiveCte}
      SELECT
        COUNT(DISTINCT owl.orderId) AS totalVisits,
        COUNT(DISTINCT CASE WHEN COALESCE(st.customer_tip_100, 0) >= ${TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT} THEN owl.orderId END) AS totalTippedVisits,
        COALESCE(SUM(st.customer_tip_100), 0) AS totalCustomerTip,

        COUNT(DISTINCT CASE WHEN owl.is_combo_live = 1 THEN owl.orderId END) AS locaVisits,
        COUNT(DISTINCT CASE WHEN owl.is_combo_live = 1 AND COALESCE(st.customer_tip_100, 0) >= ${TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT} THEN owl.orderId END) AS locaTippedVisits,
        COALESCE(SUM(CASE WHEN owl.is_combo_live = 1 THEN st.customer_tip_100 ELSE 0 END), 0) AS locaCustomerTip,

        COUNT(DISTINCT CASE WHEN owl.is_combo_live = 0 THEN owl.orderId END) AS singleVisits,
        COUNT(DISTINCT CASE WHEN owl.is_combo_live = 0 AND COALESCE(st.customer_tip_100, 0) >= ${TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT} THEN owl.orderId END) AS singleTippedVisits,
        COALESCE(SUM(CASE WHEN owl.is_combo_live = 0 THEN st.customer_tip_100 ELSE 0 END), 0) AS singleCustomerTip
      FROM orders_with_live owl
      LEFT JOIN client_store_language csl ON owl.client_store_id = csl.client_store_id AND csl.language_id = 1
      LEFT JOIN client_store cs ON cs.id = owl.client_store_id
      LEFT JOIN (
        ${csOrderTipSubquery}
      ) st ON st.order_id = owl.orderId
      WHERE 1 = 1
        ${storeFilterClause}
    `;

    // 2. Query Store Breakdown
    const storeBreakdownSql = `
      ${filteredOrdersWithLiveCte}
      SELECT
        COALESCE(cs.client_store_key, 'DT') AS storeKey,
        COALESCE(csl.client_store_name, 'Đề Thám') AS storeName,
        COUNT(DISTINCT owl.orderId) AS totalVisits,
        COUNT(DISTINCT CASE WHEN COALESCE(st.customer_tip_100, 0) >= ${TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT} THEN owl.orderId END) AS totalTippedVisits,
        COALESCE(SUM(st.customer_tip_100), 0) AS totalCustomerTip,

        COUNT(DISTINCT CASE WHEN owl.is_combo_live = 1 THEN owl.orderId END) AS locaVisits,
        COALESCE(SUM(CASE WHEN owl.is_combo_live = 1 THEN st.customer_tip_100 ELSE 0 END), 0) AS locaCustomerTip,

        COUNT(DISTINCT CASE WHEN owl.is_combo_live = 0 THEN owl.orderId END) AS singleVisits,
        COALESCE(SUM(CASE WHEN owl.is_combo_live = 0 THEN st.customer_tip_100 ELSE 0 END), 0) AS singleCustomerTip
      FROM orders_with_live owl
      LEFT JOIN client_store_language csl ON owl.client_store_id = csl.client_store_id AND csl.language_id = 1
      LEFT JOIN client_store cs ON cs.id = owl.client_store_id
      LEFT JOIN (
        ${csOrderTipSubquery}
      ) st ON st.order_id = owl.orderId
      WHERE 1 = 1
        ${storeFilterClause}
      GROUP BY cs.client_store_key, csl.client_store_name
      ORDER BY totalCustomerTip DESC
    `;

    // 3. Build Record Filter Conditions
    let recordFilterClause = '';
    const recordQueryParams: SafeAny[] = [];

    if (customerType === 'LOCA') {
      recordFilterClause += ' AND owl.is_combo_live = 1';
    } else if (customerType === 'SINGLE') {
      recordFilterClause += ' AND owl.is_combo_live = 0';
    }

    if (tipFilter === 'TIPPED') {
      recordFilterClause += ` AND COALESCE(st.customer_tip_100, 0) >= ${TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT}`;
    } else if (tipFilter === 'SMALL_CHANGE') {
      recordFilterClause += ` AND COALESCE(st.customer_tip_100, 0) > 0 AND COALESCE(st.customer_tip_100, 0) < ${TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT}`;
    } else if (tipFilter === 'NO_TIP') {
      recordFilterClause += ' AND COALESCE(st.customer_tip_100, 0) = 0';
    }

    if (search) {
      if (/^\d+$/.test(search)) {
        recordFilterClause += ` AND (owl.orderId = ? OR EXISTS (
          SELECT 1 FROM user_contact uc WHERE uc.user_id = owl.user_id AND uc.phone_number LIKE ? AND uc.is_disabled = 0
        ))`;
        recordQueryParams.push(Number(search), `%${search}%`);
      } else {
        recordFilterClause += ` AND (up.full_name LIKE ? OR EXISTS (
          SELECT 1 FROM user_contact uc WHERE uc.user_id = owl.user_id AND uc.phone_number LIKE ? AND uc.is_disabled = 0
        ))`;
        recordQueryParams.push(`%${search}%`, `%${search}%`);
      }
    }

    // 4. Query Total Records Count
    const countSql = `
      ${filteredOrdersWithLiveCte}
      SELECT COUNT(DISTINCT owl.orderId) AS totalCount
      FROM orders_with_live owl
      LEFT JOIN client_store_language csl ON owl.client_store_id = csl.client_store_id AND csl.language_id = 1
      LEFT JOIN client_store cs ON cs.id = owl.client_store_id
      LEFT JOIN \`user_profile\` up ON up.user_id = owl.user_id
      LEFT JOIN (
        ${csOrderTipSubquery}
      ) st ON st.order_id = owl.orderId
      WHERE 1 = 1
        ${storeFilterClause}
        ${recordFilterClause}
    `;

    // 5. Query Records with Pagination
    const recordsSql = `
      ${filteredOrdersWithLiveCte}
      SELECT
        owl.orderId,
        owl.checkinTime,
        COALESCE(up.full_name, 'Khách hàng') AS customerName,
        (SELECT uc.phone_number FROM user_contact uc WHERE uc.user_id = owl.user_id AND uc.is_disabled = 0 ORDER BY uc.id DESC LIMIT 1) AS customerPhone,
        COALESCE(csl.client_store_name, 'Đề Thám') AS storeName,
        COALESCE(cs.client_store_key, 'DT') AS storeKey,
        owl.is_combo_live AS isLoCa,
        COALESCE(st.customer_tip_100, 0) AS totalCustomerTip,
        staff_info.tech_name AS technicianName,
        staff_info.cc_name AS ccName
      FROM orders_with_live owl
      LEFT JOIN client_store_language csl ON owl.client_store_id = csl.client_store_id AND csl.language_id = 1
      LEFT JOIN client_store cs ON cs.id = owl.client_store_id
      LEFT JOIN \`user_profile\` up ON up.user_id = owl.user_id
      LEFT JOIN (
        ${csOrderTipSubquery}
      ) st ON st.order_id = owl.orderId
      LEFT JOIN (
        SELECT
          os.order_id,
          MAX(tech_p.full_name) as tech_name,
          MAX(cc_p.full_name) as cc_name
        FROM order_service os
        JOIN filtered_orders os_orders ON os_orders.orderId = os.order_id
        LEFT JOIN user_profile tech_p ON tech_p.user_id = os.assigned_staff_id
        LEFT JOIN user_profile cc_p ON cc_p.user_id = COALESCE(NULLIF(os.check_out_staff_id, 0), os.check_in_staff_id)
        GROUP BY os.order_id
      ) staff_info ON staff_info.order_id = owl.orderId
      WHERE 1 = 1
        ${storeFilterClause}
        ${recordFilterClause}
      ORDER BY owl.checkinTime DESC, owl.orderId DESC
      LIMIT ? OFFSET ?
    `;

    try {
      const metaCacheKey = `kpi:cs-tip:meta:${dateFrom}:${dateTo}:${storeId || 'ALL'}`;
      const cachedMeta = fastify.cache?.get<{ summary: CsTipSummary; storeBreakdown: CsTipStoreBreakdown[] }>(
        metaCacheKey
      );

      let summary: CsTipSummary;
      let storeBreakdown: CsTipStoreBreakdown[];
      let countRows: SafeAny[];
      let recordsRows: SafeAny[];

      if (cachedMeta) {
        summary = cachedMeta.summary;
        storeBreakdown = cachedMeta.storeBreakdown;
        [countRows, recordsRows] = await Promise.all([
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            countSql,
            ...dateQueryParams,
            ...storeQueryParams,
            ...recordQueryParams
          ),
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            recordsSql,
            ...dateQueryParams,
            ...storeQueryParams,
            ...recordQueryParams,
            limit,
            offset
          ),
        ]);
      } else {
        const [summaryRows, storeRows, countRes, recordsRes] = await Promise.all([
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(summarySql, ...dateQueryParams, ...storeQueryParams),
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(storeBreakdownSql, ...dateQueryParams, ...storeQueryParams),
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            countSql,
            ...dateQueryParams,
            ...storeQueryParams,
            ...recordQueryParams
          ),
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            recordsSql,
            ...dateQueryParams,
            ...storeQueryParams,
            ...recordQueryParams,
            limit,
            offset
          ),
        ]);
        countRows = countRes;
        recordsRows = recordsRes;

        const rawSummary = summaryRows[0] || {};
        const totalVisits = Number(rawSummary.totalVisits || 0);
        const totalTippedVisits = Number(rawSummary.totalTippedVisits || 0);
        const totalCustomerTip = Number(rawSummary.totalCustomerTip || 0);

        const locaVisits = Number(rawSummary.locaVisits || 0);
        const locaTippedVisits = Number(rawSummary.locaTippedVisits || 0);
        const locaCustomerTip = Number(rawSummary.locaCustomerTip || 0);

        const singleVisits = Number(rawSummary.singleVisits || 0);
        const singleTippedVisits = Number(rawSummary.singleTippedVisits || 0);
        const singleCustomerTip = Number(rawSummary.singleCustomerTip || 0);

        summary = {
          csBonusRatePercent: 3,
          total: calculateGroupMetrics(totalVisits, totalTippedVisits, totalCustomerTip, totalCustomerTip),
          loca: calculateGroupMetrics(locaVisits, locaTippedVisits, locaCustomerTip, totalCustomerTip),
          single: calculateGroupMetrics(singleVisits, singleTippedVisits, singleCustomerTip, totalCustomerTip),
        };

        storeBreakdown = storeRows.map((row) => {
          const rowTotalTip = Math.round(Number(row.totalCustomerTip || 0));
          const rowLocaTip = Math.round(Number(row.locaCustomerTip || 0));
          const rowSingleTip = Math.round(Number(row.singleCustomerTip || 0));

          return {
            storeKey: String(row.storeKey || 'DT').toUpperCase(),
            storeName: String(row.storeName || 'Đề Thám'),
            totalVisits: Number(row.totalVisits || 0),
            totalTippedVisits: Number(row.totalTippedVisits || 0),
            totalCustomerTip: rowTotalTip,
            totalCsTipBonus: Math.round(rowTotalTip * 0.03),
            locaVisits: Number(row.locaVisits || 0),
            locaCustomerTip: rowLocaTip,
            locaCsTipBonus: Math.round(rowLocaTip * 0.03),
            singleVisits: Number(row.singleVisits || 0),
            singleCustomerTip: rowSingleTip,
            singleCsTipBonus: Math.round(rowSingleTip * 0.03),
          };
        });

        fastify.cache?.set(metaCacheKey, { summary, storeBreakdown }, 180_000);
      }

      const totalRecords = Number(countRows[0]?.totalCount || 0);
      const records: CsTipRecord[] = recordsRows.map((r) => {
        const tipVal = Math.round(Number(r.totalCustomerTip || 0));
        const isLoCa = Boolean(Number(r.isLoCa) === 1);

        return {
          orderId: Number(r.orderId),
          checkinTime: r.checkinTime ? new Date(r.checkinTime).toISOString().replace('T', ' ').slice(0, 19) : '',
          customerName: String(r.customerName || 'Khách hàng'),
          customerPhone: r.customerPhone ? String(r.customerPhone) : null,
          store: String(r.storeKey || r.storeName || 'PXL').toUpperCase(),
          isLoCa,
          customerType: isLoCa ? 'LoCa' : 'Khách Lẻ',
          technicianName: r.technicianName ? String(r.technicianName) : null,
          ccName: r.ccName ? String(r.ccName) : null,
          totalCustomerTip: tipVal,
          csTipBonus: Math.round(tipVal * 0.03),
          hasTip: tipVal >= TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT,
          isSmallChange: tipVal > 0 && tipVal < TIP_SYSTEM_CONFIG.MIN_VALID_CUSTOMER_TIP_AMOUNT,
        };
      });

      const responsePayload: CsTipResponse = {
        summary,
        storeBreakdown,
        records,
        pagination: {
          page,
          limit,
          total: totalRecords,
          totalPages: Math.ceil(totalRecords / limit) || 1,
        },
      };

      fastify.cache?.set(cacheKey, responsePayload, 60_000);
      return reply.send(responsePayload);
    } catch (err: SafeAny) {
      fastify.log.error(err, 'Error executing GET /kpi/cs-tip');
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Lỗi khi truy vấn số liệu Báo Cáo CS Tip.',
      });
    }
  });

  // GET /kpi/cs/tip/leaderboard — Per-CSKH staff tip leaderboard (same mechanism as BK Tip)
  fastify.get('/kpi/cs/tip/leaderboard', { preHandler: [requireAuth] }, async (request, reply) => {
    const { dateFrom, dateTo, storeId } = request.query as {
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
    };

    try {
      const [config, activeCsIds] = await Promise.all([getBkSalaryConfig(fastify), getActiveBkCsIds(fastify)]);

      const result = await computeCreatedStaffTipLeaderboard({
        fastify,
        activeStaffIds: activeCsIds,
        tipsPercent: config.tipsPercent || 7,
        dateFrom,
        dateTo,
        storeId,
        cacheKeyPrefix: 'cs:staff-tip',
        swrState: csStaffTipLeaderboardSwrState,
        logTag: '[CsStaffTipLeaderboard]',
        defaultDisplayPrefix: 'CS',
      });

      const leaderboard: CsStaffTipLeaderboardEntry[] = result.leaderboard.map((entry) => ({
        rank: entry.rank,
        staffId: entry.staffId,
        displayName: entry.displayName,
        avatar: entry.avatar,
        store: entry.store,
        totalBookingsCount: entry.totalBookingsCount,
        tippedBookingsCount: entry.tippedBookingsCount,
        singleCustomerTip: entry.singleCustomerTip,
        comboCustomerTip: entry.comboCustomerTip,
        totalCustomerTip: entry.totalCustomerTip,
        totalCsTipBonus: entry.totalTipBonus,
      }));

      const payload: CsStaffTipLeaderboardResponse = {
        leaderboard,
        summary: mapCsStaffTipSummary(result.summary),
      };

      return payload;
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching CS staff tip leaderboard');
      return reply
        .status(500)
        .send({ error: 'Internal Server Error', message: 'Lỗi tải Leaderboard Tip Nhân Viên CS.' });
    }
  });

  // GET /kpi/cs/tip/details — Per-CSKH staff tip details (same mechanism as BK Tip)
  fastify.get('/kpi/cs/tip/details', { preHandler: [requireAuth] }, async (request, reply) => {
    const { staffId, dateFrom, dateTo, storeId } = request.query as {
      staffId?: string;
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
    };

    try {
      const [config, activeCsIds] = await Promise.all([getBkSalaryConfig(fastify), getActiveBkCsIds(fastify)]);

      const result = await computeCreatedStaffTipDetails({
        fastify,
        activeStaffIds: activeCsIds,
        requestedStaffId: staffId,
        tipsPercent: config.tipsPercent || 7,
        dateFrom,
        dateTo,
        storeId,
        cacheKeyPrefix: 'cs:staff-tip',
        swrState: csStaffTipDetailsSwrState,
        logTag: '[CsStaffTipDetails]',
        defaultStaffLabel: 'CSKH',
      });

      const data: CsStaffTipRecord[] = result.data.map((item) => ({
        orderId: item.orderId,
        customerId: item.customerId,
        checkinTime: item.checkinTime,
        clientName: item.clientName,
        clientAvatar: item.clientAvatar,
        store: item.store,
        staffId: item.staffId,
        staffName: item.staffName,
        staffAvatar: item.staffAvatar,
        totalCustomerTip: item.totalCustomerTip,
        csTipAmount: item.tipAmount,
        csTipPercentage: item.tipPercentage,
        isCombo: item.isCombo,
        bookingCategory: item.bookingCategory,
      }));

      const payload: CsStaffTipDetailsResponse = {
        data,
        total: result.total,
        summary: mapCsStaffTipSummary(result.summary),
      };

      return payload;
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching CS staff tip details');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Lỗi tải chi tiết Tip Nhân Viên CS.' });
    }
  });
}
