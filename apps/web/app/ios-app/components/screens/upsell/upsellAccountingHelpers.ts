import {
  calculateComboRedemptionAccounting,
  calculateMultiComboTierBonus,
  isPackageSaleOnlyBooking,
  isRemovalOnlyBooking,
  resolveActiveBookingComboWallets,
  MatchedComboPackageOption,
  WingsComboCategoryId,
} from '@mos-lab/shared';
import { BookingItem } from '../../../state/mockData';
import type { ComboCartEntry } from '../../../state/iosComboCartHelpers';
import { resolveEffectiveServiceTotal } from '../../../state/useIosBillingCheckout';
import { isYeppeumProductItem } from './upsellCheckoutHelpers';

export interface ComputeRedemptionAccountingParams {
  isExistingComboLive: boolean;
  simulateOnlyRefillLeft: boolean;
  booking?: BookingItem;
  existingComboCategoryId: WingsComboCategoryId;
  existingComboVolume: number | 'under';
  targetCategoryId: WingsComboCategoryId;
  targetVolume: number | 'under';
  daysSinceLastVisit: number | null;
}

export function computeUpsellRedemptionAccounting({
  isExistingComboLive,
  simulateOnlyRefillLeft,
  booking,
  existingComboCategoryId,
  existingComboVolume,
  targetCategoryId,
  targetVolume,
  daysSinceLastVisit,
}: ComputeRedemptionAccountingParams) {
  if (!isExistingComboLive) return null;
  const resolved = booking ? resolveActiveBookingComboWallets(booking) : null;
  const activeUpper = resolved?.effectiveComboLiveStatus ?? booking?.comboLiveStatus;
  const totalRem = activeUpper?.remainingSessions ?? 2;
  const normalRem = simulateOnlyRefillLeft
    ? 0
    : (activeUpper?.normalRemaining ?? Math.max(1, Math.floor(totalRem / 2)));
  const retainRem = simulateOnlyRefillLeft
    ? Math.max(1, totalRem)
    : (activeUpper?.retainRemaining ?? Math.max(0, totalRem - normalRem));

  const paidNewRem = normalRem > 1 ? normalRem - 1 : normalRem;
  const bonusNewRem = normalRem > 1 ? 1 : 0;
  const paidRefillRem = retainRem > 1 ? retainRem - 1 : retainRem;
  const bonusRefillRem = retainRem > 1 ? 1 : 0;

  return calculateComboRedemptionAccounting({
    comboName: activeUpper?.comboName || 'Gói Combo Đang Active',
    baseCategoryId: existingComboCategoryId,
    baseVolume: existingComboVolume,
    targetCategoryId,
    targetVolume,
    requestedServiceType: (booking?.serviceType as 'Normal' | 'Retain') || 'Normal',
    respectRequestedServiceType: booking?.serviceType === 'Retain',
    daysSinceLastVisit,
    paidNewRemaining: paidNewRem,
    paidRefillRemaining: paidRefillRem,
    bonusNewRemaining: bonusNewRem,
    bonusRefillRemaining: bonusRefillRem,
  });
}

export interface ComputeUpsellTotalsParams {
  booking?: BookingItem;
  localCartProducts: NonNullable<BookingItem['cartProducts']>;
  yeppeumCount: number;
  selectedSerumTier: { price: number; cvBonus: number };
  selectedNewComboPkg: MatchedComboPackageOption | null;
  selectedUnderComboPkg: MatchedComboPackageOption | null;
  upperComboCart?: ComboCartEntry[];
  underComboCart?: ComboCartEntry[];
  servicePrice: number;
  shouldUseOldUpperComboToday: boolean;
  hasUnderMinkComboActive: boolean;
  upperTodayUsageMode: string;
  shouldWaiveUnderToday: boolean;
  redemptionAccounting: ReturnType<typeof computeUpsellRedemptionAccounting>;
}

