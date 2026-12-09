import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import type { FastifyInstance } from 'fastify';
import {
  DEFAULT_CAREER_PROGRESSION_CONFIG,
  DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG,
  type CvPlusRewardSnapshot,
  type SafeAny,
} from '@mos-lab/shared';
import { CareerProgressionService } from '../../career/career.service.js';
import { CcMentorPayoutService } from './cc-mentor-payout.service.js';
import { CvlTrainingMentorshipService } from './cvl-training-mentorship.service.js';

test('CcMentorPayoutService credits 50% of HânEmBé (47510) +2K/h deltaHourlyWage to Mentor Quang Khải CC (46092)', async () => {
  const hanPair = DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs.find((p) => p.id === 'ep-2026-12-hanembe');
  assert.ok(hanPair);

  const mockSnapshot: CvPlusRewardSnapshot = {
    staffId: 47510,
    staffName: 'HânEmBé',
    branchId: 16,
    branchName: 'Estella Place',
    month: '2026-12',
    totalOrders: 20,
    workingDays: 10,
    workingHours: 100,
    comboLiveOrders: 5,
    notComboLiveOrders: 10,
    comboSoldCount: 2,
    selfComboRate: 0.2,
    isTargetHit: true,
    isPenalized: false,
    baseWageCv: 2_750_000,
    baseWageCvPlus: 2_950_000,
    tipCv: 700_000,
    tipCvPlus: 900_000,
    comboBonusTotal: 400_000,
    debtCollectionBonusTotal: 0,
    debtCollectionCount: 0,
    debtCollectedAmount: 0,
    productBonusTotal: 100_000,
    serumsSoldCount: 1,
    totalCvIncome: 3_450_000,
    totalCvPlusIncome: 4_350_000,
    deltaGain: 900_000,
    deltaPercentage: 0.261,
    comboDetails: [],
    debtCollectionDetails: [],
  };

  const getConfigMock = mock.method(
    CareerProgressionService,
    'getConfig',
    async () => DEFAULT_CAREER_PROGRESSION_CONFIG
  );
  const calcRewardsMock = mock.method(
    CareerProgressionService,
    'calculateCvPlusRewardsForStaff',
    async () => mockSnapshot
  );
  const transferredTipMock = mock.method(
    CvlTrainingMentorshipService,
    'queryTransferredCcTipsByMentee',
    async () => new Map<number, number>([[47510, 50_000]])
  );

  const mockFastify = {
    log: { warn: () => {}, error: () => {} },
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('FROM `staff_payroll`')) {
            return [{ working_hour_rate: 27500 }];
          }
          if (sql.includes('FROM `report_staff`')) {
            return Array.from({ length: 10 }, (_, idx) => ({
              dateStr: `2026-12-${String(idx + 1).padStart(2, '0')}`,
              working_minute: 600,
            }));
          }
          if (sql.includes('FROM `staff_tip`')) {
            return [{ total_cv_tip: 850_000, base_tech_tip: 700_000 }];
          }
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  try {
    const byMentor = await CcMentorPayoutService.calculateMentorBreakdownsByCc(
      mockFastify,
      [hanPair],
      '2026-12-01',
      '2026-12-31'
    );
    const khaiBreakdowns = byMentor.get(46092);
    assert.ok(khaiBreakdowns && khaiBreakdowns.length === 1);
    const bd = khaiBreakdowns[0]!;
    assert.equal(bd.isUnlocked, true);
    assert.equal(bd.menteeDeltaHourlyWage, 200_000);
    assert.equal(bd.menteeDeltaTipBonus, 200_000);
    assert.equal(bd.menteeComboBonusTotal, 400_000);
    assert.equal(bd.menteeSerumBonusTotal, 100_000);
    assert.equal(bd.menteeTotalAdditionalIncome, 900_000);
    assert.equal(bd.mentorFixedEarned, 1_000_000);
    assert.equal(bd.mentorShareEarned, 450_000);
    assert.equal(bd.mentorTotalBonus, 1_450_000);
  } finally {
    getConfigMock.mock.restore();
    calcRewardsMock.mock.restore();
    transferredTipMock.mock.restore();
  }
});
