import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CAREER_PROGRESSION_CONFIG,
  matchesCareerBranchFilter,
  resolveCareerBranchFilterStoreId,
} from '@mos-lab/shared';
import { CareerProgressionService, computeHourlyProductivity } from './career.service.js';
import { calculateProgressionEarningsSimulation } from './career-service/career-progression-earnings.js';
import { qaShopService } from '../qa-shop/qa-shop.service.js';

test('CareerProgressionService: fallback to DEFAULT_CAREER_PROGRESSION_CONFIG when DB is empty', async () => {
  const mockFastify: any = {
    log: { warn: () => {}, error: () => {} },
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => null,
        },
      },
    },
  };

  const config = await CareerProgressionService.getConfig(mockFastify);
  assert.equal(config.version, DEFAULT_CAREER_PROGRESSION_CONFIG.version);
  assert.equal(config.cvToCc.minOrders, DEFAULT_CAREER_PROGRESSION_CONFIG.cvToCc.minOrders);
  assert.equal(config.cvToCc.minSelfComboRate, DEFAULT_CAREER_PROGRESSION_CONFIG.cvToCc.minSelfComboRate);
  assert.equal(config.rewardRates.bananaPerFALShort, 15);
});

test('CareerProgressionService: updateConfig merges partial values and updates cache immediately', async () => {
  let storedRecord: any = null;

  const mockFastify: any = {
    log: { warn: () => {}, error: () => {} },
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => storedRecord,
          upsert: async ({ create, update }: any) => {
            storedRecord = { key: 'CAREER_PROGRESSION_RULES', value: create?.value || update?.value };
            return storedRecord;
          },
        },
      },
    },
  };

  // Update minOrders to 250 and minSelfComboRate to 0.18
  const updated = await CareerProgressionService.updateConfig(
    mockFastify,
    {
      cvToCc: {
        ...DEFAULT_CAREER_PROGRESSION_CONFIG.cvToCc,
        minOrders: 250,
        minSelfComboRate: 0.18,
      },
    },
    'Danny Do'
  );

  assert.equal(updated.cvToCc.minOrders, 250);
  assert.equal(updated.cvToCc.minSelfComboRate, 0.18);
  assert.equal(updated.updatedBy, 'Danny Do');

  // Verify next getConfig returns cached updated config
  const cached = await CareerProgressionService.getConfig(mockFastify);
  assert.equal(cached.cvToCc.minOrders, 250);
  assert.equal(cached.cvToCc.minSelfComboRate, 0.18);
});

test('computeHourlyProductivity calculates SPH and Revenue/Hour accurately from completed lash services and shift hours', () => {
  const result = computeHourlyProductivity({
    fullSetCount: 87,
    comboRetainCount: 29,
    singleRetainCount: 7,
    serviceRevenue: 47_916_599,
    shiftHours: 207.0,
    payrollHours: 235.4,
  });

  assert.equal(result.totalCompletedServices, 123);
  assert.equal(result.fullSetCount, 87);
  assert.equal(result.comboRetainCount, 29);
  assert.equal(result.singleRetainCount, 7);
  assert.equal(result.actualWorkingHours, 207);
  assert.equal(result.servicesPerHour, 0.59);
  assert.equal(result.serviceRevenue, 47_916_599);
  assert.equal(result.revenuePerHour, Math.round(47_916_599 / 207));
  assert.equal(result.workingHoursSource, 'SHIFT');
});

test('computeHourlyProductivity falls back to payroll hours when shift hours are missing and handles zero hours safely', () => {
  const payrollFallback = computeHourlyProductivity({
    fullSetCount: 40,
    comboRetainCount: 20,
    singleRetainCount: 5,
    serviceRevenue: 20_000_000,
    shiftHours: 0,
    payrollHours: 160,
  });
  assert.equal(payrollFallback.totalCompletedServices, 65);
  assert.equal(payrollFallback.actualWorkingHours, 160);
  assert.equal(payrollFallback.servicesPerHour, 0.41);
  assert.equal(payrollFallback.revenuePerHour, 125_000);
  assert.equal(payrollFallback.workingHoursSource, 'PAYROLL');

  const zeroHours = computeHourlyProductivity({
    fullSetCount: 10,
    comboRetainCount: 5,
    singleRetainCount: 2,
    serviceRevenue: 5_000_000,
    shiftHours: 0,
    payrollHours: 0,
  });
  assert.equal(zeroHours.totalCompletedServices, 17);
  assert.equal(zeroHours.actualWorkingHours, 0);
  assert.equal(zeroHours.servicesPerHour, 0);
  assert.equal(zeroHours.revenuePerHour, 0);
  assert.equal(zeroHours.workingHoursSource, 'NONE');
});

