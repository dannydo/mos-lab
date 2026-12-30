import { FastifyInstance } from 'fastify';
import { BkTipLeaderboardEntry, BkTipRecord, SafeAny, type BookerReport } from '@mos-lab/shared';
import { bookerReportScope } from './booker-report-scope.js';
import { getActiveBkTelesalesIds, getBkSalaryConfig, resolveStaffScope } from '../../services/bk-salary.service.js';
import {
  computeCreatedStaffTipDetails,
  computeCreatedStaffTipLeaderboard,
  createEmptyStaffTipSummary,
  StaffTipSummaryData,
} from '../../services/staff-tip-report.service.js';
import { createBkSwrCacheState } from './bk-route.helpers.js';

const tipLeaderboardSwrState = createBkSwrCacheState();
const tipDetailsSwrState = createBkSwrCacheState();

function mapBkTipSummary(summary: StaffTipSummaryData) {
  return {
    totalBookingsCount: summary.totalBookingsCount,
    tippedBookingsCount: summary.tippedBookingsCount,
    totalSingleCustomerTip: summary.totalSingleCustomerTip,
    totalComboCustomerTip: summary.totalComboCustomerTip,
    totalCustomerTip: summary.totalCustomerTip,
    totalBkTipBonus: summary.totalTipBonus,
  };
}

export function registerBkTipRoutes(fastify: FastifyInstance, report: BookerReport = 'bk') {
  const { prefix, options, staffIds } = bookerReportScope(report);
  // 3. BK Tip Leaderboard
  fastify.get(`${prefix}/tip/leaderboard`, options, async (request, reply) => {
    const { dateFrom, dateTo, storeId } = request.query as {
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
    };

    try {
      const [config, activeStaffIds] = await Promise.all([
        getBkSalaryConfig(fastify),
        staffIds ?? getActiveBkTelesalesIds(fastify),
      ]);
      if (activeStaffIds.length === 0) {
        return reply.send({
          leaderboard: [],
          summary: mapBkTipSummary(createEmptyStaffTipSummary()),
        });
      }

      const result = await computeCreatedStaffTipLeaderboard({
        fastify,
        activeStaffIds,
        tipsPercent: config.tipsPercent || 7,
        dateFrom,
        dateTo,
        storeId,
        cacheKeyPrefix: `${report}:tip`,
        swrState: tipLeaderboardSwrState,
        logTag: '[BkTipLeaderboard]',
        defaultDisplayPrefix: report === 'bk' ? 'BK' : 'CSKH',
      });

      const leaderboard: BkTipLeaderboardEntry[] = result.leaderboard.map((entry) => ({
        rank: entry.rank,
        bookerId: entry.staffId,
        displayName: entry.displayName,
        avatar: entry.avatar,
        store: entry.store,
        totalBookingsCount: entry.totalBookingsCount,
        tippedBookingsCount: entry.tippedBookingsCount,
        singleCustomerTip: entry.singleCustomerTip,
        comboCustomerTip: entry.comboCustomerTip,
        totalCustomerTip: entry.totalCustomerTip,
        totalBkTipBonus: entry.totalTipBonus,
      }));

      return {
        leaderboard,
        summary: mapBkTipSummary(result.summary),
      };
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching BK tip leaderboard');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Lỗi tải Leaderboard BK Tip.' });
    }
  });

  // 3.2 BK Tip Details
  fastify.get(`${prefix}/tip/details`, options, async (request, reply) => {
    const { bookerId, dateFrom, dateTo, storeId } = request.query as {
      bookerId?: string;
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
    };

    try {
      const [config, activeStaffIds] = await Promise.all([
        getBkSalaryConfig(fastify),
        staffIds ?? getActiveBkTelesalesIds(fastify),
      ]);
      const targetBkIds = resolveStaffScope(activeStaffIds, bookerId);
      if (targetBkIds.length === 0) {
        return reply.send({
          data: [],
          total: 0,
          summary: mapBkTipSummary(createEmptyStaffTipSummary()),
        });
      }

      const result = await computeCreatedStaffTipDetails({
        fastify,
        activeStaffIds,
        requestedStaffId: bookerId,
        tipsPercent: config.tipsPercent || 7,
        dateFrom,
        dateTo,
        storeId,
        cacheKeyPrefix: `${report}:tip`,
        swrState: tipDetailsSwrState,
        logTag: '[BkTipDetails]',
        defaultStaffLabel: 'Booker',
      });

      const data: BkTipRecord[] = result.data.map((item) => ({
        orderId: item.orderId,
        customerId: item.customerId,
        checkinTime: item.checkinTime,
        clientName: item.clientName,
        clientAvatar: item.clientAvatar,
        store: item.store,
        bookerName: item.staffName,
        bookerAvatar: item.staffAvatar,
        totalCustomerTip: item.totalCustomerTip,
        bkTipAmount: item.tipAmount,
        bkTipPercentage: item.tipPercentage,
        isCombo: item.isCombo,
        bookingCategory: item.bookingCategory,
      }));

      return {
        data,
        total: result.total,
        summary: mapBkTipSummary(result.summary),
      };
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching BK tip details');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Lỗi tải chi tiết BK Tip.' });
    }
  });
}
