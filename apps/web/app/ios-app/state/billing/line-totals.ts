import {
  calculateIosItemizedPromotionDiscounts,
  isIosFalBooking,
  isPackageSaleOnlyBooking,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  resolveActiveBookingComboWallets,
  resolveBookingEffectiveUpgradePrice,
  resolveEffectiveServiceTotal,
  sumSelectedCombosPrice,
  type IosPromotionOption,
} from '@mos-lab/shared';
import type { BookingItem } from '../mockData';

/**
 * Computes fresh service, combo, product, subtotal, itemized promotion discounts, and VAT totals from a booking's
 * active items so re-checking out an already-billed booking never freezes stale totals.
 */
export function computeFreshBillingLineTotals(
  booking: Pick<
    BookingItem,
    | 'servicePrice'
    | 'upgradePrice'
    | 'serviceName'
    | 'serviceType'
    | 'isPackageSaleOnly'
    | 'attributes'
    | 'comboLiveStatus'
    | 'underMinkComboStatus'
    | 'comboWallets'
    | 'selectedUpperComboBalanceId'
    | 'selectedUnderComboBalanceId'
    | 'skipUpperCombo'
    | 'skipUnderCombo'
    | 'cartProducts'
    | 'selectedCombo'
    | 'selectedCombos'
    | 'selectedUnderCombo'
    | 'selectedUnderCombos'
    | 'comboRedemption'
    | 'promotionId'
    | 'appliedPromotion'
    | 'servicePromotion'
    | 'comboPromotion'
    | 'underComboPromotion'
    | 'billing'
  >
): {
  serviceTotal: number;
  comboTotal: number;
  productTotal: number;
  subtotal: number;
  promotionDiscountAmount: number;
  serviceDiscountAmount: number;
  comboDiscountAmount: number;
  upperComboDiscountAmount: number;
  underComboDiscountAmount: number;
  productDiscountAmount: number;
  productDiscounts: number[];
  subtotalAfterDiscount: number;
  vatRate: number;
  vatAmount: number;
  creditEligibleSubtotal: number;
  creditEligiblePayableWithVat: number;
  hasAnyCreditRestrictedItem: boolean;
  isFullCreditLocked: boolean;
  unifiedOrderPromotionId: number | null;
  primaryPromotion: IosPromotionOption | null;
} {
  const resolvedWallets = resolveActiveBookingComboWallets({
    serviceType: booking.serviceType,
    isPackageSaleOnly: booking.isPackageSaleOnly,
    comboWallets: booking.comboWallets,
    comboLiveStatus: booking.comboLiveStatus,
    underMinkComboStatus: booking.underMinkComboStatus,
    selectedUpperComboBalanceId: booking.selectedUpperComboBalanceId ?? null,
    selectedUnderComboBalanceId: booking.selectedUnderComboBalanceId ?? null,
    skipUpperCombo: Boolean(booking.skipUpperCombo),
    skipUnderCombo: Boolean(booking.skipUnderCombo),
    bookedServiceName: booking.serviceName,
  });
  const hasUnderMinkComboActive = resolvedWallets.isRedeemingUnderToday;
  const shouldUseOldUpperCombo = Boolean(
    resolvedWallets.isRedeemingUpperToday &&
    (!booking.selectedCombo ||
      !booking.selectedCombo.todayUsageMode ||
      booking.selectedCombo.todayUsageMode === 'USE_OLD_COMBO')
  );
  const isLogSale = isPackageSaleOnlyBooking(booking);
  const normalizedUpperCombos = normalizeSelectedUpperCombos(booking);
  const normalizedUnderCombos = normalizeSelectedUnderCombos(booking);
  const primaryUpperCombo = normalizedUpperCombos[0] ?? booking.selectedCombo ?? null;
  const primaryUnderCombo = normalizedUnderCombos[0] ?? booking.selectedUnderCombo ?? null;
  const serviceTotal = resolveEffectiveServiceTotal({
    servicePrice: booking.servicePrice,
    upgradePrice: booking.upgradePrice,
    serviceName: booking.serviceName,
    serviceType: booking.serviceType,
    isPackageSaleOnly: isLogSale,
    isComboLive: !isLogSale && shouldUseOldUpperCombo,
    hasUnderMink: booking.attributes?.hasUnderMink,
    underMinkServiceType: booking.attributes?.underMinkServiceType,
    hasUnderMinkCombo: !isLogSale && hasUnderMinkComboActive,
    selectedCombo: primaryUpperCombo,
    selectedUnderCombo: primaryUnderCombo,
    comboRedemption: booking.comboRedemption,
  });
  const productTotal = (booking.cartProducts || []).reduce((sum, p) => sum + p.price * p.quantity, 0);
  const upperComboTotal = sumSelectedCombosPrice(normalizedUpperCombos);
  const underComboTotal = sumSelectedCombosPrice(normalizedUnderCombos);
  const comboTotal = upperComboTotal + underComboTotal;
  const subtotal = serviceTotal + comboTotal + productTotal;
  const vatRate = booking.billing?.vatRate ?? 0.08;
  const isSessionWaivedIntoNewCombo = Boolean(
    !isLogSale && !isIosFalBooking(booking) && primaryUpperCombo && primaryUpperCombo.todaySingleServiceWaived !== false
  );
  const effectiveUpgradePrice = resolveBookingEffectiveUpgradePrice(booking, {
    hasUnderMinkCombo: !isLogSale && hasUnderMinkComboActive,
  });
  const itemized = calculateIosItemizedPromotionDiscounts({
    serviceAmount: serviceTotal,
    upgradeAmount: effectiveUpgradePrice,
    servicePromotion: isSessionWaivedIntoNewCombo ? null : booking.servicePromotion,
    comboAmount: upperComboTotal,
    comboPromotion: booking.comboPromotion,
    underComboAmount: underComboTotal,
    underComboPromotion: booking.underComboPromotion,
    products: (booking.cartProducts || []).map((p) => ({
      productId: Number(p.productId),
      amount: Number(p.price || 0) * Number(p.quantity || 1),
      promotion: p.appliedPromotion ?? undefined,
    })),
    fallbackOrderPromotion: isSessionWaivedIntoNewCombo ? null : booking.appliedPromotion,
    vatRate,
  });

  return {
    serviceTotal,
    comboTotal,
    productTotal,
    subtotal,
    promotionDiscountAmount: itemized.totalDiscount,
    serviceDiscountAmount: itemized.serviceDiscount,
    comboDiscountAmount: itemized.comboDiscount + itemized.underComboDiscount,
    upperComboDiscountAmount: itemized.comboDiscount,
    underComboDiscountAmount: itemized.underComboDiscount,
    productDiscountAmount: itemized.totalProductDiscount,
    productDiscounts: itemized.productDiscounts,
    subtotalAfterDiscount: itemized.subtotalAfterDiscount,
    vatRate,
    vatAmount: itemized.vatAmount,
    creditEligibleSubtotal: itemized.creditEligibleSubtotal,
    creditEligiblePayableWithVat: itemized.creditEligiblePayableWithVat,
    hasAnyCreditRestrictedItem: itemized.hasAnyCreditRestrictedItem,
    isFullCreditLocked: itemized.isFullCreditLocked,
    unifiedOrderPromotionId: itemized.unifiedOrderPromotionId,
    primaryPromotion: itemized.primaryPromotion,
  };
}

