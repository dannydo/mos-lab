import { FastifyInstance } from 'fastify';
import { SafeAny, shouldMaskCustomerPhone } from '@mos-lab/shared';
import { requireAuth } from '../../../../middlewares/auth.js';
import { cachedOrCompute } from '../../../../plugins/cache.js';
import { fetchAndBuildDashboardTodayBase } from './dashboard-today-data.helper.js';
import { buildDashboardBranchesData } from './dashboard-today-branches.helper.js';

interface DashboardTodayResult {
  branchesData: Record<string, SafeAny>;
  bookingsCombo: SafeAny[];
  bookingsOc: SafeAny[];
  bookingsOther: SafeAny[];
}

async function computeDashboardToday(
  fastify: FastifyInstance,
  targetDateFrom: string,
  targetDateTo: string,
  endAt: string | undefined,
  canViewPhone: boolean
): Promise<DashboardTodayResult> {
  try {
    const base = await fetchAndBuildDashboardTodayBase({
      fastify,
      targetDateFrom,
      targetDateTo,
      endAt,
      canViewPhone,
    });

    const branchesData = await buildDashboardBranchesData({
      fastify,
      targetDateStr: targetDateFrom,
      canViewPhone,
      userProfiles: base.userProfiles,
      comingOrders: base.comingOrders,
      comingOrderIds: base.comingOrderIds,
      comingServices: base.comingServices,
      comingServiceIds: base.comingServiceIds,
      serviceLangs: base.serviceLangs,
      activeCcIds: base.activeCcIds,
      ccScheduleIds: base.ccScheduleIds,
      profileMap: base.profileMap,
      contactMap: base.contactMap,
      balancesByUserId: base.balancesByUserId,
      promoMap: base.promoMap,
      staffMap: base.staffMap,
      telesalesNames: base.telesalesNames,
      ccNoteByOrderId: base.ccNoteByOrderId,
      checkHasLiveCombo: base.checkHasLiveCombo,
    });

    return {
      branchesData,
      bookingsCombo: base.bookingsCombo,
      bookingsOc: base.bookingsOc,
      bookingsOther: base.bookingsOther,
    };
  } catch (error) {
    fastify.log.error(error, 'Compute dashboard today error:');
    throw error;
  }
}

export async function registerDashboardTodayRoutes(fastify: FastifyInstance) {
  // GET /api/dashboard/today - Real operational data for the "today" dashboard
  fastify.get('/dashboard/today', { preHandler: [requireAuth] }, async (request, reply) => {
    const { date, dateFrom, dateTo, endAt } = request.query as {
      date?: string;
      dateFrom?: string;
      dateTo?: string;
      endAt?: string;
    };
    const getVnDateStr = () => {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      return formatter.format(new Date());
    };
    const todayStr = getVnDateStr();
    const targetDateFrom = (dateFrom || date || todayStr).slice(0, 10);
    const targetDateTo = (dateTo || date || todayStr).slice(0, 10);
    const canViewPhone = !shouldMaskCustomerPhone(request.user?.role);
    const cacheKey = `dashboard:today:${targetDateFrom}:${targetDateTo}:${endAt || 'default'}:${canViewPhone ? 'full' : 'masked'}`;

    const isPastDate = targetDateTo < todayStr;
    const freshTtl = isPastDate ? 300_000 : 30_000;
    const swrMs = isPastDate ? 1_800_000 : 120_000;

    try {
      const data = await cachedOrCompute(
        fastify,
        cacheKey,
        freshTtl,
        () => computeDashboardToday(fastify, targetDateFrom, targetDateTo, endAt, canViewPhone),
        { swrMs }
      );
      return reply.send(data);
    } catch (error) {
      fastify.log.error(error, 'Fetch dashboard today error:');
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Lỗi hệ thống khi tải dữ liệu vận hành hôm nay.',
      });
    }
  });
}
