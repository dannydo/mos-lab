import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCcMentorTrainingBonus,
  calculateComboBonus,
  calculateComboDebtBonus,
  calculateDualComboTierBonus,
  formatComboTierBracketLabel,
  type CvlTrainingMentorshipPair,
} from '@mos-lab/shared';
import {
  calculateCvlSerumLineBonus,
  computeCashCollectedComboAmount,
  isLegacyPhantomDebtPayment,
} from './career-service/career-cvl-debt-rewards.helper.js';
import { computeCvlConsultShareFactor } from './career-service/career-helpers.js';
import { calculateCvPlusRewardsForStaff } from './career-service/career-cvl-rewards.service.js';
import { CvlTrainingMentorshipService } from '../kpi/services/cvl-training-mentorship.service.js';

test('CVL calculateComboBonus simplified formula (min 500K, 500K-<2M = 50K, +50K per next 1M) & multi-combo aggregation', () => {
  // 0. Below 500K minimum collected limit -> 0đ
  assert.equal(calculateComboBonus(0), 0);
  assert.equal(calculateComboBonus(31_000), 0);
  assert.equal(calculateComboBonus(499_999), 0);
  assert.equal(calculateComboBonus(500_000), 50_000);

  // 1. 500K - <2M -> 50,000đ
  assert.equal(calculateComboBonus(1_200_000), 50_000);
  assert.equal(calculateComboBonus(1_990_000), 50_000);

  // 2. 2M - <3M -> 100,000đ
  assert.equal(calculateComboBonus(2_000_000), 100_000);
  assert.equal(calculateComboBonus(2_635_200), 100_000);
  assert.equal(calculateComboBonus(2_990_000), 100_000);

  // 3. 3M - <4M -> 150,000đ
  assert.equal(calculateComboBonus(3_000_000), 150_000);
  assert.equal(calculateComboBonus(3_801_600), 150_000);
  assert.equal(calculateComboBonus(3_990_000), 150_000);

  // 4. Every next 1M -> +50k
  assert.equal(calculateComboBonus(4_276_800), 200_000); // 4M - <5M -> 200k
  assert.equal(calculateComboBonus(5_100_000), 250_000); // 5M - <6M -> 250k
  assert.equal(calculateComboBonus(6_000_000), 300_000); // 6M - <7M -> 300k
  assert.equal(calculateComboBonus(7_484_400), 350_000); // 7M - <8M -> 350k
  assert.equal(calculateComboBonus(8_051_600), 400_000); // 8M - <9M -> 400k
  assert.equal(calculateComboBonus(10_886_400), 500_000); // 10M - <11M -> 500k
  assert.equal(calculateComboBonus(11_988_000), 550_000); // Thuỳ Dương: 11M - <12M -> 550k

  // 5. Real dual-combo same-order cases (Thảo Ly 11/2026)
  // Linh: 4.579.200 + 4.212.000 = 8.791.200đ -> 400.000đ (8M-<9M)
  assert.equal(calculateDualComboTierBonus(4_579_200, 4_212_000).totalBonus, 400_000);
  assert.equal(formatComboTierBracketLabel(8_791_200), '8M-<9M');

  // Đoan: 2.304.400 + 1.684.800 = 3.989.200đ -> 150.000đ (3M-<4M)
  assert.equal(calculateDualComboTierBonus(2_304_400, 1_684_800).totalBonus, 150_000);
  assert.equal(formatComboTierBracketLabel(3_989_200), '3M-<4M');
  assert.equal(formatComboTierBracketLabel(11_988_000), '11M-<12M');
  assert.equal(formatComboTierBracketLabel(1_684_800), '500K-<2M');
  assert.equal(formatComboTierBracketLabel(500_000), '500K-<2M');
  assert.equal(formatComboTierBracketLabel(499_999), '<500K');
  assert.equal(formatComboTierBracketLabel(31_000), '<500K');

  // 6. Custom Career Path config with comboMinCollectedAmount, comboUnder2mBonus & comboStepPerMillionBonus
  const customCfg = { comboMinCollectedAmount: 1_000_000, comboUnder2mBonus: 60_000, comboStepPerMillionBonus: 40_000 };
  assert.equal(calculateComboBonus(900_000, customCfg), 0);
  assert.equal(calculateComboBonus(1_000_000, customCfg), 60_000);
  assert.equal(calculateComboBonus(1_800_000, customCfg), 60_000);
  assert.equal(calculateComboBonus(2_000_000, customCfg), 100_000);
  assert.equal(calculateComboBonus(3_500_000, customCfg), 140_000);
  assert.equal(calculateComboBonus(4_500_000, customCfg), 180_000);
});

