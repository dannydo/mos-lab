import {
  calculateCvSerumTierBonus,
  calculateMultiComboTierBonus,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  type CvToCvPlusRequirements,
} from '@mos-lab/shared';
import type { BookingItem } from '../mockData';
import { buildRecomputedCheckoutBilling } from './line-totals';

export type CartProductItem = NonNullable<BookingItem['cartProducts']>[number];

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
