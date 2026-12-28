'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  combinePaymentBreakdowns,
  computeIosCheckoutCollection,
  computePreCheckoutPaymentSummary,
  isPackageSaleOnlyBooking,
  resolveActiveBookingComboWallets,
  resolveBookingEffectiveUpgradePrice,
  resolveNormalizedPaymentBreakdown,
  type IosPaymentBreakdown,
  type IosPaymentMethod,
  type IosPromotionOption,
  type IosScannedProductCatalogMatch,
} from '@mos-lab/shared';
import { BookingItem, isDoneBookingPendingCheckout } from '../../../state/mockData';
import type { PaymentZaloConsent, PaymentPromotionSelection } from '../../../state/iosBillingCheckoutBuilders';
import type { ActiveActorProfile } from '../../../state/useIosAppState';
import {
  buildPercentageTipSuggestions,
  calculateActorTipBreakdown,
  calculateDualComboTierBonus,
  resolveCheckoutTipBaseAmount,
  resolveEffectiveServiceTotal,
  type CvToCvPlusRequirements,
  type SavePromotionTarget,
} from '../../../state/useIosBillingCheckout';
import { buildCheckoutVietQrInfo } from '../../../state/iosBillingMath';
import { useCheckoutItemizedPromotions } from '../../../state/useCheckoutItemizedPromotions';
import { resolveCheckoutBaseServicePrice, useCheckoutComboSelection } from '../../../state/useCheckoutComboSelection';
import { useCheckoutModalControls, useCheckoutProofCapture } from '../../../state/useCheckoutProofCapture';
import { resolveDisplayServiceName } from '../LashMaterialConstraintMatrix';
import { addScannedProductToCartProducts, removeScannedUnitFromCartProducts } from '../upsell/upsellCheckoutHelpers';

export type CheckoutChoosePaymentHandler = (
  method: IosPaymentMethod,
  tipAmount?: number,
  diamondUsed?: number,
  proofPhoto?: string,
  zaloConsent?: PaymentZaloConsent,
  promotionSelection?: PaymentPromotionSelection
) => void;

export interface UseCheckoutBillingStateParams {
  booking?: BookingItem;
  actor?: ActiveActorProfile;
  cvPlusRules?: Partial<CvToCvPlusRequirements>;
  onChoosePayment: CheckoutChoosePaymentHandler;
  onSavePromotion?: (promotion: IosPromotionOption | null, target?: SavePromotionTarget) => void;
  onUpdateCartProducts?: (cartProducts: NonNullable<BookingItem['cartProducts']>) => void;
  onUpdateCombos?: (payload: {
    selectedCombo: BookingItem['selectedCombo'];
    selectedUnderCombo: BookingItem['selectedUnderCombo'];
    comboRedemption?: BookingItem['comboRedemption'];
  }) => void;
}

const DIAMOND_RATE = 1000;