/** Shared billing recalculation helper after cart product or promotion edits on Checkout. */
export function buildRecomputedCheckoutBilling(draft: BookingItem) {
  const {
    serviceTotal,
    comboTotal,
    productTotal,
    subtotal,
    promotionDiscountAmount,
    serviceDiscountAmount,
    comboDiscountAmount,
    productDiscountAmount,
    subtotalAfterDiscount,
    vatRate,
    vatAmount,
    creditEligiblePayableWithVat,
    hasAnyCreditRestrictedItem,
    isFullCreditLocked,
    unifiedOrderPromotionId,
    primaryPromotion,
  } = computeFreshBillingLineTotals(draft);

  const tipAmount = draft.billing?.tipAmount ?? 0;
  const maxEligibleDiamonds = Math.floor(creditEligiblePayableWithVat / 1000);
  const rawDiamondUsed = draft.billing?.diamondUsed ?? 0;
  const diamondUsed = isFullCreditLocked
    ? 0
    : hasAnyCreditRestrictedItem
      ? Math.max(0, Math.min(rawDiamondUsed, maxEligibleDiamonds))
      : rawDiamondUsed;
  const diamondDiscountAmount = diamondUsed * 1000;
  const grandTotal = Math.max(0, subtotalAfterDiscount + vatAmount + tipAmount - diamondDiscountAmount);

  return {
    ...(draft.billing || {}),
    subtotal,
    serviceTotal,
    comboTotal,
    productTotal,
    vatRate,
    vatAmount,
    promotionId: unifiedOrderPromotionId ?? primaryPromotion?.promotionId ?? null,
    promotionName: primaryPromotion?.name ?? undefined,
    promotionDiscountAmount,
    serviceDiscountAmount,
    comboDiscountAmount,
    productDiscountAmount,
    diamondUsed,
    diamondDiscountAmount,
    paymentMethod: draft.billing?.paymentMethod || ('VIETQR' as const),
    tipAmount,
    tipCvShare: draft.billing?.tipCvShare ?? Math.round(tipAmount * 0.7),
    tipCheckInShare: draft.billing?.tipCheckInShare ?? Math.round(tipAmount * 0.1),
    tipCheckOutShare: draft.billing?.tipCheckOutShare ?? Math.round(tipAmount * 0.1),
    tipCcShare: draft.billing?.tipCcShare ?? Math.round(tipAmount * 0.2),
    grandTotal,
  };
}
