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

test('income follows dated CV demotions and later promotions without rewriting past periods', async (t) => {
  t.mock.method(CareerProgressionService, 'calculateCvPlusRewardsForStaff', async (_f: SafeAny, staffId: number) =>
    createMockRewardSnapshot(staffId)
  );
  const sources = createBaseSources();
  const ids = [46272, 13783];
  const demoted = new Date('2026-12-15T01:00:00Z');
  const promoted = new Date('2026-12-31T17:00:00Z'); // Jan 1 in Vietnam
  // Ly was reassigned through career management. Khanh changed via the staff profile.
  Object.assign(sources.cvPlusProgressions[0], { currentRole: 'CV', promotedAt: demoted, status: 'IN_PROGRESS' });
  const khanh = sources.crmStaffs.find((row) => row.legacyStaffId === 13783)!;
  khanh.staffAuditsReceived = [{ oldValue: 'cv_plus', newValue: 'cv', createdAt: demoted }];
  const read = async (start: string, end: string) => {
    const index = await indexPaystubSources(mockFastify, ids, start, end, sources);
    return buildCvPaystubResponse(staffProfiles.slice(2), end, index).data;
  };
  const checkRegular = async () => {
    const rows = await read('2026-12-01', '2026-12-31');
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.equal(row.isCvPlus, false);
      assert.equal(row.cvPlusBreakdown, null);
      assert.equal(row.cvlTrainingStatus, null);
    }
  };
  await checkRegular();
  const trainee = sources.cvPlusProgressions[0];
  const duringTraining = new Date('2026-11-20T01:00:00Z');
  trainee.promotedAt = duringTraining;
  const november = await read('2026-11-01', '2026-11-30');
  assert.equal(november.find((row) => row.staffId === 46272)?.isCvPlus, false);
  assert.equal(november.find((row) => row.staffId === 13783)?.cvlTrainingStatus, 'TRAINING');
  for (const staff of sources.crmStaffs.filter((row) => ids.includes(Number(row.legacyStaffId)))) {
    staff.staffAuditsReceived = [
      { oldValue: 'cv', newValue: 'cv_plus', createdAt: promoted },
      { oldValue: 'cv_plus', newValue: 'cv', createdAt: demoted },
      { oldValue: 'cv', newValue: 'cv_plus', createdAt: new Date('2026-12-01T00:00:00Z') },
    ];
  }
  for (const progression of sources.cvPlusProgressions) {
    Object.assign(progression, { currentRole: 'CV_PLUS', promotedAt: promoted });
  }
  await checkRegular();
  for (const [start, end, status] of [
    ['2026-11-01', '2026-11-30', 'TRAINING'],
    ['2026-12-01', '2026-12-14', null],
    ['2027-01-01', '2027-01-31', 'OFFICIAL'],
  ] as const) {
    const rows = await read(start, end);
    assert.deepEqual(
      rows.map((row) => row.cvlTrainingStatus),
      [status, status]
    );
  }
});

