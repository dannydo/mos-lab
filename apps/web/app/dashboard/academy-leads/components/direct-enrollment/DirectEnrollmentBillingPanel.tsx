'use client';

import React from 'react';
import { Alert, Input, InputNumber, Segmented, Switch } from 'antd';
import { BadgePercent, CircleDollarSign, Landmark, ShieldCheck, Trophy } from 'lucide-react';
import type {
  AcademySpecialDiscountMode,
  AcademyTalentAssessment,
  AcademyTalentAssessmentQuote,
  AcademyTalentPaymentMethod,
} from '@mos-lab/shared';
import { AppIcon, StatusTag } from '~/components/ui';
import { formatVND, formatVndInput, parseVndInput } from '~/lib/format-utils';

export interface DirectEnrollmentBillingPanelProps {
  activeAssessment: AcademyTalentAssessment | null;
  inheritableTalent: AcademyTalentAssessment | null;
  inheritTalentScholarship: boolean;
  onToggleInheritTalent: (checked: boolean) => void;
  canApplySpecialDiscount: boolean;
  specialDiscountEnabled: boolean;
  specialDiscountMode: AcademySpecialDiscountMode;
  specialDiscountValue: number | null;
  specialDiscountReason: string;
  onToggleSpecialDiscount: (checked: boolean) => void;
  onChangeDiscountMode: (mode: AcademySpecialDiscountMode) => void;
  onChangeDiscountValue: (val: number | null) => void;
  onChangeDiscountReason: (reason: string) => void;
  quote: AcademyTalentAssessmentQuote | null;
  previewLoading: boolean;
  paymentMode: 'DEPOSIT' | 'FULL';
  depositVnd: number | null;
  onChangePaymentMode: (mode: 'DEPOSIT' | 'FULL') => void;
  onChangeDepositVnd: (val: number | null) => void;
  canConfirmPayment: boolean;
  paymentMethod: AcademyTalentPaymentMethod;
  paymentAmountVnd: number | null;
  paymentReference: string;
  paymentNote: string;
  remainingVnd: number;
  onChangePaymentMethod: (method: AcademyTalentPaymentMethod) => void;
  onChangePaymentAmountVnd: (val: number | null) => void;
  onChangePaymentReference: (val: string) => void;
  onChangePaymentNote: (val: string) => void;
}

