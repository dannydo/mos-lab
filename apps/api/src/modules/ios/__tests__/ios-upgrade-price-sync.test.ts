import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBookingEffectiveUpgradePrice, resolveEffectiveUpgradePrice } from '@mos-lab/shared';
import { mapLiveOrdersToBookings } from '../services/ios-bookings-mapper.service.js';
import { createEmptyCustomerEnrichmentContext, type RawIosOrderSnapshot } from '../services/ios-bookings-sql.service.js';
import { buildSaveUpsellOverride, syncOverrideUpgradePriceFromComboState } from '../services/ios-action-wallet.helper.js';

test('MOS-BUG-285: resolveEffectiveUpgradePrice reconciles stale consultation upgradePrice against comboRedemption', () => {
  assert.equal(
    resolveEffectiveUpgradePrice({
      servicePrice: 1440000,
      upgradePrice: 910000,
      serviceName: 'Ivylight 3L-5L 1440K (90 nhịp)',
      serviceType: 'Normal',
      comboRedemption: {
        balanceId: 82589,
        redeemSession: true,
        comboName: '❖ Hyperlight 880 10+6',
        upgradeVolumeSurcharge: 560000,
        totalCustomerPayToday: 560000,
      },
    }),
    560000
  );

  // Zero-surcharge combo redemption overrides stale upgradePrice to 0
  assert.equal(
    resolveEffectiveUpgradePrice({
      servicePrice: 550000,
      upgradePrice: 200000,
      comboRedemption: {
        balanceId: 81170,
        redeemSession: true,
        totalCustomerPayToday: 0,
      },
    }),
    0
  );

  // New combo waiving today's service overrides stale upgradePrice to 0
  assert.equal(
    resolveEffectiveUpgradePrice({
      servicePrice: 1440000,
      upgradePrice: 910000,
      selectedCombo: { todaySingleServiceWaived: true },
    }),
    0
  );

  // Combo redemption + paid under lash adds 390K under lash list price
  assert.equal(
    resolveEffectiveUpgradePrice({
      servicePrice: 1830000,
      upgradePrice: 910000,
      hasUnderMink: true,
      underMinkServiceType: 'Normal',
      hasUnderMinkCombo: false,
      comboRedemption: {
        balanceId: 82589,
        redeemSession: true,
        totalCustomerPayToday: 560000,
      },
    }),
    950000
  );

  // Skip upper combo ignores comboRedemption and retains non-combo upgradePrice
  assert.equal(
    resolveBookingEffectiveUpgradePrice({
      servicePrice: 1440000,
      upgradePrice: 910000,
      skipUpperCombo: true,
      comboRedemption: {
        balanceId: 82589,
        redeemSession: true,
        comboName: '❖ Hyperlight 880 10+6',
        deductedBucket: 'PAID_NEW',
        typeConversionSurcharge: 0,
        upgradeVolumeSurcharge: 560000,
        totalCustomerPayToday: 560000,
        recognizedRevenueToday: 1440000,
        remainingAfterToday: 9,
        explanation: 'Trừ 1 lượt Nối mới',
        totalSessions: 11,
        paidRemaining: 7,
        bonusRemaining: 2,
      },
    }),
    910000
  );
});

