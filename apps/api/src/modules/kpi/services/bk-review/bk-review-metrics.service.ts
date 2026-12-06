import type { FastifyInstance } from 'fastify';
import type {
  BkReviewAiAnalysis,
  BkReviewAiSolutionItem,
  BkReviewLiveResponse,
  BkReviewPeriodType,
  BkReviewStaffMetrics,
  BkReviewTeamMetrics,
  BkStaffTag,
  SafeAny,
  TelesaleTargetConfigDto,
} from '@mos-lab/shared';
import { TelesaleTargetConfigService } from '../telesale-target-config.service.js';
import { BkLeaderboardService } from '../bk-leaderboard.service.js';
import { buildBkIncomingConditionSql } from '../bk-leaderboard/bk-incoming.helper.js';
import {
  buildDeterministicStaffAnalysis,
  buildDeterministicTeamAnalysis,
  computeStaffMetrics,
  computeTeamMetrics,
  getMonthDaysCount,
  resolvePeriodBounds,
  type PeriodBoundsResult,
} from './bk-review-formulas.js';
import { computeCommitmentStreaksByStaff, computeStaffRankBadge } from './bk-review-gamification.js';

export interface ComputedLiveReviewBundle {
  bounds: PeriodBoundsResult;
  config: TelesaleTargetConfigDto;
  teamMetrics: BkReviewTeamMetrics;
  teamFallbackAnalysis: BkReviewAiAnalysis;
  staffEntries: Array<{
    metrics: BkReviewStaffMetrics;
    fallbackAnalysis: BkReviewAiAnalysis;
    commitmentStreak: number;
    rankBadge: ReturnType<typeof computeStaffRankBadge>;
  }>;
}