test('CVL Penalty Rule & Opportunity Threshold Simulation', () => {
  // Case A: Đạt chuẩn >= 20% (Huyền Nguyễn)
  const notComboLiveA = 37;
  const comboSoldA = 9;
  const rateA = comboSoldA / notComboLiveA;
  const isTargetHitA = rateA >= 0.2;
  assert.equal(isTargetHitA, true);

  // Wage with +2k and combo bonus unlocked
  const hoursA = 200;
  const baseWageCvA = hoursA * 25_000;
  const baseWageCvPlusA = isTargetHitA ? hoursA * 27_000 : baseWageCvA;
  assert.equal(baseWageCvPlusA, 5_400_000);

  // Case B: Chế tài khi < 20% (Phương Nhi)
  const notComboLiveB = 50;
  const comboSoldB = 5;
  const rateB = comboSoldB / notComboLiveB; // 10% < 20%
  const isTargetHitB = rateB >= 0.2;
  assert.equal(isTargetHitB, false);

  // Under penalty: Base wage remains 25k/h, combo bonus is 0
  const hoursB = 168;
  const baseWageCvB = hoursB * 25_000;
  const baseWageCvPlusB = isTargetHitB ? hoursB * 27_000 : baseWageCvB;
  const comboBonusTotalB = isTargetHitB ? 1_050_000 : 0;
  assert.equal(baseWageCvPlusB, 4_200_000);
  assert.equal(comboBonusTotalB, 0);

  // Tip share is still kept (70% CV vs 90% CVL)
  const rawTipB = 2_030_840;
  const tipCvB = rawTipB;
  const tipCvPlusB = Math.round(rawTipB * (9 / 7));
  assert.equal(tipCvPlusB > tipCvB, true);
});

test('CVL calculateComboDebtBonus enforces 500K minimum limit and supports TIER_LADDER / PERCENTAGE modes', () => {
  // Default TIER_LADDER (Khanh Cao Nov 2026 cases + <500K exclusions)
  assert.equal(calculateComboDebtBonus(31_000), 0); // 06/11 Trang phantom 31K -> 0đ
  assert.equal(calculateComboDebtBonus(499_999), 0);
  assert.equal(calculateComboDebtBonus(500_000), 50_000);
  assert.equal(calculateComboDebtBonus(1_527_500), 50_000); // 27/11 Thoa: 500K-<2M -> 50k
  assert.equal(calculateComboDebtBonus(4_158_000), 200_000); // 23/11 Hai: 4M-<5M -> 200k
  assert.equal(calculateComboDebtBonus(0), 0);
  assert.equal(calculateComboDebtBonus(-500_000), 0);

  // PERCENTAGE mode also enforces minimum collected limit
  assert.equal(calculateComboDebtBonus(300_000, { comboDebtBonusMode: 'PERCENTAGE', comboDebtBonusRate: 0.015 }), 0);
  assert.equal(
    calculateComboDebtBonus(1_527_500, { comboDebtBonusMode: 'PERCENTAGE', comboDebtBonusRate: 0.015 }),
    22_913
  );
  assert.equal(
    calculateComboDebtBonus(4_158_000, { comboDebtBonusMode: 'PERCENTAGE', comboDebtBonusRate: 0.02 }),
    83_160
  );
});

