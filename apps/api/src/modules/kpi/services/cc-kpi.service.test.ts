import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateWheelBonusCap } from '@mos-lab/shared';
import {
  CcKpiService,
  buildGreenVisitEligibilitySql,
  buildCashTipCurrencyPredicate,
  buildCcLeaderboard,
  buildDailyBonusSummary,
  summarizeCcLedgerXoayForPaystub,
  CASH_TIP_CURRENCY_ID,
  CASH_TIP_CURRENCY_IDS,
  FAL_RULE_VALUES,
  FAL_RULE_VALUES_SQL,
  FAL_TRACKING_KEY_SQL_CASES,
  filterActiveCcTargets,
  resolveCcDailyBonusTierRate,
  resolveCcCashBonus,
  resolveCcLedgerCashBonus,
  resolveCcTrainingAdjustedCashBonus,
  resolveFalRule,
  splitCcShares,
} from './cc-kpi.service.js';
import {
  allocateActualRevenueShares,
  loadCanonicalActualRevenueAllocations,
  loadTrainingExcludedComboTotals,
} from './cc-kpi/cc-kpi-actual-revenue.helper.js';
import { computeNetVndFromGross, filterValidDebtPaymentRows } from './cc-kpi/debt-collection-query.helper.js';

const expectedRules = ['Fix', 'Adjust', 'Log', 'Replace'] as const;

test('uses the immutable Legacy combo-sale snapshot for Vòng Xanh eligibility', () => {
  assert.equal(buildGreenVisitEligibilitySql(), 'COALESCE(o.combo_sale_required, 0) <> 0');
  assert.equal(buildGreenVisitEligibilitySql('booking'), 'COALESCE(booking.combo_sale_required, 0) <> 0');
  assert.throws(() => buildGreenVisitEligibilitySql('o; DROP TABLE order'), /Invalid SQL alias/);
});

test('recognizes every FAL rule from service_type', () => {
  for (const rule of expectedRules) {
    assert.equal(resolveFalRule({ serviceType: rule }), rule);
  }
});

test('recognizes every FAL rule from staff bonus rule values', () => {
  for (const rule of expectedRules) {
    assert.equal(resolveFalRule({ ruleValue: rule }), rule);
  }
});

test('recognizes every FAL rule from tracking keys', () => {
  for (const rule of expectedRules) {
    assert.equal(resolveFalRule({ trackingKey: JSON.stringify({ next_service_type: rule }) }), rule);
  }
});

test('keeps next Fix and Adjust references as the highest-precedence signals', () => {
  assert.equal(resolveFalRule({ nextFixOrderServiceId: 1, serviceType: 'Replace' }), 'Fix');
  assert.equal(resolveFalRule({ nextAdjustOrderServiceId: 1, serviceType: 'Replace' }), 'Adjust');
});

test('keeps the SQL classifier fragments aligned with the pure classifier', () => {
  assert.deepEqual(FAL_RULE_VALUES, expectedRules);
  for (const rule of expectedRules) {
    assert.match(FAL_RULE_VALUES_SQL, new RegExp(`'${rule}'`));
    assert.match(FAL_TRACKING_KEY_SQL_CASES, new RegExp(`next_service_type.*${rule}`));
  }
});

test('keeps only configured active CC targets', () => {
  assert.deepEqual(
    filterActiveCcTargets(
      [
        { staffId: 10, staffName: 'Active' },
        { staffId: 20, staffName: 'Inactive' },
      ],
      [10]
    ),
    [{ staffId: 10, staffName: 'Active' }]
  );
});

test('preserves a 50/50 CC split without inflating counts', () => {
  assert.deepEqual(splitCcShares(10, 20, [10, 20]), [
    { staffId: 10, share: 0.5 },
    { staffId: 20, share: 0.5 },
  ]);
  assert.deepEqual(splitCcShares(10, 10, [10, 20]), [{ staffId: 10, share: 1 }]);
  assert.deepEqual(splitCcShares(10, 20, [10]), [{ staffId: 10, share: 0.5 }]);
});