test('Career branch filter helpers resolve DE_THAM (6) and ESTELLA (16) accurately', () => {
  assert.equal(resolveCareerBranchFilterStoreId('ALL'), null);
  assert.equal(resolveCareerBranchFilterStoreId('DE_THAM'), 6);
  assert.equal(resolveCareerBranchFilterStoreId('DT'), 6);
  assert.equal(resolveCareerBranchFilterStoreId('ESTELLA'), 16);
  assert.equal(resolveCareerBranchFilterStoreId('EP'), 16);

  const dtStaff = { storeId: 6, branchCode: 'DT', branchName: 'Đề Thám' };
  const epStaff = { storeId: 16, branchCode: 'EP', branchName: 'Estella Place' };

  assert.equal(matchesCareerBranchFilter(dtStaff, 'ALL'), true);
  assert.equal(matchesCareerBranchFilter(dtStaff, 'DE_THAM'), true);
  assert.equal(matchesCareerBranchFilter(dtStaff, 'ESTELLA'), false);
  assert.equal(matchesCareerBranchFilter(epStaff, 'ESTELLA'), true);
  assert.equal(matchesCareerBranchFilter(epStaff, 'DE_THAM'), false);
});

function buildMockCareerFastify(options: {
  periodHiRows: Array<{ user_id?: number; happy_count: number; total_evaluations: number }>;
  allTimeHiRows: Array<{ user_id?: number; happy_count: number; total_evaluations: number }>;
}) {
  const customConfig = {
    ...DEFAULT_CAREER_PROGRESSION_CONFIG,
    cvToCc: { ...DEFAULT_CAREER_PROGRESSION_CONFIG.cvToCc, minQaAudits: 0, minHappinessIndex: 0.7 },
    cvToCvPlus: { ...DEFAULT_CAREER_PROGRESSION_CONFIG.cvToCvPlus, minQaAudits: 0, minHappinessIndex: 0.7 },
  };
  const staffRows = [
    {
      id: 62,
      legacyStaffId: 45515,
      username: 'huatuyetngoc99@gmail.com',
      displayName: 'Tuyết Ngọc',
      role: 'lt',
      avatarUrl: null,
      isActive: true,
      careerProgression: null,
    },
    {
      id: 63,
      legacyStaffId: 45516,
      username: 'newstaff@gmail.com',
      displayName: 'Nhân Viên Mới',
      role: 'lt',
      avatarUrl: null,
      isActive: true,
      careerProgression: null,
    },
  ];

  return {
    log: { warn: () => {}, error: () => {} },
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => ({ key: 'CAREER_PROGRESSION_RULES', value: JSON.stringify(customConfig) }),
        },
        crmStaff: {
          findUnique: async ({ where }: any) => staffRows.find((s) => s.id === where.id) || null,
          findMany: async () => staffRows,
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('FROM report_staff_relationship')) {
            return sql.includes('date >= DATE(') ? options.periodHiRows : options.allTimeHiRows;
          }
          if (sql.includes('COUNT(CASE WHEN o.booking_date_start')) {
            return [
              {
                total_orders: 350,
                period_orders: 100,
                total_orders_90d: 350,
                total_orders_period: 100,
                fix_count_period: 0,
                assigned_staff_id: 45515,
              },
            ];
          }
          if (sql.includes('FROM staff_tip st')) {
            return [
              {
                user_id: 45515,
                period_tip: 2_000_000,
                total_tip: 2_000_000,
                valid_tip_orders_period: 60,
                valid_tip_orders: 60,
              },
            ];
          }
          if (sql.includes('FROM staff_give_away g')) {
            return [{ user_id: 45515, checkin_banana_count: 25, banana_count: 25 }];
          }
          if (sql.includes('client_store_id')) {
            return [
              {
                assigned_staff_id: 45515,
                client_store_id: 16,
                store_order_count: 100,
                total_orders: 500,
                valid_tip_orders: 200,
                total_tip: 8_000_000,
              },
            ];
          }
          return [];
        },
      },
    },
  } as any;
}

