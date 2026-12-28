'use client';

import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  calculateComboPurchaseAccounting,
  checkWelcomeComboEligibility,
  getComboPackagesForCategoryAndVolume,
  getLashFamilyInfo,
  getUnderLashComboPackages,
  getWingsComboCategory,
  isIosFalBooking,
  isPackageSaleOnlyBooking,
  isRemovalOnlyBooking,
  matchComboCategoryAndVolumeFromBooking,
  resolveActiveBookingComboWallets,
  resolveServicePriceSplit,
  resolveValidVolumeForCategory,
  type IosScannedProductCatalogMatch,
  type MatchedComboPackageOption,
  type WingsComboCategoryId,
} from '@mos-lab/shared';
import { BookingItem, SERUM_TIERS_CVL } from '../../../state/mockData';
import type { ActiveActorProfile } from '../../../state/useIosAppState';
import {
  addPkgToComboCart,
  hydrateUnderComboCartFromBooking,
  hydrateUpperComboCartFromBooking,
  removePkgFromComboCart,
  setComboCartQty,
  type ComboCartEntry,
} from '../../../state/iosComboCartHelpers';
import { parseDaysSinceLastVisit } from '../LashMaterialConstraintMatrix';
import { hasBookingPreattachedOrServicePromotion } from '../consultation/comboExpiryConsultHelpers';
import { computeUpsellRedemptionAccounting, computeUpsellTotals } from './upsellAccountingHelpers';
import {
  addScannedProductToCartProducts,
  applyYeppeumTierToCartProducts,
  buildUpsellCheckoutPayload,
  isYeppeumProductItem,
  removeScannedUnitFromCartProducts,
  resolveInitialSerumSelection,
  resolveUpsellAutoAndPreferredSpec,
} from './upsellCheckoutHelpers';
import { useUpsellComboExpiry } from './useUpsellComboExpiry';

export type UpsellGoToBillingPayload = {
  cartProducts?: NonNullable<BookingItem['cartProducts']>;
  selectedCombo?: NonNullable<BookingItem['selectedCombo']> | null;
  selectedCombos?: NonNullable<BookingItem['selectedCombos']>;
  selectedUnderCombo?: NonNullable<BookingItem['selectedUnderCombo']> | null;
  selectedUnderCombos?: NonNullable<BookingItem['selectedUnderCombos']>;
  comboRedemption?: NonNullable<BookingItem['comboRedemption']> | null;
  selectedUpperComboBalanceId?: number | null;
  selectedUnderComboBalanceId?: number | null;
  skipUpperCombo?: boolean;
  skipUnderCombo?: boolean;
};

interface UseUpsellScreenStateParams {
  booking?: BookingItem;
  actor?: ActiveActorProfile;
  onUpdateCartProducts?: (cartProducts: NonNullable<BookingItem['cartProducts']>) => void;
  onGoToBilling: (payload?: UpsellGoToBillingPayload) => void;
}