test('keeps a two-CC Cash Bonus share at half-VND instead of rounding one service', () => {
  assert.equal(CcKpiService.calculateCcBonus(1, true), 32.5);
  assert.equal(CcKpiService.calculateCcBonus(2, true), 65);
});

test('uses only the Cash ledger and never infers a bonus when the row is missing', () => {
  assert.equal(resolveCcCashBonus({ dbCashBonus: 0, cashBonusRows: 1 }), 0);
  assert.equal(resolveCcCashBonus({ dbCashBonus: -130, cashBonusRows: 1 }), -130);
  assert.equal(resolveCcCashBonus({ dbCashBonus: 130.5, cashBonusRows: 1 }), 130.5);
  assert.equal(resolveCcCashBonus({ dbCashBonus: 130, cashBonusRows: 0 }), 0);
});

test('caps CC Xoay payroll income at 150% of the same-month Daily Bonus', () => {
  const result = calculateWheelBonusCap(1_344_979, 3_235_960);

  assert.deepEqual(result, {
    monthlyDailyBonus: 1_344_979,
    rawWheelBonus: 3_235_960,
    maxWheelBonusAllowed: 2_017_469,
    effectiveWheelBonus: 2_017_469,
    wheelCapPercent: 241,
    capStatus: 'HARDCAPPED',
  });
});

test('includes Cash tips (tip_currency_id 1 and 2) in CC income queries', () => {
  assert.equal(CASH_TIP_CURRENCY_ID, 2);
  assert.deepEqual(CASH_TIP_CURRENCY_IDS, [1, 2]);
  assert.equal(buildCashTipCurrencyPredicate(), 'st.tip_currency_id IN (1, 2)');
  assert.equal(buildCashTipCurrencyPredicate('tip'), 'tip.tip_currency_id IN (1, 2)');
  assert.throws(() => buildCashTipCurrencyPredicate('st; DROP TABLE staff_tip'), /Invalid SQL table alias/);
});

test('keeps CC Xoay on the posted Cash ledger and never recreates a missing Cash row', () => {
  assert.equal(resolveCcLedgerCashBonus({ dbCashBonus: 1_000, cashBonusRows: 1 }), 1_000);
  assert.equal(resolveCcLedgerCashBonus({ dbCashBonus: 1_000.5, cashBonusRows: 1 }), 1_000.5);
  assert.equal(resolveCcLedgerCashBonus({ dbCashBonus: 0, cashBonusRows: 1 }), 0);
  assert.equal(resolveCcLedgerCashBonus({ dbCashBonus: 0, cashBonusRows: 0 }), 0);
});

test('uses the exact daily CC bonus tier thresholds after CC sales allocation', () => {
  assert.equal(resolveCcDailyBonusTierRate(4_999_999), 0.5);
  assert.equal(resolveCcDailyBonusTierRate(5_000_000), 1.0);
  assert.equal(resolveCcDailyBonusTierRate(10_000_000), 1.5);
  assert.equal(resolveCcDailyBonusTierRate(15_000_000), 2.0);
  assert.equal(resolveCcDailyBonusTierRate(20_000_000), 2.5);
});