test('getStaffProgression evaluates HI 0.696 as NOT passed, 0.7 as passed, and missing HI as null', async () => {
  const origGetStaffAudits = qaShopService.getStaffAudits.bind(qaShopService);
  const recentAuditDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
  qaShopService.getStaffAudits = (id: number) =>
    id === 62
      ? (Array.from({ length: 4 }, (_, i) => ({
          id: `mock-qa-${i}`,
          auditDate: recentAuditDate,
          createdAt: recentAuditDate,
          auditEvaluationResult: 'PASSED',
        })) as any)
      : [];
  try {
    const sub70Fastify = buildMockCareerFastify({
      periodHiRows: [{ happy_count: 696, total_evaluations: 1000 }],
      allTimeHiRows: [],
    });
    const sub70 = await CareerProgressionService.getStaffProgression(sub70Fastify, 62, true);
    assert.equal(sub70.metrics.happinessIndex, 0.696);
    assert.equal(sub70.qualifiedQuests.foundationCompleted, false);

    const exact70Fastify = buildMockCareerFastify({
      periodHiRows: [{ happy_count: 700, total_evaluations: 1000 }],
      allTimeHiRows: [],
    });
    const exact70 = await CareerProgressionService.getStaffProgression(exact70Fastify, 62, true);
    assert.equal(exact70.metrics.happinessIndex, 0.7);
    assert.equal(exact70.qualifiedQuests.foundationCompleted, true);

    const noHiFastify = buildMockCareerFastify({
      periodHiRows: [],
      allTimeHiRows: [],
    });
    const noHi = await CareerProgressionService.getStaffProgression(noHiFastify, 62, true);
    assert.equal(noHi.metrics.happinessIndex, null);
    assert.equal(noHi.qualifiedQuests.foundationCompleted, false);
  } finally {
    qaShopService.getStaffAudits = origGetStaffAudits;
    CareerProgressionService.invalidateCache();
  }
});

test('listStaff falls back to all-time HI when period has no evaluations and returns null when all-time is empty', async () => {
  try {
    const fastify = buildMockCareerFastify({
      periodHiRows: [{ user_id: 45515, happy_count: 696, total_evaluations: 1000 }],
      allTimeHiRows: [{ user_id: 45516, happy_count: 82, total_evaluations: 100 }],
    });
    const listWithFallback = await CareerProgressionService.listStaff(fastify);
    const ngoc = listWithFallback.find((s) => s.id === 62);
    const newStaff = listWithFallback.find((s) => s.id === 63);
    assert.equal(ngoc?.happinessIndex, 0.696);
    assert.equal(newStaff?.happinessIndex, 0.82);

    const emptyAllTimeFastify = buildMockCareerFastify({
      periodHiRows: [],
      allTimeHiRows: [],
    });
    const listNoHi = await CareerProgressionService.listStaff(emptyAllTimeFastify);
    assert.equal(listNoHi.find((s) => s.id === 62)?.happinessIndex, null);
    assert.equal(listNoHi.find((s) => s.id === 63)?.happinessIndex, null);
  } finally {
    CareerProgressionService.invalidateCache();
  }
});

test('calculateProgressionEarningsSimulation applies HânEmBé (47510) CVL 29.5K and CVLL 31.5K overrides', () => {
  const baseMetrics = {
    ordersCount: 330,
    periodOrders: 110,
    totalTip: 6_000_000,
    periodTip: 2_000_000,
    shopAvgTip: 50_000,
    ccBonusCash: 0,
    lastMonthWorkingHours: 200,
    avg90dWorkingHours: 200,
    payrollHourlyRate: 27_500,
    payrollWorkingHours: 200,
    payrollNetIncome: 8_000_000,
    payrollSocialSecurity: 0,
    payrollGrossIncome: 8_000_000,
    payrollBonusAmount: 1_500_000,
    payrollWageAmount: 5_500_000,
    payrollTipAmount: 2_000_000,
    payrollAllowanceAmount: 200_000,
    payrollDate: '2026-11-30',
    payrollMonthLabel: '11/2026',
  } as any;

  const cvToCvl = calculateProgressionEarningsSimulation({
    legacyStaffId: 47510,
    config: DEFAULT_CAREER_PROGRESSION_CONFIG,
    activeReq: DEFAULT_CAREER_PROGRESSION_CONFIG.cvToCvPlus,
    currentRole: 'CV',
    isCvPlusPlusTarget: false,
    minSelfComboRate: 0.2,
    metrics: baseMetrics,
  });
  assert.equal(cvToCvl.details?.hourlyWageCurrent, 27_500);
  assert.equal(cvToCvl.details?.hourlyWageNext, 29_500);
  assert.equal(cvToCvl.details?.wageGain, 400_000);

  const cvlToCvll = calculateProgressionEarningsSimulation({
    legacyStaffId: 47510,
    config: DEFAULT_CAREER_PROGRESSION_CONFIG,
    activeReq: DEFAULT_CAREER_PROGRESSION_CONFIG.cvPlusToCvPlusPlus,
    currentRole: 'CV_PLUS',
    isCvPlusPlusTarget: true,
    minSelfComboRate: 0.21,
    metrics: baseMetrics,
  });
  assert.equal(cvlToCvll.details?.hourlyWageCurrent, 29_500);
  assert.equal(cvlToCvll.details?.hourlyWageNext, 31_500);
  assert.equal(cvlToCvll.details?.wageGain, 400_000);
});
