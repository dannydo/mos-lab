import assert from 'node:assert/strict';
import test from 'node:test';
import type mysql from 'mysql2/promise';
import { executeIosBookingAction } from '../services/ios-actions.service.js';
import type { IosAuthContext } from '../services/ios-auth.service.js';
import type { SettleLegacyOrderBridgeDeps } from '../services/ios-legacy-bridge.service.js';
import { createInMemoryConfigStore, createOverrideRepository } from '../services/ios-overrides.service.js';

const cvl: IosAuthContext = { id: 1, legacyStaffId: 21, displayName: 'CVL', role: 'cvl', careerTier: 'CVL' };
const bookingId = 301301;
const done = '/order/service/done';
const payment = '/order/payment/update';
const billing = { paymentMethod: 'VIETQR', grandTotal: 108000 };

function createQueueScenario(initialState: string, serviceIds = [101]) {
  const repo = createOverrideRepository(createInMemoryConfigStore());
  const calls: string[] = [];
  const returnedToQueue: string[] = [];
  let state = initialState;
  let rejectDone = false;
  const deps: Partial<SettleLegacyOrderBridgeDeps> = {
    getPool: () => ({}) as mysql.Pool,
    resolveCatalog: async () => ({
      orderExists: true,
      orderId: bookingId,
      customerUserId: 31,
      clientStoreId: 6,
      currentOrderState: state,
      existingOrderServiceIds: serviceIds,
      upperService: {
        serviceId: 115,
        serviceGroup: 'LashesTop',
        singlePriceId: 10,
        singlePriceAmount: 100000,
        balancePriceId: 11,
        staffSurveySetId: 3,
        customerSurveySetId: 4,
      },
      products: [],
      staffFiveStarSurveyAnswers: {},
      customerHappySurveyAnswers: {},
    }),
    resolveAuthToken: async () => ({ authUserId: 21, loginToken: 'mock' }),
    callEndpoint: async (path, payload) => {
      calls.push(path);
      if (path === '/order/booking/consultation') state = 'Consultation';
      if (path === done) {
        if (rejectDone) return { ok: false, status: '0', code: '1', message: 'retry' };
        state = 'ServiceCompleted';
        returnedToQueue.push(payload.assigned_staff_id + '/' + payload.order_service_id);
      }
      if (path === '/order/booking/check-out/product') state = 'CheckOut';
      return { ok: true, status: '1', code: '0000', message: 'OK' };
    },
  };

  async function act(action: string, fields: Record<string, unknown> = {}) {
    const result = await executeIosBookingAction(cvl, { bookingId, action, ...fields }, repo, deps);
    assert.equal(result.statusCode, 200);
    return result.payload;
  }
  function setRejectDone(reject: boolean) {
    rejectDone = reject;
  }
  return { act, calls, returnedToQueue, repo, setRejectDone };
}

test('CVL returns to the queue once at ServiceCompleted, through retries, survey and settlement', async () => {
  const { act, calls, returnedToQueue } = createQueueScenario('ServiceEnd');
  await act('UPDATE_PROGRESS', { orderState: 'Service Completed' });
  assert.deepEqual(returnedToQueue, ['21/101']);
  await act('UPDATE_PROGRESS', { orderState: 'Service Completed' });
  await act('COMPLETE_SURVEY', { survey: { rating: 5 } });
  await act('SAVE_UPSELL_AND_CHECKOUT');
  const result = await act('COMPLETE_ORDER', { billing });
  assert.equal(result.settlementStatus, 'SETTLED_COMPLETED');
  assert.ok(calls.includes(payment));
  assert.ok(calls.includes('/order/booking/generate/report'));
  assert.ok(!calls.includes('/order/booking/consultation'));
  assert.deepEqual(returnedToQueue, ['21/101']);
});

test('Legacy completion protects the existing queue slot without a local progress snapshot', async () => {
  for (const state of ['ServiceCompleted', 'Service Completed', 'CheckOut', 'Check-out']) {
    const { act, calls } = createQueueScenario(state);
    await act('UPDATE_PROGRESS', { orderState: 'Service Completed' });
    const result = await act('COMPLETE_ORDER', { billing });
    assert.equal(result.settlementStatus, 'SETTLED_COMPLETED', state);
    assert.ok(!calls.includes(done), state);
    assert.ok(calls.includes(payment), state);
  }
});

test('A saved completion from an older booking prevents a duplicate when the legacy snapshot lags', async () => {
  const { act, calls, repo } = createQueueScenario('ServiceEnd');
  await repo.saveBookingOverride(bookingId, {
    assignedStaffId: 21,
    progress: { lastLegacyUpperState: 'ServiceEnd', lastLegacyProgressState: 'ServiceCompleted' },
  });
  await act('UPDATE_PROGRESS', { orderState: 'Service Completed' });
  assert.equal((await act('COMPLETE_ORDER', { billing })).settlementStatus, 'SETTLED_COMPLETED');
  assert.ok(!calls.includes(done));
  assert.ok(calls.includes(payment));
});

test('Counter payment edits and switching to VietQR preserve the CVL queue position', async () => {
  const { act, calls } = createQueueScenario('CheckOut');
  for (const paymentMethod of ['CASH', 'POS']) {
    const result = await act('COMPLETE_ORDER', { billing: { ...billing, paymentMethod } });
    assert.equal(result.settlementStatus, 'PENDING_COUNTER_SETTLEMENT');
    assert.ok(!calls.includes(payment));
  }
  assert.equal((await act('COMPLETE_ORDER', { billing })).settlementStatus, 'SETTLED_COMPLETED');
  assert.ok(!calls.includes(done));
  assert.equal(calls.filter((path) => path === payment).length, 1);
});

test('Settlement recovers only the unfinished under-lash round', async () => {
  const { act, repo, returnedToQueue } = createQueueScenario('ServiceEnd', [101, 102]);
  await repo.saveBookingOverride(bookingId, {
    assignedStaffId: 21,
    progress: { lastLegacyUpperState: 'ServiceCompleted', lastLegacyUnderState: 'ServiceEnd' },
  });
  const result = await act('COMPLETE_ORDER', { billing });
  assert.equal(result.settlementStatus, 'SETTLED_COMPLETED');
  assert.deepEqual(returnedToQueue, ['21/102']);
});

test('Failed service completion stays retryable and blocks premature checkout and payment', async () => {
  const { act, calls, returnedToQueue, setRejectDone } = createQueueScenario('ServiceEnd');
  setRejectDone(true);
  assert.equal((await act('SAVE_UPSELL_AND_CHECKOUT')).legacyStepSyncStatus, 'DEFERRED');
  assert.equal((await act('COMPLETE_ORDER', { billing })).settlementStatus, 'BRIDGE_DEFERRED');
  assert.ok(!calls.includes('/order/booking/check-out/product'));
  assert.ok(!calls.includes(payment));
  setRejectDone(false);
  assert.equal((await act('COMPLETE_ORDER', { billing })).settlementStatus, 'SETTLED_COMPLETED');
  assert.deepEqual(returnedToQueue, ['21/101']);
});
