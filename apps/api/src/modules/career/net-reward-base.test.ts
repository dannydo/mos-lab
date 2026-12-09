import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateComboBonus,
  calculateIosPreviewCartBonuses,
  computeNetComboCollectedAmount,
  computeNetDebtCollectedAmount,
  computeNetProductAmount,
  computeNetUpgradeAmount,
} from '@mos-lab/shared';
import { calculateCvlSerumLineBonus } from './career-service/career-cvl-debt-rewards.helper.js';
import { calculateCvPlusRewardsForStaff } from './career-service/career-cvl-rewards.service.js';
import { CvlTrainingMentorshipService } from '../kpi/services/cvl-training-mentorship.service.js';

test('Net reward base for paid-in-full combo with VAT 8% and Diamond (#340857)', () => {
  // #340857: 3,520,000 pre-VAT + 281,600 VAT - 225,000 KC (225 units) = 3,576,600 gross paid
  const res = computeNetComboCollectedAmount({
    grossPrice: 3_576_600,
    taxAmount: 281_600,
    unpaidDebtGross: 0,
  });
  assert.equal(res.netComboFull, 3_295_000);
  assert.equal(res.actualCollectedNet, 3_295_000);
  assert.equal(calculateComboBonus(res.actualCollectedNet), 150_000);
});

test('Net reward base splits VAT 8% evenly across initial debt sale and debt collection (#339825)', () => {
  // #339825: 3,540,000 pre-VAT + 283,200 VAT - 200,000 KC = 3,623,200 gross; paid 2,000,000, debt 1,623,200
  const sale = computeNetComboCollectedAmount({
    grossPrice: 3_623_200,
    taxAmount: 283_200,
    unpaidDebtGross: 1_623_200,
  });
  const debtPay = computeNetDebtCollectedAmount({
    paidAmountGross: 1_623_200,
    diamondCreditUnits: 0,
  });

  assert.equal(sale.netComboFull, 3_340_000);
  assert.equal(sale.actualCollectedNet, 1_837_037);
  assert.equal(debtPay.actualCollectedNet, 1_502_963);
  assert.equal(sale.actualCollectedNet + debtPay.actualCollectedNet, 3_340_000);
});

test('Dec 2026 CVL tier shifts when VAT 8% is excluded (#340710, #340726, #340880)', () => {
  const o340710 = computeNetComboCollectedAmount({
    grossPrice: 6_652_800,
    taxAmount: 492_800,
    unpaidDebtGross: 190_000,
  });
  assert.equal(o340710.actualCollectedNet, 5_984_074);
  assert.equal(calculateComboBonus(o340710.actualCollectedNet), 250_000);

  const o340726 = computeNetComboCollectedAmount({
    grossPrice: 4_276_800,
    taxAmount: 316_800,
    unpaidDebtGross: 0,
  });
  assert.equal(o340726.actualCollectedNet, 3_960_000);
  assert.equal(calculateComboBonus(o340726.actualCollectedNet), 150_000);

  const o340880 = computeNetComboCollectedAmount({
    grossPrice: 11_988_000,
    taxAmount: 888_000,
    unpaidDebtGross: 270_000,
  });
  assert.equal(o340880.actualCollectedNet, 10_850_000);
  assert.equal(calculateComboBonus(o340880.actualCollectedNet), 500_000);
});

test('Debt collection deducts VAT 8% and any Diamonds used on debt payment order', () => {
  const cashOnly = computeNetDebtCollectedAmount({
    paidAmountGross: 4_500_000,
    diamondCreditUnits: 0,
  });
  assert.equal(cashOnly.actualCollectedNet, 4_166_667);
  assert.equal(calculateComboBonus(cashOnly.actualCollectedNet), 200_000);

  const withDiamond = computeNetDebtCollectedAmount({
    paidAmountGross: 1_080_000,
    diamondCreditUnits: 200,
  });
  assert.equal(withDiamond.actualCollectedNet, 800_000);
  assert.equal(calculateComboBonus(withDiamond.actualCollectedNet), 50_000);
});

test('CC Upgrade net base zeroes 100%-discounted and 100%-diamond orders while preserving legacy os_tax=0', () => {
  // #340361 / #340924: 100% discounted -> 0đ
  assert.equal(
    computeNetUpgradeAmount({
      upgradePrice: 300_000,
      orderServiceTotalPrice: 0,
      orderServiceTaxAmount: 0,
    }),
    0
  );

  // #340658 / #340717 / #340823: 100% paid by Diamond -> 0đ
  assert.equal(
    computeNetUpgradeAmount({
      upgradePrice: 330_000,
      orderServiceTotalPrice: 400,
      orderServiceTaxAmount: 26_400,
    }),
    0
  );

  // #340794: legacy anomaly where os.tax_amount = 0 and os.total_price = upgrade_price -> 220,000đ
  assert.equal(
    computeNetUpgradeAmount({
      upgradePrice: 220_000,
      orderServiceTotalPrice: 220_000,
      orderServiceTaxAmount: 0,
    }),
    220_000
  );
});

test('Product/Serum net base excludes VAT 8% for both CC and CVL', () => {
  // CC product net: 1,100,000 - 81,481 VAT = 1,018,519
  assert.equal(
    computeNetProductAmount({
      totalPrice: 1_100_000,
      taxAmount: 81_481,
    }),
    1_018_519
  );

  // CVL serum tiers on ex-VAT price:
  // 1,100,000 incl VAT -> 1,018,519 ex-VAT (>= 1M -> 100K)
  const full = calculateCvlSerumLineBonus(1_100_000, 1, null, 81_481);
  assert.equal(full.pricePerUnit, 1_018_519);
  assert.equal(full.lineBonus, 100_000);

  // 710,000 incl VAT -> 657,407 ex-VAT (> 550K -> 50K)
  const disc = calculateCvlSerumLineBonus(710_000, 1, null, 52_593);
  assert.equal(disc.pricePerUnit, 657_407);
  assert.equal(disc.lineBonus, 50_000);

  // 550,000 incl VAT -> 509,259 ex-VAT (> 0 & <= 550K -> 10K)
  const half = calculateCvlSerumLineBonus(550_000, 1, null, 40_741);
  assert.equal(half.pricePerUnit, 509_259);
  assert.equal(half.lineBonus, 10_000);
});

