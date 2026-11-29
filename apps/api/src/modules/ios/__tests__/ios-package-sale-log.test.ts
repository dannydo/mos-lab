import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateComboPurchaseExpiry,
  isPackageSaleOnlyBooking,
  resolveCheckoutTipBaseAmount,
  resolveEffectiveServiceTotal,
} from '@mos-lab/shared';
import { FastifyInstance } from 'fastify';
import { IosAuthContext } from '../services/ios-auth.service.js';
import { createIosDualModeBooking } from '../services/ios-booking-create.service.js';
import { computeCanonicalCvRotationPoints } from '../services/ios-cv-points.helper.js';
import { buildLegacyOrderPayloads, LegacyOrderCatalogSnapshot } from '../services/ios-legacy-payload.mapper.js';
import { resolveEffectiveLegacyWalletFlags } from '../services/ios-legacy-wallet-reconciler.service.js';
import { createInMemoryConfigStore } from '../services/ios-overrides.service.js';

const CVL_ACTOR: IosAuthContext = {
  id: 101,
  legacyStaffId: 46272,
  clientStoreId: 6,
  username: 'thao_ly',
  displayName: 'Thảo Ly',
  role: 'cvl',
  careerTier: 'CVL',
  teamCodes: ['WINGS_CVL'],
};

function createLogCatalogSnapshot(): LegacyOrderCatalogSnapshot {
  return {
    orderExists: true,
    orderId: 339991,
    customerUserId: 88991,
    clientStoreId: 6,
    currentOrderState: 'CheckIn',
    promotionId: null,
    userUrlId: null,
    existingOrderServiceIds: [501001],
    upperService: {
      serviceId: 77,
      serviceGroup: 'LashesTop',
      singlePriceId: 770,
      singlePriceAmount: 770000,
      balancePriceId: 771,
      logPriceId: 1505,
      staffSurveySetId: 3,
      customerSurveySetId: 4,
    },
    upperCombo: {
      serviceId: 77,
      servicePriceId: 901,
      comboPriceAmount: 1760000,
    },
    products: [],
    staffFiveStarSurveyAnswers: {},
    customerHappySurveyAnswers: {},
  };
}

