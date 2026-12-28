import assert from 'node:assert/strict';
import test from 'node:test';
import { executeIosBookingAction } from './services/ios-actions.service.js';
import { createInMemoryConfigStore, createOverrideRepository } from './services/ios-overrides.service.js';
import { computeBookingFinancials } from './services/formatters/booking-financials.helper.js';
import { buildLegacyOrderPayloads } from './services/ios-legacy-payload.mapper.js';

const actor = { careerTier: 'CVL' as const, legacyStaffId: 10, displayName: 'QA' };
const paymentBreakdown = { cashAmount: 100000, vietqrAmount: 260000, posAmount: 0 };
const billing = {
  subtotal: 500000,
  vatAmount: 40000,
  tipAmount: 20000,
  grandTotal: 560000,
  debtAmount: 200000,
  paymentMethod: 'MIXED',
  paymentBreakdown,
};

async function setup() {
  const repo = createOverrideRepository(createInMemoryConfigStore());
  await repo.saveBookingOverride(12, {
    assignedStaffId: 10,
    servicePrice: 500000,
    billing: { preCheckoutServicePaidAmount: 100000, preCheckoutPaymentMethod: 'CASH' },
  });
  function complete(changes: Record<string, unknown> = {}, action = 'COMPLETE_ORDER') {
    return executeIosBookingAction(
      actor,
      { bookingId: 12, action, billing: { ...billing, ...changes } },
      repo,
      undefined,
      { simulationMode: true }
    );
  }
  return { repo, complete };
}

test('Ghi nợ một phần, giữ số thực thu khi đọc lại và gửi lại đơn', async () => {
  const { repo, complete } = await setup();
  assert.equal((await complete()).statusCode, 200);
  const saved = await repo.loadBookingOverride(12);
  assert.equal(saved?.billing.debtAmount, 200000);
  assert.deepEqual(saved?.billing.paymentBreakdown, paymentBreakdown);
  const result = computeBookingFinancials({
    servicePrice: 500000,
    upgradePrice: 0,
    isComboLive: false,
    selectedCombo: null,
    selectedUnderCombo: null,
    comboRedemption: null,
    cartProducts: [],
    overrideBilling: saved?.billing,
    assignedStaffId: 10,
    activeStaffId: 10,
  });
  assert.equal(result.billing.grandTotal, 560000);
  assert.equal(result.billing.debtAmount, 200000);
  assert.deepEqual(result.billing.paymentBreakdown, paymentBreakdown);
  assert.equal((await complete()).statusCode, 200);
  assert.equal((await complete({ debtAmount: 0 }, 'COMPLETE_CHECKOUT')).statusCode, 409);
  assert.deepEqual(await repo.loadBookingOverride(12), saved);
});

test('Điều chỉnh Tip sau chốt chỉ thu thêm phần tăng, giữ nợ và tiền thu trước', async () => {
  const { repo, complete } = await setup();
  assert.equal((await complete()).statusCode, 200);
  const result = await executeIosBookingAction(
    { ...actor, careerTier: 'CC' },
    {
      bookingId: 12,
      action: 'SUBMIT_POST_CHECKOUT_ADJUSTMENT',
      paymentMode: 'TOP_UP',
      tipAmount: 50000,
      deltaPaymentMethod: 'VIETQR',
    },
    repo,
    undefined,
    { simulationMode: true }
  );
  assert.equal(result.statusCode, 200);
  const adjusted = (await repo.loadBookingOverride(12))?.billing;
  assert.equal(adjusted.grandTotal, 590000);
  assert.equal(adjusted.debtAmount, 200000);
  assert.deepEqual(adjusted.paymentBreakdown, { ...paymentBreakdown, vietqrAmount: 290000 });
});

test('Hai yêu cầu chốt cùng lúc chỉ có thể ghi một mức nợ', async () => {
  const { repo, complete } = await setup();
  const results = await Promise.all([
    complete(),
    complete({ debtAmount: 100000, paymentBreakdown: { ...paymentBreakdown, vietqrAmount: 360000 } }),
  ]);
  assert.deepEqual(results.map((result) => result.statusCode).sort(), [200, 409]);
  const saved = await repo.loadBookingOverride(12);
  assert.equal(saved?.billing.debtAmount + saved?.billing.paymentBreakdown.vietqrAmount, 460000);
});

test('Từ chối nợ sai, thiếu tiền, lấn vào Tip hoặc sửa phần đã thu trước', async () => {
  const { repo, complete } = await setup();
  const initial = await repo.loadBookingOverride(12);
  for (const changes of [
    { debtAmount: -1 },
    { debtAmount: 10.5 },
    { debtAmount: '200000' },
    { debtAmount: 460000, paymentBreakdown: { ...paymentBreakdown, vietqrAmount: 0 } },
    { grandTotal: 550000 },
    { vatAmount: 0, grandTotal: 520000, debtAmount: 160000 },
    { paymentBreakdown: { ...paymentBreakdown, vietqrAmount: 250000 } },
    { paymentBreakdown: { ...paymentBreakdown, cashAmount: 0, vietqrAmount: 360000 } },
  ]) {
    assert.equal((await complete(changes, 'COMPLETE_CHECKOUT')).statusCode, 400);
  }
  assert.equal((await complete({ preCheckoutServicePaidAmount: 0 })).statusCode, 409);
  assert.deepEqual(await repo.loadBookingOverride(12), initial);
});

test('Hợp đồng thanh toán cũ tách nợ khỏi tiền mặt, thẻ và chuyển khoản', () => {
  const payload = buildLegacyOrderPayloads({
    orderId: 12,
    assignedStaffId: 10,
    servicePrice: 500000,
    billing,
    settlementActorTier: 'CVL',
    catalog: {
      orderExists: true,
      orderId: 12,
      customerUserId: 20,
      clientStoreId: 1,
      currentOrderState: 'CheckOut',
      existingOrderServiceIds: [11],
      upperService: {
        serviceId: 1,
        serviceGroup: 'LashesTop',
        singlePriceId: 2,
        singlePriceAmount: 500000,
        balancePriceId: 3,
        staffSurveySetId: 4,
        customerSurveySetId: 5,
      },
      products: [],
      staffFiveStarSurveyAnswers: {},
      customerHappySurveyAnswers: {},
    },
  });
  assert.equal(payload.grandTotal, 560000);
  assert.equal(payload.shouldSettleCompletedImmediately, false);
  assert.equal(payload.paymentUpdatePayload.debt_amount, '200000');
  assert.equal(payload.paymentUpdatePayload.paid_cash_amount, '100000');
  assert.equal(payload.paymentUpdatePayload.paid_bank_transfer_amount, '260000');
  assert.equal(payload.paymentUpdatePayload.paid_credit_card_amount, '0');
});
