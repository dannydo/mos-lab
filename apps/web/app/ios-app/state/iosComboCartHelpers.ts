import {
  calculateComboPurchaseAccounting,
  calculateMultiComboPurchaseExpiry,
  calculateMultiComboTierBonus,
  normalizeComboQuantity,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  resolveActiveBookingComboWallets,
  resolveMatchedUnderComboFromSaved,
  resolveMatchedUpperComboFromSaved,
  type ComboTodayUsageMode,
  type CvToCvPlusRequirements,
  type ExistingComboSnapshotForExpiry,
  type IosCustomerComboWalletItem,
  type IosSelectedCombo,
  type IosSelectedUnderCombo,
  type MatchedComboPackageOption,
  type WelcomeComboEligibilityResult,
  type WingsComboCategoryId,
} from '@mos-lab/shared';
import type { BookingItem } from './mockData';
import { computeFreshBillingLineTotals } from './iosBillingMath';

export interface ComboCartEntry {
  pkg: MatchedComboPackageOption;
  quantity: number;
}

export function addPkgToComboCart(cart: ComboCartEntry[], pkg: MatchedComboPackageOption): ComboCartEntry[] {
  const existingIdx = cart.findIndex((c) => c.pkg.id === pkg.id);
  if (existingIdx >= 0) {
    return cart.map((c, idx) => (idx === existingIdx ? { ...c, quantity: c.quantity + 1 } : c));
  }
  return [...cart, { pkg, quantity: 1 }];
}

export function setComboCartQty(cart: ComboCartEntry[], pkgId: string, nextQty: number): ComboCartEntry[] {
  if (nextQty <= 0) {
    return cart.filter((c) => c.pkg.id !== pkgId);
  }
  const safeQty = Math.max(1, Math.trunc(nextQty));
  return cart.map((c) => (c.pkg.id === pkgId ? { ...c, quantity: safeQty } : c));
}

export function removePkgFromComboCart(cart: ComboCartEntry[], pkgId: string): ComboCartEntry[] {
  return cart.filter((c) => c.pkg.id !== pkgId);
}

export function countComboCartUnits(cart: ComboCartEntry[]): number {
  return cart.reduce((sum, item) => sum + normalizeComboQuantity(item.quantity), 0);
}

export function sumComboCartPrice(cart: ComboCartEntry[]): number {
  return cart.reduce((sum, item) => sum + item.pkg.comboPrice * normalizeComboQuantity(item.quantity), 0);
}

export function hydrateUpperComboCartFromBooking(
  source: { selectedCombo?: IosSelectedCombo | null; selectedCombos?: IosSelectedCombo[] | null } | null | undefined,
  welcomeEligibility: WelcomeComboEligibilityResult,
  fallbackSpec?: { categoryId: WingsComboCategoryId | string; volume: number | 'under' }
): ComboCartEntry[] {
  const list = normalizeSelectedUpperCombos(source);
  const result: ComboCartEntry[] = [];
  for (const saved of list) {
    const pkg = resolveMatchedUpperComboFromSaved(saved, welcomeEligibility, fallbackSpec);
    if (!pkg) continue;
    const qty = normalizeComboQuantity(saved.quantity);
    const existingIdx = result.findIndex((x) => x.pkg.id === pkg.id);
    if (existingIdx >= 0) {
      result[existingIdx] = { ...result[existingIdx], quantity: result[existingIdx].quantity + qty };
    } else {
      result.push({ pkg, quantity: qty });
    }
  }
  return result;
}

export function hydrateUnderComboCartFromBooking(
  source:
    | { selectedUnderCombo?: IosSelectedUnderCombo | null; selectedUnderCombos?: IosSelectedUnderCombo[] | null }
    | null
    | undefined,
  welcomeEligibility: WelcomeComboEligibilityResult
): ComboCartEntry[] {
  const list = normalizeSelectedUnderCombos(source);
  const result: ComboCartEntry[] = [];
  for (const saved of list) {
    const pkg = resolveMatchedUnderComboFromSaved(saved, welcomeEligibility);
    if (!pkg) continue;
    const qty = normalizeComboQuantity(saved.quantity);
    const existingIdx = result.findIndex((x) => x.pkg.id === pkg.id);
    if (existingIdx >= 0) {
      result[existingIdx] = { ...result[existingIdx], quantity: result[existingIdx].quantity + qty };
    } else {
      result.push({ pkg, quantity: qty });
    }
  }
  return result;
}