test('isLegacyPhantomDebtPayment filters legacy VAT/voucher false debt entries without blocking genuine debt collections', () => {
  // 06/11 Trang (#338929): 31K VAT on 390K birthday voucher while debt remained 1.9M
  assert.equal(
    isLegacyPhantomDebtPayment({
      isCompleted: 0,
      paidAmount: 31_000,
      originalDebtAmount: 1_900_000,
      orderPaymentDebtAmount: 1_900_000,
      orderPaymentDiscountAmount: 390_000,
    }),
    true
  );

  // 27/10 Vân Anh (#338417): 297K non-debt payment while debt remained 245K
  assert.equal(
    isLegacyPhantomDebtPayment({
      isCompleted: 0,
      paidAmount: 297_000,
      originalDebtAmount: 245_000,
      orderPaymentDebtAmount: 245_000,
      orderPaymentDiscountAmount: 550_000,
    }),
    true
  );

  // 27/11 Thoa (#340364): genuine partial debt payment 1.5275M (op.debt_amount = 0)
  assert.equal(
    isLegacyPhantomDebtPayment({
      isCompleted: 0,
      paidAmount: 1_527_500,
      originalDebtAmount: 15_532_400,
      orderPaymentDebtAmount: 0,
      orderPaymentDiscountAmount: 0,
    }),
    false
  );

  // 23/11 Hải (#340064): genuine full debt payment 4.158M
  assert.equal(
    isLegacyPhantomDebtPayment({
      isCompleted: 1,
      paidAmount: 4_158_000,
      originalDebtAmount: 4_158_000,
      orderPaymentDebtAmount: 0,
      orderPaymentDiscountAmount: 0,
    }),
    false
  );

  // #334279: completed full payment where legacy kept op.debt_amount = ud.debt_amount
  assert.equal(
    isLegacyPhantomDebtPayment({
      isCompleted: 1,
      paidAmount: 1_809_100,
      originalDebtAmount: 1_809_100,
      orderPaymentDebtAmount: 1_809_100,
      orderPaymentDiscountAmount: 390_000,
    }),
    false
  );
});

test('computeCashCollectedComboAmount prevents double-rewarding unpaid combo debt & clamps legacy anomalies', () => {
  // #338981: Combo 2,200,000đ + 176,000đ VAT = 2,376,000đ with 1,188,000đ debt (1,100,000đ ex-VAT) -> 1,100,000đ actual collected (<2M -> 50K)
  const case1 = computeCashCollectedComboAmount(2_376_000, 1_188_000, 176_000);
  assert.equal(case1.actualCollected, 1_100_000);
  assert.equal(case1.deductedDebt, 1_188_000);
  assert.equal(calculateComboBonus(case1.actualCollected), 50_000);

  // Legacy anomaly where user_debt.debt_amount > gross combo price -> clamp actualCollected to 0
  const case2 = computeCashCollectedComboAmount(3_250_800, 15_532_400, 240_800);
  assert.equal(case2.actualCollected, 0);
  assert.equal(case2.deductedDebt, 3_250_800);
  assert.equal(calculateComboBonus(case2.actualCollected), 0);
});

test('calculateCcMentorTrainingBonus includes menteeDebtCollectionBonusTotal when unlocked and zeroes when locked', () => {
  const pair: CvlTrainingMentorshipPair = {
    id: 'dt-2026-11-khanh-cao',
    menteeLegacyStaffId: 13783,
    menteeDisplayName: 'Khanh Cao',
    mentorLegacyStaffId: 34295,
    mentorDisplayName: 'Thục Nghi',
    storeCode: 'DT',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    fixedAllowanceVnd: 1_000_000,
    menteeBonusShareRate: 0.5,
    minComboRateThreshold: 0.2,
    isActive: true,
  };

  const unlocked = calculateCcMentorTrainingBonus({
    pair,
    combosSoldCount: 4,
    notComboLiveOrders: 20, // 20.0%
    comboLiveOrders: 10,
    menteeDeltaHourlyWage: 400_000,
    menteeDeltaTipBonus: 200_000,
    menteeComboBonusTotal: 300_000,
    menteeDebtCollectionBonusTotal: 250_000,
    menteeSerumBonusTotal: 100_000,
  });

  assert.equal(unlocked.isUnlocked, true);
  assert.equal(unlocked.menteeDebtCollectionBonusTotal, 250_000);
  assert.equal(unlocked.menteeTotalAdditionalIncome, 1_250_000);
  assert.equal(unlocked.mentorShareEarned, 625_000);
  assert.equal(unlocked.mentorTotalBonus, 1_625_000);

  const locked = calculateCcMentorTrainingBonus({
    pair,
    combosSoldCount: 2,
    notComboLiveOrders: 20, // 10.0% < 20%
    comboLiveOrders: 10,
    menteeDeltaHourlyWage: 400_000,
    menteeDeltaTipBonus: 200_000,
    menteeComboBonusTotal: 300_000,
    menteeDebtCollectionBonusTotal: 250_000,
    menteeSerumBonusTotal: 100_000,
  });

  assert.equal(locked.isUnlocked, false);
  assert.equal(locked.menteeDebtCollectionBonusTotal, 0);
  assert.equal(locked.menteeTotalAdditionalIncome, 200_000);
  assert.equal(locked.mentorTotalBonus, 0);
});

