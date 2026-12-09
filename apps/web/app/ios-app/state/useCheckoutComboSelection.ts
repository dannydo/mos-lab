'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  checkWelcomeComboEligibility,
  isPackageSaleOnlyBooking,
  matchComboCategoryAndVolumeFromBooking,
  normalizeComboQuantity,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  resolveMatchedUnderComboFromSaved,
  resolveMatchedUpperComboFromSaved,
  resolveServicePriceSplit,
  type ComboTodayUsageMode,
  type CvToCvPlusRequirements,
  type ExistingComboSnapshotForExpiry,
  type IosSelectedCombo,
  type IosSelectedUnderCombo,
  type MatchedComboPackageOption,
  type WelcomeComboEligibilityResult,
  type WingsComboCategoryId,
} from '@mos-lab/shared';
import type { BookingItem } from './mockData';
import {
  buildSelectedCombosFromCart,
  hydrateUnderComboCartFromBooking,
  hydrateUpperComboCartFromBooking,
  removePkgFromComboCart,
  resolveCheckoutServiceFallbackPrice,
  scaleManualComboQuantityUpdate,
  setComboCartQty,
  type ComboCartEntry,
} from './iosComboCartHelpers';
import { getWingsMenuDetail } from '../components/screens/LashMaterialConstraintMatrix';
import {
  buildSelectedComboObjectsFromPackages,
  extractExistingUnderExpirySnapshot,
  extractExistingUpperExpirySnapshot,
  resolveDefaultUnderTodayUsageMode,
  resolveDefaultUpperTodayUsageMode,
} from '../components/screens/consultation/comboExpiryConsultHelpers';

export function resolveCheckoutBaseServicePrice(booking?: BookingItem | null, resolvedServiceName?: string): number {
  if (isPackageSaleOnlyBooking(booking)) return 0;
  const serviceName = resolvedServiceName || booking?.serviceName || '';
  const menuDetail = getWingsMenuDetail(
    booking?.attributes?.material || serviceName || '',
    booking?.attributes?.count || '',
    booking?.attributes?.volume || ''
  );
  return resolveCheckoutServiceFallbackPrice(booking, menuDetail, serviceName);
}

export interface UseCheckoutComboSelectionParams {
  booking?: BookingItem;
  serviceName: string;
  servicePrice: number;
  cvPlusRules?: Partial<CvToCvPlusRequirements>;
  onUpdateCombos?: (payload: {
    selectedCombo: BookingItem['selectedCombo'];
    selectedCombos?: BookingItem['selectedCombos'];
    selectedUnderCombo: BookingItem['selectedUnderCombo'];
    selectedUnderCombos?: BookingItem['selectedUnderCombos'];
    comboRedemption?: BookingItem['comboRedemption'];
  }) => void;
}

export interface CheckoutComboSelectionController {
  selectedCombo: BookingItem['selectedCombo'];
  selectedCombos: IosSelectedCombo[];
  selectedUnderCombo: BookingItem['selectedUnderCombo'];
  selectedUnderCombos: IosSelectedUnderCombo[];
  upperComboCart: ComboCartEntry[];
  underComboCart: ComboCartEntry[];
  comboRedemption: BookingItem['comboRedemption'];
  comboModalTarget: 'upper' | 'under' | null;
  openUpperComboModal: () => void;
  openUnderComboModal: () => void;
  closeComboModal: () => void;
  autoMatched: { categoryId: WingsComboCategoryId; volume: number | 'under' };
  welcomeEligibility: WelcomeComboEligibilityResult;
  existingUpperExpirySnapshot: ExistingComboSnapshotForExpiry | null;
  existingUnderExpirySnapshot: ExistingComboSnapshotForExpiry | null;
  upperTodayUsageMode: ComboTodayUsageMode;
  underTodayUsageMode: ComboTodayUsageMode;
  todayServiceType: 'Normal' | 'Retain';
  underServiceType: 'Normal' | 'Retain';
  hydratedSelectedUpperPkg: MatchedComboPackageOption | null;
  hydratedSelectedUnderPkg: MatchedComboPackageOption | null;
  isExistingUpperComboLive: boolean;
  todaySingleUpperPrice: number;
  handleApplyPackages: (payload: {
    upperPkg: MatchedComboPackageOption | null;
    underPkg: MatchedComboPackageOption | null;
  }) => void;
  handleSelectSinglePackage: (pkg: MatchedComboPackageOption) => void;
  handleChangeUpperUsageMode: (mode: ComboTodayUsageMode) => void;
  handleChangeUnderUsageMode: (mode: ComboTodayUsageMode) => void;
  handleRemoveUpperCombo: () => void;
  handleRemoveUnderCombo: () => void;
  handleApplyComboCarts: (payload: { upperCart: ComboCartEntry[]; underCart: ComboCartEntry[] }) => void;
  handleChangeComboQuantity: (pkgId: string, nextQty: number, isUnder?: boolean) => void;
  handleRemoveComboItem: (pkgId: string, isUnder?: boolean) => void;
}