describe('MOS-BUG-277: Bán gói không làm mi (Lịch Log)', () => {
  it('shared pricing, expiry, and CV rotation helpers enforce 0đ service and 100% untouched sessions', () => {
    assert.equal(isPackageSaleOnlyBooking({ serviceType: 'Log' }), true);
    assert.equal(isPackageSaleOnlyBooking({ isPackageSaleOnly: true }), true);
    assert.equal(isPackageSaleOnlyBooking({ serviceType: 'Normal' }), false);

    assert.equal(
      resolveEffectiveServiceTotal({
        servicePrice: 770000,
        upgradePrice: 110000,
        serviceType: 'Log',
        isPackageSaleOnly: true,
        selectedCombo: { price: 1760000, todaySingleServiceWaived: true },
      }),
      0
    );

    const tipBase = resolveCheckoutTipBaseAmount({
      servicePrice: 770000,
      effectiveServiceCharge: 0,
      serviceType: 'Log',
      isPackageSaleOnly: true,
      cartProducts: [{ price: 480000, quantity: 1 }],
    });
    assert.equal(tipBase.serviceRetailValue, 0);
    assert.equal(tipBase.tipBaseAmount, 480000);

    const cvPoints = computeCanonicalCvRotationPoints({
      serviceType: 'Log',
      serviceName: 'Lịch Log Bán Gói (Không làm mi)',
      material: 'HyperLight',
      volume: '4X',
      count: '70 fan',
    });
    assert.equal(cvPoints.totalPoints, 0);

    // Expiry Group A (no existing combo): exact validityMonths, 0 deducted, no +21N retail bonus
    const freshExpiry = calculateComboPurchaseExpiry({
      todayDate: '2026-11-29',
      newComboValidityMonths: 3,
      newComboNormalCount: 2,
      newComboRetainCount: 2,
      todayUsageMode: 'USE_NEW_COMBO',
      isPackageSaleOnly: true,
    });
    assert.equal(freshExpiry.formulaCode, 'NEW_PACKAGE_SALE_LOG');
    assert.equal(freshExpiry.dateExpired, '2027-02-28');
    assert.equal(freshExpiry.retailVoucherBonusDays, 0);
    assert.equal(freshExpiry.combinedTotalAfterToday, 4);

    // Expiry Group B2 (early renewal): +1M bonus without +21N, 0 deducted
    const renewExpiry = calculateComboPurchaseExpiry({
      todayDate: '2026-11-29',
      newComboValidityMonths: 3,
      newComboNormalCount: 2,
      newComboRetainCount: 2,
      todayUsageMode: 'RETAIL_OR_VOUCHER',
      isPackageSaleOnly: true,
      existingCombo: { normalRemaining: 1, retainRemaining: 1, dateExpired: '2026-12-10' },
    });
    assert.equal(renewExpiry.formulaCode, 'RENEW_PACKAGE_SALE_LOG_PLUS_1M');
    assert.equal(renewExpiry.earlyRenewalBonusMonths, 1);
    assert.equal(renewExpiry.retailVoucherBonusDays, 0);
    assert.equal(renewExpiry.combinedTotalAfterToday, 6);
  });

  it('wallet reconciler & legacy payload mapper pick logPriceId and never redeem or deduct sessions', () => {
    const walletFlags = resolveEffectiveLegacyWalletFlags({
      serviceType: 'Log',
      isPackageSaleOnly: true,
      selectedUpperComboBalanceId: 501,
      selectedUnderComboBalanceId: 601,
      isComboLive: true,
      hasUnderMinkCombo: true,
      comboRedemption: { balanceId: 501, redeemSession: true },
    });
    assert.equal(walletFlags.skipUpperCombo, true);
    assert.equal(walletFlags.skipUnderCombo, true);
    assert.equal(walletFlags.selectedUpperBalanceId, null);
    assert.equal(walletFlags.effectiveRedeemUpper, false);

    const payloads = buildLegacyOrderPayloads({
      orderId: 339991,
      assignedStaffId: 46272,
      billing: {
        paymentMethod: 'VIETQR',
        paymentBreakdown: { vietqrAmount: 1900800, posAmount: 0, cashAmount: 0 },
      },
      servicePrice: 770000,
      serviceType: 'Log',
      isPackageSaleOnly: true,
      isComboLive: true,
      hasUnderMink: true,
      serviceName: 'Lịch Log Bán Gói (Không làm mi)',
      selectedCombo: {
        id: 'hyper-4x-770-4t1',
        name: 'Combo HyperLight 4X 770 (4 tặng 1)',
        price: 1760000,
        todaySingleServiceWaived: true,
        sessions: 4,
      },
      comboRedemption: { balanceId: 501, redeemSession: true },
      cartProducts: [],
      catalog: createLogCatalogSnapshot(),
      settlementActorTier: 'CVL',
    });

    assert.equal(payloads.selectedService.length, 1);
    assert.equal(payloads.selectedService[0].service_price_id, '1505');
    assert.deepEqual(payloads.selectedService[0].service_price_ids, ['1505']);
    assert.equal(payloads.selectedService[0].discount_amount, '0');
    assert.equal(payloads.selectedService[0].upgrade_price, '0');
    assert.equal(payloads.selectedServiceCombo.length, 1);
    assert.equal(payloads.subtotal, 1760000);
    assert.equal(payloads.vatAmount, 140800);
    assert.equal(payloads.grandTotal, 1900800);
  });

  it('createIosDualModeBooking in simulation mode creates Log booking jumping straight to Step 12', async () => {
    const store = createInMemoryConfigStore();
    const res = await createIosDualModeBooking(
      {} as FastifyInstance,
      CVL_ACTOR,
      {
        simulationMode: true,
        storeId: 6,
        date: '2026-11-29',
        timeSlot: '14:30',
        customerMode: 'NEW',
        customerName: 'Chị Thảo Log',
        serviceId: 77,
        serviceType: 'Log',
        isPackageSaleOnly: true,
        servicePrice: 0,
        serviceDuration: 15,
      },
      store
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.success, true);
    assert.equal(res.payload.booking?.serviceType, 'Log');
    assert.equal(res.payload.booking?.isPackageSaleOnly, true);
    assert.equal(res.payload.booking?.servicePrice, 0);
    assert.equal(res.payload.booking?.status, 'SERVICING');
    assert.equal(res.payload.booking?.progress?.currentStep, 12);
  });
});