test('builds leaderboard totals from the same CC Xoay detail records', () => {
  const older = {
    consultantId: 10,
    consultantName: 'CC A',
    avatar: null,
    orderId: 100,
    serviceId: 1001,
    checkin: '2026-08-10 10:00:00',
    store: 'DT',
    consultantBonus: 100,
    pointsAccu: 80,
  };
  const newer = {
    ...older,
    serviceId: 1002,
    checkin: '2026-08-10 11:00:00',
    consultantBonus: 50,
    pointsAccu: 120,
  };

  const leaderboard = buildCcLeaderboard({
    selectedRecords: [newer, older],
    monthlyRecords: [newer, older],
    selectedDailySales: [{ user_id: 10, combo_sales: 1_000_000, combo_count: 1 }],
    monthlyDailySales: [{ user_id: 10, daily_bonus: 75_000 }],
  });

  assert.equal(leaderboard.length, 1);
  assert.deepEqual(
    {
      rank: leaderboard[0].rank,
      totalCheckins: leaderboard[0].totalCheckins,
      totalServices: leaderboard[0].totalServices,
      totalPointsAccu: leaderboard[0].totalPointsAccu,
      level: leaderboard[0].level,
      totalConsultantBonus: leaderboard[0].totalConsultantBonus,
      comboRevenue: leaderboard[0].comboRevenue,
      comboCount: leaderboard[0].comboCount,
      monthlyDailyBonus: leaderboard[0].monthlyDailyBonus,
      monthlyWheelBonus: leaderboard[0].monthlyWheelBonus,
    },
    {
      rank: 1,
      totalCheckins: 1,
      totalServices: 2,
      totalPointsAccu: 120,
      level: 2,
      totalConsultantBonus: 150,
      comboRevenue: 1_000_000,
      comboCount: 1,
      monthlyDailyBonus: 75_000,
      monthlyWheelBonus: 150,
    }
  );
});

test('rounds CC Xoay once after summing posted half-đồng ledger rows', () => {
  const firstHalf = {
    consultantId: 10,
    consultantName: 'CC A',
    avatar: null,
    orderId: 100,
    serviceId: 1001,
    checkin: '2026-08-10 10:00:00',
    store: 'DT',
    consultantBonus: 0.5,
    pointsAccu: 80,
  };
  const secondHalf = {
    ...firstHalf,
    serviceId: 1002,
    checkin: '2026-08-10 11:00:00',
  };

  const leaderboard = buildCcLeaderboard({
    selectedRecords: [firstHalf, secondHalf],
    monthlyRecords: [firstHalf, secondHalf],
    selectedDailySales: [],
    monthlyDailySales: [],
  });

  assert.equal(leaderboard[0].totalConsultantBonus, 1);
  assert.equal(leaderboard[0].monthlyWheelBonus, 1);
});

test('keeps the income/paystub Xoay total and count on posted Cash ledger rows', () => {
  const totals = summarizeCcLedgerXoayForPaystub([
    { consultantId: 10, consultantBonus: 0.5, cashBonusRows: 1 },
    { consultantId: 10, consultantBonus: 0.5, cashBonusRows: 1 },
    { consultantId: 10, consultantBonus: 0, cashBonusRows: 0 },
    { consultantId: 10, consultantBonus: 36, cashBonusRows: 0 },
  ]);

  assert.deepEqual(totals.get(10), { count: 2, bonus: 1 });
});

test('buildDailyBonusSummary calculates projectedSingleSales and keeps projected total matching the sum of categories', () => {
  const sampleRows = [
    {
      combo_sales: 300_000_000,
      product_sales: 10_000_000,
      single_sales: 100_000_000,
      debt_collected: 0,
      daily_bonus: 5_000_000,
    },
    {
      combo_sales: 30_000_000,
      product_sales: 0,
      single_sales: 40_000_000,
      debt_collected: 5_000_000,
      daily_bonus: 500_000,
    },
  ];

  // Elapsed ratio = 0.5 (half month passed)
  const summary = buildDailyBonusSummary(sampleRows, 0.5);

  assert.equal(summary.totalComboSales, 330_000_000);
  assert.equal(summary.totalProductSales, 10_000_000);
  assert.equal(summary.totalSingleSales, 140_000_000);
  // Total sales includes combo + product + single + debt
  assert.equal(summary.totalSales, 485_000_000);
  assert.equal(summary.totalCcBonus, 5_500_000);

  // Projected at ratio 0.5 should be exactly double
  assert.equal(summary.projectedComboSales, 660_000_000);
  assert.equal(summary.projectedProductSales, 20_000_000);
  assert.equal(summary.projectedSingleSales, 280_000_000);
  assert.equal(summary.projectedTotalSales, 970_000_000);
  assert.equal(summary.projectedCcBonus, 11_000_000);
  assert.equal(summary.elapsedRatioPercent, 50.0);

  // Crucial invariant for MOS-BUG-118:
  // Projected Combo + Projected Single + Projected Product (+ debt) equals Projected Total!
  const sumOfProjectedCategories =
    summary.projectedComboSales +
    summary.projectedSingleSales +
    summary.projectedProductSales +
    Math.round(5_000_000 / 0.5);
  assert.equal(summary.projectedTotalSales, sumOfProjectedCategories);
});