export function computeUpsellTotals({
  booking,
  localCartProducts,
  yeppeumCount,
  selectedSerumTier,
  selectedNewComboPkg,
  selectedUnderComboPkg,
  upperComboCart,
  underComboCart,
  servicePrice,
  shouldUseOldUpperComboToday,
  hasUnderMinkComboActive,
  upperTodayUsageMode,
  shouldWaiveUnderToday,
  redemptionAccounting,
}: ComputeUpsellTotalsParams) {
  const serumTotal = yeppeumCount > 0 ? selectedSerumTier.price * yeppeumCount : 0;
  const serumBonus = yeppeumCount > 0 ? selectedSerumTier.cvBonus * yeppeumCount : 0;
  const otherProductsTotal = localCartProducts
    .filter((p) => !isYeppeumProductItem(p))
    .reduce((sum, p) => sum + Number(p.price || 0) * Math.max(0, Number(p.quantity || 0)), 0);

  const effectiveUpperCart: ComboCartEntry[] =
    upperComboCart && upperComboCart.length > 0
      ? upperComboCart
      : selectedNewComboPkg
        ? [{ pkg: selectedNewComboPkg, quantity: 1 }]
        : [];
  const effectiveUnderCart: ComboCartEntry[] =
    underComboCart && underComboCart.length > 0
      ? underComboCart
      : selectedUnderComboPkg
        ? [{ pkg: selectedUnderComboPkg, quantity: 1 }]
        : [];

  const newComboTotal = effectiveUpperCart.reduce((s, c) => s + c.pkg.comboPrice * c.quantity, 0);
  const underComboTotal = effectiveUnderCart.reduce((s, c) => s + c.pkg.comboPrice * c.quantity, 0);
  const totalComboPrice = newComboTotal + underComboTotal;
  const multiBonus = calculateMultiComboTierBonus(
    effectiveUpperCart.map((c) => ({ price: c.pkg.comboPrice, quantity: c.quantity })),
    effectiveUnderCart.map((c) => ({ price: c.pkg.comboPrice, quantity: c.quantity }))
  );
  const totalComboBonus = multiBonus.totalBonus;
  const totalComboUnitCount = multiBonus.totalComboCount;
  const hasBothCombos = Boolean(totalComboUnitCount > 1 && totalComboPrice > 0);

  const upperComboStandaloneBonus = multiBonus.upperBonus;
  const underComboStandaloneBonus = multiBonus.underBonus;

  const newComboBonus = hasBothCombos ? totalComboBonus : upperComboStandaloneBonus;
  const underComboBonus = hasBothCombos ? 0 : underComboStandaloneBonus;

  const isLogSale = isPackageSaleOnlyBooking(booking);
  const isNoComboWaive = isLogSale || isRemovalOnlyBooking(booking);
  const effectiveServiceChargeToday = resolveEffectiveServiceTotal({
    servicePrice: isLogSale ? 0 : servicePrice,
    upgradePrice: isNoComboWaive ? 0 : booking?.upgradePrice,
    serviceName: booking?.serviceName,
    serviceType: booking?.serviceType,
    isPackageSaleOnly: isLogSale,
    isComboLive: !isNoComboWaive && shouldUseOldUpperComboToday,
    hasUnderMink: booking?.attributes?.hasUnderMink,
    underMinkServiceType: booking?.attributes?.underMinkServiceType,
    hasUnderMinkCombo: !isNoComboWaive && hasUnderMinkComboActive,
    selectedCombo: selectedNewComboPkg
      ? {
          price: selectedNewComboPkg.comboPrice,
          todaySingleServiceWaived: !isNoComboWaive && upperTodayUsageMode === 'USE_NEW_COMBO',
        }
      : null,
    selectedUnderCombo: selectedUnderComboPkg
      ? {
          price: selectedUnderComboPkg.comboPrice,
          todaySingleServiceWaived: !isNoComboWaive && shouldWaiveUnderToday,
        }
      : null,
    comboRedemption:
      !isNoComboWaive && shouldUseOldUpperComboToday && redemptionAccounting
        ? { totalCustomerPayToday: redemptionAccounting.totalCustomerPayToday }
        : null,
  });

  const subtotal = effectiveServiceChargeToday + newComboTotal + underComboTotal + serumTotal + otherProductsTotal;

  return {
    serumTotal,
    serumBonus,
    otherProductsTotal,
    newComboTotal,
    underComboTotal,
    totalComboPrice,
    totalComboBonus,
    totalComboUnitCount,
    hasBothCombos,
    upperComboStandaloneBonus,
    underComboStandaloneBonus,
    newComboBonus,
    underComboBonus,
    effectiveServiceChargeToday,
    subtotal,
  };
}
