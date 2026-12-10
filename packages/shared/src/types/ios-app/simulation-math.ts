import type { IosCartProductItem } from './booking-models.js';
import type { IosSimulationUpsellProductItem } from './booking-contracts.js';
import {
  calculateActorTipBreakdown,
  calculateIosPreviewCartBonuses,
  isYeppeumSerumProduct,
  YEPPEUM_PRODUCT_ID,
} from './pricing-and-tips.js';

export interface ComputeSimulationAttemptFinancialsParams {
  servicePrice: number;
  selectedComboPrice: number;
  selectedUnderComboPrice: number;
  upsellProducts: IosSimulationUpsellProductItem[];
  promotionDiscountAmount?: number;
  tipAmount?: number;
  staffId?: number;
  vatRate?: number;
}

export interface SimulationAttemptFinancialsResult {
  effectiveServiceTotal: number;
  comboTotal: number;
  upsellTotal: number;
  subtotal: number;
  vatAmount: number;
  grandTotal: number;
  comboBonusAmount: number;
  serumBonusAmount: number;
  tipActorShare: number;
  totalEstimatedReward: number;
  cvRotationPoints: number;
}

/**
 * Single source of truth for simulation attempt preview & update financial math.
 * Mirrors Live checkout rules: waives today's single service when buying a new upper combo,
 * applies 8% VAT after pre-VAT discount, uses net-cash bonus bases, and uses role tip split (90% solo).
 */
export function computeSimulationAttemptFinancials(
  params: ComputeSimulationAttemptFinancialsParams
): SimulationAttemptFinancialsResult {
  const safeComboPrice = Math.max(0, Number(params.selectedComboPrice) || 0);
  const safeUnderComboPrice = Math.max(0, Number(params.selectedUnderComboPrice) || 0);
  const safeServicePrice = Math.max(0, Number(params.servicePrice) || 0);
  const effectiveServiceTotal = safeComboPrice > 0 ? 0 : safeServicePrice;
  const comboTotal = safeComboPrice + safeUnderComboPrice;

  const upsellList = Array.isArray(params.upsellProducts) ? params.upsellProducts : [];
  const cartProducts: IosCartProductItem[] = upsellList.map((p, idx) => {
    const qty = Math.max(1, Number(p.quantity) || 1);
    const totalPrice = Math.max(0, Number(p.totalPrice) || 0);
    const unitPrice = Number.isFinite(p.unitPrice) ? Math.max(0, Number(p.unitPrice)) : Math.round(totalPrice / qty);
    const isSerum = isYeppeumSerumProduct(p) || /serum/i.test(p.productName || '');
    const productId = Number(p.productId) > 0 ? Number(p.productId) : isSerum ? YEPPEUM_PRODUCT_ID : idx + 1;
    return {
      productId,
      productName: String(p.productName || '').trim(),
      price: unitPrice,
      quantity: qty,
      totalPrice,
      ...(isSerum ? {} : { cvBonus: 0 }),
    };
  });
  const upsellTotal = cartProducts.reduce((sum, p) => sum + p.price * p.quantity, 0);

  const subtotal = effectiveServiceTotal + comboTotal + upsellTotal;
  const clampedPromo = Math.min(subtotal, Math.max(0, Math.round(Number(params.promotionDiscountAmount) || 0)));
  const serviceDiscountAmount = Math.min(effectiveServiceTotal, clampedPromo);
  const productDiscountAmount = Math.min(upsellTotal, Math.max(0, clampedPromo - serviceDiscountAmount));
  const subtotalAfterDiscount = Math.max(0, subtotal - clampedPromo);
  const vatRate = params.vatRate ?? 0.08;
  const vatAmount = Math.round(subtotalAfterDiscount * vatRate);
  const safeTip = Math.max(0, Math.round(Number(params.tipAmount) || 0));
  const grandTotal = Math.max(0, subtotalAfterDiscount + vatAmount + safeTip);

  const { comboBonus, serumBonus } = calculateIosPreviewCartBonuses({
    comboTotal,
    productTotal: upsellTotal,
    serviceTotal: effectiveServiceTotal,
    comboDiscountAmount: 0,
    productDiscountAmount,
    serviceDiscountAmount,
    diamondDiscountAmount: 0,
    cartProducts,
  });

  const sid = Number(params.staffId) > 0 ? Number(params.staffId) : 1;
  const tipActorShare = calculateActorTipBreakdown(
    { assignedStaffId: sid, checkInStaffId: sid, checkOutStaffId: sid },
    { staffId: sid },
    safeTip
  ).actorEarnedAmount;
  const totalEstimatedReward = comboBonus + serumBonus + tipActorShare;
  const cvRotationPoints = Number((1 + (safeComboPrice > 0 ? 1 : 0) + (safeUnderComboPrice > 0 ? 1 : 0)).toFixed(1));

  return {
    effectiveServiceTotal,
    comboTotal,
    upsellTotal,
    subtotal,
    vatAmount,
    grandTotal,
    comboBonusAmount: comboBonus,
    serumBonusAmount: serumBonus,
    tipActorShare,
    totalEstimatedReward,
    cvRotationPoints,
  };
}