export function buildSelectedCombosFromCart(params: {
  upperCart: ComboCartEntry[];
  underCart?: ComboCartEntry[];
  todaySingleUpperPrice?: number;
  todaySingleUnderPrice?: number;
  primaryUpperUsageMode?: ComboTodayUsageMode;
  primaryUnderUsageMode?: ComboTodayUsageMode;
  todayServiceType?: 'Normal' | 'Retain';
  underServiceType?: 'Normal' | 'Retain';
  isPackageSaleOnly?: boolean;
  existingPrimaryUpperWallet?: ExistingComboSnapshotForExpiry | null;
  existingPrimaryUnderWallet?: ExistingComboSnapshotForExpiry | null;
  allCustomerWallets?: IosCustomerComboWalletItem[] | null;
  cvPlusRules?: Partial<CvToCvPlusRequirements> | null;
  isActorCc?: boolean;
}) {
  const {
    upperCart,
    underCart = [],
    todaySingleUpperPrice,
    todaySingleUnderPrice = 390_000,
    primaryUpperUsageMode = 'USE_NEW_COMBO',
    primaryUnderUsageMode = 'RETAIL_OR_VOUCHER',
    todayServiceType = 'Normal',
    underServiceType = 'Normal',
    isPackageSaleOnly = false,
    existingPrimaryUpperWallet = null,
    existingPrimaryUnderWallet = null,
    allCustomerWallets = null,
    cvPlusRules,
    isActorCc = false,
  } = params;

  const multiExpiry = calculateMultiComboPurchaseExpiry({
    upperPackages: upperCart.map((c) => ({
      id: c.pkg.id,
      categoryId: c.pkg.categoryId,
      volume: c.pkg.volume,
      quantity: c.quantity,
      validityMonths: c.pkg.validityMonths,
      normalCount: c.pkg.comboNewCount + c.pkg.bonusNewCount,
      retainCount: c.pkg.comboRefillCount + c.pkg.bonusRefillCount,
    })),
    underPackages: underCart.map((c) => ({
      id: c.pkg.id,
      categoryId: c.pkg.categoryId,
      volume: 'under',
      quantity: c.quantity,
      validityMonths: c.pkg.validityMonths,
      normalCount: c.pkg.comboNewCount + c.pkg.bonusNewCount,
      retainCount: c.pkg.comboRefillCount + c.pkg.bonusRefillCount,
    })),
    primaryUpperUsageMode,
    primaryUnderUsageMode,
    todayServiceType,
    underServiceType,
    isPackageSaleOnly,
    existingPrimaryUpperWallet,
    existingPrimaryUnderWallet,
    allCustomerWallets,
  });

  const rawUpperItems: IosSelectedCombo[] = upperCart.map((entry, idx) => {
    const pkg = entry.pkg;
    const qty = normalizeComboQuantity(entry.quantity);
    const isPrimary = idx === 0;
    const waiveToday = Boolean(isPrimary && !isPackageSaleOnly && primaryUpperUsageMode === 'USE_NEW_COMBO');
    const acct = calculateComboPurchaseAccounting(pkg, todaySingleUpperPrice ?? pkg.newUnitPrice);
    const exp = multiExpiry.byPackageId[pkg.id];
    const unitMode: ComboTodayUsageMode = isPrimary
      ? primaryUpperUsageMode
      : isPackageSaleOnly
        ? 'USE_NEW_COMBO'
        : 'RETAIL_OR_VOUCHER';
    return {
      id: pkg.id,
      name: pkg.displayName,
      price: pkg.comboPrice,
      quantity: qty,
      bonus: 0,
      sessions: pkg.totalSessions,
      ruleName: pkg.ruleName,
      categoryId: pkg.categoryId,
      categoryName: pkg.categoryName,
      volume: pkg.volume,
      paidNewCount: pkg.comboNewCount,
      paidRefillCount: pkg.comboRefillCount,
      bonusNewCount: pkg.bonusNewCount,
      bonusRefillCount: pkg.bonusRefillCount,
      validityMonths: pkg.validityMonths,
      retailTotal: pkg.retailTotal,
      savingsAmount: pkg.savingsAmount,
      avgPerSessionPrice: pkg.avgPerSessionPrice,
      todaySingleServiceWaived: waiveToday,
      todayUsageMode: unitMode,
      ...(exp
        ? {
            dateExpired: exp.dateExpired,
            dateExpiredDisplay: exp.dateExpiredDisplay,
            expiryFormulaSummary: exp.formulaSummaryVi,
            revivedExpiredSessions: exp.revivedExpiredSessions,
          }
        : {}),
      recognizedRevenueToday: waiveToday ? acct.recognizedRevenueToday : 0,
      deferredRevenueBalance: waiveToday ? acct.deferredRevenueBalance : pkg.comboPrice,
      remainingAfterToday: waiveToday
        ? acct.remainingWalletAfterToday
        : {
            paidNew: pkg.comboNewCount,
            paidRefill: pkg.comboRefillCount,
            bonusNew: pkg.bonusNewCount,
            bonusRefill: pkg.bonusRefillCount,
            totalPaidRemaining: pkg.totalPaidSessions,
            totalBonusRemaining: pkg.totalBonusSessions,
            totalRemaining: pkg.totalSessions,
          },
    };
  });

  const rawUnderItems: IosSelectedUnderCombo[] = underCart.map((entry, idx) => {
    const pkg = entry.pkg;
    const qty = normalizeComboQuantity(entry.quantity);
    const isPrimary = idx === 0;
    const waiveToday = Boolean(isPrimary && !isPackageSaleOnly && primaryUnderUsageMode === 'USE_NEW_COMBO');
    const acct = calculateComboPurchaseAccounting(pkg, todaySingleUnderPrice || 390_000);
    const exp = multiExpiry.byPackageId[pkg.id];
    const unitMode: ComboTodayUsageMode = isPrimary
      ? primaryUnderUsageMode
      : isPackageSaleOnly
        ? 'USE_NEW_COMBO'
        : 'RETAIL_OR_VOUCHER';
    return {
      id: pkg.id,
      name: pkg.displayName,
      price: pkg.comboPrice,
      quantity: qty,
      bonus: 0,
      sessions: pkg.totalSessions,
      ruleName: pkg.ruleName,
      validityMonths: pkg.validityMonths,
      retailTotal: pkg.retailTotal,
      savingsAmount: pkg.savingsAmount,
      avgPerSessionPrice: pkg.avgPerSessionPrice,
      todaySingleServiceWaived: waiveToday,
      todayUsageMode: unitMode,
      ...(exp
        ? {
            dateExpired: exp.dateExpired,
            dateExpiredDisplay: exp.dateExpiredDisplay,
            expiryFormulaSummary: exp.formulaSummaryVi,
            revivedExpiredSessions: exp.revivedExpiredSessions,
          }
        : {}),
      recognizedRevenueToday: waiveToday ? acct.recognizedRevenueToday : 0,
      deferredRevenueBalance: waiveToday ? acct.deferredRevenueBalance : pkg.comboPrice,
      remainingAfterToday: waiveToday
        ? acct.remainingWalletAfterToday
        : {
            paidNew: pkg.comboNewCount,
            paidRefill: pkg.comboRefillCount,
            bonusNew: pkg.bonusNewCount,
            bonusRefill: pkg.bonusRefillCount,
            totalPaidRemaining: pkg.totalPaidSessions,
            totalBonusRemaining: pkg.totalBonusSessions,
            totalRemaining: pkg.totalSessions,
          },
    };
  });

  const bonusSummary = calculateMultiComboTierBonus(rawUpperItems, rawUnderItems, cvPlusRules);
  const selectedCombos = rawUpperItems.map((item, idx) => ({
    ...item,
    bonus: !isActorCc && idx === 0 ? bonusSummary.upperBonus : 0,
  }));
  const selectedUnderCombos = rawUnderItems.map((item, idx) => ({
    ...item,
    bonus: !isActorCc && idx === 0 ? bonusSummary.underBonus : 0,
  }));

  return {
    selectedCombos,
    selectedUnderCombos,
    selectedCombo: selectedCombos[0] ?? null,
    selectedUnderCombo: selectedUnderCombos[0] ?? null,
    multiExpiry,
    bonusSummary,
  };
}

