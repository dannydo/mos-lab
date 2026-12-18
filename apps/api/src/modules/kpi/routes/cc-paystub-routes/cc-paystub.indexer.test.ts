import assert from 'node:assert/strict';
import test from 'node:test';
import type { CcTrainingMentorshipBreakdown, HolidayPayBreakdown, SafeAny } from '@mos-lab/shared';
import type { CcPaystubRawSources } from './cc-paystub.helpers.js';
import { indexCcPaystubSources } from './cc-paystub.indexer.js';

function createEmptyHoliday(): HolidayPayBreakdown {
  return {
    holidayWorkedDays: 0,
    holidayWorkedHours: 0,
    holidayPaidLeaveDays: 0,
    holidayPaidLeaveHours: 0,
    holidayWorkedBasePay: 0,
    holidayPaidLeavePay: 0,
    holidayBasePay: 0,
    holidayPremiumPay: 0,
    holidayTotalValue: 0,
    holidayPayrollAddition: 0,
    holidayPaystubAdjustment: 0,
    holidayPayrollExceptionCount: 0,
  };
}

function createMentorBreakdown(menteeId: number): CcTrainingMentorshipBreakdown {
  return {
    pairId: `pair-${menteeId}`,
    menteeLegacyStaffId: menteeId,
    menteeDisplayName: 'Mentee Test',
    storeCode: 'EP',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    actualComboRate: 0.25,
    minComboRateThreshold: 0.2,
    combosSoldCount: 5,
    notComboLiveOrders: 20,
    comboLiveOrders: 4,
    isUnlocked: true,
    fixedAllowanceVnd: 1_000_000,
    menteeBonusShareRate: 0.5,
    menteeDeltaHourlyWage: 200_000,
    menteeDeltaTipBonus: 400_000,
    menteeComboBonusTotal: 1_000_000,
    menteeDebtCollectionBonusTotal: 0,
    menteeSerumBonusTotal: 200_000,
    menteeTotalAdditionalIncome: 1_800_000,
    mentorFixedEarned: 1_000_000,
    mentorShareEarned: 900_000,
    mentorTotalBonus: 1_900_000,
  };
}

test('indexCcPaystubSources skips legacy Buddy/Mentor extraSupportRows when mentorBreakdownsByCc already computes them', () => {
  const validIds = [46092, 48026];
  const sources: CcPaystubRawSources = {
    contractRatesRows: [],
    periodPayrollRows: [],
    shiftsRows: [],
    workDaysRows: [],
    reportStaffRows: [],
    monthOffLeavesRows: [],
    staffOffDayBatchMap: new Map(),
    holidayBreakdownMap: new Map<number, HolidayPayBreakdown>([
      [46092, createEmptyHoliday()],
      [48026, createEmptyHoliday()],
    ]),
    holidayWorkedDateMap: new Map(),
    xoayReportResult: { data: [], total: 0, summary: { totalCheckins: 0, totalBonus: 0, totalPoints: 0 } },
    dailySalesResult: { data: [], total: 0, summary: {} as SafeAny, activeStaff: [] },
    ccTipRows: [],
    extraSupportRows: [
      { user_id: 46092, amount: 1_900_000, description: 'Thưởng Bonus Buddy CV Lông HânEmBé' },
      { user_id: 46092, amount: 1_000_000, description: '1000000\tThưởng Bonus trách nhiệm Buddy ' },
      { user_id: 46092, amount: 250_000, description: 'Hỗ trợ giữ xe / tăng ca đặc biệt' },
      { user_id: 48026, amount: 1_000_000, description: 'Thưởng Bonus trách nhiệm Buddy ' },
    ],
    mosAllowances: [],
    mentorBreakdownsByCc: new Map<number, CcTrainingMentorshipBreakdown[]>([[46092, [createMentorBreakdown(47510)]]]),
  };

  const indexed = indexCcPaystubSources(validIds, '2026-12-01', '2026-12-31', sources);

  // 46092 has mentorBreakdownsByCc -> both Buddy rows skipped, only 250,000đ manual support kept
  assert.equal(indexed.extraSupportMap.get(46092), 250_000);
  assert.deepEqual(
    indexed.extraSupportDetailsMap.get(46092)?.map((d) => d.description),
    ['Hỗ trợ giữ xe / tăng ca đặc biệt']
  );

  // 48026 has NO mentorBreakdownsByCc in this test -> legacy row is preserved
  assert.equal(indexed.extraSupportMap.get(48026), 1_000_000);
});