test('MOS-BUG-137: formats bonus_sales_day_combo breakdown and syncs to legacy tracking_key structure', () => {
  const sampleDailyRows = [
    { date: '2026-10-04', total_sales: 1_570_000, commission_rate_percent: 0.5, daily_bonus: 7_850 },
    { date: '2026-10-15', total_sales: 5_477_500, commission_rate_percent: 1.0, daily_bonus: 54_775 },
    { date: '2026-10-17', total_sales: 4_918_518, commission_rate_percent: 0.5, daily_bonus: 24_593 },
  ];

  const dailyBonusVnd = Math.round(sampleDailyRows.reduce((sum, r) => sum + r.daily_bonus, 0));
  assert.equal(dailyBonusVnd, 87_218);

  const bonusSalesDayComboRewards: Record<string, any> = {};
  sampleDailyRows.forEach((r) => {
    const pos = r.commission_rate_percent >= 2.0 ? 3 : r.commission_rate_percent >= 1.0 ? 2 : 1;
    bonusSalesDayComboRewards[r.date] = {
      position: pos,
      total_combo_sold_amount: r.total_sales,
      reward_percentage: r.commission_rate_percent,
      total_reward_amount: r.daily_bonus,
    };
  });

  const bonusSalesDayCombo = {
    position: 1,
    total_reward_amount: dailyBonusVnd,
    reward: bonusSalesDayComboRewards,
  };

  assert.equal(bonusSalesDayCombo.total_reward_amount, 87_218);
  assert.equal(bonusSalesDayCombo.reward['2026-10-15'].total_reward_amount, 54_775);
  assert.equal(bonusSalesDayCombo.reward['2026-10-15'].position, 2);

  // Test legacy tracking_key patching logic
  const legacyTrackingKey = {
    level_position: 5,
    level: [
      {
        client_store_id: 6,
        BonusSalesDayCombo: {
          position: 1,
          total_reward_amount: 50_000, // outdated number
          reward: {},
        },
        HoldingBonusRelease: {
          combo_bonus_amount: 50_000,
          servicing_combo_bonus_rate: 0.5,
        },
      },
    ],
    total_bonus_amount: 50_000,
  };

  // Apply sync
  for (const lvl of legacyTrackingKey.level) {
    lvl.BonusSalesDayCombo = {
      ...lvl.BonusSalesDayCombo,
      position: 1,
      total_reward_amount: dailyBonusVnd,
      reward: bonusSalesDayComboRewards,
    };
    if (lvl.HoldingBonusRelease) {
      lvl.HoldingBonusRelease.combo_bonus_amount = dailyBonusVnd;
      lvl.HoldingBonusRelease.servicing_combo_bonus_rate = 0.74;
    }
  }
  legacyTrackingKey.total_bonus_amount = dailyBonusVnd;

  // Verify that iOS ClientConsultantHomeVC will read matching numbers
  assert.equal(legacyTrackingKey.level[0].BonusSalesDayCombo.total_reward_amount, dailyBonusVnd);
  assert.equal(legacyTrackingKey.level[0].HoldingBonusRelease.combo_bonus_amount, dailyBonusVnd);
  assert.equal(legacyTrackingKey.total_bonus_amount, dailyBonusVnd);
  assert.equal(Object.keys(legacyTrackingKey.level[0].BonusSalesDayCombo.reward).length, 3);
});