export function resolveConsultationComboLists(params: {
  selectedCombo?: IosSelectedCombo | null;
  selectedCombos?: IosSelectedCombo[] | null;
  selectedUnderCombo?: IosSelectedUnderCombo | null;
  selectedUnderCombos?: IosSelectedUnderCombo[] | null;
  fallbackSource?: {
    selectedCombo?: IosSelectedCombo | null;
    selectedCombos?: IosSelectedCombo[] | null;
    selectedUnderCombo?: IosSelectedUnderCombo | null;
    selectedUnderCombos?: IosSelectedUnderCombo[] | null;
  } | null;
}) {
  const nextCombos =
    params.selectedCombos !== undefined
      ? params.selectedCombos || []
      : params.selectedCombo !== undefined
        ? params.selectedCombo
          ? [params.selectedCombo]
          : []
        : normalizeSelectedUpperCombos(params.fallbackSource);
  const nextUnderCombos =
    params.selectedUnderCombos !== undefined
      ? params.selectedUnderCombos || []
      : params.selectedUnderCombo !== undefined
        ? params.selectedUnderCombo
          ? [params.selectedUnderCombo]
          : []
        : normalizeSelectedUnderCombos(params.fallbackSource);
  return {
    nextCombos,
    nextUnderCombos,
    nextCombo: nextCombos[0] ?? null,
    nextUnderCombo: nextUnderCombos[0] ?? null,
  };
}

