import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEffectiveServiceTotal } from '@mos-lab/shared';
import { createIosDualModeBooking } from '../services/ios-booking-create.service.js';
import { computeCanonicalCvRotationPoints } from '../services/ios-cv-points.helper.js';
import { buildLegacyOrderPayloads } from '../services/ios-legacy-payload.mapper.js';
import { createOverrideRepository, type CrmConfigStoreAdapter } from '../services/ios-overrides.service.js';
import type { IosAuthContext } from '../services/ios-auth.service.js';

function makeMemoryStore(): CrmConfigStoreAdapter {
  const map = new Map<string, string>();
  return {
    getOne: async (key: string) => map.get(key) ?? null,
    getMany: async (keys: string[]) => {
      const out = new Map<string, string>();
      for (const k of keys) {
        const v = map.get(k);
        if (v !== undefined) out.set(k, v);
      }
      return out;
    },
    getByPrefix: async (prefix: string) => {
      const out = new Map<string, string>();
      for (const [k, v] of map.entries()) {
        if (k.startsWith(prefix)) out.set(k, v);
      }
      return out;
    },
    upsert: async (key: string, val: string) => {
      map.set(key, val);
    },
    remove: async (key: string) => {
      map.delete(key);
    },
    removeByPrefix: async (prefix: string) => {
      for (const k of Array.from(map.keys())) {
        if (k.startsWith(prefix)) map.delete(k);
      }
    },
  };
}

const cvlActor: IosAuthContext = {
  id: 35,
  username: 'hanembe',
  displayName: 'HânEmBé',
  role: 'cv_plus',
  careerTier: 'CVL',
  legacyStaffId: 52648,
  clientStoreId: 6,
  teamCodes: ['CVL'],
  isTrainingMentee: false,
};

test('createIosDualModeBooking preserves Removal serviceType, 100.000đ price, and 30m duration in Simulation Mode', async () => {
  const store = makeMemoryStore();
  const res = await createIosDualModeBooking(
    null,
    cvlActor,
    {
      simulationMode: true,
      customerMode: 'NEW',
      customerName: 'Chị Thảo Mi',
      serviceId: 8,
      serviceName: 'Tháo Mi (Removal)',
      serviceType: 'Removal',
      servicePrice: 100000,
      serviceDuration: 30,
      date: '2026-12-02',
      timeSlot: '15:00',
    },
    store
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.booking?.serviceType, 'Removal');
  assert.equal(res.payload.booking?.serviceName, 'Tháo Mi (Removal)');
  assert.equal(res.payload.booking?.servicePrice, 100000);
  assert.equal(res.payload.booking?.serviceDuration, 30);
});

test('resolveEffectiveServiceTotal and computeCanonicalCvRotationPoints handle Removal without combo waiver', () => {
  const total = resolveEffectiveServiceTotal({
    servicePrice: 100000,
    upgradePrice: 200000,
    serviceName: 'Tháo Mi (Removal)',
    serviceType: 'Removal',
    isComboLive: true,
    selectedCombo: { price: 2310000, todaySingleServiceWaived: true },
  });
  assert.equal(total, 100000);

  const pts = computeCanonicalCvRotationPoints({
    serviceType: 'Removal',
    serviceName: 'Tháo Mi (Removal)',
  });
  assert.equal(pts.totalPoints, 0);
});

test('buildLegacyOrderPayloads uses singlePriceId (not balancePriceId) for Removal even when customer has active combo', () => {
  const payloads = buildLegacyOrderPayloads({
    orderId: 999123,
    assignedStaffId: 52648,
    serviceType: 'Removal',
    serviceName: 'Tháo Mi (Removal)',
    servicePrice: 100000,
    isComboLive: true,
    catalog: {
      orderExists: true,
      orderId: 999123,
      customerUserId: 272829,
      clientStoreId: 6,
      currentOrderState: 'Check-in',
      existingOrderServiceIds: [5001],
      upperService: {
        serviceId: 8,
        serviceGroup: 'LashesTop',
        singlePriceId: 8,
        singlePriceAmount: 100000,
        balancePriceId: 8,
        staffSurveySetId: 4,
        customerSurveySetId: 1,
      },
      products: [],
      staffFiveStarSurveyAnswers: {},
      customerHappySurveyAnswers: {},
    },
  });

  assert.equal(payloads.selectedService[0].service_id, '8');
  assert.equal(payloads.selectedService[0].service_price_id, '8');
  assert.equal(payloads.subtotal, 100000);
  assert.equal(payloads.vatAmount, 8000);
  assert.equal(payloads.grandTotal, 108000);
  assert.ok(createOverrideRepository);
});