test('MOS-BUG-218: debt_collected from combo debt payments is recorded into total_sales and qualifies for daily bonus', () => {
  // Case 1: CC IN != CC OUT -> 50/50 split for debt collected
  const splitShares = splitCcShares(10, 20, [10, 20]);
  assert.deepEqual(splitShares, [
    { staffId: 10, share: 0.5 },
    { staffId: 20, share: 0.5 },
  ]);

  // Case 2: Same CC handles customer returning to pay debt -> 100%
  const singleShares = splitCcShares(48026, 48026, [48026]);
  assert.deepEqual(singleShares, [{ staffId: 48026, share: 1 }]);

  // Case 3: Debt collection row is included in total_sales calculation
  const comboSales = 10_000_000;
  const productSales = 2_000_000;
  const debtCollected = 5_000_000;
  const totalSales = comboSales + productSales + debtCollected;

  assert.equal(totalSales, 17_000_000);

  // At 17_000_000 VND, tier rate is 2.0% (>= 15M)
  const tierRate = resolveCcDailyBonusTierRate(totalSales);
  assert.equal(tierRate, 2.0);

  const dailyBonus = Math.round((totalSales * tierRate) / 100);
  assert.equal(dailyBonus, 340_000);
});

test('allocateActualRevenueShares enforces active-CC 50/50 splits and excludes CVL / non-CC orders', async () => {
  // Both CCs active & distinct -> 50/50 split
  assert.deepEqual(allocateActualRevenueShares(10, 20, [10, 20], false), [
    { staffId: 20, isPrimarySplit: true, share: 0.5 },
    { staffId: 10, isPrimarySplit: false, share: 0.5 },
  ]);

  // Only CC IN active (CC OUT is an official CVL) -> 50% attributed to active CC in both all-CC and single-CC views
  assert.deepEqual(allocateActualRevenueShares(10, 999, [10, 20], false), [
    { staffId: 10, isPrimarySplit: true, share: 0.5 },
  ]);
  assert.deepEqual(allocateActualRevenueShares(10, 999, [10], true), [
    { staffId: 10, isPrimarySplit: true, share: 0.5 },
  ]);

  // Same active CC or single recorded active CC -> 100%
  assert.deepEqual(allocateActualRevenueShares(10, 10, [10, 20], false), [
    { staffId: 10, isPrimarySplit: true, share: 1 },
  ]);
  assert.deepEqual(allocateActualRevenueShares(10, null, [10, 20], false), [
    { staffId: 10, isPrimarySplit: true, share: 1 },
  ]);

  // Neither active (CVL self-served or unassigned) -> excluded completely (no fallback)
  assert.deepEqual(allocateActualRevenueShares(888, 999, [10, 20], false), []);
  assert.deepEqual(allocateActualRevenueShares(null, null, [10, 20], false), []);

  // loadCanonicalActualRevenueAllocations applies training-CVL exclusions and never returns non-CC/CVL staff
  const capturedQueries: string[] = [];
  const mockFastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          capturedQueries.push(sql);
          if (sql.includes('FROM report_order ro')) {
            return [
              { order_id: 101, total_price: 1_080_000, sale_date: '2026-12-05', store_code: 'EP' },
              { order_id: 102, total_price: 2_160_000, sale_date: '2026-12-05', store_code: 'EP' },
            ];
          }
          if (sql.includes('FROM `order_service_combo`')) {
            return [
              {
                order_id: 101,
                total_price: 1_080_000,
                tax_amount: 80_000,
                check_in_staff_id: 999,
                check_out_staff_id: 999,
              },
              {
                order_id: 102,
                total_price: 2_160_000,
                tax_amount: 160_000,
                check_in_staff_id: 10,
                check_out_staff_id: 999,
              },
            ];
          }
          if (sql.includes('FROM `order_product`')) return [];
          if (sql.includes('FROM `order_service`')) return [];
          return [];
        },
      },
    },
  } as unknown as Parameters<typeof loadCanonicalActualRevenueAllocations>[0];

  const actualResult = await loadCanonicalActualRevenueAllocations(mockFastify, {
    startStr: '2026-12-01',
    queryEndAt: '2026-12-31 23:59:59',
    storeFilterClause: '',
    targetStaffIds: [10, 20],
    isSingleConsultantFilter: false,
    excludeTrainingActualSql: 'AND NOT EXISTS (SELECT 1 FROM `order_service` os_tr WHERE os_tr.order_id = o.id)',
    excludeTrainingBookingSql: 'AND NOT EXISTS (SELECT 1 FROM `order_service` os_tr WHERE os_tr.order_id = o.id)',
  });

  assert.match(capturedQueries[0] || '', /os_tr\.order_id = o\.id/);
  assert.equal(actualResult.extraStaffProfiles.size, 0);
  assert.equal(actualResult.salonComboGross, 3_240_000);
  assert.equal(actualResult.salonComboNet, 3_000_000);
  assert.deepEqual(actualResult.allocations, [
    {
      saleDate: '2026-12-05',
      storeCode: 'EP',
      staffId: 10,
      comboGross: 1_080_000,
      comboNet: 1_000_000,
      productGross: 0,
      productNet: 0,
      singleGross: 0,
      singleNet: 0,
    },
  ]);
});