export function useUpsellScreenState({
  booking,
  actor,
  onUpdateCartProducts,
  onGoToBilling,
}: UseUpsellScreenStateParams) {
  const isSettled =
    booking?.billing?.settlementStatus === 'SETTLED_COMPLETED' ||
    booking?.orderState === 'Completed' ||
    Boolean(booking?.status === 'DONE' && booking?.billing?.completedAt);

  const initialSerum = resolveInitialSerumSelection(booking?.cartProducts);
  const [selectedSerumTierId, setSelectedSerumTierId] = useState<string>(initialSerum.tierId);
  const [localCartProducts, setLocalCartProducts] = useState<NonNullable<BookingItem['cartProducts']>>(
    () => booking?.cartProducts || []
  );

  useEffect(() => {
    const synced = resolveInitialSerumSelection(booking?.cartProducts);
    setSelectedSerumTierId(synced.tierId);
    setLocalCartProducts(booking?.cartProducts || []);
  }, [booking?.id, booking?.cartProducts]);

  const yeppeumCount = useMemo(
    () =>
      localCartProducts
        .filter((p) => isYeppeumProductItem(p))
        .reduce((sum, p) => sum + Math.max(0, Number(p.quantity || 0)), 0),
    [localCartProducts]
  );

  const resolvedWallets = useMemo(() => resolveActiveBookingComboWallets(booking || {}), [booking]);
  const effectiveUpperStatus = resolvedWallets.effectiveComboLiveStatus;

  const { autoMatched, preferredUpperSpec } = useMemo(
    () => resolveUpsellAutoAndPreferredSpec(booking, effectiveUpperStatus.comboName, effectiveUpperStatus.serviceKey),
    [booking, effectiveUpperStatus.comboName, effectiveUpperStatus.serviceKey]
  );

  const [manualSpecEdit, setManualSpecEdit] = useState<{
    bookingId: number | undefined;
    categoryId: WingsComboCategoryId;
    volume: number | 'under';
  } | null>(null);

  const activeCategoryId: WingsComboCategoryId =
    manualSpecEdit && manualSpecEdit.bookingId === booking?.id
      ? manualSpecEdit.categoryId
      : preferredUpperSpec.categoryId;
  const activeVolume: number | 'under' =
    manualSpecEdit && manualSpecEdit.bookingId === booking?.id ? manualSpecEdit.volume : preferredUpperSpec.volume;

  const setActiveCategoryAndVolume = useCallback(
    (categoryId: WingsComboCategoryId, volume: number | 'under') =>
      setManualSpecEdit({ bookingId: booking?.id, categoryId, volume }),
    [booking?.id]
  );

  const familyInfo = useMemo(() => getLashFamilyInfo(activeCategoryId), [activeCategoryId]);
  const isUpTierPackage = activeCategoryId !== autoMatched.categoryId;

  const handleSelectFamilyCategory = (targetCatId: WingsComboCategoryId) => {
    const validVol = resolveValidVolumeForCategory(targetCatId, activeVolume);
    setActiveCategoryAndVolume(targetCatId, validVol);
  };

  const welcomeEligibility = useMemo(
    () =>
      checkWelcomeComboEligibility({
        customerVisits: booking?.customerVisits ?? 1,
        lashHistoryDates: (booking?.lashHistory || []).map((h) => h.date),
      }),
    [booking?.customerVisits, booking?.lashHistory]
  );

  const matchedPackages = useMemo(
    () =>
      getComboPackagesForCategoryAndVolume({
        categoryId: activeCategoryId,
        volume: activeVolume,
        welcomeEligibility,
        includeVvipPass: true,
      }),
    [activeCategoryId, activeVolume, welcomeEligibility]
  );

  const isPackageSaleLog = isPackageSaleOnlyBooking(booking);
  const isRemovalOnly = isRemovalOnlyBooking(booking);
  const isExistingComboLive = !isPackageSaleLog && !isRemovalOnly && resolvedWallets.isRedeemingUpperToday;
  const remainingSessions = effectiveUpperStatus.remainingSessions ?? 0;

  const hasPreselectedAnyCombo = Boolean(
    booking?.selectedCombo ||
    (booking?.selectedCombos?.length || 0) > 0 ||
    booking?.selectedUnderCombo ||
    (booking?.selectedUnderCombos?.length || 0) > 0
  );
  const activeBookingPromotion = booking?.servicePromotion ?? booking?.appliedPromotion ?? null;
  const shouldAutoExpandRenewal = Boolean(
    isPackageSaleLog ||
    effectiveUpperStatus.isExpired ||
    effectiveUpperStatus.isExpiringSoon ||
    remainingSessions <= 2 ||
    hasPreselectedAnyCombo ||
    hasBookingPreattachedOrServicePromotion(booking)
  );
  const shouldCollapseNewComboByDefault = !isPackageSaleLog && isExistingComboLive && !shouldAutoExpandRenewal;
  const [showNewComboSection, setShowNewComboSection] = useState<boolean>(!shouldCollapseNewComboByDefault);

  useEffect(() => {
    setShowNewComboSection(!shouldCollapseNewComboByDefault);
  }, [shouldCollapseNewComboByDefault]);

  const hydratedUpperComboCart = useMemo<ComboCartEntry[]>(
    () =>
      hydrateUpperComboCartFromBooking(booking, welcomeEligibility, {
        categoryId: activeCategoryId,
        volume: activeVolume,
      }),
    [booking?.selectedCombo, booking?.selectedCombos, welcomeEligibility, activeCategoryId, activeVolume]
  );

  const [manualUpperCartEdit, setManualUpperCartEdit] = useState<{
    bookingId: number | undefined;
    cart: ComboCartEntry[];
  } | null>(null);

  const upperComboCart =
    manualUpperCartEdit && manualUpperCartEdit.bookingId === booking?.id
      ? manualUpperCartEdit.cart
      : hydratedUpperComboCart;

  const selectedNewComboId = upperComboCart[0]?.pkg.id || 'NONE';

  const updateUpperComboCart = useCallback(
    (updater: (prev: ComboCartEntry[]) => ComboCartEntry[]) => {
      setManualUpperCartEdit((prev) => {
        const current = prev && prev.bookingId === booking?.id ? prev.cart : hydratedUpperComboCart;
        return { bookingId: booking?.id, cart: updater(current) };
      });
    },
    [booking?.id, hydratedUpperComboCart]
  );

  const setSelectedNewComboId: Dispatch<SetStateAction<string>> = useCallback(
    (next) => {
      updateUpperComboCart((current) => {
        const currentId = current[0]?.pkg.id || 'NONE';
        const resolved = typeof next === 'function' ? next(currentId) : next;
        if (!resolved || resolved === 'NONE') return [];
        const pkg = matchedPackages.find((p) => p.id === resolved && !p.isLocked);
        if (!pkg) return current;
        if (current.length <= 1 && (!current[0] || current[0].quantity === 1)) {
          return [{ pkg, quantity: 1 }];
        }
        return addPkgToComboCart(current, pkg);
      });
    },
    [matchedPackages, updateUpperComboCart]
  );

  const handleChangeUpperComboQty = useCallback(
    (pkgId: string, nextQty: number) => updateUpperComboCart((prev) => setComboCartQty(prev, pkgId, nextQty)),
    [updateUpperComboCart]
  );
  const handleRemoveUpperCombo = useCallback(
    (pkgId: string) => updateUpperComboCart((prev) => removePkgFromComboCart(prev, pkgId)),
    [updateUpperComboCart]
  );

  const [showStaffRewards, setShowStaffRewards] = useState<boolean>(false);

  useEffect(() => {
    setShowStaffRewards(false);
  }, [booking?.id]);

  const currentCategory = useMemo(() => getWingsComboCategory(activeCategoryId), [activeCategoryId]);
  const selectedSerumTier = SERUM_TIERS_CVL.find((t) => t.id === selectedSerumTierId) || SERUM_TIERS_CVL[0];
  const selectedNewComboPkg: MatchedComboPackageOption | null = useMemo(
    () => upperComboCart[0]?.pkg || matchedPackages.find((c) => c.id === selectedNewComboId && !c.isLocked) || null,
    [upperComboCart, matchedPackages, selectedNewComboId]
  );

  const servicePrice = isPackageSaleLog ? 0 : (booking?.servicePrice ?? 770000);
  const serviceName =
    booking?.serviceName || (isPackageSaleLog ? 'Lịch Log Bán Gói (Không làm mi)' : 'Flawless Mink 770');
  const hasUnderMinkComboActive = !isPackageSaleLog && resolvedWallets.isRedeemingUnderToday;
  const { upperServicePrice, underServicePrice } = useMemo(
    () =>
      isPackageSaleLog
        ? { upperServicePrice: 0, underServicePrice: 0 }
        : resolveServicePriceSplit({
            servicePrice,
            serviceName: booking?.serviceName,
            hasUnderMink: booking?.attributes?.hasUnderMink,
            underMinkServiceType: booking?.attributes?.underMinkServiceType,
            hasUnderMinkCombo: hasUnderMinkComboActive,
          }),
    [
      isPackageSaleLog,
      servicePrice,
      booking?.serviceName,
      booking?.attributes?.hasUnderMink,
      booking?.attributes?.underMinkServiceType,
      hasUnderMinkComboActive,
    ]
  );
  const effectiveUpperSinglePrice =
    isPackageSaleLog || isIosFalBooking(booking) ? 0 : upperServicePrice > 0 ? upperServicePrice : servicePrice;

  const customerName = (booking?.customerName || 'Chị Trúc').replace(/\s*\(\s*Khách\s*Mới\s*\)/i, '').trim();
  const customerPhone = booking?.customerPhone || '';
  const customerVisits = booking?.customerVisits ?? 1;
  const isNewClient = customerVisits <= 1;
  const assignedStaffName = booking?.assignedStaffName || actor?.name || 'Phương Nhi';
  const assignedStaffTier = booking?.assignedStaffTier || actor?.tier || 'CVL';
  const actorName = actor?.name || 'Thảo Ly';

  const purchaseAccounting = useMemo(
    () =>
      selectedNewComboPkg ? calculateComboPurchaseAccounting(selectedNewComboPkg, effectiveUpperSinglePrice) : null,
    [selectedNewComboPkg, effectiveUpperSinglePrice]
  );

  const underLashPackages = useMemo(() => getUnderLashComboPackages(welcomeEligibility), [welcomeEligibility]);
  const hydratedUnderComboCart = useMemo<ComboCartEntry[]>(
    () => hydrateUnderComboCartFromBooking(booking, welcomeEligibility),
    [booking?.selectedUnderCombo, booking?.selectedUnderCombos, welcomeEligibility]
  );

  const [manualUnderCartEdit, setManualUnderCartEdit] = useState<{
    bookingId: number | undefined;
    cart: ComboCartEntry[];
  } | null>(null);

  const underComboCart =
    manualUnderCartEdit && manualUnderCartEdit.bookingId === booking?.id
      ? manualUnderCartEdit.cart
      : hydratedUnderComboCart;

  const selectedUnderComboId = underComboCart[0]?.pkg.id || 'NONE';

  const updateUnderComboCart = useCallback(
    (updater: (prev: ComboCartEntry[]) => ComboCartEntry[]) => {
      setManualUnderCartEdit((prev) => {
        const current = prev && prev.bookingId === booking?.id ? prev.cart : hydratedUnderComboCart;
        return { bookingId: booking?.id, cart: updater(current) };
      });
    },
    [booking?.id, hydratedUnderComboCart]
  );

  const setSelectedUnderComboId: Dispatch<SetStateAction<string>> = useCallback(
    (next) => {
      updateUnderComboCart((current) => {
        const currentId = current[0]?.pkg.id || 'NONE';
        const resolved = typeof next === 'function' ? next(currentId) : next;
        if (!resolved || resolved === 'NONE') return [];
        const pkg = underLashPackages.find((p) => p.id === resolved && !p.isLocked);
        if (!pkg) return current;
        if (current.length <= 1 && (!current[0] || current[0].quantity === 1)) {
          return [{ pkg, quantity: 1 }];
        }
        return addPkgToComboCart(current, pkg);
      });
    },
    [underLashPackages, updateUnderComboCart]
  );

  const handleChangeUnderComboQty = useCallback(
    (pkgId: string, nextQty: number) => updateUnderComboCart((prev) => setComboCartQty(prev, pkgId, nextQty)),
    [updateUnderComboCart]
  );
  const handleRemoveUnderCombo = useCallback(
    (pkgId: string) => updateUnderComboCart((prev) => removePkgFromComboCart(prev, pkgId)),
    [updateUnderComboCart]
  );
  const handleApplyComboCarts = useCallback(
    ({ upperCart, underCart }: { upperCart: ComboCartEntry[]; underCart: ComboCartEntry[] }) => {
      setManualUpperCartEdit({ bookingId: booking?.id, cart: upperCart });
      setManualUnderCartEdit({ bookingId: booking?.id, cart: underCart });
      if (upperCart[0]?.pkg) {
        setActiveCategoryAndVolume(upperCart[0].pkg.categoryId, upperCart[0].pkg.volume);
      }
      if (upperCart.length > 0 || underCart.length > 0) {
        setShowNewComboSection(true);
      }
    },
    [booking?.id, setActiveCategoryAndVolume]
  );

  const selectedUnderComboPkg: MatchedComboPackageOption | null = useMemo(
    () => underComboCart[0]?.pkg || underLashPackages.find((p) => p.id === selectedUnderComboId && !p.isLocked) || null,
    [underComboCart, underLashPackages, selectedUnderComboId]
  );
  const underPurchaseAccounting = useMemo(
    () =>
      selectedUnderComboPkg
        ? calculateComboPurchaseAccounting(selectedUnderComboPkg, underServicePrice || 390000)
        : null,
    [selectedUnderComboPkg, underServicePrice]
  );

  const comboExpiryState = useUpsellComboExpiry({
    booking,
    matchedPackages,
    underLashPackages,
    selectedNewComboPkg,
    selectedUnderComboPkg,
    isExistingComboLive,
    hasUnderMinkComboActive,
    underServicePrice,
  });

  const [simulateOnlyRefillLeft, setSimulateOnlyRefillLeft] = useState<boolean>(false);
  const existingComboMatch = useMemo(
    () =>
      matchComboCategoryAndVolumeFromBooking({
        comboName: effectiveUpperStatus.comboName,
        serviceKey: effectiveUpperStatus.serviceKey,
        serviceName: booking?.originalBookedServiceName || booking?.serviceName,
      }),
    [
      effectiveUpperStatus.comboName,
      effectiveUpperStatus.serviceKey,
      booking?.originalBookedServiceName,
      booking?.serviceName,
    ]
  );

  const daysSinceLastVisit = useMemo(
    () => parseDaysSinceLastVisit(booking?.lashHistory?.[0]?.date),
    [booking?.lashHistory]
  );

  const redemptionAccounting = useMemo(
    () =>
      computeUpsellRedemptionAccounting({
        isExistingComboLive,
        simulateOnlyRefillLeft,
        booking,
        existingComboCategoryId: existingComboMatch.categoryId,
        existingComboVolume: existingComboMatch.volume,
        targetCategoryId: autoMatched.categoryId,
        targetVolume: autoMatched.volume,
        daysSinceLastVisit,
      }),
    [isExistingComboLive, simulateOnlyRefillLeft, booking, existingComboMatch, autoMatched, daysSinceLastVisit]
  );

  const handleScannedProduct = useCallback(
    (scanned: IosScannedProductCatalogMatch) => {
      setLocalCartProducts((prev) => {
        const next = addScannedProductToCartProducts(prev, scanned, {
          yeppeumTierOverride: selectedSerumTier,
        });
        onUpdateCartProducts?.(next);
        return next;
      });
    },
    [selectedSerumTier, onUpdateCartProducts]
  );

  const handleRemoveScannedUnit = useCallback(
    (productIndex: number, inventoryWarehouseItemId?: number) => {
      setLocalCartProducts((prev) => {
        const next = removeScannedUnitFromCartProducts(prev, productIndex, inventoryWarehouseItemId);
        onUpdateCartProducts?.(next);
        return next;
      });
    },
    [onUpdateCartProducts]
  );

  const applySerumTierSelection = useCallback(
    (tierId: string) => {
      setSelectedSerumTierId(tierId);
      const nextTier = SERUM_TIERS_CVL.find((t) => t.id === tierId) || SERUM_TIERS_CVL[0];
      setLocalCartProducts((prev) => {
        const next = applyYeppeumTierToCartProducts(prev, nextTier);
        onUpdateCartProducts?.(next);
        return next;
      });
    },
    [onUpdateCartProducts]
  );

  const totals = computeUpsellTotals({
    booking,
    localCartProducts,
    yeppeumCount,
    selectedSerumTier,
    selectedNewComboPkg,
    selectedUnderComboPkg,
    upperComboCart,
    underComboCart,
    servicePrice,
    shouldUseOldUpperComboToday: comboExpiryState.shouldUseOldUpperComboToday,
    hasUnderMinkComboActive,
    upperTodayUsageMode: comboExpiryState.upperTodayUsageMode,
    shouldWaiveUnderToday: comboExpiryState.shouldWaiveUnderToday,
    redemptionAccounting,
  });

  const handleCollapseNewComboSection = () => {
    setShowNewComboSection(false);
    setManualUpperCartEdit({ bookingId: booking?.id, cart: [] });
    setManualUnderCartEdit({ bookingId: booking?.id, cart: [] });
  };

  const handleConfirmCheckout = () => {
    onGoToBilling(
      buildUpsellCheckoutPayload({
        existingCartProducts: localCartProducts,
        yeppeumCount,
        selectedSerumTier,
        isExistingComboLive,
        shouldUseOldUpperComboToday: comboExpiryState.shouldUseOldUpperComboToday,
        selectedNewComboPkg,
        deductTodayIntoCombo: comboExpiryState.deductTodayIntoCombo,
        upperTodayUsageMode: comboExpiryState.upperTodayUsageMode,
        selectedUpperExpiry: comboExpiryState.selectedUpperExpiry,
        existingUpperComboDateExpired: effectiveUpperStatus.dateExpired,
        purchaseAccounting,
        newComboBonus: totals.newComboBonus,
        isUpTierPackage,
        autoMatchedCategoryId: autoMatched.categoryId,
        servicePrice: effectiveUpperSinglePrice,
        redemptionAccounting,
        selectedUnderComboPkg,
        underPurchaseAccounting,
        underComboBonus: totals.underComboBonus,
        deductUnderTodayIntoCombo: comboExpiryState.shouldWaiveUnderToday,
        underTodayUsageMode: comboExpiryState.underTodayUsageMode,
        selectedUnderExpiry: comboExpiryState.selectedUnderExpiry,
        selectedUpperComboBalanceId: resolvedWallets.selectedUpperComboBalanceId,
        selectedUnderComboBalanceId: resolvedWallets.selectedUnderComboBalanceId,
        skipUpperCombo: resolvedWallets.skipUpperCombo,
        skipUnderCombo: resolvedWallets.skipUnderCombo,
        isPackageSaleOnly: isPackageSaleLog,
        upperComboCart,
        underComboCart,
        underServicePrice,
        existingPrimaryUpperWallet: comboExpiryState.existingUpperExpirySnapshot,
        existingPrimaryUnderWallet: comboExpiryState.existingUnderExpirySnapshot,
        allCustomerWallets: booking?.comboWallets || [],
      })
    );
  };

  return {
    isSettled,
    isPackageSaleLog,
    selectedSerumTierId,
    localCartProducts,
    yeppeumCount,
    resolvedWallets,
    autoMatched,
    activeCategoryId,
    activeVolume,
    setActiveCategoryAndVolume,
    familyInfo,
    isUpTierPackage,
    handleSelectFamilyCategory,
    welcomeEligibility,
    matchedPackages,
    isExistingComboLive,
    remainingSessions,
    activeBookingPromotion,
    showNewComboSection,
    setShowNewComboSection,
    selectedNewComboId,
    setSelectedNewComboId,
    showStaffRewards,
    setShowStaffRewards,
    currentCategory,
    selectedSerumTier,
    selectedNewComboPkg,
    servicePrice,
    serviceName,
    effectiveUpperSinglePrice,
    customerName,
    customerPhone,
    customerVisits,
    isNewClient,
    assignedStaffName,
    assignedStaffTier,
    actorName,
    purchaseAccounting,
    underLashPackages,
    selectedUnderComboId,
    setSelectedUnderComboId,
    selectedUnderComboPkg,
    upperComboCart,
    underComboCart,
    handleChangeUpperComboQty,
    handleRemoveUpperCombo,
    handleChangeUnderComboQty,
    handleRemoveUnderCombo,
    handleApplyComboCarts,
    comboExpiryState,
    simulateOnlyRefillLeft,
    setSimulateOnlyRefillLeft,
    redemptionAccounting,
    handleScannedProduct,
    handleRemoveScannedUnit,
    applySerumTierSelection,
    totals,
    handleCollapseNewComboSection,
    handleConfirmCheckout,
  };
}