test('MOS-BUG-285: mapLiveOrdersToBookings normalizes stale 910K upgradePrice to 560K matching billing & receipt', () => {
  const order: RawIosOrderSnapshot = {
    id: 340714,
    order_number: '69',
    order_state: 'Completed',
    booking_date_start: '2026-12-04 12:00:00',
    booking_duration_minute: 66,
    total_price: 604800,
    os_service_price: 0,
    client_store_id: 16,
    booking_note: '4/12 ib nhắc lịch',
    user_id: 32516,
    combo_sale_required: 0,
    is_new: 0,
    promotion_id: null,
    customer_name: 'Hiền',
    customer_phone: '0909123456',
    customer_avatar: null,
    booker_name: 'Booker',
    booker_avatar: null,
    service_name: 'Ivylight 3L-5L 1440K (90 nhịp)',
    service_key: 'ivylight_5l_1440',
    is_temporary: 0,
    service_type: 'Normal',
    staff_name: 'HânEmBé',
    staff_avatar: null,
    assigned_staff_id: 47510,
    booked_staff_id: null,
    check_in_staff_id: 34295,
    check_out_staff_id: 47510,
    check_in_staff_name: 'Thục Nghi',
    check_in_staff_avatar: null,
    check_out_staff_name: 'HânEmBé',
    check_out_staff_avatar: null,
    total_visits: 69,
    legacy_tip_amount: 50000,
  };

  const customerContext = createEmptyCustomerEnrichmentContext();
  customerContext.comboWalletsMap.set(32516, [
    {
      balanceId: 82589,
      serviceGroup: 'upper',
      remainingSessions: 9,
      normalRemaining: 3,
      retainRemaining: 6,
      comboName: '❖ Hyperlight 880 10+6',
      dateExpired: '2027-04-14',
      isFrozen: false,
      isExpired: false,
      isExpiringSoon: false,
      daysRemaining: 130,
      avgDaysPerSession: 30,
      expiryState: 'ACTIVE',
    },
  ]);

  const mapped = mapLiveOrdersToBookings({
    orders: [order],
    customerContext,
    overrides: {
      '340714': {
        customerId: 32516,
        selectedUpperComboBalanceId: 82589,
        serviceName: 'Ivylight 3L-5L 1440K (90 nhịp)',
        servicePrice: 1440000,
        serviceType: 'Normal',
        status: 'DONE',
        orderState: 'Completed',
        upgradePrice: 910000,
        comboRedemption: {
          balanceId: 82589,
          redeemSession: true,
          comboName: '❖ Hyperlight 880 10+6',
          deductedBucket: 'PAID_NEW',
          typeConversionSurcharge: 0,
          upgradeVolumeSurcharge: 560000,
          totalCustomerPayToday: 560000,
          remainingAfterToday: 9,
        },
        billing: {
          subtotal: 560000,
          vatRate: 0.08,
          vatAmount: 44800,
          serviceTotal: 560000,
          comboTotal: 0,
          productTotal: 0,
          paymentMethod: 'VIETQR',
          settlementStatus: 'SETTLED_COMPLETED',
          tipAmount: 50000,
          grandTotal: 654800,
        },
      },
    },
    customerAvatarMap: {},
    storeId: 16,
    targetDate: '2026-12-04',
    todayVn: '2026-12-04',
    activeStaffId: 47510,
    canViewFullPhone: false,
  });

  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].upgradePrice, 560000);
  assert.equal(mapped[0].billing?.serviceTotal, 560000);
  assert.equal(mapped[0].billing?.vatAmount, 44800);
  assert.equal(mapped[0].billing?.tipAmount, 50000);
  assert.equal(mapped[0].billing?.grandTotal, 654800);
});

test('MOS-BUG-285: buildSaveUpsellOverride & syncOverrideUpgradePriceFromComboState clear stale 910K upgradePrice', () => {
  const synced = buildSaveUpsellOverride({
    current: {
      servicePrice: 1440000,
      serviceType: 'Normal',
      upgradePrice: 910000,
    },
    walletSelectionPatch: { selectedUpperComboBalanceId: 82589, skipUpperCombo: false },
    body: {
      comboRedemption: {
        balanceId: 82589,
        redeemSession: true,
        upgradeVolumeSurcharge: 560000,
        totalCustomerPayToday: 560000,
      },
    },
    actorStaffId: 47510,
    actorStaffName: 'HânEmBé',
    actorStaffTier: 'CVL',
  });
  assert.equal(synced.upgradePrice, 560000);

  const waived = syncOverrideUpgradePriceFromComboState({
    servicePrice: 1440000,
    upgradePrice: 910000,
    selectedCombo: { id: 'pkg-1', name: 'New Combo', price: 4880000, sessions: 5, todaySingleServiceWaived: true },
  });
  assert.equal(waived.upgradePrice, 0);
});
