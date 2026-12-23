import {
  calculateActorTipBreakdown,
  canDirectlySettleCounterPayment,
  type IosActiveActorProfile,
  type IosSettlementStatus,
} from '@mos-lab/shared';
import type { BookingItem } from '../mockData';
import { computeFreshBillingLineTotals } from './line-totals';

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