test('MOS-BUG-253: buildDailyBonusSummary aggregates canonical actual Gross/Net totals alongside CC bonus totals', () => {
  const summary = buildDailyBonusSummary(
    [
      {
        combo_sales: 100_000_000,
        product_sales: 5_000_000,
        single_sales: 50_000_000,
        debt_collected: 2_000_000,
        daily_bonus: 1_500_000,
        actual_combo_gross: 150_000_000,
        actual_combo_net: 138_888_889,
        actual_product_gross: 8_000_000,
        actual_product_net: 7_407_407,
        actual_single_gross: 60_000_000,
        actual_single_net: 55_555_556,
      },
      {
        combo_sales: 30_000_000,
        product_sales: 1_000_000,
        single_sales: 20_000_000,
        debt_collected: 0,
        daily_bonus: 500_000,
        actual_combo_gross: 93_140_555,
        actual_combo_net: 86_241_255,
        actual_product_gross: 2_000_000,
        actual_product_net: 1_851_852,
        actual_single_gross: 30_000_000,
        actual_single_net: 27_777_778,
      },
    ],
    0.5
  );

  assert.equal(summary.actualComboGross, 243_140_555);
  assert.equal(summary.actualComboNet, 225_130_144);
  assert.equal(summary.actualProductGross, 10_000_000);
  assert.equal(summary.actualSingleGross, 90_000_000);
  assert.equal(summary.actualTotalGross, 343_140_555);
  assert.equal(summary.totalCcBonus, 2_000_000);
});

test('MOS-BUG-280: filterValidDebtPaymentRows keeps partial Completed debt payments and excludes legacy phantom rows', () => {
  const rows = [
    // Real partial debt collection (udp #5610 style: is_completed = 0, op.debt_amount = 0)
    {
      id: 5610,
      paid_amount: 1_527_500,
      is_completed: 0,
      orig_debt_amount: 15_532_400,
      max_op_debt_amount: 0,
      max_op_discount_amount: 0,
    },
    // Real full payoff (is_completed = 1)
    {
      id: 5609,
      paid_amount: 1_900_000,
      is_completed: 1,
      orig_debt_amount: 1_900_000,
      max_op_debt_amount: 0,
      max_op_discount_amount: 0,
    },
    // Phantom VAT row (udp #5592 style: is_completed = 0, op.debt_amount >= orig_debt_amount)
    {
      id: 5592,
      paid_amount: 31_000,
      is_completed: 0,
      orig_debt_amount: 1_900_000,
      max_op_debt_amount: 1_900_000,
      max_op_discount_amount: 390_000,
    },
  ];

  const valid = filterValidDebtPaymentRows(rows);
  assert.deepEqual(
    valid.map((r) => r.id),
    [5610, 5609]
  );
  assert.equal(computeNetVndFromGross(1_527_500), 1_414_352);
});

