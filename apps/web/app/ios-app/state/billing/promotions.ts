import type { IosPromotionOption, IosPromotionTargetScope } from '@mos-lab/shared';
import type { BookingItem } from '../mockData';
import type { CartProductItem } from './cart-updates';

export interface SavePromotionTarget {
  scope: IosPromotionTargetScope;
  productIndex?: number;
  productId?: number;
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