test('calculateCvlSerumLineBonus rounds legacy floats (550000.0000016 -> 10K) and sums serumsSoldCount', () => {
  const halfOff = calculateCvlSerumLineBonus(550000.0000016, 1);
  assert.equal(halfOff.qty, 1);
  assert.equal(halfOff.pricePerUnit, 550_000);
  assert.equal(halfOff.lineBonus, 10_000);

  const discounted = calculateCvlSerumLineBonus(710000.0000016, 1);
  assert.equal(discounted.qty, 1);
  assert.equal(discounted.pricePerUnit, 710_000);
  assert.equal(discounted.lineBonus, 50_000);

  const fullPrice = calculateCvlSerumLineBonus(1100000.0000016, 1);
  assert.equal(fullPrice.qty, 1);
  assert.equal(fullPrice.pricePerUnit, 1_100_000);
  assert.equal(fullPrice.lineBonus, 100_000);

  const multiFree = calculateCvlSerumLineBonus(0, 2);
  assert.equal(multiFree.qty, 2);
  assert.equal(multiFree.lineBonus, 2_000);
});

test('computeCvlConsultShareFactor applies 50/50 IN/OUT split for Official CVL and 100% during Training', () => {
  // 1. Official CVL (not in training): self IN & OUT -> 100%
  assert.deepEqual(
    computeCvlConsultShareFactor({
      staffId: 13783,
      assignedStaffId: 13783,
      checkInStaffId: 13783,
      checkOutStaffId: 13783,
      isInMenteeTrainingWindow: false,
      mode: 'ACTUAL_PAYROLL',
    }),
    { shareFactor: 1, consultRole: 'BOTH' }
  );

  // 2. Official CVL: CC IN, CVL OUT -> 50% (OUT) -> 200K * 0.5 = 100K, numerator 0.5
  assert.deepEqual(
    computeCvlConsultShareFactor({
      staffId: 13783,
      assignedStaffId: 13783,
      checkInStaffId: 37790,
      checkOutStaffId: 13783,
      isInMenteeTrainingWindow: false,
      mode: 'ACTUAL_PAYROLL',
    }),
    { shareFactor: 0.5, consultRole: 'OUT' }
  );

  // 3. Official CVL: CVL IN, CC OUT -> 50% (IN)
  assert.deepEqual(
    computeCvlConsultShareFactor({
      staffId: 13783,
      assignedStaffId: 13783,
      checkInStaffId: 13783,
      checkOutStaffId: 34295,
      isInMenteeTrainingWindow: false,
      mode: 'ACTUAL_PAYROLL',
    }),
    { shareFactor: 0.5, consultRole: 'IN' }
  );

  // 4. Official CVL: CC IN & CC OUT on CVL's lash order -> 0%
  assert.deepEqual(
    computeCvlConsultShareFactor({
      staffId: 13783,
      assignedStaffId: 13783,
      checkInStaffId: 34295,
      checkOutStaffId: 34295,
      isInMenteeTrainingWindow: false,
      mode: 'ACTUAL_PAYROLL',
    }),
    { shareFactor: 0, consultRole: 'BOTH' }
  );

  // 5. Official CVL cross-supporting another CV's order (IN only) -> 50%
  assert.deepEqual(
    computeCvlConsultShareFactor({
      staffId: 13783,
      assignedStaffId: 47510,
      checkInStaffId: 13783,
      checkOutStaffId: 34295,
      isInMenteeTrainingWindow: false,
      mode: 'ACTUAL_PAYROLL',
    }),
    { shareFactor: 0.5, consultRole: 'IN' }
  );

  // 6. Mentee CVL inside Training CC-006 window: always 100% even if CC did IN & OUT
  assert.deepEqual(
    computeCvlConsultShareFactor({
      staffId: 13783,
      assignedStaffId: 13783,
      checkInStaffId: 34295,
      checkOutStaffId: 34295,
      isInMenteeTrainingWindow: true,
      mode: 'ACTUAL_PAYROLL',
    }),
    { shareFactor: 1, consultRole: 'TRAINING' }
  );
});

