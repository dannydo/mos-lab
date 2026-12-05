import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBookingsNeeded,
  computeProjectedDone,
  computeStaffMetrics,
  computeTeamMetrics,
  resolvePeriodBounds,
} from './bk-review-formulas.js';
import { computeCommitmentStreaksByStaff, computeStaffRankBadge } from './bk-review-gamification.js';

test('BK Review formulas match all 5 Wings reference slides exactly', () => {
  // Slide 01 & 02: Team (KPI 540, Done 46, Incoming 226, Missed 20%, 26 calendar days remaining)
  const team = computeTeamMetrics({
    kpiDoneTarget: 540,
    sumStaffDoneTarget: 650,
    doneActual: 46,
    incomingCount: 226,
    inactiveStaffIncomingCount: 58,
    missedRatePct: 20,
    totalCalls: 2234,
    totalPickups: 803,
    totalBookings: 88,
    totalHappyCalls: 210,
    activeStaffCount: 4,
    plannedWorkDays: 27,
    workDaysElapsed: 3.75,
    calendarDaysRemaining: 26,
    dailyCallMinPerStaff: 90,
    dailyHappyCallMinPerStaff: 10,
  });

  assert.equal(team.donePct, 8.5);
  assert.equal(team.projectedDone, 227);
  assert.equal(team.projectedIncomingContribution, 181);
  assert.equal(team.doneRemainingProjected, 313);
  assert.equal(team.doneRemainingActual, 494);
  assert.equal(team.bookingsNeeded, 392);
  assert.equal(team.bookingPer100Pickup, 11);
  assert.equal(team.dailyBookingNeededCalendar, 15.1);
  assert.equal(team.dailyDoneNeededCalendar, 19.0);
  assert.equal(team.totalHappyCalls, 210);
  assert.equal(team.happyCallRateOfPickupPct, 26.2);

  // Slide 03: Bích Phượng (150, Done 21, Incoming 68, 23 workdays remaining)
  assert.equal(computeBookingsNeeded(150, 21, 68, 20), 94);
  // Slide 04: Quốc Khánh (200, Done 8, Incoming 43, 22 workdays remaining)
  assert.equal(computeBookingsNeeded(200, 8, 43, 20), 197);
  // Slide 05: Thúy Kiều (200, Done 10, Incoming 53, 24 workdays remaining)
  assert.equal(computeBookingsNeeded(200, 10, 53, 20), 185);
  // Slide 06: Ngọc Hân (100, Done 1, Incoming 4, 24 workdays remaining)
  assert.equal(computeBookingsNeeded(100, 1, 4, 20), 120);

  assert.equal(computeProjectedDone(46, 226, 20), 227);
});

test('computeStaffMetrics computes individual pace and Happy Call compliance accurately', () => {
  const m = computeStaffMetrics({
    crmStaffId: 12,
    legacyStaffId: 50670,
    staffName: 'Bích Phượng',
    staffTag: 'ACTIVE',
    kpiDoneTarget: 150,
    doneActual: 21,
    incomingCount: 68,
    missedRatePct: 20,
    plannedWorkDays: 27,
    workDaysElapsed: 4,
    workDaysRemaining: 23,
    dailyCallTarget: 90,
    actualCalls: 427,
    actualPickups: 140,
    actualBookings: 33,
    dailyHappyCallTarget: 10,
    actualHappyCalls: 45,
    targetPickupRatePct: 30,
    targetBookingPer100Pickup: 15,
    targetHappyCallRatePct: 25,
    periodElapsedDays: 4,
  });

  assert.equal(m.donePct, 14.0);
  assert.equal(m.bookingsNeeded, 94);
  assert.equal(m.dailyBookingNeededWorkday, 4.09);
  assert.equal(m.dailyDoneNeededWorkday, 5.61);
  assert.equal(m.requiredCallsSoFar, 360);
  assert.equal(m.callCompliancePct, 118.6);
  assert.equal(m.requiredHappyCallsSoFar, 40);
  assert.equal(m.happyCallCompliancePct, 112.5);
  assert.equal(m.happyCallRateOfPickupPct, 32.1);
  assert.equal(m.statusBadges.calls, 'GOOD');
  assert.equal(m.statusBadges.happyCall, 'GOOD');
});

test('resolvePeriodBounds handles DAILY, WEEKLY, and MONTHLY in ICT cleanly', () => {
  const daily = resolvePeriodBounds('DAILY', '2026-12-05', '2026-12');
  assert.equal(daily.periodStart, '2026-12-05');
  assert.equal(daily.cutoffDate, '2026-12-05');
  assert.equal(daily.calendarDaysRemaining, 26);

  const weekly = resolvePeriodBounds('WEEKLY', '2026-12-05', '2026-12');
  assert.equal(weekly.periodStart, '2026-12-01');
  assert.equal(weekly.cutoffDate, '2026-12-05');

  const monthly = resolvePeriodBounds('MONTHLY', '2026-12-05', '2026-12');
  assert.equal(monthly.periodStart, '2026-12-01');
  assert.equal(monthly.monthEnd, '2026-12-31');
});

test('computeStaffRankBadge and computeCommitmentStreaksByStaff calculate Idol rank and streaks accurately', async () => {
  const highPerformer = computeStaffMetrics({
    crmStaffId: 10,
    legacyStaffId: 50670,
    staffName: 'Bích Phượng',
    staffTag: 'ACTIVE',
    kpiDoneTarget: 150,
    doneActual: 21,
    incomingCount: 68,
    missedRatePct: 20,
    plannedWorkDays: 27,
    workDaysElapsed: 4,
    workDaysRemaining: 23,
    dailyCallTarget: 90,
    actualCalls: 427,
    actualPickups: 140,
    actualBookings: 33,
    dailyHappyCallTarget: 10,
    actualHappyCalls: 45,
    targetPickupRatePct: 30,
    targetBookingPer100Pickup: 15,
    targetHappyCallRatePct: 25,
    periodElapsedDays: 4,
  });

  assert.equal(computeStaffRankBadge(highPerformer, 90), 'S+');

  const mockFastify = {
    prisma: {
      crm: {
        crmBkReviewStaffEntry: {
          findMany: async () => [
            { crmStaffId: 10, coachingStatus: 'COMMITTED', id: 5 },
            { crmStaffId: 10, coachingStatus: 'COMMITTED', id: 4 },
            { crmStaffId: 10, coachingStatus: 'UNLOCKED', id: 3 },
            { crmStaffId: 11, coachingStatus: 'PENDING_GUESS', id: 2 },
          ],
        },
      },
    },
  } as unknown as Parameters<typeof computeCommitmentStreaksByStaff>[0];

  const streaks = await computeCommitmentStreaksByStaff(mockFastify, [10, 11]);
  assert.equal(streaks.get(10), 2);
  assert.equal(streaks.get(11), 0);
});