export function applyComboWalletPatchToBooking(
  b: BookingItem,
  params: {
    selectedUpperComboBalanceId?: number | null;
    selectedUnderComboBalanceId?: number | null;
    skipUpperCombo?: boolean;
    skipUnderCombo?: boolean;
    comboRedemption?: BookingItem['comboRedemption'] | null;
    serviceName?: string;
    servicePrice?: number;
    serviceType?: 'Normal' | 'Retain';
    upgradePrice?: number;
  }
): BookingItem {
  const nextUpperId =
    params.selectedUpperComboBalanceId !== undefined
      ? params.selectedUpperComboBalanceId
      : (b.selectedUpperComboBalanceId ?? null);
  const nextUnderId =
    params.selectedUnderComboBalanceId !== undefined
      ? params.selectedUnderComboBalanceId
      : (b.selectedUnderComboBalanceId ?? null);
  const nextSkipUpper =
    params.skipUpperCombo !== undefined ? Boolean(params.skipUpperCombo) : Boolean(b.skipUpperCombo);
  const nextSkipUnder =
    params.skipUnderCombo !== undefined ? Boolean(params.skipUnderCombo) : Boolean(b.skipUnderCombo);
  const nextServiceName = params.serviceName !== undefined ? params.serviceName : b.serviceName;
  const nextServicePrice = params.servicePrice !== undefined ? params.servicePrice : b.servicePrice;
  const nextServiceType = params.serviceType !== undefined ? params.serviceType : b.serviceType;
  const nextUpgradePrice = params.upgradePrice !== undefined ? params.upgradePrice : b.upgradePrice;
  const nextComboRedemption = nextSkipUpper
    ? null
    : params.comboRedemption !== undefined
      ? params.comboRedemption
      : b.comboRedemption;

  const resolved = resolveActiveBookingComboWallets({
    comboWallets: b.comboWallets,
    comboLiveStatus: b.comboLiveStatus,
    underMinkComboStatus: b.underMinkComboStatus,
    selectedUpperComboBalanceId: nextUpperId,
    selectedUnderComboBalanceId: nextUnderId,
    skipUpperCombo: nextSkipUpper,
    skipUnderCombo: nextSkipUnder,
    bookedServiceName: nextServiceName,
  });

  const nextDraft: BookingItem = {
    ...b,
    serviceName: nextServiceName,
    servicePrice: nextServicePrice,
    serviceType: nextServiceType,
    upgradePrice: nextUpgradePrice,
    comboLiveStatus: resolved.effectiveComboLiveStatus,
    underMinkComboStatus: resolved.effectiveUnderMinkComboStatus,
    comboWallets: resolved.allWallets.length > 0 ? resolved.allWallets : b.comboWallets,
    selectedUpperComboBalanceId: resolved.selectedUpperComboBalanceId,
    selectedUnderComboBalanceId: resolved.selectedUnderComboBalanceId,
    skipUpperCombo: resolved.skipUpperCombo,
    skipUnderCombo: resolved.skipUnderCombo,
    comboRedemption: nextComboRedemption,
    _localComboUpdatedAt: Date.now(),
  };

  if (!nextDraft.billing) {
    return nextDraft;
  }

  const totals = computeFreshBillingLineTotals(nextDraft);
  const tipAmount = nextDraft.billing.tipAmount ?? 0;
  const diamondDiscountAmount = totals.isFullCreditLocked
    ? 0
    : (nextDraft.billing.diamondDiscountAmount ?? (nextDraft.billing.diamondUsed ?? 0) * 1000);
  return {
    ...nextDraft,
    billing: {
      ...nextDraft.billing,
      subtotal: totals.subtotal,
      serviceTotal: totals.serviceTotal,
      comboTotal: totals.comboTotal,
      productTotal: totals.productTotal,
      promotionDiscountAmount: totals.promotionDiscountAmount,
      serviceDiscountAmount: totals.serviceDiscountAmount,
      comboDiscountAmount: totals.comboDiscountAmount,
      productDiscountAmount: totals.productDiscountAmount,
      vatRate: totals.vatRate,
      vatAmount: totals.vatAmount,
      ...(totals.isFullCreditLocked ? { diamondUsed: 0, diamondDiscountAmount: 0 } : {}),
      grandTotal: Math.max(0, totals.subtotalAfterDiscount + totals.vatAmount + tipAmount - diamondDiscountAmount),
    },
  };
}