test('return to CV removes only the CVL tip delta from gross and net for the entire month', async () => {
  const sources = createBaseSources({
    cvTipBonusRows: [
      { staff_id: 46272, total_cv_tip: 5_285_300, base_tech_tip: 5_165_300 },
      { staff_id: 13783, total_cv_tip: 3_604_860, base_tech_tip: 3_604_860 },
    ],
  });
  for (const p of sources.cvPlusProgressions) {
    Object.assign(p, { currentRole: 'CV', status: 'IN_PROGRESS', promotedAt: new Date('2026-12-02T13:00:00Z') });
  }
  const read = async (end: string) => {
    const indexed = await indexPaystubSources(mockFastify, [46272, 13783], end.slice(0, 8) + '01', end, sources);
    return buildCvPaystubResponse(staffProfiles.slice(2), end, indexed);
  };
  const month = await read('2026-12-31');
  assert.equal(month.data.find((row) => row.staffId === 46272)?.cvTipBonus, 5_165_300);
  assert.equal(month.data.find((row) => row.staffId === 13783)?.cvTipBonus, 3_604_860);
  assert.equal(month.summary.totalCvTipBonus, 8_770_160);
  const trainingPairs = sources.allTrainingPairs;
  sources.cvPlusProgressions = [];
  sources.allTrainingPairs = [];
  const original = await read('2026-12-31');
  assert.equal(original.summary.grandTotalIncome - month.summary.grandTotalIncome, 120_000);
  assert.ok(original.summary.grandTotalNetIncome != null && month.summary.grandTotalNetIncome != null);
  assert.equal(original.summary.grandTotalNetIncome - month.summary.grandTotalNetIncome, 120_000);
  sources.allTrainingPairs = trainingPairs;
  sources.crmStaffs.find((row) => row.legacyStaffId === 46272)!.staffAuditsReceived = [
    { oldValue: 'cv_plus', newValue: 'cv', createdAt: new Date('2026-12-02T13:00:00Z') },
  ];
  sources.transferredTrainingTipMap.set(46272, 20_000);
  const firstDay = await read('2026-12-01');
  assert.equal(firstDay.data.find((row) => row.staffId === 46272)?.cvTipBonus, 5_165_300);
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

test('HânEmBé (47510) receives +2K/h (27.5K -> 29.5K) on regularHours when unlocked, keeps 27.5K when locked & on off/leave pay, and other 27.5K staff get +0K/h', async () => {
  const unlockMap = new Map<number, boolean>([
    [47510, true],
    [45515, true],
  ]);

  const calcMock = mock.method(
    CareerProgressionService,
    'calculateCvPlusRewardsForStaff',
    async (_f: SafeAny, staffId: number) => ({
      ...createMockRewardSnapshot(staffId),
      isTargetHit: unlockMap.get(staffId) ?? true,
      isPenalized: !(unlockMap.get(staffId) ?? true),
    })
  );

  try {
    const validIds = [47510, 45515];
    const decPairs = DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs.filter((p) => p.startDate === '2026-12-01');
    const reportRows = [
      // 10 days x 10h = 100 regular hours; 2026-12-07..13 is a full 7-day Mon..Sun week so weekday 1 (2026-12-07) is off-day work (10h)
      ...[1, 2, 3, 7, 8, 9, 10, 11, 12, 13].map((d) => ({
        staff_id: 47510,
        dateStr: `2026-12-${String(d).padStart(2, '0')}`,
        working_minute: 600,
      })),
      { staff_id: 45515, dateStr: '2026-12-01', working_minute: 600 },
    ];
    // Simulate legacy DB config WITHOUT hourlyWageOverrides yet
    const legacyDbConfig = {
      value: JSON.stringify({
        cvToCvPlus: { hourlyWage: 27500, minSelfComboRate: 0.2 },
      }),
    };

    const makeSources = () =>
      createBaseSources({
        contractRatesRows: [
          { user_id: 47510, working_hour_rate: 27500, social_security_rate: 0 },
          { user_id: 45515, working_hour_rate: 27500, social_security_rate: 0 },
        ],
        reportStaffRows: reportRows,
        staffOffDayBatchMap: new Map([[47510, { weeklyOffDays: [1] } as SafeAny]]),
        monthOffLeavesRows: [{ staff_id: 47510, dateStr: '2026-12-20', working_day_count: 1, shift_hours: 9 }],
        careerConfigRecord: legacyDbConfig,
        activeTrainingPairs: decPairs,
      });

    // 1. Unlocked (>= 20% Combo Sold)
    const indexedUnlocked = await indexPaystubSources(mockFastify, validIds, '2026-12-01', '2026-12-31', makeSources());
    const resUnlocked = buildCvPaystubResponse(staffProfiles.slice(0, 2), '2026-12-31', indexedUnlocked);

    const hanUnlocked = resUnlocked.data.find((r) => r.staffId === 47510);
    const ngocUnlocked = resUnlocked.data.find((r) => r.staffId === 45515);
    assert.ok(hanUnlocked && ngocUnlocked);

    assert.equal(hanUnlocked.regularHours, 100);
    assert.equal(hanUnlocked.hourlyRate, 29_500);
    assert.equal(hanUnlocked.regularHourlyWage, 2_750_000);
    assert.equal(hanUnlocked.hourlyWage, 2_950_000);
    assert.equal(hanUnlocked.cvPlusBreakdown?.baseHourlyRate, 27_500);
    assert.equal(hanUnlocked.cvPlusBreakdown?.targetHourlyRate, 29_500);
    assert.equal(hanUnlocked.cvPlusBreakdown?.deltaHourlyWage, 200_000);
    // Off-day work (10h) and month-off leave (1 day * 9h) remain at contract 27.5K/h
    assert.equal(hanUnlocked.offDaysWorkWage, 275_000);
    assert.equal(hanUnlocked.offMonthWage, 247_500);

    // Non-override 27.5K staff keeps 27.5K ceiling -> +0 delta
    assert.equal(ngocUnlocked.hourlyRate, 27_500);
    assert.equal(ngocUnlocked.cvPlusBreakdown?.deltaHourlyWage, 0);

    // 2. Locked (< 20% Combo Sold) -> HânEmBé keeps contract 27.5K/h (never drops to 25.5K/h)
    unlockMap.set(47510, false);
    const indexedLocked = await indexPaystubSources(mockFastify, validIds, '2026-12-01', '2026-12-31', makeSources());
    const resLocked = buildCvPaystubResponse(staffProfiles.slice(0, 2), '2026-12-31', indexedLocked);
    const hanLocked = resLocked.data.find((r) => r.staffId === 47510);
    assert.ok(hanLocked);
    assert.equal(hanLocked.hourlyRate, 27_500);
    assert.equal(hanLocked.hourlyWage, 2_750_000);
    assert.equal(hanLocked.cvPlusBreakdown?.deltaHourlyWage, 0);
    assert.equal(hanLocked.cvPlusBreakdown?.baseHourlyRate, 27_500);
    assert.equal(hanLocked.cvPlusBreakdown?.targetHourlyRate, 29_500);
  } finally {
    calcMock.mock.restore();
  }
});

test('Dec 2026 recognizes graduated Nov CVLs without synced progression and prevents double-counting legacy CVL extra rows', async () => {
  const calcMock = mock.method(
    CareerProgressionService,
    'calculateCvPlusRewardsForStaff',
    async (_f: SafeAny, staffId: number) => createMockRewardSnapshot(staffId)
  );

  try {
    const validIds = [46272, 13783];
    const sources = createBaseSources({
      // Only Nov GRADUATED pairs exist in allTrainingPairs; cvPlusProgressions is empty (unsynced DB)
      allTrainingPairs: DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs.filter((p) => p.startDate === '2026-11-01'),
      activeTrainingPairs: [],
      cvPlusProgressions: [],
      extraSupportRows: [
        { user_id: 13783, amount: 620_600, description: 'Thưởng Bonus +2K/Giờ CV Lông' },
        { user_id: 13783, amount: 1_070_272, description: 'Thưởng Bonus 20% Tip CV Lông' },
        { user_id: 13783, amount: 1_850_000, description: 'Thưởng Bonus DT Bán Combo CV Lông' },
        { user_id: 13783, amount: 100_000, description: 'Thưởng Bonus Bán Serum CV Lông' },
        { user_id: 13783, amount: 200_000, description: 'Thưởng DT Thu Nợ CV Lông' },
        { user_id: 13783, amount: 150_000, description: 'Nhập bonus 1 bộ lỗi' },
      ],
    });

    const indexed = await indexPaystubSources(mockFastify, validIds, '2026-12-01', '2026-12-31', sources);
    const res = buildCvPaystubResponse(staffProfiles.slice(2, 4), '2026-12-31', indexed);

    const ly = res.data.find((r) => r.staffId === 46272);
    const khanh = res.data.find((r) => r.staffId === 13783);
    assert.ok(ly && khanh);

    assert.equal(ly.isCvPlus, true);
    assert.equal(ly.cvlTrainingStatus, 'OFFICIAL');
    assert.equal(khanh.isCvPlus, true);
    assert.equal(khanh.cvlTrainingStatus, 'OFFICIAL');

    // Only the non-CVL manual bonus (150,000đ) remains in otherAllowances; all 5 CVL extra rows were skipped
    assert.equal(khanh.otherAllowances, 150_000);
    assert.deepEqual(
      khanh.otherAllowancesDetails?.map((d) => d.description),
      ['Nhập bonus 1 bộ lỗi']
    );
  } finally {
    calcMock.mock.restore();
  }
});
