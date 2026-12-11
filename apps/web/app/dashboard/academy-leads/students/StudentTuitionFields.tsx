'use client';

import React from 'react';
import { Button, Input, InputNumber } from 'antd';
import { StatusTag } from '~/components/ui';
import { formatVND } from '~/lib/format-utils';

export interface StudentTuitionFieldsProps {
  currentTotalVnd: number;
  paidVnd: number;
  value: number;
  onChange: (nextTotalVnd: number) => void;
  reason: string;
  onReasonChange: (nextReason: string) => void;
  suggestedVnd?: number;
  suggestedLabel?: string;
  disabled?: boolean;
}

export function StudentTuitionFields({
  currentTotalVnd,
  paidVnd,
  value,
  onChange,
  reason,
  onReasonChange,
  suggestedVnd,
  suggestedLabel,
  disabled = false,
}: StudentTuitionFieldsProps) {
  const safePaid = Math.max(0, Math.round(paidVnd || 0));
  const safeCurrent = Math.max(safePaid, Math.round(currentTotalVnd || 0));
  const safeValue = Math.max(0, Math.round(value || 0));
  const clampedSuggested = suggestedVnd !== undefined ? Math.max(safePaid, Math.round(suggestedVnd || 0)) : undefined;
  const isBelowPaid = safeValue < safePaid;
  const isChanged = safeValue !== safeCurrent;
  const nextDebt = Math.max(0, safeValue - safePaid);
  const currentDebt = Math.max(0, safeCurrent - safePaid);

  return (
    <div className="rounded-lg border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 p-2.5 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] tabular-nums">
        <span className="font-semibold text-slate-700 dark:text-slate-200">Điều chỉnh học phí &amp; công nợ</span>
        <span className="text-slate-500 dark:text-slate-400">
          Hiện tại: Tổng <strong>{formatVND(safeCurrent)}</strong> · Đã thu{' '}
          <strong className="text-emerald-600 dark:text-emerald-400">{formatVND(safePaid)}</strong> · Còn nợ{' '}
          <strong className={currentDebt > 0 ? 'text-rose-600 dark:text-rose-400' : ''}>
            {formatVND(currentDebt)}
          </strong>
        </span>
      </div>

      {(clampedSuggested !== undefined || safeValue !== safeCurrent) && (
        <div className="flex items-center gap-1.5 flex-wrap tabular-nums">
          {clampedSuggested !== undefined && clampedSuggested !== safeValue && (
            <Button size="small" disabled={disabled} onClick={() => onChange(clampedSuggested)}>
              {suggestedLabel || 'Áp gợi ý'}: {formatVND(clampedSuggested)}
            </Button>
          )}
          {safeValue !== safeCurrent && (
            <Button size="small" type="text" disabled={disabled} onClick={() => onChange(safeCurrent)}>
              Giữ nguyên ({formatVND(safeCurrent)})
            </Button>
          )}
        </div>
      )}

      {suggestedVnd !== undefined && suggestedVnd < safePaid && (
        <div className="text-[11px] text-amber-700 dark:text-amber-300 tabular-nums">
          Giá tham chiếu ({formatVND(suggestedVnd)}) thấp hơn số tiền đã thu ({formatVND(safePaid)}); hệ thống giữ mức
          tối thiểu bằng số đã thu để không lệch sổ thu chi.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Tổng học phí mới (VNĐ)
          </label>
          <InputNumber
            size="small"
            className="w-full tabular-nums"
            min={safePaid}
            step={500000}
            precision={0}
            disabled={disabled}
            value={safeValue}
            formatter={(val) => `${val ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
            parser={(val) => Number(val?.replace(/\D/g, '') || 0)}
            onChange={(val) => onChange(typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : safePaid)}
          />
        </div>

        <div className="flex items-center min-h-[24px] tabular-nums">
          {isBelowPaid ? (
            <StatusTag status="error" label={`Không thể thấp hơn đã thu (${formatVND(safePaid)})`} />
          ) : nextDebt === 0 ? (
            <StatusTag status="success" label="Sau điều chỉnh: Đã đóng đủ (còn nợ 0 đ)" />
          ) : (
            <StatusTag status="warning" label={`Sau điều chỉnh: Còn nợ ${formatVND(nextDebt)}`} />
          )}
        </div>
      </div>

      {isChanged && (
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Lý do điều chỉnh học phí <span className="text-rose-500">*</span>
          </label>
          <Input
            size="small"
            disabled={disabled}
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder="VD: Đổi sang khóa Bướm theo thỏa thuận với học viên..."
          />
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Sẽ tự động đồng bộ sang Phiếu học phí &amp; trang Thu học phí, kèm lịch sử đối soát.
          </div>
        </div>
      )}
    </div>
  );
}
