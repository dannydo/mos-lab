'use client';

import { useState, useMemo, useEffect, useCallback, useRef, SetStateAction } from 'react';
import {
  checkWelcomeComboEligibility,
  matchComboCategoryAndVolumeFromBooking,
  getComboPackagesForCategoryAndVolume,
  getUnderLashComboPackages,
  resolveServicePriceSplit,
  type ComboTodayUsageMode,
  type MatchedComboPackageOption,
} from '@mos-lab/shared';
import type { BookingItem } from '../../../state/mockData';
import { getLocalProgressSnapshot } from '../../../state/offlineSync';
import { calculateLashPricingAndCvPoints } from '../LashMaterialConstraintMatrix';
import {
  addPkgToComboCart,
  buildSelectedCombosFromCart,
  hydrateConsultationComboCarts,
  removePkgFromComboCart,
  setComboCartQty,
  sumComboCartPrice,
  type ComboCartEntry,
} from '../../../state/iosComboCartHelpers';
import {
  extractExistingUnderExpirySnapshot,
  extractExistingUpperExpirySnapshot,
  resolveDefaultUnderTodayUsageMode,
  resolveDefaultUpperTodayUsageMode,
} from './comboExpiryConsultHelpers';
import {
  buildConsultationSpecsSummary,
  computeIsSameAsComboService,
  computeSingleUpgradeDiff,
  resolveComboBasePrices,
} from './consultationComboPricingHelpers';
import type { PendingUpgradeConfirmationState } from './ConsultationTypes';
import type { useLashDesignSelection } from './useLashDesignSelection';

interface UseConsultationComboAndUpgradeParams {
  booking?: BookingItem;
  design: ReturnType<typeof useLashDesignSelection>;
}