export function useCheckoutBillingState({
  booking,
  actor,
  cvPlusRules,
  onChoosePayment,
  onSavePromotion,
  onUpdateCartProducts,
  onUpdateCombos,
}: UseCheckoutBillingStateParams) {
  const initialRawMethod = booking?.billing?.paymentMethod;
  const [selectedMethod, setSelectedMethod] = useState<'CASH' | 'POS' | 'VIETQR'>(
    initialRawMethod === 'CASH' || initialRawMethod === 'POS' ? initialRawMethod : 'VIETQR'
  );
  const [isSplitPaymentMode, setIsSplitPaymentMode] = useState<boolean>(
    initialRawMethod === 'MIXED' ||
      [
        booking?.billing?.paymentBreakdown?.vietqrAmount || 0,
        booking?.billing?.paymentBreakdown?.posAmount || 0,
        booking?.billing?.paymentBreakdown?.cashAmount || 0,
      ].filter((v) => v > 0).length > 1
  );
  const [customPaymentSplit, setCustomPaymentSplit] = useState<IosPaymentBreakdown>(() => {
    const billing = booking?.billing;
    const { preCheckoutBreakdown } = computePreCheckoutPaymentSummary({
      grandTotal: billing?.grandTotal ?? 0,
      billing,
    });
    const remaining = (key: keyof IosPaymentBreakdown) =>
      Math.max(0, Math.round(billing?.paymentBreakdown?.[key] ?? 0) - preCheckoutBreakdown[key]);
    return {
      vietqrAmount: remaining('vietqrAmount'),
      posAmount: remaining('posAmount'),
      cashAmount: remaining('cashAmount'),
    };
  });
  const [debtAmount, setDebtAmount] = useState(booking?.billing?.debtAmount ?? 0);
  useEffect(() => {
    setDebtAmount(booking?.billing?.debtAmount ?? 0);
  }, [booking?.id, booking?.billing?.debtAmount]);
  const [tipAmount, setTipAmount] = useState<number>(booking?.billing?.tipAmount ?? 0);
  const [activeTipPercent, setActiveTipPercent] = useState<number | null>(null);
  const [isCustomTipOpen, setIsCustomTipOpen] = useState<boolean>(false);
  const [customTipInput, setCustomTipInput] = useState<string>('');
  const [diamondUsed, setDiamondUsed] = useState<number>(booking?.billing?.diamondUsed ?? 0);
  const [showStaffRewards, setShowStaffRewards] = useState<boolean>(false);
  const [localCartProducts, setLocalCartProducts] = useState<NonNullable<BookingItem['cartProducts']>>(
    () => booking?.cartProducts || []
  );

  useEffect(() => {
    setShowStaffRewards(false);
  }, [booking?.id]);

  useEffect(() => {
    setLocalCartProducts(booking?.cartProducts || []);
  }, [booking?.id, booking?.cartProducts]);

  const handleForceResetDiamonds = useCallback(() => setDiamondUsed(0), []);
  const [qrSplitMode, setQrSplitMode] = useState<'COMBINED' | 'SEPARATE'>(
    booking?.billing?.qrSplitTipSeparate ? 'SEPARATE' : 'COMBINED'
  );
  const {
    transferProofPhoto,
    proofCloudSyncStatus,
    tipTransferProofPhoto,
    tipProofCloudSyncStatus,
    fileInputRef,
    tipFileInputRef,
    handleCaptureProof,
    handleCaptureTipProof,
  } = useCheckoutProofCapture(
    booking?.billing?.transferProofPhoto || booking?.billing?.preCheckoutTransferProofPhoto,
    booking?.billing?.tipTransferProofPhoto || booking?.billing?.preCheckoutTipTransferProofPhoto
  );

  const customerName = booking?.customerName || 'Chị Trúc';
  const customerPhone = (booking?.customerPhone || '0933.779.207').replace(/\*+\s*/g, '').trim();
  const assignedStaff = booking?.assignedStaffName || 'Thảo Ly';
  const checkInStaff = booking?.checkInStaffName || actor?.name || 'Thảo Ly';
  const checkOutStaff = booking?.checkOutStaffName || actor?.name || 'Thảo Ly';
  const serviceName = resolveDisplayServiceName(booking);
  const servicePrice = useMemo(() => resolveCheckoutBaseServicePrice(booking, serviceName), [booking, serviceName]);
  const resolvedWallets = useMemo(() => resolveActiveBookingComboWallets(booking || {}), [booking]);
  const comboSelection = useCheckoutComboSelection({
    booking,
    serviceName,
    servicePrice,
    cvPlusRules,
    onUpdateCombos,
  });
  const selectedCombo = comboSelection.selectedCombo;
  const selectedCombos = comboSelection.selectedCombos;
  const selectedUnderCombo = comboSelection.selectedUnderCombo;
  const selectedUnderCombos = comboSelection.selectedUnderCombos;
  const comboRedemption = comboSelection.comboRedemption;
  const isLogSale = isPackageSaleOnlyBooking(booking);
  const isComboLive = Boolean(
    !isLogSale &&
    resolvedWallets.isRedeemingUpperToday &&
    (!selectedCombo || !selectedCombo.todayUsageMode || selectedCombo.todayUsageMode === 'USE_OLD_COMBO')
  );
  const hasUnderMinkCombo = !isLogSale && resolvedWallets.isRedeemingUnderToday;
  const upgradePrice = resolveBookingEffectiveUpgradePrice(booking, {
    servicePrice,
    hasUnderMinkCombo,
    comboRedemption,
    selectedCombo,
    selectedUnderCombo,
  });
  const bookingWithLocalSelections = useMemo(
    () =>
      booking
        ? {
            ...booking,
            upgradePrice,
            cartProducts: localCartProducts,
            selectedCombo,
            selectedCombos,
            selectedUnderCombo,
            selectedUnderCombos,
            comboRedemption,
          }
        : undefined,
    [
      booking,
      upgradePrice,
      localCartProducts,
      selectedCombo,
      selectedCombos,
      selectedUnderCombo,
      selectedUnderCombos,
      comboRedemption,
    ]
  );
  const effectiveServiceCharge = resolveEffectiveServiceTotal({
    servicePrice,
    upgradePrice,
    serviceName: booking?.serviceName,
    serviceType: booking?.serviceType,
    isPackageSaleOnly: isLogSale,
    isComboLive,
    hasUnderMink: booking?.attributes?.hasUnderMink,
    underMinkServiceType: booking?.attributes?.underMinkServiceType,
    hasUnderMinkCombo,
    comboRedemption,
    selectedCombo,
    selectedUnderCombo,
  });
  const actorTipBreakdown = useMemo(
    () => calculateActorTipBreakdown(booking, actor, tipAmount),
    [booking, actor, tipAmount]
  );
  const upperComboPrice = selectedCombos.reduce(
    (s, c) => s + Number(c.price || 0) * Math.max(1, Math.trunc(Number(c.quantity ?? 1) || 1)),
    0
  );
  const underComboPrice = selectedUnderCombos.reduce(
    (s, c) => s + Number(c.price || 0) * Math.max(1, Math.trunc(Number(c.quantity ?? 1) || 1)),
    0
  );
  const comboTotal = upperComboPrice + underComboPrice;
  const vatRate = booking?.billing?.vatRate ?? 0.08;

  const {
    servicePromo,
    rememberedServicePromo,
    isSessionWaivedIntoNewCombo,
    cartProducts,
    promotions,
    isPromotionsLoading,
    promotionsError,
    promoPickerTarget,
    setPromoPickerTarget,
    applyPromoChange,
    handleOpenItemPromotionPicker,
    handleClearItemPromotion,
    fallbackOrderPromo,
    hasAnyPromoObj,
    promoBreakdown,
    appliedPromotionDisplayName,
  } = useCheckoutItemizedPromotions({
    booking: bookingWithLocalSelections,
    actorTier: actor?.tier,
    effectiveServiceCharge,
    upgradePrice,
    upperComboPrice,
    underComboPrice,
    vatRate,
    onSavePromotion,
    onForceResetDiamonds: handleForceResetDiamonds,
  });

  const handleScannedProduct = useCallback(
    (scanned: IosScannedProductCatalogMatch) => {
      setLocalCartProducts((prev) => {
        const nextProducts = addScannedProductToCartProducts(prev, scanned);
        onUpdateCartProducts?.(nextProducts);
        return nextProducts;
      });
    },
    [onUpdateCartProducts]
  );

  const handleRemoveScannedUnit = useCallback(
    (productIndex: number, inventoryWarehouseItemId?: number) => {
      setLocalCartProducts((prev) => {
        const nextProducts = removeScannedUnitFromCartProducts(prev, productIndex, inventoryWarehouseItemId);
        onUpdateCartProducts?.(nextProducts);
        return nextProducts;
      });
    },
    [onUpdateCartProducts]
  );

  const productTotal = cartProducts.reduce((s, p) => s + p.price * p.quantity, 0);
  const subtotal = effectiveServiceCharge + comboTotal + productTotal;
  const promotionDiscountAmount = hasAnyPromoObj
    ? promoBreakdown.totalDiscount
    : !isSessionWaivedIntoNewCombo && booking?.promotionId && booking?.billing?.promotionDiscountAmount
      ? Math.max(0, Math.round(Number(booking.billing.promotionDiscountAmount) || 0))
      : 0;
  const subtotalAfterDiscount = Math.max(0, subtotal - promotionDiscountAmount);
  const vatAmount = hasAnyPromoObj ? promoBreakdown.vatAmount : Math.round(subtotalAfterDiscount * vatRate);
  const totalWithVat = subtotalAfterDiscount + vatAmount;

  const isCheckoutStaffCc =
    actor?.tier === 'CC' || (!booking?.isTrainingCvlOrder && booking?.checkOutStaffTier === 'CC');
  const comboTotalRevenue = upperComboPrice + underComboPrice;
  const dualComboBonus = calculateDualComboTierBonus(upperComboPrice, underComboPrice, cvPlusRules);
  const totalComboBonus = isCheckoutStaffCc ? 0 : dualComboBonus.totalBonus;
  const totalComboUnitCount =
    selectedCombos.reduce((s, c) => s + Math.max(1, Math.trunc(Number(c.quantity ?? 1) || 1)), 0) +
    selectedUnderCombos.reduce((s, c) => s + Math.max(1, Math.trunc(Number(c.quantity ?? 1) || 1)), 0);
  const hasBothCombos = Boolean(totalComboUnitCount > 1 && comboTotalRevenue > 0);

  const customerDiamondBalance = booking?.diamondBalance ?? 0;
  const isSettled =
    booking?.billing?.settlementStatus === 'SETTLED_COMPLETED' ||
    booking?.orderState === 'Completed' ||
    Boolean(booking?.status === 'DONE' && booking?.billing?.completedAt && !isDoneBookingPendingCheckout(booking));
  const isCreditLockedByPromotion = promoBreakdown.isFullCreditLocked;
  const hasPartialCreditRestriction = Boolean(
    promoBreakdown.hasAnyCreditRestrictedItem && !promoBreakdown.isFullCreditLocked
  );
  const totalBeforeDiamond = totalWithVat + tipAmount;
  const maxDiamondCanUse = isCreditLockedByPromotion
    ? 0
    : hasPartialCreditRestriction
      ? Math.min(customerDiamondBalance, Math.floor(promoBreakdown.creditEligiblePayableWithVat / DIAMOND_RATE))
      : Math.min(customerDiamondBalance, Math.floor(totalBeforeDiamond / DIAMOND_RATE));
  const effectiveDiamondUsed = isCreditLockedByPromotion ? 0 : Math.min(diamondUsed, maxDiamondCanUse);
  const diamondDiscountAmount = effectiveDiamondUsed * DIAMOND_RATE;
  const finalGrandTotal = Math.max(0, totalBeforeDiamond - diamondDiscountAmount);

  const { tipBaseAmount } = useMemo(
    () =>
      resolveCheckoutTipBaseAmount({
        servicePrice,
        effectiveServiceCharge,
        serviceName: booking?.serviceName || serviceName,
        serviceType: booking?.serviceType,
        isPackageSaleOnly: isLogSale,
        hasUnderMink: booking?.attributes?.hasUnderMink,
        underMinkServiceType: booking?.attributes?.underMinkServiceType,
        hasUnderMinkCombo,
        cartProducts,
      }),
    [
      servicePrice,
      effectiveServiceCharge,
      booking?.serviceName,
      booking?.serviceType,
      isLogSale,
      serviceName,
      booking?.attributes?.hasUnderMink,
      booking?.attributes?.underMinkServiceType,
      hasUnderMinkCombo,
      cartProducts,
    ]
  );

  const percentTipSuggestions = useMemo(() => buildPercentageTipSuggestions(tipBaseAmount), [tipBaseAmount]);

  useEffect(() => {
    if (activeTipPercent === null) return;
    const matched = percentTipSuggestions.find((item) => item.percent === activeTipPercent);
    if (matched && matched.tipAmount !== tipAmount) {
      setTipAmount(matched.tipAmount);
    }
  }, [activeTipPercent, percentTipSuggestions, tipAmount]);

  const preCheckoutSummary = useMemo(
    () => computePreCheckoutPaymentSummary({ grandTotal: finalGrandTotal, billing: booking?.billing }),
    [finalGrandTotal, booking?.billing]
  );
  const {
    amountDueAtCheckout,
    collectedTotal,
    remainingTip: remainingUnpaidTip,
    maxDebt,
    isDebtValid,
  } = computeIosCheckoutCollection(finalGrandTotal, tipAmount, debtAmount, preCheckoutSummary);

  const effectivePaymentSplit: IosPaymentBreakdown = useMemo(
    () =>
      isSplitPaymentMode
        ? customPaymentSplit
        : {
            vietqrAmount: selectedMethod === 'VIETQR' ? amountDueAtCheckout : 0,
            posAmount: selectedMethod === 'POS' ? amountDueAtCheckout : 0,
            cashAmount: selectedMethod === 'CASH' ? amountDueAtCheckout : 0,
          },
    [isSplitPaymentMode, customPaymentSplit, selectedMethod, amountDueAtCheckout]
  );
  const allocatedPaymentTotal =
    effectivePaymentSplit.vietqrAmount + effectivePaymentSplit.posAmount + effectivePaymentSplit.cashAmount;
  const isPaymentAllocationValid = amountDueAtCheckout === 0 || allocatedPaymentTotal === amountDueAtCheckout;
  const normalizedRemainingPayment = useMemo(
    () =>
      resolveNormalizedPaymentBreakdown(
        amountDueAtCheckout,
        isSplitPaymentMode ? 'MIXED' : selectedMethod,
        effectivePaymentSplit
      ),
    [amountDueAtCheckout, isSplitPaymentMode, selectedMethod, effectivePaymentSplit]
  );
  const normalizedEffectivePayment = preCheckoutSummary.hasPreCheckoutPayment
    ? combinePaymentBreakdowns(
        collectedTotal,
        preCheckoutSummary.preCheckoutBreakdown,
        normalizedRemainingPayment.breakdown
      )
    : normalizedRemainingPayment;
  const vietQrTransferAmount = amountDueAtCheckout === 0 ? 0 : effectivePaymentSplit.vietqrAmount;
  const qrInfo = buildCheckoutVietQrInfo({
    booking,
    tipAmount: remainingUnpaidTip,
    vietQrTransferAmount,
    tipTransferAmount: remainingUnpaidTip,
  });
  const { branchCode, qrTransferContent, vietQrUrl } = qrInfo;

  const handleToggleSplitMode = (nextSplit: boolean) => {
    if (nextSplit) {
      setCustomPaymentSplit({
        vietqrAmount: selectedMethod === 'VIETQR' ? amountDueAtCheckout : 0,
        posAmount: selectedMethod === 'POS' ? amountDueAtCheckout : 0,
        cashAmount: selectedMethod === 'CASH' ? amountDueAtCheckout : 0,
      });
      setIsSplitPaymentMode(true);
      return;
    }
    const dominant: 'CASH' | 'POS' | 'VIETQR' =
      customPaymentSplit.vietqrAmount > 0
        ? 'VIETQR'
        : customPaymentSplit.posAmount > 0
          ? 'POS'
          : customPaymentSplit.cashAmount > 0
            ? 'CASH'
            : selectedMethod;
    setSelectedMethod(dominant);
    setIsSplitPaymentMode(false);
  };

  const dispatchChoosePayment = (zaloConsentData: {
    agreed: boolean;
    phone: string;
    sentAt?: string;
    voucherCode?: string;
  }) => {
    if (!isDebtValid || isSettled) return;
    onChoosePayment(
      normalizedEffectivePayment.paymentMethod,
      tipAmount,
      effectiveDiamondUsed,
      transferProofPhoto || undefined,
      zaloConsentData,
      {
        promotionId:
          promoBreakdown.unifiedOrderPromotionId ??
          (isSessionWaivedIntoNewCombo ? null : fallbackOrderPromo?.promotionId) ??
          null,
        appliedPromotion: isSessionWaivedIntoNewCombo ? null : fallbackOrderPromo,
        servicePromotionId: servicePromo?.promotionId ?? null,
        servicePromotion: servicePromo,
        comboPromotionId: null,
        comboPromotion: null,
        underComboPromotionId: null,
        underComboPromotion: null,
        cartProducts,
        paymentBreakdown: normalizedEffectivePayment.breakdown,
        debtAmount,
        tipTransferProofPhoto: tipTransferProofPhoto || undefined,
        qrSplitTipSeparate: qrSplitMode === 'SEPARATE',
      }
    );
  };

  const {
    isProductQrScannerOpen,
    setIsProductQrScannerOpen,
    isQrModalOpen,
    setIsQrModalOpen,
    isZaloModalOpen,
    setIsZaloModalOpen,
    zaloPhone,
    setZaloPhone,
    isSendingZalo,
    isZaloSentSuccess,
    copySuccess,
    copyToClipboard,
    handleConfirmQrPaid,
    handleConfirmZaloSend,
    handleSkipZalo,
  } = useCheckoutModalControls(
    booking?.billing?.zaloConsent?.phone || booking?.customerPhone || '0938.204.567',
    dispatchChoosePayment
  );

  const handleProceed = () => {
    if (!isDebtValid || isSettled) return;
    if (
      amountDueAtCheckout > 0 &&
      (!isPaymentAllocationValid || (effectivePaymentSplit.posAmount > 0 && !transferProofPhoto))
    ) {
      return;
    }
    if (vietQrTransferAmount > 0) {
      setIsQrModalOpen(true);
      return;
    }
    setIsZaloModalOpen(true);
  };

  return {
    selectedMethod,
    setSelectedMethod,
    isSplitPaymentMode,
    setIsSplitPaymentMode,
    setCustomPaymentSplit,
    tipAmount,
    setTipAmount,
    activeTipPercent,
    setActiveTipPercent,
    isCustomTipOpen,
    setIsCustomTipOpen,
    customTipInput,
    setCustomTipInput,
    setDiamondUsed,
    showStaffRewards,
    setShowStaffRewards,
    isProductQrScannerOpen,
    setIsProductQrScannerOpen,
    isQrModalOpen,
    setIsQrModalOpen,
    isZaloModalOpen,
    zaloPhone,
    setZaloPhone,
    isSendingZalo,
    isZaloSentSuccess,
    copySuccess,
    transferProofPhoto,
    proofCloudSyncStatus,
    tipTransferProofPhoto,
    tipProofCloudSyncStatus,
    fileInputRef,
    tipFileInputRef,
    handleCaptureProof,
    handleCaptureTipProof,
    qrSplitMode,
    setQrSplitMode,
    customerName,
    customerPhone,
    assignedStaff,
    checkInStaff,
    checkOutStaff,
    serviceName,
    servicePrice,
    upgradePrice,
    resolvedWallets,
    comboSelection,
    selectedCombo,
    selectedCombos,
    selectedUnderCombo,
    selectedUnderCombos,
    comboRedemption,
    bookingWithLocalSelections,
    isComboLive,
    effectiveServiceCharge,
    actorTipBreakdown,
    comboTotal,
    vatRate,
    servicePromo,
    rememberedServicePromo,
    cartProducts,
    promotions,
    isPromotionsLoading,
    promotionsError,
    promoPickerTarget,
    setPromoPickerTarget,
    applyPromoChange,
    handleOpenItemPromotionPicker,
    handleClearItemPromotion,
    promoBreakdown,
    fallbackOrderPromo,
    appliedPromotionDisplayName,
    handleScannedProduct,
    handleRemoveScannedUnit,
    productTotal,
    subtotal,
    promotionDiscountAmount,
    vatAmount,
    isCheckoutStaffCc,
    comboTotalRevenue,
    dualComboBonus,
    totalComboBonus,
    hasBothCombos,
    customerDiamondBalance,
    isSettled,
    isCreditLockedByPromotion,
    hasPartialCreditRestriction,
    maxDiamondCanUse,
    effectiveDiamondUsed,
    diamondDiscountAmount,
    diamondRate: DIAMOND_RATE,
    finalGrandTotal,
    preCheckoutSummary,
    amountDueAtCheckout,
    debtAmount,
    setDebtAmount,
    maxDebt,
    isDebtValid,
    tipBaseAmount,
    percentTipSuggestions,
    effectivePaymentSplit,
    normalizedRemainingPayment,
    normalizedEffectivePayment,
    vietQrTransferAmount,
    qrInfo,
    branchCode,
    qrTransferContent,
    vietQrUrl,
    copyToClipboard,
    handleToggleSplitMode,
    handleProceed,
    handleConfirmQrPaid,
    handleConfirmZaloSend,
    handleSkipZalo,
  };
}
