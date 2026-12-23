import {
  calculateActorTipBreakdown,
  type IosActiveActorProfile,
  type IosPaymentBreakdown,
  type IosPaymentMethod,
} from '@mos-lab/shared';
import type { BookingItem } from '../mockData';
import { buildRecomputedCheckoutBilling } from './line-totals';

export interface PreCheckoutPaymentDraftInput {
  preCheckoutServicePaidAmount: number;
  preCheckoutTipAmount: number;
  preCheckoutPaymentMethod: IosPaymentMethod;
  preCheckoutPaymentBreakdown: IosPaymentBreakdown;
  preCheckoutQrSplitMode: 'COMBINED' | 'SEPARATE';
  preCheckoutTransferProofPhoto?: string;
  preCheckoutTipTransferProofPhoto?: string;
  preCheckoutNote?: string;
}

export function buildPreCheckoutBillingSnapshot(
  prev: BookingItem,
  actor: Partial<IosActiveActorProfile> & { staffId: number; name: string },
  payload: PreCheckoutPaymentDraftInput,
  recordedAt: string = new Date().toISOString()
): NonNullable<BookingItem['billing']> {
  const tipAmount = Math.max(0, Math.round(payload.preCheckoutTipAmount || 0));
  const servicePaid = Math.max(0, Math.round(payload.preCheckoutServicePaidAmount || 0));
  const totalPrepaid = servicePaid + tipAmount;
  const tipBreakdown = calculateActorTipBreakdown(prev, actor, tipAmount);
  const baseBilling = buildRecomputedCheckoutBilling(prev);
  const nextBilling: NonNullable<BookingItem['billing']> = {
    ...baseBilling,
    tipAmount,
    tipCvShare: tipBreakdown.techShareAmount,
    tipCheckInShare: tipBreakdown.checkInShareAmount,
    tipCheckOutShare: tipBreakdown.checkOutShareAmount,
    tipCcShare: tipBreakdown.checkInShareAmount + tipBreakdown.checkOutShareAmount,
    qrSplitTipSeparate: totalPrepaid > 0 ? payload.preCheckoutQrSplitMode === 'SEPARATE' : false,
    preCheckoutServicePaidAmount: servicePaid,
    preCheckoutTipAmount: tipAmount,
    preCheckoutPaymentMethod: payload.preCheckoutPaymentMethod,
    preCheckoutPaymentBreakdown: payload.preCheckoutPaymentBreakdown,
    preCheckoutQrSplitMode: totalPrepaid > 0 ? payload.preCheckoutQrSplitMode : 'COMBINED',
    grandTotal: Math.max(
      0,
      baseBilling.subtotal -
        (baseBilling.promotionDiscountAmount ?? 0) +
        (baseBilling.vatAmount ?? 0) +
        tipAmount -
        (baseBilling.diamondDiscountAmount ?? 0)
    ),
  };

  if (totalPrepaid > 0) {
    nextBilling.preCheckoutRecordedAt = recordedAt;
    nextBilling.preCheckoutRecordedByStaffId = actor.staffId;
    nextBilling.preCheckoutRecordedByStaffName = actor.name;
  } else {
    delete nextBilling.preCheckoutRecordedAt;
    delete nextBilling.preCheckoutRecordedByStaffId;
    delete nextBilling.preCheckoutRecordedByStaffName;
    delete nextBilling.preCheckoutNote;
  }

  const prevSvcProof = prev.billing?.preCheckoutTransferProofPhoto;
  if (totalPrepaid === 0 || payload.preCheckoutTransferProofPhoto === '') {
    delete nextBilling.preCheckoutTransferProofPhoto;
    if (!nextBilling.transferProofPhoto || nextBilling.transferProofPhoto === prevSvcProof) {
      delete nextBilling.transferProofPhoto;
    }
  } else if (payload.preCheckoutTransferProofPhoto) {
    nextBilling.preCheckoutTransferProofPhoto = payload.preCheckoutTransferProofPhoto;
    nextBilling.transferProofPhoto = payload.preCheckoutTransferProofPhoto;
  }

  const prevTipProof = prev.billing?.preCheckoutTipTransferProofPhoto;
  if (totalPrepaid === 0 || payload.preCheckoutTipTransferProofPhoto === '') {
    delete nextBilling.preCheckoutTipTransferProofPhoto;
    if (!nextBilling.tipTransferProofPhoto || nextBilling.tipTransferProofPhoto === prevTipProof) {
      delete nextBilling.tipTransferProofPhoto;
    }
  } else if (payload.preCheckoutTipTransferProofPhoto) {
    nextBilling.preCheckoutTipTransferProofPhoto = payload.preCheckoutTipTransferProofPhoto;
    nextBilling.tipTransferProofPhoto = payload.preCheckoutTipTransferProofPhoto;
  }

  if (totalPrepaid > 0 && payload.preCheckoutNote !== undefined) {
    const trimmed = payload.preCheckoutNote.trim();
    if (trimmed) nextBilling.preCheckoutNote = trimmed;
    else delete nextBilling.preCheckoutNote;
  }
  return nextBilling;
}
