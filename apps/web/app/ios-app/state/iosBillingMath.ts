import {
  calculateActorTipBreakdown,
  calculateCvSerumTierBonus,
  calculateIosItemizedPromotionDiscounts,
  calculateMultiComboTierBonus,
  canDirectlySettleCounterPayment,
  isPackageSaleOnlyBooking,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  resolveActiveBookingComboWallets,
  resolveBookingEffectiveUpgradePrice,
  resolveEffectiveServiceTotal,
  sumSelectedCombosPrice,
  type CvToCvPlusRequirements,
  type IosActiveActorProfile,
  type IosPaymentBreakdown,
  type IosPaymentMethod,
  type IosPromotionOption,
  type IosPromotionTargetScope,
  type IosSettlementStatus,
} from '@mos-lab/shared';
import type { BookingItem } from './mockData';

export type CartProductItem = NonNullable<BookingItem['cartProducts']>[number];

export interface SavePromotionTarget {
  scope: IosPromotionTargetScope;
  productIndex?: number;
  productId?: number;
}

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
    !isLogSale && primaryUpperCombo && primaryUpperCombo.todaySingleServiceWaived !== false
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

export function applyTargetPromotionToBookingDraft(
  prev: BookingItem,
  promotion: IosPromotionOption | null,
  target?: SavePromotionTarget
): { draft: BookingItem; updatedCartProducts?: CartProductItem[] } {
  if (target?.scope === 'service') {
    const clearFallbackOrderPromo =
      prev.appliedPromotion && !prev.cartProducts?.some((p) => p.appliedPromotion)
        ? { promotionId: null, appliedPromotion: null }
        : {};
    return {
      draft: {
        ...prev,
        ...clearFallbackOrderPromo,
        servicePromotionId: promotion?.promotionId ?? null,
        servicePromotion: promotion,
      },
    };
  }
  if (target?.scope === 'product') {
    const updatedProducts = (prev.cartProducts || []).map((item, idx) => {
      const matched =
        target.productIndex !== undefined
          ? idx === target.productIndex
          : target.productId !== undefined
            ? Number(item.productId) === Number(target.productId)
            : false;
      return matched
        ? {
            ...item,
            promotionId: promotion?.promotionId ?? null,
            appliedPromotion: promotion,
          }
        : item;
    });
    return {
      draft: { ...prev, cartProducts: updatedProducts },
      updatedCartProducts: updatedProducts,
    };
  }
  return {
    draft: {
      ...prev,
      promotionId: promotion?.promotionId ?? null,
      appliedPromotion: promotion,
    },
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

export function applyCartProductsUpdateToBookingDraft(
  prev: BookingItem,
  nextProducts: CartProductItem[],
  actorTier?: string,
  cvPlusRules?: Partial<CvToCvPlusRequirements>
): BookingItem {
  const draft: BookingItem = {
    ...prev,
    cartProducts: nextProducts,
    _localComboUpdatedAt: Date.now(),
  };
  const nextBilling = buildRecomputedCheckoutBilling(draft);
  const isActorCc = actorTier === 'CC';
  const serumBonusAmount = isActorCc
    ? 0
    : nextProducts.reduce(
        (sum, p) =>
          sum +
          (p.cvBonus !== undefined
            ? p.cvBonus * p.quantity
            : calculateCvSerumTierBonus(p.price, p.quantity, cvPlusRules)),
        0
      );
  const comboBonusAmount = prev.cvRewardBreakdown?.comboBonusAmount ?? 0;
  return {
    ...draft,
    ...(prev.cvRewardBreakdown
      ? {
          cvRewardBreakdown: {
            ...prev.cvRewardBreakdown,
            serumBonusAmount,
            totalOrderBonusForCheckoutStaff: comboBonusAmount + serumBonusAmount,
          },
        }
      : {}),
    billing: nextBilling,
  };
}

export function applyCombosUpdateToBookingDraft(
  prev: BookingItem,
  payload: {
    selectedCombo: BookingItem['selectedCombo'];
    selectedCombos?: BookingItem['selectedCombos'];
    selectedUnderCombo: BookingItem['selectedUnderCombo'];
    selectedUnderCombos?: BookingItem['selectedUnderCombos'];
    comboRedemption?: BookingItem['comboRedemption'];
  },
  actorTier?: string,
  cvPlusRules?: Partial<CvToCvPlusRequirements>
): BookingItem {
  const upperList = normalizeSelectedUpperCombos({
    selectedCombo: payload.selectedCombo,
    selectedCombos: payload.selectedCombos,
  });
  const underList = normalizeSelectedUnderCombos({
    selectedUnderCombo: payload.selectedUnderCombo,
    selectedUnderCombos: payload.selectedUnderCombos,
  });
  const multiBonus = calculateMultiComboTierBonus(upperList, underList, cvPlusRules);
  const isActorCc = actorTier === 'CC';
  const shouldCreditComboToTech = !isActorCc || Boolean(prev.isTrainingCvlOrder);
  const resolvedCombos = upperList.map((c, idx) => ({
    ...c,
    bonus: shouldCreditComboToTech && idx === 0 ? multiBonus.upperBonus : 0,
  }));
  const resolvedUnderCombos = underList.map((c, idx) => ({
    ...c,
    bonus: shouldCreditComboToTech && idx === 0 ? multiBonus.underBonus : 0,
  }));

  const draft: BookingItem = {
    ...prev,
    selectedCombo: resolvedCombos[0] ?? null,
    selectedCombos: resolvedCombos,
    selectedUnderCombo: resolvedUnderCombos[0] ?? null,
    selectedUnderCombos: resolvedUnderCombos,
    comboRedemption: payload.comboRedemption !== undefined ? payload.comboRedemption : prev.comboRedemption,
    _localComboUpdatedAt: Date.now(),
  };
  const nextBilling = buildRecomputedCheckoutBilling(draft);
  const comboBonusAmount = shouldCreditComboToTech ? multiBonus.totalBonus : 0;
  const serumBonusAmount = prev.cvRewardBreakdown?.serumBonusAmount ?? 0;
  return {
    ...draft,
    ...(prev.cvRewardBreakdown
      ? {
          cvRewardBreakdown: {
            ...prev.cvRewardBreakdown,
            comboBonusAmount,
            totalOrderBonusForCheckoutStaff: comboBonusAmount + serumBonusAmount,
          },
        }
      : {}),
    billing: nextBilling,
  };
}

export function buildCustomVietQrUrl(amount: number, transferContent: string): string {
  const safeAmount = Math.max(0, Math.round(Number(amount || 0)));
  return `https://img.vietqr.io/image/VCB-1024731897-qr_only.png?amount=${safeAmount}&addInfo=${encodeURIComponent(
    transferContent
  )}&accountName=${encodeURIComponent("CONG TY TNHH WINGS' LIFE")}`;
}

export function resolveVietQrCustomerCode(booking?: BookingItem | null): string {
  const rawPhone = String(booking?.customerPhone || '').trim();
  const isPlaceholderPhone = !rawPhone || /x{3,}/i.test(rawPhone);
  const phoneDigits = isPlaceholderPhone ? '' : rawPhone.replace(/\D/g, '');
  if (phoneDigits.length >= 6) {
    return phoneDigits.slice(-6);
  }
  return booking?.orderNumber?.replace(/\D/g, '') || String(booking?.id || '609609');
}

export function buildCheckoutVietQrInfo(params: {
  booking?: BookingItem | null;
  tipAmount: number;
  vietQrTransferAmount: number;
  tipTransferAmount?: number;
}) {
  const branchCode = params.booking?.branchCode || (params.booking?.storeId === 16 ? 'EP' : 'DT');
  const orderNumericCode = params.booking?.orderNumber?.replace(/\D/g, '') || String(params.booking?.id || '609609');
  const customerPhoneCode = resolveVietQrCustomerCode(params.booking);
  const safeTransfer = Math.max(0, Math.round(Number(params.vietQrTransferAmount || 0)));
  const rawTip = Math.max(
    0,
    Math.round(Number(params.tipTransferAmount !== undefined ? params.tipTransferAmount : params.tipAmount || 0))
  );
  const tipQrAmount = Math.min(rawTip, safeTransfer);
  const serviceQrAmount = Math.max(0, safeTransfer - tipQrAmount);
  const tipCode =
    tipQrAmount > 0 ? (tipQrAmount >= 1000 ? `${Math.round(tipQrAmount / 1000)}K` : String(tipQrAmount)) : '0';
  const isTipOnlyQr = serviceQrAmount === 0 && tipQrAmount > 0;
  const serviceQrContent = `${branchCode} ${customerPhoneCode} DV`;
  const tipQrContent = `${branchCode} ${customerPhoneCode} TIP ${tipCode}`;
  const qrTransferContent = isTipOnlyQr ? tipQrContent : `${branchCode} ${customerPhoneCode} DV TIP ${tipCode}`;
  const vietQrUrl = buildCustomVietQrUrl(safeTransfer, qrTransferContent);
  const serviceQrUrl = buildCustomVietQrUrl(serviceQrAmount, serviceQrContent);
  const tipQrUrl = buildCustomVietQrUrl(tipQrAmount, tipQrContent);
  return {
    branchCode,
    customerPhoneCode,
    orderNumericCode,
    tipCode,
    qrTransferContent,
    vietQrUrl,
    serviceQrAmount,
    serviceQrContent,
    serviceQrUrl,
    tipQrAmount,
    tipQrContent,
    tipQrUrl,
    isTipOnlyQr,
  };
}

export function buildRecordedTipBillingSnapshot(
  prev: BookingItem,
  tipAmount: number,
  actorTier?: string,
  completedAt: string = new Date().toISOString(),
  actor?: Partial<IosActiveActorProfile> | null,
  hasActiveCashFloatWallet?: boolean
) {
  const tipBreakdown = calculateActorTipBreakdown(
    prev,
    actor ?? (actorTier ? ({ tier: actorTier } as Partial<IosActiveActorProfile>) : null),
    tipAmount
  );
  const cvShare = tipBreakdown.techShareAmount;
  const checkInShare = tipBreakdown.checkInShareAmount;
  const checkOutShare = tipBreakdown.checkOutShareAmount;
  const ccShare = checkInShare + checkOutShare;
  const {
    serviceTotal: freshServiceTotal,
    comboTotal: freshComboTotal,
    productTotal: freshProductTotal,
    subtotal,
    promotionDiscountAmount,
    subtotalAfterDiscount,
    vatRate,
    vatAmount,
    creditEligiblePayableWithVat,
    hasAnyCreditRestrictedItem,
    isFullCreditLocked,
  } = computeFreshBillingLineTotals(prev);
  const maxEligibleDiamonds = Math.floor(creditEligiblePayableWithVat / 1000);
  const rawDiamondUsed = prev.billing?.diamondUsed ?? 0;
  const clampedDiamondUsed = isFullCreditLocked
    ? 0
    : hasAnyCreditRestrictedItem
      ? Math.max(0, Math.min(rawDiamondUsed, maxEligibleDiamonds))
      : rawDiamondUsed;
  const diamondDiscountAmount = isFullCreditLocked
    ? 0
    : hasAnyCreditRestrictedItem
      ? clampedDiamondUsed * 1000
      : (prev.billing?.diamondDiscountAmount ?? rawDiamondUsed * 1000);
  const grandTotal = Math.max(0, subtotalAfterDiscount + vatAmount + tipAmount - diamondDiscountAmount);
  const method = prev.billing?.paymentMethod || 'VIETQR';
  const optimisticSettlement: IosSettlementStatus =
    grandTotal <= 0 || method === 'VIETQR' || canDirectlySettleCounterPayment(actorTier, { hasActiveCashFloatWallet })
      ? 'SETTLED_COMPLETED'
      : 'PENDING_COUNTER_SETTLEMENT';

  return {
    ...(prev.billing || {}),
    subtotal,
    serviceTotal: freshServiceTotal,
    comboTotal: freshComboTotal,
    productTotal: freshProductTotal,
    promotionDiscountAmount,
    paymentMethod: method,
    settlementStatus: optimisticSettlement,
    vatRate,
    vatAmount,
    tipAmount,
    tipCvShare: cvShare,
    tipCheckInShare: checkInShare,
    tipCheckOutShare: checkOutShare,
    tipCcShare: ccShare,
    grandTotal,
    completedAt,
  };
}

export interface PreCheckoutPaymentDraftInput {
  preCheckoutServicePaidAmount: number;
  preCheckoutTipAmount: number;
  preCheckoutPaymentMethod: IosPaymentMethod;
  preCheckoutPaymentBreakdown: IosPaymentBreakdown;
  preCheckoutQrSplitMode: 'COMBINED' | 'SEPARATE';
  preCheckoutTransferProofPhoto?: string;
  preCheckoutTipTransferProofPhoto?: string;
  preCheckoutNote?: string;
}

export function buildPreCheckoutBillingSnapshot(
  prev: BookingItem,
  actor: Partial<IosActiveActorProfile> & { staffId: number; name: string },
  payload: PreCheckoutPaymentDraftInput,
  recordedAt: string = new Date().toISOString()
): NonNullable<BookingItem['billing']> {
  const tipAmount = Math.max(0, Math.round(payload.preCheckoutTipAmount || 0));
  const servicePaid = Math.max(0, Math.round(payload.preCheckoutServicePaidAmount || 0));
  const totalPrepaid = servicePaid + tipAmount;
  const tipBreakdown = calculateActorTipBreakdown(prev, actor, tipAmount);
  const baseBilling = buildRecomputedCheckoutBilling(prev);
  const nextBilling: NonNullable<BookingItem['billing']> = {
    ...baseBilling,
    tipAmount,
    tipCvShare: tipBreakdown.techShareAmount,
    tipCheckInShare: tipBreakdown.checkInShareAmount,
    tipCheckOutShare: tipBreakdown.checkOutShareAmount,
    tipCcShare: tipBreakdown.checkInShareAmount + tipBreakdown.checkOutShareAmount,
    qrSplitTipSeparate: totalPrepaid > 0 ? payload.preCheckoutQrSplitMode === 'SEPARATE' : false,
    preCheckoutServicePaidAmount: servicePaid,
    preCheckoutTipAmount: tipAmount,
    preCheckoutPaymentMethod: payload.preCheckoutPaymentMethod,
    preCheckoutPaymentBreakdown: payload.preCheckoutPaymentBreakdown,
    preCheckoutQrSplitMode: totalPrepaid > 0 ? payload.preCheckoutQrSplitMode : 'COMBINED',
    grandTotal: Math.max(
      0,
      baseBilling.subtotal -
        (baseBilling.promotionDiscountAmount ?? 0) +
        (baseBilling.vatAmount ?? 0) +
        tipAmount -
        (baseBilling.diamondDiscountAmount ?? 0)
    ),
  };

  if (totalPrepaid > 0) {
    nextBilling.preCheckoutRecordedAt = recordedAt;
    nextBilling.preCheckoutRecordedByStaffId = actor.staffId;
    nextBilling.preCheckoutRecordedByStaffName = actor.name;
  } else {
    delete nextBilling.preCheckoutRecordedAt;
    delete nextBilling.preCheckoutRecordedByStaffId;
    delete nextBilling.preCheckoutRecordedByStaffName;
    delete nextBilling.preCheckoutNote;
  }

  const prevSvcProof = prev.billing?.preCheckoutTransferProofPhoto;
  if (totalPrepaid === 0 || payload.preCheckoutTransferProofPhoto === '') {
    delete nextBilling.preCheckoutTransferProofPhoto;
    if (!nextBilling.transferProofPhoto || nextBilling.transferProofPhoto === prevSvcProof) {
      delete nextBilling.transferProofPhoto;
    }
  } else if (payload.preCheckoutTransferProofPhoto) {
    nextBilling.preCheckoutTransferProofPhoto = payload.preCheckoutTransferProofPhoto;
    nextBilling.transferProofPhoto = payload.preCheckoutTransferProofPhoto;
  }

  const prevTipProof = prev.billing?.preCheckoutTipTransferProofPhoto;
  if (totalPrepaid === 0 || payload.preCheckoutTipTransferProofPhoto === '') {
    delete nextBilling.preCheckoutTipTransferProofPhoto;
    if (!nextBilling.tipTransferProofPhoto || nextBilling.tipTransferProofPhoto === prevTipProof) {
      delete nextBilling.tipTransferProofPhoto;
    }
  } else if (payload.preCheckoutTipTransferProofPhoto) {
    nextBilling.preCheckoutTipTransferProofPhoto = payload.preCheckoutTipTransferProofPhoto;
    nextBilling.tipTransferProofPhoto = payload.preCheckoutTipTransferProofPhoto;
  }

  if (totalPrepaid > 0 && payload.preCheckoutNote !== undefined) {
    const trimmed = payload.preCheckoutNote.trim();
    if (trimmed) nextBilling.preCheckoutNote = trimmed;
    else delete nextBilling.preCheckoutNote;
  }
  return nextBilling;
}

export function mergePromotionSelectionIntoBookingDraft(
  prev: BookingItem,
  p?: {
    promotionId?: number | null;
    appliedPromotion?: IosPromotionOption | null;
    servicePromotionId?: number | null;
    servicePromotion?: IosPromotionOption | null;
    comboPromotionId?: number | null;
    comboPromotion?: IosPromotionOption | null;
    underComboPromotionId?: number | null;
    underComboPromotion?: IosPromotionOption | null;
    cartProducts?: CartProductItem[];
  }
): BookingItem {
  if (!p) return prev;
  return {
    ...prev,
    promotionId: p.promotionId !== undefined ? p.promotionId : prev.promotionId,
    appliedPromotion: p.appliedPromotion !== undefined ? p.appliedPromotion : prev.appliedPromotion,
    servicePromotionId: p.servicePromotionId !== undefined ? p.servicePromotionId : prev.servicePromotionId,
    servicePromotion: p.servicePromotion !== undefined ? p.servicePromotion : prev.servicePromotion,
    comboPromotionId: p.comboPromotionId !== undefined ? p.comboPromotionId : prev.comboPromotionId,
    comboPromotion: p.comboPromotion !== undefined ? p.comboPromotion : prev.comboPromotion,
    underComboPromotionId: p.underComboPromotionId !== undefined ? p.underComboPromotionId : prev.underComboPromotionId,
    underComboPromotion: p.underComboPromotion !== undefined ? p.underComboPromotion : prev.underComboPromotion,
    cartProducts: p.cartProducts !== undefined ? p.cartProducts : prev.cartProducts,
  };
}

export function buildPromoActionSnapshot(
  nextBookingDraft: BookingItem,
  effectiveOrderPromoId: number | null,
  isSessionWaivedIntoNewCombo: boolean
): Record<string, any> {
  return {
    promotionId: effectiveOrderPromoId,
    appliedPromotion: isSessionWaivedIntoNewCombo ? null : (nextBookingDraft.appliedPromotion ?? null),
    servicePromotionId: isSessionWaivedIntoNewCombo
      ? null
      : (nextBookingDraft.servicePromotion?.promotionId ?? nextBookingDraft.servicePromotionId ?? null),
    servicePromotion: isSessionWaivedIntoNewCombo ? null : (nextBookingDraft.servicePromotion ?? null),
    comboPromotionId: nextBookingDraft.comboPromotion?.promotionId ?? nextBookingDraft.comboPromotionId ?? null,
    comboPromotion: nextBookingDraft.comboPromotion ?? null,
    underComboPromotionId:
      nextBookingDraft.underComboPromotion?.promotionId ?? nextBookingDraft.underComboPromotionId ?? null,
    underComboPromotion: nextBookingDraft.underComboPromotion ?? null,
    cartProducts: nextBookingDraft.cartProducts,
    selectedCombo: nextBookingDraft.selectedCombo ?? null,
    selectedCombos: nextBookingDraft.selectedCombos,
    selectedUnderCombo: nextBookingDraft.selectedUnderCombo ?? null,
    selectedUnderCombos: nextBookingDraft.selectedUnderCombos,
    comboRedemption: nextBookingDraft.comboRedemption ?? null,
  };
}
