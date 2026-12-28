'use client';

import React from 'react';
import { computePreCheckoutPaymentSummary, summarizeIosPromotionVatImpact } from '@mos-lab/shared';
import { Heart } from 'lucide-react';
import type { BookingItem } from '../../../state/mockData';

export interface ReceiptTotalsSummaryProps {
  isDark: boolean;
  booking?: BookingItem;
  subtotal: number;
  appliedPromotionName?: string | null;
  promotionDiscountAmount: number;
  fixedVoucherFaceTotal?: number;
  vatRate?: number;
  vatAmount: number;
  tipAmount: number;
  effectiveDiamondUsed: number;
  diamondDiscountAmount: number;
  customerDiamondBalance?: number;
  maxDiamondCanUse?: number;
  finalGrandTotal: number;
  debtAmount?: number;
  showStaffRewards: boolean;
}

export function ReceiptTotalsSummary({
  isDark,
  booking,
  subtotal,
  appliedPromotionName,
  promotionDiscountAmount,
  fixedVoucherFaceTotal = 0,
  vatRate = 0.08,
  vatAmount,
  tipAmount,
  effectiveDiamondUsed,
  diamondDiscountAmount,
  customerDiamondBalance,
  maxDiamondCanUse,
  finalGrandTotal,
  debtAmount = 0,
  showStaffRewards,
}: ReceiptTotalsSummaryProps) {
  const currentDiamondBalance = customerDiamondBalance ?? booking?.diamondBalance ?? 0;
  const preCheckoutSummary = computePreCheckoutPaymentSummary({
    grandTotal: finalGrandTotal - debtAmount,
    billing: booking?.billing,
  });
  const promoVatImpact = summarizeIosPromotionVatImpact({
    subtotal,
    promotionDiscountAmount,
    vatRate,
    vatAmountAfterDiscount: vatAmount,
  });
  const vatPercentLabel = Math.round(vatRate * 100);
  return (
    <>
      <div
        className={`p-3.5 ${
          isDark ? 'bg-neutral-900/60 border-neutral-800' : 'bg-neutral-50/50 border-neutral-100'
        } space-y-1.5 border-t text-[12px]`}
      >
        <div className="flex items-center justify-between text-[var(--mos-text-muted)] font-medium">
          <span>Tạm tính dịch vụ &amp; SP{vatRate > 0 ? ' (chưa VAT)' : ''}:</span>
          <span
            className={`${isDark ? 'text-neutral-200' : 'text-neutral-900'} font-bold tabular-nums whitespace-nowrap shrink-0`}
          >
            {subtotal.toLocaleString('vi-VN')}đ
          </span>
        </div>
        {promotionDiscountAmount > 0 && (
          <div
            data-testid="receipt-promotion-row"
            className={`px-2.5 py-1.5 rounded-xl border space-y-1 ${
              isDark
                ? 'text-emerald-300 bg-emerald-950/35 border-emerald-800/60'
                : 'text-emerald-800 bg-emerald-50/80 border-emerald-200'
            }`}
          >
            <div className="flex items-center justify-between font-bold gap-2">
              <span className="truncate">🏷️ Khuyến mãi ({appliedPromotionName || 'Ưu đãi'}):</span>
              <span className="font-black tabular-nums whitespace-nowrap shrink-0">
                -{promotionDiscountAmount.toLocaleString('vi-VN')}đ
                {promoVatImpact.vatSaved > 0 && (
                  <span className="text-[10px] font-semibold opacity-80 ml-1">(trước VAT)</span>
                )}
              </span>
            </div>
            {promoVatImpact.vatSaved > 0 && (
              <div
                data-testid="receipt-promotion-vat-breakdown"
                className={`text-[10.5px] font-medium tabular-nums leading-snug ${
                  isDark ? 'text-emerald-200/85' : 'text-emerald-900/80'
                }`}
              >
                {fixedVoucherFaceTotal > 0
                  ? `Mã giảm ${fixedVoucherFaceTotal.toLocaleString('vi-VN')}đ (gồm VAT) · Trừ trước VAT -${promotionDiscountAmount.toLocaleString('vi-VN')}đ + giảm ${promoVatImpact.vatSaved.toLocaleString('vi-VN')}đ VAT → Tổng giảm -${promoVatImpact.totalReductionWithVat.toLocaleString('vi-VN')}đ`
                  : `Trừ trước VAT · Giảm thêm ${promoVatImpact.vatSaved.toLocaleString('vi-VN')}đ thuế VAT → Tổng giảm trên bill -${promoVatImpact.totalReductionWithVat.toLocaleString('vi-VN')}đ`}
              </div>
            )}
          </div>
        )}
        <div className="flex items-center justify-between text-[var(--mos-text-muted)] font-medium">
          <span>Thuế VAT ({vatPercentLabel}%):</span>
          <span
            className={`${isDark ? 'text-neutral-200' : 'text-neutral-900'} font-bold tabular-nums whitespace-nowrap shrink-0`}
          >
            +{vatAmount.toLocaleString('vi-VN')}đ
          </span>
        </div>
        {tipAmount > 0 && (
          <div
            className={`flex items-center justify-between ${isDark ? 'text-emerald-400' : 'text-emerald-700'} font-semibold`}
          >
            <span className="flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500 shrink-0" />
              <span>Tiền tip chuyên viên:</span>
            </span>
            <span className="font-black tabular-nums whitespace-nowrap shrink-0">
              +{tipAmount.toLocaleString('vi-VN')}đ
            </span>
          </div>
        )}
        {effectiveDiamondUsed > 0 ? (
          <div
            className={`flex items-center justify-between font-bold px-2.5 py-1.5 rounded-xl border ${
              isDark ? 'text-cyan-300 bg-cyan-950/40 border-cyan-800/60' : 'text-cyan-800 bg-cyan-50/80 border-cyan-200'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span>💎 Cấn trừ Kim Cương:</span>
              <span
                className={`text-[10px] font-black px-1.5 py-0.5 rounded border tabular-nums ${
                  isDark ? 'text-cyan-300 bg-neutral-900 border-cyan-700' : 'text-cyan-800 bg-white border-cyan-300'
                }`}
              >
                {effectiveDiamondUsed} 💎
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-black tabular-nums whitespace-nowrap shrink-0">
                -{diamondDiscountAmount.toLocaleString('vi-VN')}đ
              </span>
              <span className="text-[10.5px] font-normal opacity-80 tabular-nums">
                (còn {Math.max(0, currentDiamondBalance - effectiveDiamondUsed).toLocaleString('vi-VN')} 💎)
              </span>
            </div>
          </div>
        ) : currentDiamondBalance > 0 ? (
          <div
            className={`flex items-center justify-between font-medium px-2.5 py-1.5 rounded-xl border text-[11.5px] ${
              isDark
                ? 'text-cyan-300/90 bg-cyan-950/20 border-cyan-900/50'
                : 'text-cyan-900 bg-cyan-50/60 border-cyan-200/80'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span>💎 Ví Kim Cương khách có:</span>
              <span className="font-bold tabular-nums">{currentDiamondBalance.toLocaleString('vi-VN')} 💎</span>
              <span className="opacity-75 text-[10.5px]">
                (= {(currentDiamondBalance * 1000).toLocaleString('vi-VN')}đ)
              </span>
            </div>
            <span className="text-[10.5px] font-semibold opacity-85">
              {maxDiamondCanUse && maxDiamondCanUse > 0
                ? `Có thể dùng tối đa ${maxDiamondCanUse.toLocaleString('vi-VN')} 💎`
                : 'Chưa cấn trừ'}
            </span>
          </div>
        ) : null}
      </div>

      {/* Total Row */}
      <div
        className={`p-3.5 ${
          isDark ? 'bg-[#251B08] border-amber-500/30' : 'bg-[#FFFBEB] border-amber-200/80'
        } flex items-center justify-between border-t`}
      >
        <div>
          <span
            className={`text-[13px] font-black ${isDark ? 'text-amber-200' : 'text-neutral-900'} tracking-tight block`}
          >
            TỔNG TIỀN THANH TOÁN
          </span>
          <span className="text-[10.5px] text-[var(--mos-text-muted)] font-medium">
            {effectiveDiamondUsed > 0 && promotionDiscountAmount > 0
              ? `Đã giảm -${promoVatImpact.totalReductionWithVat.toLocaleString('vi-VN')}đ KM${promoVatImpact.vatSaved > 0 ? ' (gồm VAT)' : ''} · ${effectiveDiamondUsed} 💎 (-${diamondDiscountAmount.toLocaleString('vi-VN')}đ)`
              : effectiveDiamondUsed > 0
                ? `Đã cấn trừ ${effectiveDiamondUsed} 💎 (-${diamondDiscountAmount.toLocaleString('vi-VN')}đ)`
                : promotionDiscountAmount > 0
                  ? `Đã giảm -${promoVatImpact.totalReductionWithVat.toLocaleString('vi-VN')}đ KM${promoVatImpact.vatSaved > 0 ? ' (gồm VAT)' : ''} · Đã gồm ${vatPercentLabel}% VAT`
                  : tipAmount > 0
                    ? `Đã gồm Dịch vụ + ${vatPercentLabel}% VAT + Tiền tip`
                    : `Đã bao gồm ${vatPercentLabel}% thuế VAT`}
          </span>
        </div>
        <span className="text-[20px] font-black text-[#FF9500] tabular-nums whitespace-nowrap shrink-0 tracking-tight">
          {finalGrandTotal.toLocaleString('vi-VN')}đ
        </span>
      </div>

      {debtAmount > 0 && (
        <div className="flex justify-between text-sm font-semibold text-[var(--mos-text)]">
          <span>Khách trả sau</span>
          <span className="tabular-nums">{debtAmount.toLocaleString('vi-VN')}đ</span>
        </div>
      )}
      {preCheckoutSummary.hasPreCheckoutPayment && (
        <div
          data-testid="receipt-precheckout-summary"
          className={`px-3.5 py-2.5 border-t space-y-1 text-[11.5px] tabular-nums ${
            isDark
              ? 'bg-emerald-950/35 border-emerald-700/50 text-emerald-200'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex items-center justify-between font-bold">
            <span>
              ✓ Đã thu trước khi vào phòng
              {preCheckoutSummary.preCheckoutServicePaidAmount > 0 && preCheckoutSummary.preCheckoutTipAmount > 0
                ? ` (DV ${preCheckoutSummary.preCheckoutServicePaidAmount.toLocaleString('vi-VN')}đ + Tip ${preCheckoutSummary.preCheckoutTipAmount.toLocaleString('vi-VN')}đ)`
                : preCheckoutSummary.preCheckoutTipAmount > 0
                  ? ' (Tiền Tip)'
                  : ' (Dịch vụ)'}
              :
            </span>
            <span className="font-black text-emerald-500">
              -{preCheckoutSummary.preCheckoutTotalPaid.toLocaleString('vi-VN')}đ
            </span>
          </div>
          <div className="flex items-center justify-between text-[12.5px] font-black">
            <span>CÒN PHẢI THU TẠI CHECKOUT:</span>
            <span className={preCheckoutSummary.remainingDue === 0 ? 'text-emerald-500' : 'text-[#FF9500]'}>
              {preCheckoutSummary.remainingDue.toLocaleString('vi-VN')}đ
            </span>
          </div>
          {preCheckoutSummary.overpaidAmount > 0 && (
            <div className="text-[10.5px] font-bold text-amber-500">
              ⚠ Đã thu trước dư {preCheckoutSummary.overpaidAmount.toLocaleString('vi-VN')}đ so với hóa đơn mới.
            </div>
          )}
        </div>
      )}

      {/* CV Rotation Points Recording Banner */}
      {booking?.cvRotationPoints && showStaffRewards && (
        <div
          className={`px-3.5 py-2.5 ${
            isDark ? 'bg-blue-950/40 border-blue-900/60' : 'bg-blue-50/60 border-blue-100'
          } border-t flex items-center justify-between text-[11.5px]`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1 mr-2">
            <span className={`font-black ${isDark ? 'text-blue-300' : 'text-blue-950'} shrink-0`}>◔ Vòng xoay CV:</span>
            <span className={`text-[11px] ${isDark ? 'text-blue-400' : 'text-blue-700'} font-medium truncate`}>
              {booking.cvRotationBreakdown || 'Điểm thưởng ca'}
            </span>
          </div>
          <span
            className={`font-black tabular-nums whitespace-nowrap shrink-0 border px-2 py-0.5 rounded-full text-[10.5px] ${
              isDark ? 'text-blue-300 bg-blue-900/50 border-blue-700' : 'text-blue-800 bg-blue-100/70 border-blue-200'
            }`}
          >
            +{booking.cvRotationPoints} pts
          </span>
        </div>
      )}
    </>
  );
}
