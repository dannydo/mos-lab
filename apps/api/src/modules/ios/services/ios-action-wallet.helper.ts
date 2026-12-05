import { resolveEffectiveUpgradePrice, SafeAny } from '@mos-lab/shared';
import { BookingOverrideRecord } from './ios-overrides.service.js';

export const MUTATIVE_ACTIONS_AFTER_SETTLE = new Set([
  'CHECK_IN',
  'SELECT_COMBO_WALLET',
  'SAVE_CONSULTATION',
  'SAVE_CONSULTATION_DRAFT',
  'ASSIGN_STAFF',
  'START_TIMER',
  'FINISH_TIMER',
  'SAVE_PHOTO',
  'NEXT_SERVICE_ROUND',
  'ADD_UNDER_LASH_ROUND',
  'SAVE_SURVEY',
  'UPDATE_CART_PRODUCTS',
  'SAVE_PROMOTION',
  'SAVE_PRE_CHECKOUT_PAYMENT',
  'SAVE_TIP',
]);

export function extractComboWalletSelectionPatch(body: SafeAny, current: BookingOverrideRecord): BookingOverrideRecord {
  const hasUpperId = body?.selectedUpperComboBalanceId !== undefined;
  const hasUnderId = body?.selectedUnderComboBalanceId !== undefined;
  const hasSkipUpper = body?.skipUpperCombo !== undefined;
  const hasSkipUnder = body?.skipUnderCombo !== undefined;

  const selectedUpperComboBalanceId = hasUpperId
    ? body.selectedUpperComboBalanceId && Number(body.selectedUpperComboBalanceId) > 0
      ? Number(body.selectedUpperComboBalanceId)
      : null
    : current.selectedUpperComboBalanceId;
  const selectedUnderComboBalanceId = hasUnderId
    ? body.selectedUnderComboBalanceId && Number(body.selectedUnderComboBalanceId) > 0
      ? Number(body.selectedUnderComboBalanceId)
      : null
    : current.selectedUnderComboBalanceId;
  const skipUpperCombo = hasSkipUpper ? Boolean(body.skipUpperCombo) : current.skipUpperCombo;
  const skipUnderCombo = hasSkipUnder ? Boolean(body.skipUnderCombo) : current.skipUnderCombo;

  return {
    ...(selectedUpperComboBalanceId !== undefined ? { selectedUpperComboBalanceId } : {}),
    ...(selectedUnderComboBalanceId !== undefined ? { selectedUnderComboBalanceId } : {}),
    ...(skipUpperCombo !== undefined ? { skipUpperCombo } : {}),
    ...(skipUnderCombo !== undefined ? { skipUnderCombo } : {}),
  };
}

export function syncOverrideUpgradePriceFromComboState(override: BookingOverrideRecord): BookingOverrideRecord {
  const nextUpgradePrice = resolveEffectiveUpgradePrice({
    servicePrice: override.servicePrice,
    upgradePrice: override.upgradePrice,
    serviceName: override.serviceName,
    serviceType: override.serviceType,
    isPackageSaleOnly: override.isPackageSaleOnly,
    skipUpperCombo: Boolean(override.skipUpperCombo),
    hasUnderMink: override.attributes?.hasUnderMink,
    underMinkServiceType: override.attributes?.underMinkServiceType,
    hasUnderMinkCombo: Boolean(override.hasUnderMinkCombo),
    selectedCombo: override.selectedCombo,
    selectedUnderCombo: override.selectedUnderCombo,
    comboRedemption: override.skipUpperCombo ? null : override.comboRedemption,
  });
  return { ...override, upgradePrice: nextUpgradePrice };
}

export function buildSelectComboWalletOverride(params: {
  current: BookingOverrideRecord;
  effectiveCustomerId: number;
  walletSelectionPatch: BookingOverrideRecord;
  body: SafeAny;
}): BookingOverrideRecord {
  const { current, effectiveCustomerId, walletSelectionPatch, body } = params;
  const next: BookingOverrideRecord = {
    ...current,
    ...(effectiveCustomerId > 0 ? { customerId: effectiveCustomerId } : {}),
    ...walletSelectionPatch,
    ...(body.comboRedemption !== undefined ? { comboRedemption: body.comboRedemption } : {}),
    ...(body.selectedCombo !== undefined ? { selectedCombo: body.selectedCombo } : {}),
    ...(body.selectedUnderCombo !== undefined ? { selectedUnderCombo: body.selectedUnderCombo } : {}),
    ...(body.serviceName !== undefined ? { serviceName: body.serviceName } : {}),
    ...(body.servicePrice !== undefined ? { servicePrice: body.servicePrice } : {}),
    ...(body.serviceType !== undefined ? { serviceType: body.serviceType } : {}),
    ...(body.upgradePrice !== undefined ? { upgradePrice: body.upgradePrice } : {}),
    ...(body.hasUnderMinkCombo !== undefined ? { hasUnderMinkCombo: Boolean(body.hasUnderMinkCombo) } : {}),
    comboWalletUpdatedAt: new Date().toISOString(),
  };
  return body.upgradePrice !== undefined ? next : syncOverrideUpgradePriceFromComboState(next);
}

export function buildSaveUpsellOverride(params: {
  current: BookingOverrideRecord;
  walletSelectionPatch: BookingOverrideRecord;
  body: SafeAny;
  actorStaffId: number;
  actorStaffName: string;
  actorStaffTier: string;
}): BookingOverrideRecord {
  const { current, walletSelectionPatch, body, actorStaffId, actorStaffName, actorStaffTier } = params;
  const next: BookingOverrideRecord = {
    ...current,
    ...walletSelectionPatch,
    orderState: 'Check-out',
    checkOutStaffId: actorStaffId,
    checkOutStaffName: actorStaffName,
    checkOutStaffTier: actorStaffTier,
    cartProducts: body.cartProducts !== undefined ? body.cartProducts : current.cartProducts,
    selectedCombo: body.selectedCombo !== undefined ? body.selectedCombo : current.selectedCombo,
    selectedUnderCombo: body.selectedUnderCombo !== undefined ? body.selectedUnderCombo : current.selectedUnderCombo,
    comboRedemption: body.comboRedemption !== undefined ? body.comboRedemption : current.comboRedemption,
    ...(body.hasUnderMinkCombo !== undefined ? { hasUnderMinkCombo: Boolean(body.hasUnderMinkCombo) } : {}),
    checkedOutAt: new Date().toISOString(),
  };
  return syncOverrideUpgradePriceFromComboState(next);
}
