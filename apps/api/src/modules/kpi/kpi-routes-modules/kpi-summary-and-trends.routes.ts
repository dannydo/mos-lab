import { FastifyInstance } from 'fastify';
import { isAdminOrSuperAdminRole, type SafeAny } from '@mos-lab/shared';
import { requireAuth } from '../../../middlewares/auth.js';
import { cachedOrCompute } from '../../../plugins/cache.js';
import { calculateBookerSalaryStats } from '../services/salary-calculator.js';
import {
  calculateConsultantSalaryStats,
  parseDateRange,
  resolveTelesalesKpiScope,
  toKpiDayKey,
} from './kpi-route.helpers.js';

export function registerKpiSummaryAndTrendsRoutes(fastify: FastifyInstance) {
  // GET /api/kpi/summary
  fastify.get('/kpi/summary', { preHandler: [requireAuth] }, async (request, reply) => {
    const { startDate, endDate, staffId, role } = request.query as {
      startDate?: string;
      endDate?: string;
      staffId?: string;
      role?: string;
    };

    const user = request.user as { id: number; role: string };
    let targetStaffId: number | undefined = undefined;
    if (isAdminOrSuperAdminRole(user.role)) {
      if (staffId) {
        targetStaffId = parseInt(staffId, 10);
      }
    } else {
      targetStaffId = user.id;
    }

    const { startStr, endStr, start, end } = parseDateRange(startDate, endDate, 7);
    const cacheKey = `kpi:summary:${targetStaffId ?? 'all'}:${role || 'all'}:${startStr}:${endStr}`;

    try {
      return await cachedOrCompute(
        fastify,
        cacheKey,
        30_000,
        async () => {
          if (role === 'oc' || role === 'consultant') {
            const salaries = await calculateConsultantSalaryStats(fastify, start, end, targetStaffId);
            const salary = targetStaffId !== undefined ? salaries[targetStaffId] : null;

            let totalCheckin = 0;
            let totalEarnings = 0;

            if (salary) {
              totalCheckin = salary.checkins;
              totalEarnings = salary.totalSalary;
            } else {
              Object.values(salaries).forEach((s) => {
                totalCheckin += s.checkins;
                totalEarnings += s.totalSalary;
              });
            }

            return {
              startDate: startStr,
              endDate: endStr,
              totalPlanned: 0,
              totalCalled: 0,
              totalAnswered: 0,
              totalHappy: 0,
              totalBooked: 0,
              totalCheckin,
              totalEarnings,
              salary,
            };
          }

          const [salaries, { staffIds, legacyUserIds }] = await Promise.all([
            calculateBookerSalaryStats(fastify, start, end, targetStaffId),
            resolveTelesalesKpiScope(fastify, targetStaffId),
          ]);
          const salary = targetStaffId !== undefined ? salaries[targetStaffId] : null;
          let totalCalled = 0;
          let totalAnswered = 0;
          let totalHappy = 0;

          const [crmGroups, omicallGroups, totalBooked] = await Promise.all([
            staffIds.length > 0
              ? fastify.prisma.crm.crmCallLog.groupBy({
                  by: ['callResult', 'outcome'],
                  where: {
                    staffId: { in: staffIds },
                    createdAt: { gte: start, lte: end },
                  },
                  _count: { _all: true },
                })
              : Promise.resolve([]),
            staffIds.length > 0
              ? fastify.prisma.crm.crmOmicallLog.groupBy({
                  by: ['status', 'happyCallStatus'],
                  where: {
                    staffId: { in: staffIds },
                    createdAt: { gte: start, lte: end },
                    direction: 'outbound',
                  },
                  _count: { _all: true },
                })
              : Promise.resolve([]),
            legacyUserIds.length > 0
              ? fastify.prisma.legacy.order.count({
                  where: {
                    created_staff_id: { in: legacyUserIds },
                    date_created: { gte: start, lte: end },
                    order_state: { not: 'Cancelled' },
                  },
                })
              : Promise.resolve(0),
          ]);

          if (staffIds.length > 0) {
            let crmCalled = 0;
            let crmAnswered = 0;
            let crmHappy = 0;
            for (const g of crmGroups) {
              const cnt = Number(g._count._all || 0);
              crmCalled += cnt;
              const res = String(g.callResult || '').toUpperCase();
              if (res === 'ANSWERED' || res === 'ANSWER' || res === 'CONNECTED') {
                crmAnswered += cnt;
              }
              const out = String(g.outcome || '').toUpperCase();
              if (out === 'HAPPY' || out === 'HAPPY_CALL' || out === 'APPROVED') {
                crmHappy += cnt;
              }
            }

            let omiCalled = 0;
            let omiAnswered = 0;
            let omiHappy = 0;
            for (const g of omicallGroups) {
              const cnt = Number(g._count._all || 0);
              omiCalled += cnt;
              if (String(g.status || '').toUpperCase() === 'ANSWER') {
                omiAnswered += cnt;
              }
              if (String(g.happyCallStatus || '').toUpperCase() === 'APPROVED') {
                omiHappy += cnt;
              }
            }

            totalCalled = Math.max(crmCalled, omiCalled);
            totalAnswered = Math.max(crmAnswered, omiAnswered);
            totalHappy = Math.max(crmHappy, omiHappy);
          }

          let totalCheckin = 0;
          let totalEarnings = 0;

          Object.values(salaries).forEach((s) => {
            totalCheckin += s.doneCount;
            totalEarnings += s.totalSalary;
          });

          return {
            startDate: startStr,
            endDate: endStr,
            totalPlanned: totalBooked,
            totalCalled,
            totalAnswered,
            totalHappy,
            totalBooked,
            totalCheckin,
            totalEarnings: salary ? salary.totalSalary : totalEarnings,
            salary,
          };
        },
        { swrMs: 60_000 }
      );
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Summary KPI error');
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to retrieve KPI summary',
      });
    }
  });

  // GET /api/kpi/trends
  fastify.get(
    '/kpi/trends',
    {
      preHandler: [requireAuth],
      schema: {
        tags: ['KPI'],
        summary: 'Get KPI call breakdown and daily trends',
        security: [{ bearerAuth: [] }],
        querystring: {
          type: 'object',
          properties: {
            startDate: { type: 'string' },
            endDate: { type: 'string' },
            staffId: { type: 'string' },
            role: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const { startDate, endDate, staffId, role } = request.query as {
        startDate?: string;
        endDate?: string;
        staffId?: string;
        role?: string;
      };

      const user = request.user as { id: number; role: string };
      let targetStaffId: number | undefined = undefined;
      if (isAdminOrSuperAdminRole(user.role)) {
        if (staffId) targetStaffId = parseInt(staffId, 10);
      } else {
        targetStaffId = user.id;
      }

      const { startStr, endStr, start, end } = parseDateRange(startDate, endDate, 7);
      const cacheKey = `kpi:trends:${targetStaffId ?? 'all'}:${role || 'all'}:${startStr}:${endStr}`;

      try {
        return await cachedOrCompute(
          fastify,
          cacheKey,
          30_000,
          async () => {
            const breakdown = {
              BOOKED: 0,
              CALL_BACK: 0,
              NO_ANSWER: 0,
              BUSY: 0,
              WRONG_NUMBER: 0,
              OTHERS: 0,
            };

            const dailyTrendsMap = new Map<string, { date: string; planned: number; called: number }>();
            const current = new Date(start);
            while (current <= end) {
              const dStr = toKpiDayKey(current);
              dailyTrendsMap.set(dStr, { date: dStr, planned: 0, called: 0 });
              current.setDate(current.getDate() + 1);
            }

            // Client Consultants do not use the outbound-call / Booker pipeline.
            if (role !== 'oc' && role !== 'consultant') {
              const { staffIds, legacyUserIds } = await resolveTelesalesKpiScope(fastify, targetStaffId);
              const staffIdList = staffIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0);
              const legacyIdList = legacyUserIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0);

              const [crmRows, omiRows, bookedRows] = await Promise.all([
                staffIdList.length > 0
                  ? fastify.prisma.crm.$queryRawUnsafe<
                      Array<{ dayKey: string; callResult: string | null; outcome: string | null; cnt: bigint | number }>
                    >(
                      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS dayKey, call_result AS callResult, outcome, COUNT(*) AS cnt
                       FROM crm_call_logs
                       WHERE staff_id IN (${staffIdList.join(',')})
                         AND created_at >= ? AND created_at <= ?
                       GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d'), call_result, outcome`,
                      start,
                      end
                    )
                  : Promise.resolve([]),
                staffIdList.length > 0
                  ? fastify.prisma.crm.$queryRawUnsafe<Array<{ dayKey: string; cnt: bigint | number }>>(
                      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS dayKey, COUNT(*) AS cnt
                       FROM crm_omicall_logs
                       WHERE staff_id IN (${staffIdList.join(',')})
                         AND created_at >= ? AND created_at <= ?
                         AND direction = 'outbound'
                       GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')`,
                      start,
                      end
                    )
                  : Promise.resolve([]),
                legacyIdList.length > 0
                  ? fastify.prisma.legacy.$queryRawUnsafe<Array<{ dayKey: string; cnt: bigint | number }>>(
                      `SELECT DATE_FORMAT(date_created, '%Y-%m-%d') AS dayKey, COUNT(*) AS cnt
                       FROM \`order\`
                       WHERE created_staff_id IN (${legacyIdList.join(',')})
                         AND date_created >= ? AND date_created <= ?
                         AND order_state != 'Cancelled'
                       GROUP BY DATE_FORMAT(date_created, '%Y-%m-%d')`,
                      start,
                      end
                    )
                  : Promise.resolve([]),
              ]);

              if (staffIdList.length > 0) {
                const crmCalledByDay = new Map<string, number>();
                const omicallCalledByDay = new Map<string, number>();
                for (const row of crmRows) {
                  const cnt = Number(row.cnt || 0);
                  crmCalledByDay.set(row.dayKey, (crmCalledByDay.get(row.dayKey) || 0) + cnt);
                  if (row.callResult === 'NO_ANSWER') breakdown.NO_ANSWER += cnt;
                  else if (row.callResult === 'BUSY') breakdown.BUSY += cnt;
                  else if (row.callResult === 'WRONG_NUMBER') breakdown.WRONG_NUMBER += cnt;
                  else if (row.outcome === 'BOOKED') breakdown.BOOKED += cnt;
                  else if (row.outcome === 'CALL_BACK') breakdown.CALL_BACK += cnt;
                  else breakdown.OTHERS += cnt;
                }
                for (const row of omiRows) {
                  omicallCalledByDay.set(row.dayKey, Number(row.cnt || 0));
                }

                dailyTrendsMap.forEach((trend, date) => {
                  trend.called = Math.max(crmCalledByDay.get(date) || 0, omicallCalledByDay.get(date) || 0);
                });
              }

              for (const row of bookedRows) {
                const trend = dailyTrendsMap.get(row.dayKey);
                if (trend) trend.planned += Number(row.cnt || 0);
              }
            }

            return {
              breakdown,
              dailyTrends: Array.from(dailyTrendsMap.values()),
            };
          },
          { swrMs: 60_000 }
        );
      } catch (err: SafeAny) {
        fastify.log.error(err as SafeAny, 'KPI trends error');
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Failed to retrieve KPI trend statistics',
        });
      }
    }
  );
}