async function computeWorkDayCalendarForMonth(fastify: FastifyInstance, month: string): Promise<string[]> {
  const lastDayOfMonth = getMonthDaysCount(month);
  const holidayDateSet = new Set<string>();
  try {
    const holidayPeriods = await fastify.prisma.crm.crmHolidayPeriod.findMany({
      where: {
        startDate: { lte: new Date(`${month}-${String(lastDayOfMonth).padStart(2, '0')}T23:59:59.999Z`) },
        endDate: { gte: new Date(`${month}-01T00:00:00.000Z`) },
        status: { not: 'CANCELLED' },
      },
      select: { startDate: true, endDate: true },
    });
    for (const p of holidayPeriods) {
      const cur = new Date(p.startDate);
      const end = new Date(p.endDate);
      while (cur <= end) {
        holidayDateSet.add(cur.toISOString().slice(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }
  } catch {
    // ignore if unavailable in test
  }

  const [yStr, mStr] = month.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const workDays: string[] = [];
  for (let d = 1; d <= lastDayOfMonth; d++) {
    const ymd = `${month}-${String(d).padStart(2, '0')}`;
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (dow !== 0 && !holidayDateSet.has(ymd)) {
      workDays.push(ymd);
    }
  }
  return workDays;
}

async function fetchHappyCallsByCrmStaffId(
  fastify: FastifyInstance,
  crmStaffIds: number[],
  periodStart: string,
  cutoffDate: string
): Promise<Map<number, number>> {
  const result = new Map<number, number>();
  if (crmStaffIds.length === 0) return result;

  const start = new Date(`${periodStart}T00:00:00+07:00`);
  const end = new Date(`${cutoffDate}T23:59:59.999+07:00`);

  const [crmGroups, omiGroups] = await Promise.all([
    fastify.prisma.crm.crmCallLog
      .groupBy({
        by: ['staffId', 'outcome'],
        where: {
          staffId: { in: crmStaffIds },
          createdAt: { gte: start, lte: end },
          outcome: { in: ['HAPPY', 'HAPPY_CALL', 'APPROVED', 'happy', 'happy_call', 'approved'] },
        },
        _count: { _all: true },
      })
      .catch(() => []),
    fastify.prisma.crm.crmOmicallLog
      .groupBy({
        by: ['staffId'],
        where: {
          staffId: { in: crmStaffIds },
          createdAt: { gte: start, lte: end },
          direction: 'outbound',
          happyCallStatus: 'APPROVED',
        },
        _count: { _all: true },
      })
      .catch(() => []),
  ]);

  const crmMap = new Map<number, number>();
  for (const g of crmGroups as SafeAny[]) {
    const sid = Number(g.staffId);
    crmMap.set(sid, (crmMap.get(sid) || 0) + Number(g._count?._all || 0));
  }

  const omiMap = new Map<number, number>();
  for (const g of omiGroups as SafeAny[]) {
    if (!g.staffId) continue;
    const sid = Number(g.staffId);
    omiMap.set(sid, Number(g._count?._all || 0));
  }

  for (const sid of crmStaffIds) {
    result.set(sid, Math.max(crmMap.get(sid) || 0, omiMap.get(sid) || 0));
  }
  return result;
}

async function fetchMonthlyIncomingCounts(
  fastify: FastifyInstance,
  activeLegacyIds: number[],
  monthStart: string,
  monthEnd: string,
  cutoffDate: string
): Promise<{ byStaff: Map<number, number>; inactiveStaffIncomingCount: number }> {
  const byStaff = new Map<number, number>();
  if (activeLegacyIds.length === 0) {
    return { byStaff, inactiveStaffIncomingCount: 0 };
  }

  const incomingCondition = buildBkIncomingConditionSql({
    startPart: monthStart,
    endPart: monthEnd,
    todayIct: cutoffDate,
    orderAlias: 'o',
    reportOrderAlias: 'ro',
  });

  // Find inactive/former BK staff legacy IDs to warn about orphaned incoming bookings
  const inactiveBkStaff = await fastify.prisma.crm.crmStaff
    .findMany({
      where: {
        legacyStaffId: { not: null },
        OR: [{ isActive: false }, { role: { in: ['telesales', 'booker', 'Telesales Executive'] } }],
      },
      select: { legacyStaffId: true },
    })
    .catch(() => []);

  const activeSet = new Set(activeLegacyIds);
  const inactiveLegacyIds = Array.from(
    new Set(
      inactiveBkStaff
        .map((s) => Number(s.legacyStaffId))
        .filter((id) => Number.isInteger(id) && id > 0 && !activeSet.has(id))
    )
  );

  const [activeRows, inactiveRows] = await Promise.all([
    fastify.prisma.legacy
      .$queryRawUnsafe<SafeAny[]>(
        `SELECT o.created_staff_id AS staffId, COUNT(DISTINCT o.id) AS cnt
         FROM \`order\` o
         LEFT JOIN report_order ro ON ro.order_id = o.id
         WHERE o.created_staff_id IN (${activeLegacyIds.join(',')})
           AND ${incomingCondition}
         GROUP BY o.created_staff_id`
      )
      .catch(() => []),
    inactiveLegacyIds.length > 0
      ? fastify.prisma.legacy
          .$queryRawUnsafe<SafeAny[]>(
            `SELECT COUNT(DISTINCT o.id) AS cnt
             FROM \`order\` o
             LEFT JOIN report_order ro ON ro.order_id = o.id
             WHERE o.created_staff_id IN (${inactiveLegacyIds.join(',')})
               AND ${incomingCondition}`
          )
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  for (const r of activeRows) {
    byStaff.set(Number(r.staffId), Number(r.cnt || 0));
  }

  return {
    byStaff,
    inactiveStaffIncomingCount: Number(inactiveRows[0]?.cnt || 0),
  };
}

export async function computeLiveReviewBundle(
  fastify: FastifyInstance,
  params: {
    periodType: BkReviewPeriodType;
    date?: string;
    month?: string;
    teamCode?: string;
  }
): Promise<ComputedLiveReviewBundle> {
  const bounds = resolvePeriodBounds(params.periodType, params.date, params.month);
  const config = await TelesaleTargetConfigService.getConfig(fastify, bounds.month);
  const teamCode = params.teamCode || config.teamCode || 'BK_TELESALES';
  const activeStaff = await TelesaleTargetConfigService.getActiveStaffFromTeam(fastify, teamCode, config.staffTargets);

  const legacyStaffIds = activeStaff.map((s) => s.legacyStaffId).filter((id) => id > 0);
  const crmStaffIds = activeStaff.map((s) => s.crmStaffId).filter((id) => id > 0);

  const [
    workDaysCalendar,
    doneBoard,
    bookingBoard,
    incomingData,
    happyCallsByCrmId,
    attendanceExceptions,
    streaksByStaff,
  ] = await Promise.all([
    computeWorkDayCalendarForMonth(fastify, bounds.month),
    BkLeaderboardService.getDoneLeaderboard(fastify, {
      dateFrom: bounds.periodStart,
      dateTo: bounds.cutoffDate,
      targetStaffIds: legacyStaffIds,
      skipCache: true,
    }),
    BkLeaderboardService.getBookingLeaderboard(fastify, {
      dateFrom: bounds.periodStart,
      dateTo: bounds.cutoffDate,
      targetStaffIds: legacyStaffIds,
      skipCache: true,
    }),
    fetchMonthlyIncomingCounts(fastify, legacyStaffIds, bounds.monthStart, bounds.monthEnd, bounds.cutoffDate),
    fetchHappyCallsByCrmStaffId(fastify, crmStaffIds, bounds.periodStart, bounds.cutoffDate),
    crmStaffIds.length > 0
      ? fastify.prisma.crm.crmTelesalesAttendanceException
          .findMany({
            where: {
              staffId: { in: crmStaffIds },
              workDate: { gte: bounds.monthStart, lte: bounds.cutoffDate },
            },
            select: { staffId: true, workCredit: true },
          })
          .catch(() => [])
      : Promise.resolve([]),
    computeCommitmentStreaksByStaff(fastify, crmStaffIds),
  ]);

  const doneMap = new Map(doneBoard.leaderboard.map((r) => [Number(r.bookerId), Number(r.doneCount || 0)]));
  const bookingMap = new Map(bookingBoard.leaderboard.map((r) => [Number(r.bookerId), r]));
  const staffConfigMap = new Map((config.staffTargets || []).map((st) => [Number(st.legacyStaffId), st]));

  const creditAdjustMap = new Map<number, number>();
  for (const ex of attendanceExceptions) {
    const sid = Number(ex.staffId);
    // workCredit = 0 indicates OFF/Leave (-1 day vs base calendar)
    const delta = Number(ex.workCredit ?? 1) - 1;
    creditAdjustMap.set(sid, (creditAdjustMap.get(sid) || 0) + delta);
  }

  const missedRatePct = Number(config.missedRatePct ?? 20);
  const defaultPlannedWorkDays = Number(config.plannedWorkDays ?? 27);
  const defaultDailyCall = Number(config.dailyCallPerStaff ?? 90);
  const defaultDailyHappy = Number(config.dailyHappyCallPerStaff ?? 10);
  const targetPickupRatePct = Number(config.targetPickupRatePct ?? 30);
  const targetBookingPer100Pickup = Number(config.targetBookingPer100Pickup ?? 15);
  const targetHappyCallRatePct = Number(config.targetHappyCallRatePct ?? 25);

  const monthWorkDaysElapsed = Math.max(1, workDaysCalendar.filter((d) => d <= bounds.cutoffDate).length);
  const periodWorkDaysElapsed = Math.max(
    1,
    workDaysCalendar.filter((d) => d >= bounds.periodStart && d <= bounds.cutoffDate).length
  );

  let sumStaffDoneTarget = 0;
  let totalDone = 0;
  let totalIncoming = 0;
  let totalCalls = 0;
  let totalPickups = 0;
  let totalBookings = 0;
  let totalHappyCalls = 0;

  const staffEntries = activeStaff.map((staff) => {
    const cfg = staffConfigMap.get(staff.legacyStaffId);
    const staffTag: BkStaffTag = cfg?.staffTag || 'ACTIVE';
    const onboardingDate = cfg?.onboardingDate || null;
    const plannedWorkDays = Number(cfg?.plannedWorkDays || defaultPlannedWorkDays);

    let effectiveElapsed = monthWorkDaysElapsed;
    if (onboardingDate && onboardingDate > bounds.monthStart && onboardingDate <= bounds.cutoffDate) {
      effectiveElapsed = Math.max(
        1,
        workDaysCalendar.filter((d) => d >= onboardingDate && d <= bounds.cutoffDate).length
      );
    }
    const creditDelta = creditAdjustMap.get(staff.crmStaffId) || 0;
    const adjustedElapsed = Math.max(1, Math.round(effectiveElapsed + creditDelta));
    const periodElapsedForStaff =
      bounds.periodType === 'MONTHLY'
        ? adjustedElapsed
        : Math.max(
            1,
            workDaysCalendar.filter(
              (d) =>
                d >= (onboardingDate && onboardingDate > bounds.periodStart ? onboardingDate : bounds.periodStart) &&
                d <= bounds.cutoffDate
            ).length
          );
    const workDaysRemaining = Math.max(1, plannedWorkDays - adjustedElapsed);

    const kpiDoneTarget = Number(
      cfg?.doneTarget || Math.round(config.teamDoneTarget / Math.max(1, activeStaff.length))
    );
    const doneActual = doneMap.get(staff.legacyStaffId) || 0;
    const incomingCount = incomingData.byStaff.get(staff.legacyStaffId) || 0;
    const bRow = bookingMap.get(staff.legacyStaffId);
    const actualCalls = Number(bRow?.callCount || 0);
    const actualPickups = Number(bRow?.pickupCount || 0);
    const actualBookings = Number(bRow?.totalCreatedBookings || 0);
    const actualHappyCalls = happyCallsByCrmId.get(staff.crmStaffId) || 0;
    const dailyCallTarget = Number(cfg?.dailyCallTarget || defaultDailyCall);
    const dailyHappyCallTarget = Number(cfg?.dailyHappyCallTarget || defaultDailyHappy);

    sumStaffDoneTarget += kpiDoneTarget;
    totalDone += doneActual;
    totalIncoming += incomingCount;
    totalCalls += actualCalls;
    totalPickups += actualPickups;
    totalBookings += actualBookings;
    totalHappyCalls += actualHappyCalls;

    const metrics = computeStaffMetrics({
      crmStaffId: staff.crmStaffId,
      legacyStaffId: staff.legacyStaffId,
      staffName: staff.name,
      avatarUrl: staff.avatarUrl,
      staffTag,
      onboardingDate,
      kpiDoneTarget,
      doneActual,
      incomingCount,
      missedRatePct,
      plannedWorkDays,
      workDaysElapsed: adjustedElapsed,
      workDaysRemaining,
      dailyCallTarget,
      actualCalls,
      actualPickups,
      actualBookings,
      dailyHappyCallTarget,
      actualHappyCalls,
      targetPickupRatePct,
      targetBookingPer100Pickup,
      targetHappyCallRatePct,
      periodElapsedDays: periodElapsedForStaff,
    });

    return {
      metrics,
      fallbackAnalysis: buildDeterministicStaffAnalysis(metrics),
      commitmentStreak: streaksByStaff.get(staff.crmStaffId) || 0,
      rankBadge: computeStaffRankBadge(metrics),
    };
  });

  const teamMetrics = computeTeamMetrics({
    kpiDoneTarget: Number(config.teamDoneTarget),
    sumStaffDoneTarget,
    doneActual: totalDone,
    incomingCount: totalIncoming,
    inactiveStaffIncomingCount: incomingData.inactiveStaffIncomingCount,
    missedRatePct,
    totalCalls,
    totalPickups,
    totalBookings,
    totalHappyCalls,
    activeStaffCount: Math.max(1, activeStaff.length),
    plannedWorkDays: defaultPlannedWorkDays,
    workDaysElapsed: monthWorkDaysElapsed,
    calendarDaysRemaining: bounds.calendarDaysRemaining,
    dailyCallMinPerStaff: defaultDailyCall,
    dailyHappyCallMinPerStaff: defaultDailyHappy,
    periodWorkDaysFactor: bounds.periodType === 'MONTHLY' ? monthWorkDaysElapsed : periodWorkDaysElapsed,
  });

  return {
    bounds,
    config,
    teamMetrics,
    teamFallbackAnalysis: buildDeterministicTeamAnalysis(teamMetrics),
    staffEntries,
  };
}

export function buildLiveResponseForViewer(
  bundle: ComputedLiveReviewBundle,
  viewer: {
    isAdmin: boolean;
    roleTier?: 'ADMIN' | 'LEADER' | 'STAFF';
    crmStaffId: number;
    legacyStaffId?: number | null;
  }
): BkReviewLiveResponse {
  const visibleStaff = viewer.isAdmin
    ? bundle.staffEntries
    : bundle.staffEntries.filter(
        (s) =>
          s.metrics.crmStaffId === viewer.crmStaffId ||
          (viewer.legacyStaffId && s.metrics.legacyStaffId === viewer.legacyStaffId)
      );

  const inferredTier =
    viewer.roleTier ||
    (viewer.isAdmin
      ? 'ADMIN'
      : bundle.staffEntries.some(
            (s) =>
              s.metrics.staffTag === 'LEADER' &&
              (s.metrics.crmStaffId === viewer.crmStaffId ||
                (viewer.legacyStaffId && s.metrics.legacyStaffId === viewer.legacyStaffId))
          )
        ? 'LEADER'
        : 'STAFF');

  return {
    periodType: bundle.bounds.periodType,
    month: bundle.bounds.month,
    periodStart: bundle.bounds.periodStart,
    periodEnd: bundle.bounds.periodEnd,
    cutoffDate: bundle.bounds.cutoffDate,
    title: bundle.bounds.title,
    teamCode: bundle.config.teamCode || 'BK_TELESALES',
    teamName: bundle.config.teamName || 'Telesales',
    config: bundle.config,
    teamMetrics: bundle.teamMetrics,
    teamFallbackAnalysis: bundle.teamFallbackAnalysis,
    staffList: visibleStaff.map((s) => ({
      metrics: s.metrics,
      strengths: s.fallbackAnalysis.strengths,
      improvements: s.fallbackAnalysis.improvements,
      fallbackSolutions: viewer.isAdmin ? s.fallbackAnalysis.solutions : ([] as BkReviewAiSolutionItem[]),
      commitmentStreak: s.commitmentStreak,
      rankBadge: s.rankBadge,
    })),
    viewerIsAdmin: viewer.isAdmin,
    viewerRoleTier: inferredTier,
  };
}
