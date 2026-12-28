import {
  isIosFalBooking,
  isIosFalServiceType,
  isPackageSaleOnlyBooking,
  resolveServicePriceSplit,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  resolveEffectiveUpgradePrice,
  SafeAny,
} from '@mos-lab/shared';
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

export function consultationPricingPatch(body: SafeAny, current: BookingOverrideRecord): BookingOverrideRecord {
  const sku = body.skuPricing;
  const serviceType = sku?.serviceType || current.serviceType;
  const serviceName = sku?.skuName || current.serviceName;
  const servicePrice = sku?.skuPrice ?? current.servicePrice;
  if (isIosFalServiceType(serviceType) && !isPackageSaleOnlyBooking(current)) {
    const attrs = { ...current.attributes, ...body.attributes };
    const { underServicePrice } = resolveServicePriceSplit({
      servicePrice,
      serviceName,
      hasUnderMink: attrs.hasUnderMink,
      underMinkServiceType: attrs.underMinkServiceType,
    });
    return {
      serviceType,
      serviceName,
      isPackageSaleOnly: false,
      servicePrice: attrs.hasUnderMink ? underServicePrice : 0,
      comboRedemption: null,
      upgradePrice: 0,
      cvRotationPoints: attrs.hasUnderMink ? (sku?.cvPoints ?? 0) : 0,
      cvRotationBreakdown: sku?.cvBreakdown,
    };
  }
  return {
    serviceType,
    serviceName,
    servicePrice,
    comboRedemption: body.comboRedemption !== undefined ? body.comboRedemption : current.comboRedemption,
    ...(body.action === 'SAVE_CONSULTATION_DRAFT' && !isIosFalBooking(current)
      ? {}
      : {
          upgradePrice: sku?.upgradePrice ?? current.upgradePrice,
          cvRotationPoints: sku?.cvPoints ?? current.cvRotationPoints,
          cvRotationBreakdown: sku?.cvBreakdown ?? current.cvRotationBreakdown,
        }),
  };
}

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

export function extractMultiComboOverridePatch(body: SafeAny, current: BookingOverrideRecord): BookingOverrideRecord {
  const hasUpperArray = body?.selectedCombos !== undefined;
  const hasUpperSingle = body?.selectedCombo !== undefined;
  const upperCombos = hasUpperArray
    ? normalizeSelectedUpperCombos({ selectedCombos: Array.isArray(body.selectedCombos) ? body.selectedCombos : [] })
    : hasUpperSingle
      ? normalizeSelectedUpperCombos({ selectedCombo: body.selectedCombo })
      : normalizeSelectedUpperCombos(current);

  const hasUnderArray = body?.selectedUnderCombos !== undefined;
  const hasUnderSingle = body?.selectedUnderCombo !== undefined;
  const underCombos = hasUnderArray
    ? normalizeSelectedUnderCombos({
        selectedUnderCombos: Array.isArray(body.selectedUnderCombos) ? body.selectedUnderCombos : [],
      })
    : hasUnderSingle
      ? normalizeSelectedUnderCombos({ selectedUnderCombo: body.selectedUnderCombo })
      : normalizeSelectedUnderCombos(current);

  const nextUpperPrimary =
    hasUpperArray || hasUpperSingle ? (upperCombos[0] ?? null) : (current.selectedCombo ?? upperCombos[0] ?? null);
  const nextUnderPrimary =
    hasUnderArray || hasUnderSingle ? (underCombos[0] ?? null) : (current.selectedUnderCombo ?? underCombos[0] ?? null);

  return {
    selectedCombo: nextUpperPrimary,
    selectedCombos: upperCombos,
    selectedUnderCombo: nextUnderPrimary,
    selectedUnderCombos: underCombos,
  };
}

export function syncOverrideUpgradePriceFromComboState(override: BookingOverrideRecord): BookingOverrideRecord {
  const upperCombos = normalizeSelectedUpperCombos(override);
  const underCombos = normalizeSelectedUnderCombos(override);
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
    selectedCombo: upperCombos[0] ?? override.selectedCombo,
    selectedUnderCombo: underCombos[0] ?? override.selectedUnderCombo,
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
  const comboPatch = extractMultiComboOverridePatch(body, current);
  const next: BookingOverrideRecord = {
    ...current,
    ...(effectiveCustomerId > 0 ? { customerId: effectiveCustomerId } : {}),
    ...walletSelectionPatch,
    ...(body.comboRedemption !== undefined ? { comboRedemption: body.comboRedemption } : {}),
    ...comboPatch,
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
  const comboPatch = extractMultiComboOverridePatch(body, current);
  const next: BookingOverrideRecord = {
    ...current,
    ...walletSelectionPatch,
    orderState: 'Check-out',
    checkOutStaffId: actorStaffId,
    checkOutStaffName: actorStaffName,
    checkOutStaffTier: actorStaffTier,
    cartProducts: body.cartProducts !== undefined ? body.cartProducts : current.cartProducts,
    ...comboPatch,
    comboRedemption: body.comboRedemption !== undefined ? body.comboRedemption : current.comboRedemption,
    ...(body.hasUnderMinkCombo !== undefined ? { hasUnderMinkCombo: Boolean(body.hasUnderMinkCombo) } : {}),
    checkedOutAt: new Date().toISOString(),
  };
  return syncOverrideUpgradePriceFromComboState(next);
}