export function useConsultationComboAndUpgrade({ booking, design }: UseConsultationComboAndUpgradeParams) {
  const [upgradeScope, setUpgradeScope] = useState<'SINGLE' | 'ALL'>('SINGLE');
  const [retainUpgradeMode, setRetainUpgradeMode] = useState<'DEDUCT_NORMAL' | 'PAY_DIFF'>('DEDUCT_NORMAL');
  const [pendingUpgradeConfirmation, setPendingUpgradeConfirmation] = useState<PendingUpgradeConfirmationState | null>(
    null
  );
  const [hasConfirmedUpgrade, setHasConfirmedUpgrade] = useState<boolean>(false);

  const {
    isComboLive,
    comboName,
    comboRemainingSessions,
    autoComboSpec,
    comboNormalRemaining,
    comboRetainRemaining,
    hasComboNormalRemaining,
    hasComboRetainRemaining,
    selectedMaterial,
    currentMaterialSpec,
    isAlwaysFullSet,
    selectedStyle,
    selectedCurl,
    selectedThickness,
    selectedLengths,
    selectedColor,
    selectedVolume,
    selectedCount,
    serviceType,
    hasUnderMinkCombo,
    hasUnderMink,
    setHasUnderMink,
    underMinkServiceType,
  } = design;

  // Tùy chọn mua thêm Gói Combo bất kỳ (Mi Trên & Mi Dưới)
  const welcomeEligibility = useMemo(
    () =>
      checkWelcomeComboEligibility({
        customerVisits: booking?.customerVisits ?? 1,
        lashHistoryDates: (booking?.lashHistory || []).map((h) => h.date),
      }),
    [booking?.customerVisits, booking?.lashHistory]
  );

  const autoMatchedCombo = useMemo(
    () =>
      matchComboCategoryAndVolumeFromBooking({
        serviceName: booking?.serviceName,
        servicePrice: booking?.servicePrice,
        serviceType: serviceType || booking?.serviceType,
        material: selectedMaterial || booking?.attributes?.material,
        volume: selectedVolume || booking?.attributes?.volume,
        count: selectedCount || booking?.attributes?.count,
        comboName: design.resolvedWallets.effectiveComboLiveStatus.comboName,
        serviceKey: design.resolvedWallets.effectiveComboLiveStatus.serviceKey,
      }),
    [
      booking?.serviceName,
      booking?.servicePrice,
      booking?.serviceType,
      serviceType,
      selectedMaterial,
      selectedVolume,
      selectedCount,
      booking?.attributes?.material,
      booking?.attributes?.volume,
      booking?.attributes?.count,
      design.resolvedWallets.effectiveComboLiveStatus.comboName,
      design.resolvedWallets.effectiveComboLiveStatus.serviceKey,
    ]
  );

  const [isComboCatalogModalOpen, setIsComboCatalogModalOpen] = useState<boolean>(false);
  const [comboCatalogTarget, setComboCatalogTarget] = useState<'upper' | 'under'>('upper');

  const bookingId = booking?.id;
  const savedSelectedCombo = booking?.selectedCombo;
  const savedSelectedCombos = booking?.selectedCombos;
  const savedSelectedUnderCombo = booking?.selectedUnderCombo;
  const savedSelectedUnderCombos = booking?.selectedUnderCombos;

  const { upperCart: hydratedUpperComboCart, underCart: hydratedUnderComboCart } = useMemo(() => {
    const snap = bookingId ? getLocalProgressSnapshot(bookingId) : null;
    return hydrateConsultationComboCarts({
      booking: {
        selectedCombo: savedSelectedCombo,
        selectedCombos: savedSelectedCombos,
        selectedUnderCombo: savedSelectedUnderCombo,
        selectedUnderCombos: savedSelectedUnderCombos,
      },
      draft: snap?.consultationDraft,
      welcomeEligibility,
      autoMatchedCombo,
    });
  }, [
    bookingId,
    savedSelectedCombo,
    savedSelectedCombos,
    savedSelectedUnderCombo,
    savedSelectedUnderCombos,
    welcomeEligibility,
    autoMatchedCombo,
  ]);

  const [manualUpperCartEdit, setManualUpperCartEdit] = useState<{
    bookingId: number | undefined;
    cart: ComboCartEntry[];
  } | null>(null);
  const [manualUnderCartEdit, setManualUnderCartEdit] = useState<{
    bookingId: number | undefined;
    cart: ComboCartEntry[];
  } | null>(null);

  const upperComboCart =
    manualUpperCartEdit && manualUpperCartEdit.bookingId === booking?.id
      ? manualUpperCartEdit.cart
      : hydratedUpperComboCart;
  const underComboCart =
    manualUnderCartEdit && manualUnderCartEdit.bookingId === booking?.id
      ? manualUnderCartEdit.cart
      : hydratedUnderComboCart;

  const selectedNewComboPkg = upperComboCart[0]?.pkg ?? null;
  const selectedUnderComboPkg = underComboCart[0]?.pkg ?? null;

  const updateUpperComboCart = useCallback(
    (updater: (prev: ComboCartEntry[]) => ComboCartEntry[]) => {
      setManualUpperCartEdit((prev) => {
        const current = prev && prev.bookingId === booking?.id ? prev.cart : hydratedUpperComboCart;
        return { bookingId: booking?.id, cart: updater(current) };
      });
    },
    [booking?.id, hydratedUpperComboCart]
  );

  const updateUnderComboCart = useCallback(
    (updater: (prev: ComboCartEntry[]) => ComboCartEntry[]) => {
      setManualUnderCartEdit((prev) => {
        const current = prev && prev.bookingId === booking?.id ? prev.cart : hydratedUnderComboCart;
        return { bookingId: booking?.id, cart: updater(current) };
      });
    },
    [booking?.id, hydratedUnderComboCart]
  );

  const setSelectedNewComboPkg = useCallback(
    (next: SetStateAction<MatchedComboPackageOption | null>) => {
      updateUpperComboCart((current) => {
        const resolved = typeof next === 'function' ? next(current[0]?.pkg ?? null) : next;
        if (!resolved) return [];
        const existingQty = current.find((c) => c.pkg.id === resolved.id)?.quantity ?? 1;
        return [{ pkg: resolved, quantity: existingQty }, ...current.filter((c) => c.pkg.id !== resolved.id)];
      });
    },
    [updateUpperComboCart]
  );

  const setSelectedUnderComboPkg = useCallback(
    (next: SetStateAction<MatchedComboPackageOption | null>) => {
      updateUnderComboCart((current) => {
        const resolved = typeof next === 'function' ? next(current[0]?.pkg ?? null) : next;
        if (!resolved) return [];
        const existingQty = current.find((c) => c.pkg.id === resolved.id)?.quantity ?? 1;
        return [{ pkg: resolved, quantity: existingQty }, ...current.filter((c) => c.pkg.id !== resolved.id)];
      });
    },
    [updateUnderComboCart]
  );

  const handleChangeUpperComboQty = useCallback(
    (pkgId: string, nextQty: number) => {
      updateUpperComboCart((prev) => setComboCartQty(prev, pkgId, nextQty));
    },
    [updateUpperComboCart]
  );

  const handleRemoveUpperCombo = useCallback(
    (pkgId: string) => {
      updateUpperComboCart((prev) => removePkgFromComboCart(prev, pkgId));
    },
    [updateUpperComboCart]
  );

  const handleChangeUnderComboQty = useCallback(
    (pkgId: string, nextQty: number) => {
      updateUnderComboCart((prev) => setComboCartQty(prev, pkgId, nextQty));
    },
    [updateUnderComboCart]
  );

  const handleRemoveUnderCombo = useCallback(
    (pkgId: string) => {
      updateUnderComboCart((prev) => removePkgFromComboCart(prev, pkgId));
    },
    [updateUnderComboCart]
  );

  const handleApplyComboCarts = useCallback(
    ({ upperCart, underCart }: { upperCart: ComboCartEntry[]; underCart: ComboCartEntry[] }) => {
      setManualUpperCartEdit({ bookingId: booking?.id, cart: upperCart });
      setManualUnderCartEdit({ bookingId: booking?.id, cart: underCart });
      if (underCart.length > 0) {
        setHasUnderMink(true);
      }
    },
    [booking?.id, setHasUnderMink]
  );

  const quickUpperPackages = useMemo(() => {
    return getComboPackagesForCategoryAndVolume({
      categoryId: autoMatchedCombo.categoryId,
      volume: autoMatchedCombo.volume,
      welcomeEligibility,
      includeVvipPass: false,
    }).filter((p) => !p.isLocked);
  }, [autoMatchedCombo.categoryId, autoMatchedCombo.volume, welcomeEligibility]);

  const quickUnderPackages = useMemo(() => {
    return getUnderLashComboPackages(welcomeEligibility).filter((p) => !p.isLocked);
  }, [welcomeEligibility]);

  const handleOpenComboModal = (target: 'upper' | 'under') => {
    setComboCatalogTarget(target);
    setIsComboCatalogModalOpen(true);
  };

  const handleSelectComboPackage = (pkg: MatchedComboPackageOption) => {
    if (pkg.volume === 'under') {
      updateUnderComboCart((prev) => addPkgToComboCart(prev, pkg));
      setHasUnderMink(true);
    } else {
      updateUpperComboCart((prev) => addPkgToComboCart(prev, pkg));
    }
  };

  const livePricingAndCvPoints = useMemo(() => {
    return calculateLashPricingAndCvPoints({
      materialId: selectedMaterial,
      countStr: selectedCount,
      volumeStr: selectedVolume,
      designId: selectedStyle,
      colorStr: selectedColor,
      originalBookedPrice: booking?.servicePrice || 550000,
      serviceType,
      hasUnderMink,
      underMinkServiceType,
      hasUnderMinkCombo,
    });
  }, [
    selectedMaterial,
    selectedCount,
    selectedVolume,
    selectedStyle,
    selectedColor,
    booking?.servicePrice,
    serviceType,
    hasUnderMink,
    underMinkServiceType,
    hasUnderMinkCombo,
  ]);

  const comboPurchaseTotal = sumComboCartPrice(upperComboCart) + sumComboCartPrice(underComboCart);

  const { upperServicePrice, underServicePrice } = useMemo(
    () =>
      resolveServicePriceSplit({
        servicePrice: livePricingAndCvPoints.skuPrice,
        serviceName: livePricingAndCvPoints.skuName,
        hasUnderMink,
        underMinkServiceType,
        hasUnderMinkCombo,
      }),
    [
      livePricingAndCvPoints.skuPrice,
      livePricingAndCvPoints.skuName,
      hasUnderMink,
      underMinkServiceType,
      hasUnderMinkCombo,
    ]
  );

  const autoMatchedCategoryId = autoMatchedCombo.categoryId;

  const effUpper = design.resolvedWallets.displayUpperWallet || design.resolvedWallets.effectiveComboLiveStatus;
  const effUnder = design.resolvedWallets.displayUnderWallet || design.resolvedWallets.effectiveUnderMinkComboStatus;
  const upperSnapKey = `${booking?.id || 0}:${design.resolvedWallets.selectedUpperComboBalanceId ?? 'none'}:${design.resolvedWallets.skipUpperCombo ? 1 : 0}:${effUpper?.isExpired ? 1 : 0}:${effUpper?.isFrozen ? 1 : 0}:${effUpper?.remainingSessions ?? 0}:${effUpper?.normalRemaining ?? ''}:${effUpper?.retainRemaining ?? ''}:${effUpper?.dateExpired || ''}`;
  const underSnapKey = `${booking?.id || 0}:${design.resolvedWallets.selectedUnderComboBalanceId ?? 'none'}:${design.resolvedWallets.skipUnderCombo ? 1 : 0}:${effUnder?.isExpired ? 1 : 0}:${effUnder?.isFrozen ? 1 : 0}:${effUnder?.remainingSessions ?? 0}:${effUnder?.normalRemaining ?? ''}:${effUnder?.retainRemaining ?? ''}:${effUnder?.dateExpired || ''}`;
  const savedUsageKey = `${booking?.selectedCombo?.todayUsageMode || ''}:${booking?.selectedCombo?.todaySingleServiceWaived ?? ''}:${booking?.selectedUnderCombo?.todayUsageMode || ''}:${booking?.selectedUnderCombo?.todaySingleServiceWaived ?? ''}:${booking?.skipUpperCombo ? 1 : 0}:${booking?.skipUnderCombo ? 1 : 0}`;

  const existingUpperExpirySnapshot = useMemo(() => extractExistingUpperExpirySnapshot(booking), [upperSnapKey]);
  const existingUnderExpirySnapshot = useMemo(() => extractExistingUnderExpirySnapshot(booking), [underSnapKey]);
  const defaultUpperUsageMode = useMemo(
    () => resolveDefaultUpperTodayUsageMode(booking),
    [upperSnapKey, savedUsageKey]
  );
  const defaultUnderUsageMode = useMemo(
    () => resolveDefaultUnderTodayUsageMode(booking, hasUnderMink),
    [underSnapKey, savedUsageKey, hasUnderMink]
  );

  const [manualUpperUsageEdit, setManualUpperUsageEdit] = useState<{
    bookingId: number | undefined;
    mode: ComboTodayUsageMode;
  } | null>(null);
  const [manualUnderUsageEdit, setManualUnderUsageEdit] = useState<{
    bookingId: number | undefined;
    mode: ComboTodayUsageMode;
  } | null>(null);

  const rawUpperTodayUsageMode: ComboTodayUsageMode =
    manualUpperUsageEdit && manualUpperUsageEdit.bookingId === booking?.id
      ? manualUpperUsageEdit.mode
      : defaultUpperUsageMode;
  const upperTodayUsageMode: ComboTodayUsageMode =
    !isComboLive && rawUpperTodayUsageMode === 'USE_OLD_COMBO' ? defaultUpperUsageMode : rawUpperTodayUsageMode;
  const rawUnderTodayUsageMode: ComboTodayUsageMode =
    manualUnderUsageEdit && manualUnderUsageEdit.bookingId === booking?.id
      ? manualUnderUsageEdit.mode
      : defaultUnderUsageMode;
  const underTodayUsageMode: ComboTodayUsageMode =
    !hasUnderMinkCombo && rawUnderTodayUsageMode === 'USE_OLD_COMBO' ? defaultUnderUsageMode : rawUnderTodayUsageMode;

  const setUpperTodayUsageMode = useCallback(
    (mode: ComboTodayUsageMode) => {
      setManualUpperUsageEdit({ bookingId: booking?.id, mode });
    },
    [booking?.id]
  );
  const setUnderTodayUsageMode = useCallback(
    (mode: ComboTodayUsageMode) => {
      setManualUnderUsageEdit({ bookingId: booking?.id, mode });
    },
    [booking?.id]
  );

  const isRemovalService = serviceType === 'Removal';

  const builtComboSelection = useMemo(
    () =>
      buildSelectedCombosFromCart({
        upperCart: upperComboCart,
        underCart: underComboCart,
        todaySingleUpperPrice: upperServicePrice,
        todaySingleUnderPrice: underServicePrice,
        primaryUpperUsageMode: isRemovalService ? 'RETAIL_OR_VOUCHER' : upperTodayUsageMode,
        primaryUnderUsageMode: underTodayUsageMode,
        todayServiceType: serviceType === 'Retain' ? 'Retain' : 'Normal',
        underServiceType: underMinkServiceType,
        isPackageSaleOnly: isRemovalService,
        existingPrimaryUpperWallet: existingUpperExpirySnapshot,
        existingPrimaryUnderWallet: existingUnderExpirySnapshot,
        allCustomerWallets: booking?.comboWallets || [],
      }),
    [
      upperComboCart,
      underComboCart,
      upperServicePrice,
      underServicePrice,
      isRemovalService,
      upperTodayUsageMode,
      underTodayUsageMode,
      serviceType,
      underMinkServiceType,
      existingUpperExpirySnapshot,
      existingUnderExpirySnapshot,
      booking?.comboWallets,
    ]
  );

  const selectedUpperExpiry = builtComboSelection.multiExpiry.primaryUpperExpiry;
  const selectedUnderExpiry = builtComboSelection.multiExpiry.primaryUnderExpiry;
  const multiComboExpiry = builtComboSelection.multiExpiry;
  const selectedCombos = builtComboSelection.selectedCombos;
  const selectedUnderCombos = builtComboSelection.selectedUnderCombos;
  const selectedComboObject = builtComboSelection.selectedCombo;
  const selectedUnderComboObject = builtComboSelection.selectedUnderCombo;
  const comboBonusSummary = builtComboSelection.bonusSummary;

  const prevBookingIdForRetainModeRef = useRef<number | undefined>(booking?.id);
  const prevBalanceIdForRetainModeRef = useRef<number | null | undefined>(
    design.resolvedWallets.selectedUpperComboBalanceId
  );

  useEffect(() => {
    const contextChanged =
      prevBookingIdForRetainModeRef.current !== booking?.id ||
      prevBalanceIdForRetainModeRef.current !== design.resolvedWallets.selectedUpperComboBalanceId;
    prevBookingIdForRetainModeRef.current = booking?.id;
    prevBalanceIdForRetainModeRef.current = design.resolvedWallets.selectedUpperComboBalanceId;

    if (isComboLive) {
      if (!hasComboNormalRemaining && hasComboRetainRemaining) {
        setRetainUpgradeMode('PAY_DIFF');
      } else if (hasComboNormalRemaining && (!hasComboRetainRemaining || contextChanged)) {
        setRetainUpgradeMode('DEDUCT_NORMAL');
      }
    } else if (contextChanged) {
      setRetainUpgradeMode('DEDUCT_NORMAL');
    }
  }, [
    booking?.id,
    design.resolvedWallets.selectedUpperComboBalanceId,
    isComboLive,
    hasComboNormalRemaining,
    hasComboRetainRemaining,
  ]);

  const cleanServiceName = useMemo(() => {
    if (serviceType === 'Removal') return 'Tháo Mi (Removal)';
    return livePricingAndCvPoints.skuName.replace(/\s*\d+[Kk]\b/g, '').trim();
  }, [livePricingAndCvPoints.skuName, serviceType]);

  const specsSummaryString = useMemo(
    () =>
      serviceType === 'Removal'
        ? 'Tháo mi sạch · 30 phút · Không nối mới'
        : buildConsultationSpecsSummary({
            currentMaterialSpec,
            selectedMaterial,
            selectedVolume,
            selectedStyle,
            selectedCount,
            selectedCurl,
            selectedThickness,
            selectedLengths,
          }),
    [
      serviceType,
      currentMaterialSpec,
      selectedMaterial,
      selectedVolume,
      selectedStyle,
      selectedCount,
      selectedCurl,
      selectedThickness,
      selectedLengths,
    ]
  );

  const comboCatalogPricing = useMemo(() => {
    const normal = calculateLashPricingAndCvPoints({
      materialId: autoComboSpec.materialId,
      volumeStr: autoComboSpec.volume,
      countStr: autoComboSpec.count,
      serviceType: 'Normal',
    });
    const retain = calculateLashPricingAndCvPoints({
      materialId: autoComboSpec.materialId,
      volumeStr: autoComboSpec.volume,
      countStr: autoComboSpec.count,
      serviceType: 'Retain',
    });
    return {
      newPrice: normal.skuPrice,
      refillPrice: retain.skuPrice,
    };
  }, [autoComboSpec]);

  const bookingServicePrice = booking?.servicePrice;
  const { comboBaseServicePrice, comboBaseRetainPrice } = useMemo(
    () =>
      resolveComboBasePrices({
        catalogNewPrice: comboCatalogPricing.newPrice,
        catalogRefillPrice: comboCatalogPricing.refillPrice,
        comboName,
        bookingServicePrice,
      }),
    [comboCatalogPricing.newPrice, comboCatalogPricing.refillPrice, comboName, bookingServicePrice]
  );

  const isSameAsComboService = useMemo(
    () =>
      computeIsSameAsComboService({
        isComboLive,
        currentMaterialSpec,
        autoComboSpec,
        selectedCount,
        selectedVolume,
      }),
    [isComboLive, currentMaterialSpec, autoComboSpec, selectedCount, selectedVolume]
  );

  const singleUpgradeDiff = useMemo(
    () =>
      computeSingleUpgradeDiff({
        isComboLive,
        isSameAsComboService,
        serviceType: serviceType === 'Retain' ? 'Retain' : 'Normal',
        isAlwaysFullSet,
        hasComboNormalRemaining,
        hasComboRetainRemaining,
        retainUpgradeMode,
        comboBaseServicePrice,
        comboBaseRetainPrice,
        skuPrice: livePricingAndCvPoints.skuPrice,
        upgradePrice: livePricingAndCvPoints.upgradePrice,
      }),
    [
      isComboLive,
      isSameAsComboService,
      serviceType,
      isAlwaysFullSet,
      retainUpgradeMode,
      hasComboNormalRemaining,
      hasComboRetainRemaining,
      livePricingAndCvPoints.skuPrice,
      livePricingAndCvPoints.upgradePrice,
      comboBaseServicePrice,
      comboBaseRetainPrice,
    ]
  );

  const normalUpgradeDiff = useMemo(() => {
    const targetNormalPrice = calculateLashPricingAndCvPoints({
      materialId: selectedMaterial,
      volumeStr: selectedVolume,
      countStr: selectedCount,
      serviceType: 'Normal',
    }).skuPrice;
    return Math.max(0, targetNormalPrice - comboBaseServicePrice);
  }, [selectedMaterial, selectedVolume, selectedCount, comboBaseServicePrice]);

  const retainUpgradeDiff = useMemo(() => {
    const targetRetainPrice = calculateLashPricingAndCvPoints({
      materialId: selectedMaterial,
      volumeStr: selectedVolume,
      countStr: selectedCount,
      serviceType: 'Retain',
    }).skuPrice;
    return Math.max(0, targetRetainPrice - comboBaseRetainPrice);
  }, [selectedMaterial, selectedVolume, selectedCount, comboBaseRetainPrice]);

  const totalUpgradeAmount = useMemo(() => {
    if (serviceType === 'Removal') return 0;
    if (!isComboLive) return singleUpgradeDiff;
    if (upgradeScope === 'ALL' && comboRemainingSessions > 1) {
      const totalNormalDiff = normalUpgradeDiff * comboNormalRemaining;
      const totalRetainDiff = retainUpgradeDiff * comboRetainRemaining;
      return totalNormalDiff + totalRetainDiff;
    }
    return singleUpgradeDiff;
  }, [
    serviceType,
    isComboLive,
    upgradeScope,
    comboRemainingSessions,
    singleUpgradeDiff,
    normalUpgradeDiff,
    retainUpgradeDiff,
    comboNormalRemaining,
    comboRetainRemaining,
  ]);

  return {
    upgradeScope,
    setUpgradeScope,
    retainUpgradeMode,
    setRetainUpgradeMode,
    pendingUpgradeConfirmation,
    setPendingUpgradeConfirmation,
    hasConfirmedUpgrade,
    setHasConfirmedUpgrade,
    welcomeEligibility,
    autoMatchedCombo,
    isComboCatalogModalOpen,
    setIsComboCatalogModalOpen,
    comboCatalogTarget,
    selectedNewComboPkg,
    setSelectedNewComboPkg,
    selectedUnderComboPkg,
    setSelectedUnderComboPkg,
    upperComboCart,
    underComboCart,
    handleChangeUpperComboQty,
    handleRemoveUpperCombo,
    handleChangeUnderComboQty,
    handleRemoveUnderCombo,
    handleApplyComboCarts,
    quickUpperPackages,
    quickUnderPackages,
    handleOpenComboModal,
    handleSelectComboPackage,
    comboPurchaseTotal,
    selectedCombos,
    selectedUnderCombos,
    selectedComboObject,
    selectedUnderComboObject,
    multiComboExpiry,
    comboBonusSummary,
    existingUpperExpirySnapshot,
    existingUnderExpirySnapshot,
    upperTodayUsageMode,
    setUpperTodayUsageMode,
    underTodayUsageMode,
    setUnderTodayUsageMode,
    selectedUpperExpiry,
    selectedUnderExpiry,
    livePricingAndCvPoints,
    cleanServiceName,
    specsSummaryString,
    comboBaseServicePrice,
    comboBaseRetainPrice,
    singleUpgradeDiff,
    normalUpgradeDiff,
    retainUpgradeDiff,
    totalUpgradeAmount,
  };
}