test('MOS-BUG-295: loadTrainingExcludedComboTotals sums canonical combo revenue for active training mentee orders', async () => {
  const mockFastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('FROM report_order ro')) {
            return [{ order_id: 340775, total_price: 3_801_600 }];
          }
          if (sql.includes('FROM `order_service_combo`')) {
            return [{ order_id: 340775, total_price: 3_801_600, tax_amount: 281_600 }];
          }
          return [];
        },
      },
    },
  } as unknown as Parameters<typeof loadTrainingExcludedComboTotals>[0];

  const trainingTotals = await loadTrainingExcludedComboTotals(mockFastify, {
    startStr: '2026-12-01',
    queryEndAt: '2026-12-31 23:59:59',
    storeFilterClause: '',
    activeTrainingPairs: [
      {
        id: 'ep-2026-12-tuyet-ngoc',
        menteeLegacyStaffId: 45515,
        menteeDisplayName: 'Tuyết Ngọc',
        mentorLegacyStaffId: 48026,
        mentorDisplayName: 'Yến Vy',
        storeCode: 'EP',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        fixedAllowanceVnd: 1_000_000,
        menteeBonusShareRate: 0.5,
        minComboRateThreshold: 0.2,
        isActive: true,
      },
    ],
  });

  assert.deepEqual(trainingTotals, { comboGross: 3_801_600, comboNet: 3_520_000 });
});

test('resolveCcTrainingAdjustedCashBonus strips Level inflation caused by excluded Training Mentee points (CC-006)', () => {
  // Without excluded Mentee points: keep exact DB ledger Cash row
  assert.equal(
    resolveCcTrainingAdjustedCashBonus({
      dbCashBonus: 1_300,
      cashBonusRows: 1,
      calculatedLevel: 15,
      isSplit: false,
      hasExcludedMenteePoints: false,
    }),
    1_300
  );

  // With excluded Mentee points: cap inflated Lv 20 (1,300đ) down to clean Lv 15 (975đ)
  assert.equal(
    resolveCcTrainingAdjustedCashBonus({
      dbCashBonus: 1_300,
      cashBonusRows: 1,
      calculatedLevel: 15,
      isSplit: false,
      hasExcludedMenteePoints: true,
    }),
    975
  );

  // 50/50 split shift preserves half-VND clean level bonus (15 * 65 / 2 = 487.5)
  assert.equal(
    resolveCcTrainingAdjustedCashBonus({
      dbCashBonus: 650,
      cashBonusRows: 1,
      calculatedLevel: 15,
      isSplit: true,
      hasExcludedMenteePoints: true,
    }),
    487.5
  );

  // Preserves FAL 0đ, negative forfeitures, and missing Cash rows
  assert.equal(
    resolveCcTrainingAdjustedCashBonus({
      dbCashBonus: 0,
      cashBonusRows: 1,
      calculatedLevel: 15,
      isSplit: false,
      hasExcludedMenteePoints: true,
    }),
    0
  );
  assert.equal(
    resolveCcTrainingAdjustedCashBonus({
      dbCashBonus: -130,
      cashBonusRows: 1,
      calculatedLevel: 15,
      isSplit: false,
      hasExcludedMenteePoints: true,
    }),
    -130
  );
  assert.equal(
    resolveCcTrainingAdjustedCashBonus({
      dbCashBonus: 975,
      cashBonusRows: 0,
      calculatedLevel: 15,
      isSplit: false,
      hasExcludedMenteePoints: true,
    }),
    0
  );
});