export function DirectEnrollmentBillingPanel({
  activeAssessment,
  inheritableTalent,
  inheritTalentScholarship,
  onToggleInheritTalent,
  canApplySpecialDiscount,
  specialDiscountEnabled,
  specialDiscountMode,
  specialDiscountValue,
  specialDiscountReason,
  onToggleSpecialDiscount,
  onChangeDiscountMode,
  onChangeDiscountValue,
  onChangeDiscountReason,
  quote,
  previewLoading,
  paymentMode,
  depositVnd,
  onChangePaymentMode,
  onChangeDepositVnd,
  canConfirmPayment,
  paymentMethod,
  paymentAmountVnd,
  paymentReference,
  paymentNote,
  remainingVnd,
  onChangePaymentMethod,
  onChangePaymentAmountVnd,
  onChangePaymentReference,
  onChangePaymentNote,
}: DirectEnrollmentBillingPanelProps) {
  const isPaid = activeAssessment?.payment.status === 'PAID';
  const talentScholarshipOnlyVnd = Math.max(
    0,
    (quote?.courseScholarshipVnd || 0) + (quote?.sampleScholarshipVnd || 0) + (quote?.kitScholarshipVnd || 0)
  );
  const addOnsTotalVnd = (quote?.sampleFinalPriceVnd || 0) + (quote?.kitFinalPriceVnd || 0);
  const specialDiscountVnd = quote?.specialDiscountVnd ?? quote?.specialDiscount?.amountVnd ?? 0;

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">2. Ưu đãi, Học phí &amp; Thu tiền</h3>

      {inheritableTalent && (
        <div className="rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/30 p-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-800 dark:text-purple-200">
              <AppIcon icon={Trophy} className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
              Kế thừa Học bổng Tố Chất còn hạn ({inheritableTalent.quote.effectiveScholarshipPercent}%)
            </div>
            <div className="text-[11px] text-purple-700/90 dark:text-purple-300/90 mt-0.5">
              {inheritableTalent.quote.result.tier?.title || 'Kết quả Tố Chất'} · {inheritableTalent.scores.strands5Min}{' '}
              sợi/5p
            </div>
          </div>
          <Switch size="small" disabled={isPaid} checked={inheritTalentScholarship} onChange={onToggleInheritTalent} />
        </div>
      )}

      {canApplySpecialDiscount && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/25 p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
              <AppIcon icon={BadgePercent} className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Giảm giá đặc biệt (Admin)
            </div>
            <Switch
              size="small"
              disabled={isPaid}
              checked={specialDiscountEnabled}
              onChange={onToggleSpecialDiscount}
            />
          </div>

          {specialDiscountEnabled && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Segmented
                  size="small"
                  disabled={isPaid}
                  value={specialDiscountMode}
                  onChange={(val) => onChangeDiscountMode(val as AcademySpecialDiscountMode)}
                  options={[
                    { label: 'Theo %', value: 'PERCENT' },
                    { label: 'Theo VNĐ', value: 'VND' },
                  ]}
                />
                {specialDiscountMode === 'PERCENT' ? (
                  <InputNumber
                    className="flex-1"
                    min={1}
                    max={100}
                    precision={0}
                    disabled={isPaid}
                    value={specialDiscountValue}
                    onChange={(v) => onChangeDiscountValue(typeof v === 'number' ? v : null)}
                    placeholder="VD: 10 (%)"
                    addonAfter="%"
                  />
                ) : (
                  <InputNumber
                    className="flex-1"
                    min={1000}
                    step={100000}
                    precision={0}
                    disabled={isPaid}
                    value={specialDiscountValue}
                    onChange={(v) => onChangeDiscountValue(typeof v === 'number' ? v : null)}
                    formatter={formatVndInput}
                    parser={parseVndInput}
                    placeholder="Số tiền giảm"
                  />
                )}
              </div>
              <Input
                size="small"
                maxLength={200}
                disabled={isPaid}
                value={specialDiscountReason}
                onChange={(e) => onChangeDiscountReason(e.target.value)}
                placeholder="Bắt buộc nhập lý do giảm giá (VD: Học viên chuyển thẳng, Ưu đãi đồng hành…)"
              />
            </div>
          )}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 flex flex-col gap-1.5 text-xs tabular-nums">
        <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
          <span>Học phí khóa (sau niêm yết/ưu đãi)</span>
          <span>{quote ? formatVND(quote.coursePromoPriceVnd) : '0 đ'}</span>
        </div>
        {addOnsTotalVnd > 0 && (
          <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
            <span>Mẫu thực hành &amp; Bộ đồ nghề</span>
            <span>+{formatVND(quote ? quote.sampleListPriceVnd + quote.kitListPriceVnd : 0)}</span>
          </div>
        )}
        {(quote?.teacherSurchargeVnd || 0) > 0 && (
          <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
            <span>Phụ phí chỉ định Giáo viên</span>
            <span>+{formatVND(quote?.teacherSurchargeVnd || 0)}</span>
          </div>
        )}
        {talentScholarshipOnlyVnd > 0 && (
          <div className="flex items-center justify-between text-purple-600 dark:text-purple-400">
            <span>Học bổng Tố Chất ({quote?.effectiveScholarshipPercent || 0}%)</span>
            <span>-{formatVND(talentScholarshipOnlyVnd)}</span>
          </div>
        )}
        {specialDiscountVnd > 0 && (
          <div className="flex items-center justify-between text-amber-600 dark:text-amber-400">
            <span>Giảm giá đặc biệt</span>
            <span>-{formatVND(specialDiscountVnd)}</span>
          </div>
        )}
        <div className="pt-2 mt-1 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
            Tổng học phí thực đóng {previewLoading ? '…' : ''}
          </span>
          <strong className="text-base text-emerald-600 dark:text-emerald-400">
            {formatVND(quote?.finalPriceVnd || 0)}
          </strong>
        </div>
        {activeAssessment && activeAssessment.payment.totalPaidVnd > 0 && (
          <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 pt-1">
            <span>Đã xác nhận thu trên phiếu {activeAssessment.invoice?.documentNumber || ''}</span>
            <strong>{formatVND(activeAssessment.payment.totalPaidVnd)}</strong>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Hình thức đăng ký</span>
          <Segmented
            size="small"
            disabled={isPaid}
            value={paymentMode}
            onChange={(val) => onChangePaymentMode(val as 'DEPOSIT' | 'FULL')}
            options={[
              { label: 'Đặt cọc', value: 'DEPOSIT' },
              { label: 'Trọn gói 100%', value: 'FULL' },
            ]}
          />
        </div>

        {paymentMode === 'DEPOSIT' && (
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-600 dark:text-slate-300" htmlFor="direct-enroll-deposit">
              Số tiền cọc yêu cầu trên phiếu (VNĐ)
            </label>
            <InputNumber
              id="direct-enroll-deposit"
              className="w-full"
              min={1000}
              max={quote?.finalPriceVnd || undefined}
              step={500000}
              precision={0}
              disabled={isPaid}
              value={depositVnd}
              onChange={(val) => onChangeDepositVnd(typeof val === 'number' ? val : null)}
              formatter={formatVndInput}
              parser={parseVndInput}
            />
          </div>
        )}

        {isPaid ? (
          <Alert
            type="success"
            showIcon
            message="Phiếu đã thanh toán đủ 100%"
            description="Bạn có thể đóng Drawer và bấm nút Bàn giao để chuyển học viên cho Giáo viên."
          />
        ) : canConfirmPayment ? (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <AppIcon icon={ShieldCheck} className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Xác nhận thu tiền ngay
              </span>
              <StatusTag status="success" label="Quyền Admin" />
            </div>

            <Segmented
              block
              size="small"
              value={paymentMethod}
              onChange={(val) => onChangePaymentMethod(val as AcademyTalentPaymentMethod)}
              options={[
                {
                  value: 'BANK_TRANSFER',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <AppIcon icon={Landmark} className="w-3.5 h-3.5" />
                      Chuyển khoản (VietQR)
                    </span>
                  ),
                },
                {
                  value: 'CASH',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <AppIcon icon={CircleDollarSign} className="w-3.5 h-3.5" />
                      Tiền mặt tại quầy
                    </span>
                  ),
                },
              ]}
            />

            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-600 dark:text-slate-300" htmlFor="direct-enroll-pay-amount">
                Số tiền thực thu lần này (VNĐ)
              </label>
              <InputNumber
                id="direct-enroll-pay-amount"
                className="w-full"
                min={1000}
                max={remainingVnd > 0 ? remainingVnd : quote?.finalPriceVnd || undefined}
                step={500000}
                precision={0}
                value={paymentAmountVnd}
                onChange={(val) => onChangePaymentAmountVnd(typeof val === 'number' ? val : null)}
                formatter={formatVndInput}
                parser={parseVndInput}
              />
            </div>

            <Input
              size="small"
              maxLength={160}
              value={paymentReference}
              onChange={(e) => onChangePaymentReference(e.target.value)}
              placeholder={
                paymentMethod === 'BANK_TRANSFER'
                  ? 'Mã giao dịch ngân hàng (không bắt buộc)'
                  : 'Số phiếu thu / người nộp (không bắt buộc)'
              }
            />
            <Input
              size="small"
              value={paymentNote}
              onChange={(e) => onChangePaymentNote(e.target.value)}
              placeholder="Ghi chú thu học phí (không bắt buộc)"
            />
          </div>
        ) : (
          <Alert
            type="info"
            showIcon
            message="Quy trình Sales lập phiếu thu"
            description="Sau khi chọn khóa & số tiền, bấm “Lập phiếu & Hiện QR / Phiếu thu” để gửi mã VietQR cho học viên. Phiếu sẽ tự động đưa sang Quản lý cọc & thu học phí để Admin xác nhận tiền về."
          />
        )}
      </div>
    </div>
  );
}