export function hydrateConsultationComboCarts(params: {
  booking?: Pick<BookingItem, 'selectedCombo' | 'selectedCombos' | 'selectedUnderCombo' | 'selectedUnderCombos'> | null;
  draft?: {
    selectedCombos?: IosSelectedCombo[] | null;
    selectedNewComboPkg?: IosSelectedCombo | null;
    selectedUnderCombos?: IosSelectedUnderCombo[] | null;
    selectedUnderComboPkg?: IosSelectedUnderCombo | null;
  } | null;
  welcomeEligibility: WelcomeComboEligibilityResult;
  autoMatchedCombo?: { categoryId: WingsComboCategoryId | string; volume: number | 'under' };
}) {
  const fromBookingUpper = hydrateUpperComboCartFromBooking(
    params.booking,
    params.welcomeEligibility,
    params.autoMatchedCombo
  );
  const upperCart =
    fromBookingUpper.length > 0
      ? fromBookingUpper
      : hydrateUpperComboCartFromBooking(
          { selectedCombo: params.draft?.selectedNewComboPkg, selectedCombos: params.draft?.selectedCombos },
          params.welcomeEligibility,
          params.autoMatchedCombo
        );

  const fromBookingUnder = hydrateUnderComboCartFromBooking(params.booking, params.welcomeEligibility);
  const underCart =
    fromBookingUnder.length > 0
      ? fromBookingUnder
      : hydrateUnderComboCartFromBooking(
          {
            selectedUnderCombo: params.draft?.selectedUnderComboPkg,
            selectedUnderCombos: params.draft?.selectedUnderCombos,
          },
          params.welcomeEligibility
        );

  return { upperCart, underCart };
}

export function scaleManualComboQuantityUpdate(params: {
  isUnder: boolean;
  pkgId: string;
  nextQty: number;
  selectedCombos: IosSelectedCombo[];
  selectedUnderCombos: IosSelectedUnderCombo[];
  comboRedemption: BookingItem['comboRedemption'];
  cvPlusRules?: Partial<CvToCvPlusRequirements>;
}) {
  const nextUpper = params.isUnder
    ? params.selectedCombos
    : params.nextQty <= 0
      ? params.selectedCombos.filter((c) => c.id !== params.pkgId)
      : params.selectedCombos.map((c) =>
          c.id === params.pkgId ? { ...c, quantity: normalizeComboQuantity(params.nextQty) } : c
        );
  const nextUnder = !params.isUnder
    ? params.selectedUnderCombos
    : params.nextQty <= 0
      ? params.selectedUnderCombos.filter((c) => c.id !== params.pkgId)
      : params.selectedUnderCombos.map((c) =>
          c.id === params.pkgId ? { ...c, quantity: normalizeComboQuantity(params.nextQty) } : c
        );
  const bonusSummary = calculateMultiComboTierBonus(nextUpper, nextUnder, params.cvPlusRules);
  const updatedUpper = nextUpper.map((item, idx) => (idx === 0 ? { ...item, bonus: bonusSummary.upperBonus } : item));
  const updatedUnder = nextUnder.map((item, idx) => (idx === 0 ? { ...item, bonus: bonusSummary.underBonus } : item));
  return {
    selectedCombo: updatedUpper[0] ?? null,
    selectedCombos: updatedUpper,
    selectedUnderCombo: updatedUnder[0] ?? null,
    selectedUnderCombos: updatedUnder,
    comboRedemption: updatedUpper.length === 0 ? null : params.comboRedemption,
  };
}

export function resolveCheckoutServiceFallbackPrice(
  booking: BookingItem | null | undefined,
  menuDetail: { newPrice: number; refillPrice: number } | null | undefined,
  serviceName: string
): number {
  if (booking?.servicePrice && booking.servicePrice > 0) return booking.servicePrice;
  if (menuDetail) {
    const isRetainSvc =
      String(booking?.serviceType || '').toLowerCase() === 'retain' ||
      serviceName.toLowerCase().includes('dặm') ||
      serviceName.toLowerCase().includes('refill');
    return isRetainSvc ? menuDetail.refillPrice : menuDetail.newPrice;
  }
  return 770000;
}
