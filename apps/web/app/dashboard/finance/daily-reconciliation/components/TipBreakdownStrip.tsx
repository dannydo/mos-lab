'use client';

import React, { useState } from 'react';
import { Button, InputNumber } from 'antd';
import { Heart, Info } from 'lucide-react';
import type { DailyReconciliationTipTotals } from '@mos-lab/shared';
import { AppIcon, SectionCard, StatusTag } from '../../../../../components/ui';

interface TipBreakdownStripProps {
  tipTotals: DailyReconciliationTipTotals;
  tipCashActualVnd: number | null;
  onChangeTipCashActual: (val: number | null) => void;
  onOpenTipDrilldown: () => void;
}

const fmt = (v: number) => Math.round(v).toLocaleString('vi-VN');

export function TipBreakdownStrip({
  tipTotals,
  tipCashActualVnd,
  onChangeTipCashActual,
  onOpenTipDrilldown,
}: TipBreakdownStripProps) {
  const [showTipBoxInput, setShowTipBoxInput] = useState(tipCashActualVnd !== null);
  const tipCashDelta = tipCashActualVnd !== null ? tipCashActualVnd - tipTotals.cash : null;

  return (
    <SectionCard
      title={
        <div>
          <span className="inline-flex items-center gap-2">
            <span className="text-rose-500">♥</span>
            <span>2. Phân Tách Tiền Tip (Cash · mPOS · Bank)</span>
          </span>
          <div className="text-xs font-normal text-neutral-500 dark:text-neutral-400">
            Đã nằm trong tổng các kênh trên; tách riêng để kế toán nắm phần thu hộ Bank/mPOS cần chi lại cho nhân viên
          </div>
        </div>
      }
      extra={
        <div className="flex flex-wrap items-center gap-2">
          {tipTotals.mixedEstimatedCount > 0 ? (
            <StatusTag
              status="warning"
              icon={<AppIcon icon={Info} size="sm" />}
              label={`${tipTotals.mixedEstimatedCount} đơn hỗn hợp cần lưu ý`}
            />
          ) : (
            <StatusTag status="success" label="Phân kênh ♥ Tip rõ ràng 100%" />
          )}
          <Button size="small" onClick={() => setShowTipBoxInput((prev) => !prev)}>
            {showTipBoxInput ? 'Ẩn ô kiểm hộp Tip Cash' : 'Kiểm riêng hộp Tip Cash'}
          </Button>
          <Button
            size="small"
            icon={<AppIcon icon={Heart} size="sm" className="text-rose-500" />}
            onClick={onOpenTipDrilldown}
          >
            Xem danh sách ♥ Tip
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 p-3">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Tổng ♥ Tip toàn shop</div>
          <div className="text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-1">
            ♥ {fmt(tipTotals.total)}đ
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums mt-1">
            ĐT: {fmt(tipTotals.byStore.dt.total)}đ · EP: {fmt(tipTotals.byStore.ep.total)}đ
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 p-3">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">♥ Tip Cash (Tiền mặt)</div>
          <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
            ♥ {fmt(tipTotals.cash)}đ
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums mt-1">
            ĐT: {fmt(tipTotals.byStore.dt.cash)}đ · EP: {fmt(tipTotals.byStore.ep.cash)}đ
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 p-3">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">♥ Tip mPOS (Quẹt thẻ)</div>
          <div className="text-lg font-bold text-indigo-600 dark:text-indigo-400 tabular-nums mt-1">
            ♥ {fmt(tipTotals.pos)}đ
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums mt-1">
            ĐT: {fmt(tipTotals.byStore.dt.pos)}đ · EP: {fmt(tipTotals.byStore.ep.pos)}đ
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 p-3">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">♥ Tip Bank (Chuyển khoản)</div>
          <div className="text-lg font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-1">
            ♥ {fmt(tipTotals.bank)}đ
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums mt-1">
            ĐT: {fmt(tipTotals.byStore.dt.bank)}đ · EP: {fmt(tipTotals.byStore.ep.bank)}đ
          </div>
        </div>
      </div>

      {showTipBoxInput ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 p-3">
          <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Thực đếm hộp ♥ Tip Cash (tùy chọn):
          </span>
          <InputNumber
            className="w-44 tabular-nums"
            value={tipCashActualVnd}
            min={0}
            step={10000}
            placeholder="Nhập tiền hộp tip..."
            formatter={(value) => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
            parser={(value) => {
              const cleaned = (value || '').replace(/[^\d]/g, '');
              return cleaned ? Number(cleaned) : (null as unknown as number);
            }}
            onChange={(val) => onChangeTipCashActual(val === null || val === undefined ? null : Number(val))}
          />
          {tipCashDelta !== null ? (
            tipCashDelta === 0 ? (
              <StatusTag status="success" label="Hộp Tip Cash: Khớp 0đ" />
            ) : (
              <StatusTag
                status="error"
                label={`Hộp Tip Cash lệch ${tipCashDelta > 0 ? '+' : ''}${fmt(tipCashDelta)}đ`}
              />
            )
          ) : null}
        </div>
      ) : null}
    </SectionCard>
  );
}