export function useCheckoutComboSelection({
  booking,
  serviceName,
  servicePrice,
  cvPlusRules,
  onUpdateCombos,
}: UseCheckoutComboSelectionParams): CheckoutComboSelectionController {
  const [comboModalTarget, setComboModalTarget] = useState<'upper' | 'under' | null>(null);
  const [localSelectedCombos, setLocalSelectedCombos] = useState<IosSelectedCombo[]>(() =>
    normalizeSelectedUpperCombos(booking)
  );
  const [localSelectedUnderCombos, setLocalSelectedUnderCombos] = useState<IosSelectedUnderCombo[]>(() =>
    normalizeSelectedUnderCombos(booking)
  );
  const [localComboRedemption, setLocalComboRedemption] = useState<BookingItem['comboRedemption']>(
    () => booking?.comboRedemption ?? null
  );

  const localSelectedCombo = localSelectedCombos[0] ?? null;
  const localSelectedUnderCombo = localSelectedUnderCombos[0] ?? null;

  useEffect(() => {
    setLocalSelectedCombos(normalizeSelectedUpperCombos(booking));
  }, [booking?.id, booking?.selectedCombo, booking?.selectedCombos]);

  useEffect(() => {
    setLocalSelectedUnderCombos(normalizeSelectedUnderCombos(booking));
  }, [booking?.id, booking?.selectedUnderCombo, booking?.selectedUnderCombos]);

  useEffect(() => {
    setLocalComboRedemption(booking?.comboRedemption ?? null);
  }, [booking?.id, booking?.comboRedemption]);

  const effectiveBookingForCombos = useMemo(
    () =>
      booking
        ? {
            ...booking,
            selectedCombo: localSelectedCombo,
            selectedCombos: localSelectedCombos,
            selectedUnderCombo: localSelectedUnderCombo,
            selectedUnderCombos: localSelectedUnderCombos,
            comboRedemption: localComboRedemption,
          }
        : undefined,
    [
      booking,
      localSelectedCombo,
      localSelectedCombos,
      localSelectedUnderCombo,
      localSelectedUnderCombos,
      localComboRedemption,
    ]
  );

  const autoMatched = useMemo(
    () =>
      matchComboCategoryAndVolumeFromBooking({
        serviceName: booking?.serviceName || serviceName,
        servicePrice,
        material: booking?.attributes?.material,
        volume: booking?.attributes?.volume,
        count: booking?.attributes?.count,
        comboName: booking?.comboLiveStatus?.comboName,
        serviceKey: booking?.comboLiveStatus?.serviceKey,
      }),
    [
      booking?.serviceName,
      serviceName,
      servicePrice,
      booking?.attributes?.material,
      booking?.attributes?.volume,
      booking?.attributes?.count,
      booking?.comboLiveStatus?.comboName,
      booking?.comboLiveStatus?.serviceKey,
    ]
  );

  const welcomeEligibility = useMemo(
    () =>
      checkWelcomeComboEligibility({
        customerVisits: booking?.customerVisits ?? 1,
        lashHistoryDates: (booking?.lashHistory || []).map((h) => h.date),
      }),
    [booking?.customerVisits, booking?.lashHistory]
  );

  const existingUpperExpirySnapshot = useMemo(() => extractExistingUpperExpirySnapshot(booking), [booking]);
  const existingUnderExpirySnapshot = useMemo(() => extractExistingUnderExpirySnapshot(booking), [booking]);

  const isLogSale = isPackageSaleOnlyBooking(booking);
  const isExistingUpperComboLive = Boolean(
    !isLogSale &&
    booking?.comboLiveStatus?.isComboLive &&
    !booking?.comboLiveStatus?.isExpired &&
    (booking?.comboLiveStatus?.remainingSessions ?? 0) > 0
  );

  const { upperServicePrice: rawTodaySingleUpperPrice, underServicePrice: rawTodaySingleUnderPrice } = useMemo(
    () =>
      resolveServicePriceSplit({
        servicePrice,
        serviceName: booking?.serviceName || serviceName,
        hasUnderMink: booking?.attributes?.hasUnderMink,
        underMinkServiceType: booking?.attributes?.underMinkServiceType,
        hasUnderMinkCombo: Boolean(
          booking?.underMinkComboStatus?.hasUnderCombo && (booking?.underMinkComboStatus?.remainingSessions ?? 0) > 0
        ),
      }),
    [
      servicePrice,
      booking?.serviceName,
      serviceName,
      booking?.attributes?.hasUnderMink,
      booking?.attributes?.underMinkServiceType,
      booking?.underMinkComboStatus?.hasUnderCombo,
      booking?.underMinkComboStatus?.remainingSessions,
    ]
  );
  const todaySingleUpperPrice = isLogSale ? 0 : rawTodaySingleUpperPrice;
  const todaySingleUnderPrice = isLogSale ? 0 : rawTodaySingleUnderPrice;

  const todayServiceType: 'Normal' | 'Retain' = booking?.serviceType === 'Retain' ? 'Retain' : 'Normal';
  const underServiceType: 'Normal' | 'Retain' =
    booking?.attributes?.underMinkServiceType === 'Retain' ? 'Retain' : 'Normal';

  const upperTodayUsageMode = useMemo(
    () => resolveDefaultUpperTodayUsageMode(effectiveBookingForCombos),
    [effectiveBookingForCombos]
  );
  const underTodayUsageMode = useMemo(
    () =>
      resolveDefaultUnderTodayUsageMode(
        effectiveBookingForCombos,
        Boolean(todaySingleUnderPrice > 0 || booking?.attributes?.hasUnderMink)
      ),
    [effectiveBookingForCombos, todaySingleUnderPrice, booking?.attributes?.hasUnderMink]
  );

  const hydratedSelectedUpperPkg = useMemo(
    () =>
      resolveMatchedUpperComboFromSaved(localSelectedCombo, welcomeEligibility, {
        categoryId: autoMatched.categoryId,
        volume: autoMatched.volume,
      }),
    [localSelectedCombo, welcomeEligibility, autoMatched.categoryId, autoMatched.volume]
  );

  const hydratedSelectedUnderPkg = useMemo(
    () => resolveMatchedUnderComboFromSaved(localSelectedUnderCombo, welcomeEligibility),
    [localSelectedUnderCombo, welcomeEligibility]
  );

  const upperComboCart = useMemo(
    () =>
      hydrateUpperComboCartFromBooking(
        { selectedCombo: localSelectedCombo, selectedCombos: localSelectedCombos },
        welcomeEligibility,
        { categoryId: autoMatched.categoryId, volume: autoMatched.volume }
      ),
    [localSelectedCombo, localSelectedCombos, welcomeEligibility, autoMatched.categoryId, autoMatched.volume]
  );

  const underComboCart = useMemo(
    () =>
      hydrateUnderComboCartFromBooking(
        { selectedUnderCombo: localSelectedUnderCombo, selectedUnderCombos: localSelectedUnderCombos },
        welcomeEligibility
      ),
    [localSelectedUnderCombo, localSelectedUnderCombos, welcomeEligibility]
  );

  const commitComboPayload = useCallback(
    (payload: {
      selectedCombo: BookingItem['selectedCombo'];
      selectedCombos?: BookingItem['selectedCombos'];
      selectedUnderCombo: BookingItem['selectedUnderCombo'];
      selectedUnderCombos?: BookingItem['selectedUnderCombos'];
      comboRedemption?: BookingItem['comboRedemption'];
    }) => {
      const nextCombos =
        payload.selectedCombos !== undefined
          ? payload.selectedCombos || []
          : payload.selectedCombo
            ? [payload.selectedCombo]
            : [];
      const nextUnderCombos =
        payload.selectedUnderCombos !== undefined
          ? payload.selectedUnderCombos || []
          : payload.selectedUnderCombo
            ? [payload.selectedUnderCombo]
            : [];
      setLocalSelectedCombos(nextCombos);
      setLocalSelectedUnderCombos(nextUnderCombos);
      if (payload.comboRedemption !== undefined) {
        setLocalComboRedemption(payload.comboRedemption ?? null);
      }
      onUpdateCombos?.({
        selectedCombo: nextCombos[0] ?? null,
        selectedCombos: nextCombos,
        selectedUnderCombo: nextUnderCombos[0] ?? null,
        selectedUnderCombos: nextUnderCombos,
        ...(payload.comboRedemption !== undefined ? { comboRedemption: payload.comboRedemption } : {}),
      });
    },
    [onUpdateCombos]
  );

  const handleApplyComboCarts = useCallback(
    ({
      upperCart,
      underCart,
      upperModeOverride,
      underModeOverride,
    }: {
      upperCart: ComboCartEntry[];
      underCart: ComboCartEntry[];
      upperModeOverride?: ComboTodayUsageMode;
      underModeOverride?: ComboTodayUsageMode;
    }) => {
      const nextUpperMode = upperModeOverride ?? upperTodayUsageMode;
      const nextUnderMode = underModeOverride ?? underTodayUsageMode;
      const built = buildSelectedCombosFromCart({
        upperCart,
        underCart,
        todaySingleUpperPrice: todaySingleUpperPrice || servicePrice,
        todaySingleUnderPrice,
        primaryUpperUsageMode: nextUpperMode,
        primaryUnderUsageMode: nextUnderMode,
        todayServiceType,
        underServiceType,
        isPackageSaleOnly: isLogSale,
        existingPrimaryUpperWallet: existingUpperExpirySnapshot,
        existingPrimaryUnderWallet: existingUnderExpirySnapshot,
        allCustomerWallets: booking?.comboWallets || [],
        cvPlusRules,
      });
      const fallbackSingle = buildSelectedComboObjectsFromPackages({
        upperPkg: upperCart[0]?.pkg ?? null,
        underPkg: underCart[0]?.pkg ?? null,
        upperTodayUsageMode: nextUpperMode,
        underTodayUsageMode: nextUnderMode,
        booking: effectiveBookingForCombos,
        upperServicePrice: todaySingleUpperPrice || servicePrice,
        underServicePrice: todaySingleUnderPrice,
        autoMatchedCategoryId: autoMatched.categoryId,
        autoMatchedVolume: autoMatched.volume,
        cvPlusRules,
      });
      commitComboPayload({
        selectedCombo: built.selectedCombo ?? fallbackSingle.selectedCombo,
        selectedCombos: built.selectedCombos,
        selectedUnderCombo: built.selectedUnderCombo ?? fallbackSingle.selectedUnderCombo,
        selectedUnderCombos: built.selectedUnderCombos,
        comboRedemption:
          nextUpperMode === 'USE_OLD_COMBO' ? (fallbackSingle.comboRedemption ?? localComboRedemption) : null,
      });
    },
    [
      upperTodayUsageMode,
      underTodayUsageMode,
      todaySingleUpperPrice,
      servicePrice,
      todaySingleUnderPrice,
      todayServiceType,
      underServiceType,
      isLogSale,
      existingUpperExpirySnapshot,
      existingUnderExpirySnapshot,
      booking?.comboWallets,
      cvPlusRules,
      effectiveBookingForCombos,
      autoMatched.categoryId,
      autoMatched.volume,
      commitComboPayload,
      localComboRedemption,
    ]
  );

  const handleChangeComboQuantity = useCallback(
    (pkgId: string, nextQty: number, isUnder = false) => {
      if (isUnder) {
        const nextUnderCart = setComboCartQty(underComboCart, pkgId, nextQty);
        if (nextUnderCart.length > 0 || underComboCart.length > 0) {
          handleApplyComboCarts({ upperCart: upperComboCart, underCart: nextUnderCart });
          return;
        }
      } else {
        const nextUpperCart = setComboCartQty(upperComboCart, pkgId, nextQty);
        if (nextUpperCart.length > 0 || upperComboCart.length > 0) {
          handleApplyComboCarts({ upperCart: nextUpperCart, underCart: underComboCart });
          return;
        }
      }
      commitComboPayload(
        scaleManualComboQuantityUpdate({
          isUnder,
          pkgId,
          nextQty,
          selectedCombos: localSelectedCombos,
          selectedUnderCombos: localSelectedUnderCombos,
          comboRedemption: localComboRedemption,
          cvPlusRules,
        })
      );
    },
    [
      upperComboCart,
      underComboCart,
      handleApplyComboCarts,
      localSelectedCombos,
      localSelectedUnderCombos,
      localComboRedemption,
      cvPlusRules,
      commitComboPayload,
    ]
  );

  const handleRemoveComboItem = useCallback(
    (pkgId: string, isUnder = false) => {
      if (isUnder && underComboCart.length > 0) {
        handleApplyComboCarts({ upperCart: upperComboCart, underCart: removePkgFromComboCart(underComboCart, pkgId) });
        return;
      }
      if (!isUnder && upperComboCart.length > 0) {
        handleApplyComboCarts({ upperCart: removePkgFromComboCart(upperComboCart, pkgId), underCart: underComboCart });
        return;
      }
      commitComboPayload(
        scaleManualComboQuantityUpdate({
          isUnder,
          pkgId,
          nextQty: 0,
          selectedCombos: localSelectedCombos,
          selectedUnderCombos: localSelectedUnderCombos,
          comboRedemption: localComboRedemption,
          cvPlusRules,
        })
      );
    },
    [
      upperComboCart,
      underComboCart,
      handleApplyComboCarts,
      localSelectedCombos,
      localSelectedUnderCombos,
      localComboRedemption,
      cvPlusRules,
      commitComboPayload,
    ]
  );

  const handleApplyPackages = useCallback(
    ({
      upperPkg,
      underPkg,
    }: {
      upperPkg: MatchedComboPackageOption | null;
      underPkg: MatchedComboPackageOption | null;
    }) => {
      const nextUpperMode = resolveDefaultUpperTodayUsageMode(effectiveBookingForCombos);
      const nextUnderMode = resolveDefaultUnderTodayUsageMode(
        effectiveBookingForCombos,
        Boolean(todaySingleUnderPrice > 0 || booking?.attributes?.hasUnderMink)
      );
      const payload = buildSelectedComboObjectsFromPackages({
        upperPkg,
        underPkg,
        upperTodayUsageMode: nextUpperMode,
        underTodayUsageMode: nextUnderMode,
        booking: effectiveBookingForCombos,
        upperServicePrice: todaySingleUpperPrice || servicePrice,
        underServicePrice: todaySingleUnderPrice,
        autoMatchedCategoryId: autoMatched.categoryId,
        autoMatchedVolume: autoMatched.volume,
        cvPlusRules,
      });
      commitComboPayload(payload);
    },
    [
      effectiveBookingForCombos,
      todaySingleUnderPrice,
      booking?.attributes?.hasUnderMink,
      todaySingleUpperPrice,
      servicePrice,
      autoMatched.categoryId,
      autoMatched.volume,
      cvPlusRules,
      commitComboPayload,
    ]
  );

  const handleSelectSinglePackage = useCallback(
    (pkg: MatchedComboPackageOption) => {
      if (pkg.volume === 'under') {
        handleApplyPackages({ upperPkg: hydratedSelectedUpperPkg, underPkg: pkg });
      } else {
        handleApplyPackages({ upperPkg: pkg, underPkg: hydratedSelectedUnderPkg });
      }
    },
    [handleApplyPackages, hydratedSelectedUpperPkg, hydratedSelectedUnderPkg]
  );

  const handleChangeUpperUsageMode = useCallback(
    (mode: ComboTodayUsageMode) => {
      if (upperComboCart.length > 0) {
        handleApplyComboCarts({
          upperCart: upperComboCart,
          underCart: underComboCart,
          upperModeOverride: mode,
        });
        return;
      }
      if (!localSelectedCombo) return;
      const shouldWaive = mode === 'USE_NEW_COMBO';
      const updated = localSelectedCombos.map((c, idx) =>
        idx === 0 ? { ...c, todayUsageMode: mode, todaySingleServiceWaived: shouldWaive } : c
      );
      commitComboPayload({
        selectedCombo: updated[0] ?? null,
        selectedCombos: updated,
        selectedUnderCombo: localSelectedUnderCombo,
        selectedUnderCombos: localSelectedUnderCombos,
        comboRedemption: mode === 'USE_OLD_COMBO' ? localComboRedemption : null,
      });
    },
    [
      upperComboCart,
      underComboCart,
      handleApplyComboCarts,
      localSelectedCombo,
      localSelectedCombos,
      localSelectedUnderCombo,
      localSelectedUnderCombos,
      commitComboPayload,
      localComboRedemption,
    ]
  );

  const handleChangeUnderUsageMode = useCallback(
    (mode: ComboTodayUsageMode) => {
      if (underComboCart.length > 0) {
        handleApplyComboCarts({
          upperCart: upperComboCart,
          underCart: underComboCart,
          underModeOverride: mode,
        });
        return;
      }
      if (!localSelectedUnderCombo) return;
      const updated = localSelectedUnderCombos.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              todayUsageMode: mode,
              todaySingleServiceWaived: Boolean(booking?.attributes?.hasUnderMink && mode === 'USE_NEW_COMBO'),
            }
          : c
      );
      commitComboPayload({
        selectedCombo: localSelectedCombo,
        selectedCombos: localSelectedCombos,
        selectedUnderCombo: updated[0] ?? null,
        selectedUnderCombos: updated,
        comboRedemption: localComboRedemption,
      });
    },
    [
      underComboCart,
      upperComboCart,
      handleApplyComboCarts,
      localSelectedUnderCombo,
      localSelectedUnderCombos,
      localSelectedCombo,
      localSelectedCombos,
      booking?.attributes?.hasUnderMink,
      commitComboPayload,
      localComboRedemption,
    ]
  );

  const handleRemoveUpperCombo = useCallback(() => {
    const fallbackMode: ComboTodayUsageMode = isExistingUpperComboLive ? 'USE_OLD_COMBO' : 'RETAIL_OR_VOUCHER';
    if (hydratedSelectedUnderPkg || isExistingUpperComboLive) {
      const payload = buildSelectedComboObjectsFromPackages({
        upperPkg: null,
        underPkg: hydratedSelectedUnderPkg,
        upperTodayUsageMode: fallbackMode,
        underTodayUsageMode,
        booking: effectiveBookingForCombos,
        upperServicePrice: todaySingleUpperPrice || servicePrice,
        underServicePrice: todaySingleUnderPrice,
        autoMatchedCategoryId: autoMatched.categoryId,
        autoMatchedVolume: autoMatched.volume,
        cvPlusRules,
      });
      commitComboPayload(payload);
      return;
    }
    commitComboPayload({
      selectedCombo: null,
      selectedUnderCombo: localSelectedUnderCombo,
      comboRedemption: null,
    });
  }, [
    isExistingUpperComboLive,
    hydratedSelectedUnderPkg,
    underTodayUsageMode,
    effectiveBookingForCombos,
    todaySingleUpperPrice,
    servicePrice,
    todaySingleUnderPrice,
    autoMatched.categoryId,
    autoMatched.volume,
    cvPlusRules,
    commitComboPayload,
    localSelectedUnderCombo,
  ]);

  const handleRemoveUnderCombo = useCallback(() => {
    if (hydratedSelectedUpperPkg || isExistingUpperComboLive) {
      const payload = buildSelectedComboObjectsFromPackages({
        upperPkg: hydratedSelectedUpperPkg,
        underPkg: null,
        upperTodayUsageMode,
        underTodayUsageMode: 'RETAIL_OR_VOUCHER',
        booking: effectiveBookingForCombos,
        upperServicePrice: todaySingleUpperPrice || servicePrice,
        underServicePrice: todaySingleUnderPrice,
        autoMatchedCategoryId: autoMatched.categoryId,
        autoMatchedVolume: autoMatched.volume,
        cvPlusRules,
      });
      commitComboPayload(payload);
      return;
    }
    commitComboPayload({
      selectedCombo: localSelectedCombo,
      selectedUnderCombo: null,
      comboRedemption: localComboRedemption,
    });
  }, [
    hydratedSelectedUpperPkg,
    isExistingUpperComboLive,
    upperTodayUsageMode,
    effectiveBookingForCombos,
    todaySingleUpperPrice,
    servicePrice,
    todaySingleUnderPrice,
    autoMatched.categoryId,
    autoMatched.volume,
    cvPlusRules,
    commitComboPayload,
    localSelectedCombo,
    localComboRedemption,
  ]);

  return {
    selectedCombo: localSelectedCombo,
    selectedCombos: localSelectedCombos,
    selectedUnderCombo: localSelectedUnderCombo,
    selectedUnderCombos: localSelectedUnderCombos,
    upperComboCart,
    underComboCart,
    comboRedemption: localComboRedemption,
    comboModalTarget,
    openUpperComboModal: useCallback(() => setComboModalTarget('upper'), []),
    openUnderComboModal: useCallback(() => setComboModalTarget('under'), []),
    closeComboModal: useCallback(() => setComboModalTarget(null), []),
    autoMatched: { categoryId: autoMatched.categoryId, volume: autoMatched.volume },
    welcomeEligibility,
    existingUpperExpirySnapshot,
    existingUnderExpirySnapshot,
    upperTodayUsageMode,
    underTodayUsageMode,
    todayServiceType,
    underServiceType,
    hydratedSelectedUpperPkg,
    hydratedSelectedUnderPkg,
    isExistingUpperComboLive,
    todaySingleUpperPrice: todaySingleUpperPrice || servicePrice,
    handleApplyPackages,
    handleSelectSinglePackage,
    handleChangeUpperUsageMode,
    handleChangeUnderUsageMode,
    handleRemoveUpperCombo,
    handleRemoveUnderCombo,
    handleApplyComboCarts,
    handleChangeComboQuantity,
    handleRemoveComboItem,
  };
}