test('iOS preview bonuses deduct Combo/Product promotion discounts and Diamonds', () => {
  // 3,520,000 combo - 225,000 diamond = 3,295,000 -> 150K (instead of 3.52M -> 150K)
  // 2,200,000 combo - 300,000 discount - 200,000 diamond = 1,700,000 -> 50K (instead of 2.2M -> 100K)
  const preview = calculateIosPreviewCartBonuses({
    comboTotal: 2_200_000,
    productTotal: 1_018_519,
    serviceTotal: 0,
    comboDiscountAmount: 300_000,
    productDiscountAmount: 0,
    serviceDiscountAmount: 0,
    diamondDiscountAmount: 200_000,
    cartProducts: [{ price: 1_018_519, quantity: 1 }],
  });
  assert.equal(preview.comboBonus, 50_000);
  assert.equal(preview.serumBonus, 100_000);
});

test('calculateCvPlusRewardsForStaff outputs ex-VAT comboItems and consistent net debt sub-labels', async () => {
  CvlTrainingMentorshipService.clearCache();
  const fakeFastify = {
    log: { warn() {}, error() {}, info() {} },
    prisma: {
      crm: {
        crmStaff: {
          findFirst: async () => ({
            id: 100,
            legacyStaffId: 55002,
            displayName: 'Khanh Cao',
            phone: null,
            role: 'cv_plus',
          }),
        },
        crmCareerProgression: { findUnique: async () => ({ currentRole: 'CV_PLUS' }) },
        crmConfig: { findUnique: async () => null },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('FROM user_profile up')) {
            return [{ full_name: 'Khanh Cao', client_store_id: 6, phone_number: null }];
          }
          if (sql.includes('SELECT os.id as order_service_id')) {
            return [
              { order_service_id: 1, order_id: 770001, client_id: 10, booking_date_start: '2026-11-11 10:00:00' },
              { order_service_id: 2, order_id: 770002, client_id: 11, booking_date_start: '2026-11-19 10:00:00' },
            ];
          }
          if (sql.includes('hasLiveComboAtBooking')) {
            return [
              { orderId: 770001, hasLiveComboAtBooking: 0 },
              { orderId: 770002, hasLiveComboAtBooking: 0 },
            ];
          }
          if (sql.includes('FROM order_service_combo osc')) {
            return [
              // Multi-combo with VAT (Tâm: 7.7M + 3.9M = 11.6M ex-VAT)
              {
                id: 1,
                order_id: 770001,
                total_price: 8_316_000,
                tax_amount: 616_000,
                unpaid_debt_amount: 0,
                order_code: 770001,
                booking_date_start: '2026-11-11 10:00:00',
                assigned_staff_id: 55002,
                check_in_staff_id: 55002,
                check_out_staff_id: 55002,
                client_name: 'Tâm',
                combo_name: 'Flawless Mink 770',
              },
              {
                id: 2,
                order_id: 770001,
                total_price: 4_212_000,
                tax_amount: 312_000,
                unpaid_debt_amount: 0,
                order_code: 770001,
                booking_date_start: '2026-11-11 10:00:00',
                assigned_staff_id: 55002,
                check_in_staff_id: 55002,
                check_out_staff_id: 55002,
                client_name: 'Tâm',
                combo_name: 'Flawless Under Mink 390',
              },
              // Debt combo with VAT (Thảo: 2.376M incl 176K VAT, 1.188M debt => 2.2M - 1.1M = 1.1M)
              {
                id: 3,
                order_id: 770002,
                total_price: 2_376_000,
                tax_amount: 176_000,
                unpaid_debt_amount: 1_188_000,
                order_code: 770002,
                booking_date_start: '2026-11-19 10:00:00',
                assigned_staff_id: 55002,
                check_in_staff_id: 55002,
                check_out_staff_id: 55002,
                client_name: 'Thảo',
                combo_name: 'Classic 550',
              },
            ];
          }
          if (sql.includes('COUNT(DISTINCT DATE(o.booking_date_start)) as work_days')) {
            return [{ work_days: 2 }];
          }
          return [];
        },
      },
    },
  } as unknown as Parameters<typeof calculateCvPlusRewardsForStaff>[0];

  const snap = await calculateCvPlusRewardsForStaff(
    fakeFastify,
    55002,
    { startStr: '2026-11-01 00:00:00', endStr: '2026-11-30 23:59:59' },
    false,
    { mode: 'ACTUAL_PAYROLL' }
  );

  const multiDetail = snap.comboDetails[0];
  assert.equal(multiDetail.price, 11_600_000);
  assert.deepEqual(
    multiDetail.comboItems?.map((i) => i.price),
    [7_700_000, 3_900_000]
  );

  const debtDetail = snap.comboDetails[1];
  assert.equal(debtDetail.grossPrice, 2_200_000);
  assert.equal(debtDetail.unpaidDebtAmount, 1_100_000);
  assert.equal(debtDetail.price, 1_100_000);
  assert.equal((debtDetail.grossPrice ?? 0) - (debtDetail.unpaidDebtAmount ?? 0), debtDetail.price);
});
