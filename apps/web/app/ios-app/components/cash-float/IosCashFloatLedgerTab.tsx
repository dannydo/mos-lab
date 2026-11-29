'use client';

import React from 'react';
import type { StaffCashLedgerItemDto, StaffCashLedgerPeriod, StaffCashShiftSummaryDto } from '@mos-lab/shared';
import { Download } from 'lucide-react';

interface IosCashFloatLedgerTabProps {
  period: StaffCashLedgerPeriod;
  ledgers: StaffCashLedgerItemDto[];
  shiftSummary?: StaffCashShiftSummaryDto | null;
  currentBalance: number;
  loading?: boolean;
  onChangePeriod: (period: StaffCashLedgerPeriod) => void;
  onDownloadCsv: () => void;
}

const PERIOD_OPTIONS: Array<{ value: StaffCashLedgerPeriod; label: string }> = [
  { value: 'since_sweep', label: 'Từ lần nộp gần nhất' },
  { value: 'today', label: 'Hôm nay' },
  { value: 'month', label: 'Tháng này' },
];

export function IosCashFloatLedgerTab({
  period,
  ledgers,
  shiftSummary,
  currentBalance,
  loading = false,
  onChangePeriod,
  onDownloadCsv,
}: IosCashFloatLedgerTabProps) {
  const orderCount = shiftSummary?.cashOrderCount ?? ledgers.filter((l) => l.entryType === 'ORDER_CASH_IN').length;
  const serviceCashTotal =
    shiftSummary?.serviceCashTotal ??
    ledgers
      .filter((l) => l.entryType === 'ORDER_CASH_IN')
      .reduce((sum, item) => sum + Number(item.serviceCashAmount ?? item.amount ?? 0), 0);
  const tipCashTotal =
    shiftSummary?.tipCashTotal ??
    ledgers
      .filter((l) => l.entryType === 'ORDER_CASH_IN')
      .reduce((sum, item) => sum + Number(item.tipCashAmount ?? 0), 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc kỳ sao kê">
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangePeriod(opt.value)}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border cursor-pointer transition ${
                  active
                    ? 'bg-amber-500 text-black border-amber-500'
                    : 'border-[var(--mos-surface-border)] opacity-80 hover:opacity-100'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onDownloadCsv}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--mos-surface-border)] text-[11px] font-semibold cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>CSV</span>
        </button>
      </div>

      <div className="rounded-2xl border border-[var(--mos-surface-border)] bg-black/5 dark:bg-white/5 p-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <div className="text-[11px] opacity-70">Số đơn tiền mặt</div>
          <div className="font-extrabold tabular-nums">{orderCount} đơn</div>
        </div>
        <div>
          <div className="text-[11px] opacity-70">Tổng tiền mặt trong túi</div>
          <div className="font-extrabold tabular-nums text-amber-500">{currentBalance.toLocaleString('vi-VN')}đ</div>
        </div>
        <div>
          <div className="text-[11px] opacity-70">Tiền DV (Tiền mặt)</div>
          <div className="font-bold tabular-nums">{serviceCashTotal.toLocaleString('vi-VN')}đ</div>
        </div>
        <div>
          <div className="text-[11px] opacity-70">Tiền Tip (Tiền mặt)</div>
          <div className="font-bold tabular-nums">{tipCashTotal.toLocaleString('vi-VN')}đ</div>
        </div>
      </div>

      {loading ? (
        <div className="text-xs opacity-65 py-6 text-center">Đang tải sao kê nguồn tiền...</div>
      ) : ledgers.length === 0 ? (
        <div className="text-xs opacity-65 py-6 text-center">Chưa có giao dịch tiền mặt nào trong kỳ này.</div>
      ) : (
        <div className="space-y-2">
          {ledgers.map((item) => {
            const hasBreakdown =
              item.entryType === 'ORDER_CASH_IN' && (item.serviceCashAmount !== null || item.tipCashAmount !== null);
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[var(--mos-surface-border)] px-3 py-2.5 flex items-start justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-bold truncate">
                    {item.orderId ? `Đơn #${item.orderId}` : item.entryType}
                    {item.customerName ? ` · ${item.customerName}` : ''}
                  </div>
                  <div className="text-[11px] opacity-80 tabular-nums">
                    {hasBreakdown
                      ? `DV ${(item.serviceCashAmount ?? item.amount).toLocaleString('vi-VN')}đ + Tip ${(item.tipCashAmount ?? 0).toLocaleString('vi-VN')}đ`
                      : item.note || item.entryType}
                  </div>
                  <div className="text-[10px] opacity-60 tabular-nums">
                    {new Date(item.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-0.5 tabular-nums">
                  <div className={`font-extrabold ${item.amount >= 0 ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {item.amount >= 0 ? `+${item.amount.toLocaleString('vi-VN')}` : item.amount.toLocaleString('vi-VN')}
                    đ
                  </div>
                  <div className="text-[10px] opacity-65">Dư: {item.balanceAfter.toLocaleString('vi-VN')}đ</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
