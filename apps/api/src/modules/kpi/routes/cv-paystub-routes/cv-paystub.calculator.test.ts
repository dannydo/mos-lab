import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import type { FastifyInstance } from 'fastify';
import {
  DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG,
  type CvPlusRewardSnapshot,
  type HolidayPayBreakdown,
  type SafeAny,
} from '@mos-lab/shared';
import { CareerProgressionService } from '../../../career/career.service.js';
import { buildCvPaystubResponse } from './cv-paystub.calculator.js';
import type { CvPaystubRawSources } from './cv-paystub.helpers.js';
import { indexPaystubSources } from './cv-paystub.indexer.js';

function createEmptyHolidayBreakdown(): HolidayPayBreakdown {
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

function createMockRewardSnapshot(staffId: number): CvPlusRewardSnapshot {
  return {
    staffId,
    staffName: `Staff #${staffId}`,
    branchId: 16,
    branchName: 'Estella Place',
    month: '2026-12',
    totalOrders: 10,
    workingDays: 20,
    workingHours: 160,
    comboLiveOrders: 2,
    notComboLiveOrders: 8,
    comboSoldCount: 2,
    selfComboRate: 0.25,
    isTargetHit: true,
    isPenalized: false,
    baseWageCv: 4_000_000,
    baseWageCvPlus: 4_400_000,
    tipCv: 1_000_000,
    tipCvPlus: 1_200_000,
    comboBonusTotal: 300_000,
    debtCollectionBonusTotal: 0,
    debtCollectionCount: 0,
    debtCollectedAmount: 0,
    productBonusTotal: 50_000,
    serumsSoldCount: 1,
    totalCvIncome: 5_000_000,
    totalCvPlusIncome: 5_950_000,
    deltaGain: 950_000,
    deltaPercentage: 0.19,
    comboDetails: [],
    debtCollectionDetails: [],
  };
}

function createBaseSources(overrides?: Partial<CvPaystubRawSources>): CvPaystubRawSources {
  const holidayBreakdownMap = new Map<number, HolidayPayBreakdown>([
    [47510, createEmptyHolidayBreakdown()],
    [45515, createEmptyHolidayBreakdown()],
    [46272, createEmptyHolidayBreakdown()],
    [13783, createEmptyHolidayBreakdown()],
  ]);

  return {
    crmStaffs: [
      { legacyStaffId: 47510, joinedAt: new Date('2023-04-01T00:00:00Z'), seniorityOffset: 0 },
      { legacyStaffId: 45515, joinedAt: new Date('2023-06-01T00:00:00Z'), seniorityOffset: 0 },
      { legacyStaffId: 46272, joinedAt: new Date('2024-01-01T00:00:00Z'), seniorityOffset: 0 },
      { legacyStaffId: 13783, joinedAt: new Date('2024-11-01T00:00:00Z'), seniorityOffset: 0 },
    ],
    seniorityConfigRecord: null,
    contractRatesRows: [
      { user_id: 47510, working_hour_rate: 25500, social_security_rate: 0 },
      { user_id: 45515, working_hour_rate: 25500, social_security_rate: 0 },
      { user_id: 46272, working_hour_rate: 25500, social_security_rate: 0 },
      { user_id: 13783, working_hour_rate: 25500, social_security_rate: 0 },
    ],
    periodPayrollRows: [],
    reportStaffRows: [],
    cvXoayBonusRows: [],
    cvTipBonusRows: [],
    techPointsRows: [],
    monthOffLeavesRows: [],
    staffOffDayBatchMap: new Map(),
    holidayBreakdownMap,
    holidayWorkedDateMap: new Map(),
    extraSupportRows: [],
    mosAllowances: [],
    careerConfigRecord: null,
    cvPlusProgressions: [
      {
        staffId: 55,
        currentRole: 'CV_PLUS',
        targetRole: 'CV_PLUS_PLUS',
        status: 'PROMOTED',
        promotedAt: new Date('2026-12-01T00:00:00Z'),
        staff: { legacyStaffId: 46272 },
      },
      {
        staffId: 37,
        currentRole: 'CV_PLUS',
        targetRole: 'CV_PLUS_PLUS',
        status: 'PROMOTED',
        promotedAt: new Date('2026-12-01T00:00:00Z'),
        staff: { legacyStaffId: 13783 },
      },
    ],
    activeTrainingPairs: [],
    allTrainingPairs: structuredClone(DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs),
    transferredTrainingTipMap: new Map(),
    mentorBreakdownsByStaff: new Map(),
    ...overrides,
  };
}

const mockFastify = {
  log: { warn: () => {}, error: () => {} },
} as unknown as FastifyInstance;

const staffProfiles = [
  { userId: 47510, fullName: 'HânEmBé', avatar: null, store: 'EP', date_created: new Date('2023-04-01') },
  { userId: 45515, fullName: 'Tuyết Ngọc ☘️', avatar: null, store: 'EP', date_created: new Date('2023-06-01') },
  { userId: 46272, fullName: 'Thảo Ly', avatar: null, store: 'DT', date_created: new Date('2024-01-01') },
  { userId: 13783, fullName: 'Khanh Cao', avatar: null, store: 'DT', date_created: new Date('2024-11-01') },
];

test('Nov 2026 paystub treats HânEmBé (47510) & Tuyết Ngọc (45515) as regular CV and Thảo Ly & Khanh Cao as TRAINING', async () => {
  const calcMock = mock.method(
    CareerProgressionService,
    'calculateCvPlusRewardsForStaff',
    async (_f: SafeAny, staffId: number) => createMockRewardSnapshot(staffId)
  );

  try {
    const validIds = [47510, 45515, 46272, 13783];
    const sources = createBaseSources({
      activeTrainingPairs: DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs.filter((p) => p.startDate === '2026-11-01'),
    });

    const indexed = await indexPaystubSources(mockFastify, validIds, '2026-11-01', '2026-11-30', sources);
    const res = buildCvPaystubResponse(staffProfiles, '2026-11-30', indexed);

    const han = res.data.find((r) => r.staffId === 47510);
    const ngoc = res.data.find((r) => r.staffId === 45515);
    const ly = res.data.find((r) => r.staffId === 46272);
    const khanh = res.data.find((r) => r.staffId === 13783);

    assert.ok(han && ngoc && ly && khanh);

    assert.equal(han.isCvPlus, false);
    assert.equal(han.cvPlusBreakdown, null);
    assert.equal(han.cvlTrainingStatus, null);
    assert.equal(han.cvlTrainingMentorName, null);
    assert.equal(han.cvlTrainingPairId, null);

    assert.equal(ngoc.isCvPlus, false);
    assert.equal(ngoc.cvPlusBreakdown, null);
    assert.equal(ngoc.cvlTrainingStatus, null);
    assert.equal(ngoc.cvlTrainingMentorName, null);
    assert.equal(ngoc.cvlTrainingPairId, null);

    assert.equal(ly.isCvPlus, true);
    assert.ok(ly.cvPlusBreakdown);
    assert.equal(ly.cvlTrainingStatus, 'TRAINING');
    assert.equal(ly.cvlTrainingMentorName, 'Diễm Hương');

    assert.equal(khanh.isCvPlus, true);
    assert.ok(khanh.cvPlusBreakdown);
    assert.equal(khanh.cvlTrainingStatus, 'TRAINING');
    assert.equal(khanh.cvlTrainingMentorName, 'Thục Nghi');

    // Regression check: even if cvPlusProgressions mistakenly contains HânEmBé / Tuyết Ngọc, Nov 2026 still keeps them as regular CV
    const sourcesWithErroneousProgression = createBaseSources({
      activeTrainingPairs: DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs.filter((p) => p.startDate === '2026-11-01'),
      cvPlusProgressions: [
        ...sources.cvPlusProgressions,
        {
          staffId: 35,
          currentRole: 'CV_PLUS',
          targetRole: 'CV_PLUS_PLUS',
          status: 'PROMOTED',
          promotedAt: new Date('2026-12-01T00:00:00Z'),
          staff: { legacyStaffId: 47510 },
        },
        {
          staffId: 62,
          currentRole: 'CV_PLUS',
          targetRole: 'CV_PLUS_PLUS',
          status: 'PROMOTED',
          promotedAt: new Date('2026-12-01T00:00:00Z'),
          staff: { legacyStaffId: 45515 },
        },
      ],
    });
    const indexedReg = await indexPaystubSources(
      mockFastify,
      validIds,
      '2026-11-01',
      '2026-11-30',
      sourcesWithErroneousProgression
    );
    const resReg = buildCvPaystubResponse(staffProfiles, '2026-11-30', indexedReg);
    assert.equal(resReg.data.find((r) => r.staffId === 47510)?.isCvPlus, false);
    assert.equal(resReg.data.find((r) => r.staffId === 47510)?.cvlTrainingStatus, null);
    assert.equal(resReg.data.find((r) => r.staffId === 45515)?.isCvPlus, false);
    assert.equal(resReg.data.find((r) => r.staffId === 45515)?.cvlTrainingStatus, null);
  } finally {
    calcMock.mock.restore();
  }
});

test('Dec 2026 paystub shows HânEmBé & Tuyết Ngọc as TRAINING and Thảo Ly & Khanh Cao as OFFICIAL', async () => {
  const calcMock = mock.method(
    CareerProgressionService,
    'calculateCvPlusRewardsForStaff',
    async (_f: SafeAny, staffId: number) => createMockRewardSnapshot(staffId)
  );

  try {
    const validIds = [47510, 45515, 46272, 13783];
    const sources = createBaseSources({
      activeTrainingPairs: DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs.filter((p) => p.startDate === '2026-12-01'),
    });

    const indexed = await indexPaystubSources(mockFastify, validIds, '2026-12-01', '2026-12-31', sources);
    const res = buildCvPaystubResponse(staffProfiles, '2026-12-31', indexed);

    const han = res.data.find((r) => r.staffId === 47510);
    const ngoc = res.data.find((r) => r.staffId === 45515);
    const ly = res.data.find((r) => r.staffId === 46272);
    const khanh = res.data.find((r) => r.staffId === 13783);

    assert.ok(han && ngoc && ly && khanh);

    assert.equal(han.isCvPlus, true);
    assert.ok(han.cvPlusBreakdown);
    assert.equal(han.cvlTrainingStatus, 'TRAINING');
    assert.equal(han.cvlTrainingMentorName, 'Quang Khải CC');

    assert.equal(ngoc.isCvPlus, true);
    assert.ok(ngoc.cvPlusBreakdown);
    assert.equal(ngoc.cvlTrainingStatus, 'TRAINING');
    assert.equal(ngoc.cvlTrainingMentorName, 'Yến Vy');

    assert.equal(ly.isCvPlus, true);
    assert.ok(ly.cvPlusBreakdown);
    assert.equal(ly.cvlTrainingStatus, 'OFFICIAL');
    assert.equal(ly.cvlTrainingMentorName, null);

    assert.equal(khanh.isCvPlus, true);
    assert.ok(khanh.cvPlusBreakdown);
    assert.equal(khanh.cvlTrainingStatus, 'OFFICIAL');
    assert.equal(khanh.cvlTrainingMentorName, null);
  } finally {
    calcMock.mock.restore();
  }
});