test('MOS-BUG-271: calculateCvPlusRewardsForStaff credits 100% TRAINING combos/serums/debts when MySQL returns Date objects', async () => {
  CvlTrainingMentorshipService.clearCache();

  const mentorshipConfig = {
    pairs: [
      {
        id: 'dt-2026-11-thao-ly',
        menteeLegacyStaffId: 46272,
        menteeDisplayName: 'Thảo Ly',
        mentorLegacyStaffId: 37790,
        mentorDisplayName: 'Diễm Hương',
        storeCode: 'DT',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        fixedAllowanceVnd: 1_000_000,
        menteeBonusShareRate: 0.5,
        minComboRateThreshold: 0.2,
        isActive: true,
      },
    ],
  };

  const fakeFastify = {
    log: {
      warn() {},
      error() {},
      info() {},
    },
    prisma: {
      crm: {
        crmConfig: {
          async findUnique({ where }: { where: { key: string } }) {
            if (where.key === 'CVL_TRAINING_MENTORSHIP_CONFIG') {
              return { value: JSON.stringify(mentorshipConfig) };
            }
            return null;
          },
        },
        crmStaff: {
          async findFirst() {
            return { id: 55, legacyStaffId: 46272, displayName: 'Thảo Ly', phone: null, role: 'cv_plus' };
          },
        },
        crmCareerProgression: {
          async findUnique() {
            return { currentRole: 'CV_PLUS' };
          },
        },
      },
      legacy: {
        async $queryRawUnsafe(sql: string) {
          if (sql.includes('FROM user_profile up')) {
            return [{ full_name: 'Thảo Ly', client_store_id: 6, phone_number: null }];
          }
          // Completed orders assigned to Thảo Ly (4 orders, 0 with pre-existing combo_live -> 4 notComboLiveOrders)
          if (sql.includes('SELECT os.id as order_service_id')) {
            return [
              {
                order_service_id: 1,
                order_id: 990001,
                client_id: 11,
                booking_date_start: new Date('2026-11-01T13:30:00Z'),
              },
              {
                order_service_id: 2,
                order_id: 990002,
                client_id: 12,
                booking_date_start: new Date('2026-11-06T09:00:00Z'),
              },
              {
                order_service_id: 3,
                order_id: 990003,
                client_id: 13,
                booking_date_start: new Date('2026-11-15T14:00:00Z'),
              },
              {
                order_service_id: 4,
                order_id: 990004,
                client_id: 14,
                booking_date_start: new Date('2026-11-20T16:00:00Z'),
              },
            ];
          }
          // ComboRecognitionService batch checks
          if (sql.includes('hasLiveComboAtBooking')) {
            return [
              { orderId: 990001, hasLiveComboAtBooking: 0 },
              { orderId: 990002, hasLiveComboAtBooking: 0 },
              { orderId: 990003, hasLiveComboAtBooking: 0 },
              { orderId: 990004, hasLiveComboAtBooking: 0 },
            ];
          }
          // Combos sold on Thảo Ly's orders where CC (37790) did both IN and OUT, with Date object returned
          if (sql.includes('FROM order_service_combo osc')) {
            return [
              {
                id: 32104,
                order_id: 990001,
                total_price: 2_948_400,
                unpaid_debt_amount: 0,
                order_code: 990001,
                booking_date_start: new Date('2026-11-01T13:30:00.000Z'),
                assigned_staff_id: 46272,
                check_in_staff_id: 37790,
                check_out_staff_id: 37790,
                client_name: 'Khách A',
                combo_name: 'Flawless Mink 390',
              },
            ];
          }
          // Debt collection by CC on Thảo Ly's order with Date object returned
          if (sql.includes('FROM `user_debt_payment` udp')) {
            return [
              {
                udp_id: 5607,
                user_debt_id: 901,
                pay_order_id: 990002,
                orig_order_id: 900,
                paid_amount: 2_200_000,
                is_completed: 1,
                orig_debt_amount: 2_200_000,
                max_op_debt_amount: 0,
                max_op_discount_amount: 0,
                collected_at: new Date('2026-11-06T09:00:00.000Z'),
                order_code: '990002',
                assigned_staff_id: 46272,
                check_in_staff_id: 37790,
                check_out_staff_id: 37790,
                udp_created_staff_id: 37790,
                customer_name: 'Khách B',
                combo_name: 'Classic 440',
              },
            ];
          }
          // Serum sold on Thảo Ly's order where CC did both IN and OUT, with Date object returned
          if (sql.includes('FROM order_product op')) {
            return [
              {
                id: 5497,
                order_id: 990003,
                total_price: 1_100_000,
                quantity: 1,
                booking_date_start: new Date('2026-11-15T14:00:00.000Z'),
                assigned_staff_id: 46272,
                check_in_staff_id: 37790,
                check_out_staff_id: 37790,
                product_name: 'Dưỡng mi Yeppeum',
              },
            ];
          }
          if (sql.includes('FROM staff_tip st') && sql.includes('st.user_id = ?')) {
            return [{ tip_amount: 90_000, tip_percentage: 90 }];
          }
          if (sql.includes('SUM(st.tip_amount) AS transferred_tip')) {
            return [];
          }
          if (sql.includes('COUNT(DISTINCT DATE(o.booking_date_start)) as work_days')) {
            return [{ work_days: 4 }];
          }
          return [];
        },
      },
    },
  } as unknown as Parameters<typeof calculateCvPlusRewardsForStaff>[0];

  try {
    const snap = await calculateCvPlusRewardsForStaff(
      fakeFastify,
      46272,
      { startStr: '2026-11-01 00:00:00', endStr: '2026-11-30 23:59:59' },
      false,
      { mode: 'ACTUAL_PAYROLL' }
    );

    assert.equal(snap.notComboLiveOrders, 4);
    assert.equal(snap.comboSoldCount, 1);
    assert.equal(snap.selfComboRate, 0.25); // 1 / 4 = 25% >= 20%
    assert.equal(snap.isTargetHit, true);
    assert.equal(snap.comboBonusTotal, 100_000); // 2.9484M -> 100K
    assert.equal(snap.debtCollectionBonusTotal, 100_000); // 2.2M -> 100K
    assert.equal(snap.productBonusTotal, 100_000); // 1.1M serum -> 100K
    assert.equal(snap.comboDetails[0]?.consultRole, 'TRAINING');
    assert.equal(snap.comboDetails[0]?.orderDate, '2026-11-01 13:30:00');
    assert.equal(snap.debtCollectionDetails?.[0]?.consultRole, 'TRAINING');
    assert.equal(snap.debtCollectionDetails?.[0]?.orderDate, '2026-11-06 09:00:00');
  } finally {
    CvlTrainingMentorshipService.clearCache();
  }
});

test('CVL multi-combo order (2 Upper + 1 Under): sums all combos for 1 tier bonus and counts 3 * shareFactor in comboSoldCount', async () => {
  CvlTrainingMentorshipService.clearCache();
  const fakeFastify = {
    log: {
      warn() {},
      error() {},
      info() {},
    },
    prisma: {
      crm: {
        crmStaff: {
          findFirst: async () => ({
            id: 100,
            legacyStaffId: 55001,
            displayName: 'Khanh Cao',
            phone: null,
            role: 'cv_plus',
          }),
        },
        crmCareerProgression: {
          findUnique: async () => ({ currentRole: 'CV_PLUS' }),
        },
        crmConfig: {
          findUnique: async () => null,
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('FROM user_profile up')) {
            return [{ full_name: 'Khanh Cao', client_store_id: 6, phone_number: null }];
          }
          if (sql.includes('SELECT os.id as order_service_id')) {
            return [
              { order_service_id: 1, order_id: 880001, client_id: 10, booking_date_start: '2026-12-09 10:00:00' },
              { order_service_id: 2, order_id: 880002, client_id: 11, booking_date_start: '2026-12-09 12:00:00' },
              { order_service_id: 3, order_id: 880003, client_id: 12, booking_date_start: '2026-12-09 14:00:00' },
              { order_service_id: 4, order_id: 880004, client_id: 13, booking_date_start: '2026-12-09 16:00:00' },
              { order_service_id: 5, order_id: 880005, client_id: 14, booking_date_start: '2026-12-09 18:00:00' },
            ];
          }
          if (sql.includes('hasLiveComboAtBooking')) {
            return [
              { orderId: 880001, hasLiveComboAtBooking: 0 },
              { orderId: 880002, hasLiveComboAtBooking: 0 },
              { orderId: 880003, hasLiveComboAtBooking: 0 },
              { orderId: 880004, hasLiveComboAtBooking: 0 },
              { orderId: 880005, hasLiveComboAtBooking: 0 },
            ];
          }
          if (sql.includes('FROM order_service_combo osc')) {
            return [
              // Order 880001: self IN&OUT (shareFactor 1.0) with 2 Upper + 1 Under = 6,293,600đ gross, 500,000đ debt => 5,793,600đ collected -> 250K bonus, 3 combos
              {
                id: 101,
                order_id: 880001,
                total_price: 2_304_400,
                unpaid_debt_amount: 500_000,
                order_code: 880001,
                booking_date_start: '2026-12-09 10:00:00',
                assigned_staff_id: 55001,
                check_in_staff_id: 55001,
                check_out_staff_id: 55001,
                client_name: 'Khách Multi 1',
                combo_name: 'Hyperlight 770',
              },
              {
                id: 102,
                order_id: 880001,
                total_price: 2_304_400,
                unpaid_debt_amount: 500_000,
                order_code: 880001,
                booking_date_start: '2026-12-09 10:00:00',
                assigned_staff_id: 55001,
                check_in_staff_id: 55001,
                check_out_staff_id: 55001,
                client_name: 'Khách Multi 1',
                combo_name: 'Hyperlight 770',
              },
              {
                id: 103,
                order_id: 880001,
                total_price: 1_684_800,
                unpaid_debt_amount: 500_000,
                order_code: 880001,
                booking_date_start: '2026-12-09 10:00:00',
                assigned_staff_id: 55001,
                check_in_staff_id: 55001,
                check_out_staff_id: 55001,
                client_name: 'Khách Multi 1',
                combo_name: 'Under Mink 390',
              },
              // Order 880002: 50% split OUT only (shareFactor 0.5) with 2 Upper = 3,000,000đ -> 150K * 0.5 = 75K bonus, +1.0 comboSoldCount
              {
                id: 104,
                order_id: 880002,
                total_price: 1_500_000,
                unpaid_debt_amount: 0,
                order_code: 880002,
                booking_date_start: '2026-12-09 12:00:00',
                assigned_staff_id: 55001,
                check_in_staff_id: 37790,
                check_out_staff_id: 55001,
                client_name: 'Khách Multi 2',
                combo_name: 'Classic 1D',
              },
              {
                id: 105,
                order_id: 880002,
                total_price: 1_500_000,
                unpaid_debt_amount: 0,
                order_code: 880002,
                booking_date_start: '2026-12-09 12:00:00',
                assigned_staff_id: 55001,
                check_in_staff_id: 37790,
                check_out_staff_id: 55001,
                client_name: 'Khách Multi 2',
                combo_name: 'Classic 1D',
              },
            ];
          }
          if (sql.includes('COUNT(DISTINCT DATE(o.booking_date_start)) as work_days')) {
            return [{ work_days: 5 }];
          }
          return [];
        },
      },
    },
  } as unknown as Parameters<typeof calculateCvPlusRewardsForStaff>[0];

  const snap = await calculateCvPlusRewardsForStaff(
    fakeFastify,
    55001,
    { startStr: '2026-12-01 00:00:00', endStr: '2026-12-31 23:59:59' },
    false,
    { mode: 'ACTUAL_PAYROLL' }
  );

  // Order 880001: 3 * 1.0 = 3; Order 880002: 2 * 0.5 = 1 => comboSoldCount = 4
  assert.equal(snap.comboSoldCount, 4);
  assert.equal(snap.comboBonusTotal, 250_000 + 75_000);
  assert.equal(snap.comboDetails[0]?.comboCount, 3);
  assert.equal(snap.comboDetails[1]?.comboCount, 2);
});
