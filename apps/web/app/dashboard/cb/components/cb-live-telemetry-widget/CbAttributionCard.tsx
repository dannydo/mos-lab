'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Tooltip } from 'antd';
import type { CbAttributionTelemetry, CbGreenFunnelTelemetry, CbRetentionTelemetry } from '@mos-lab/shared';
import { formatMillions, formatVnd } from './cb-live-telemetry-utils';
import { CbInfoPopover } from './CbInfoPopover';

interface CbAttributionCardProps {
  attribution: CbAttributionTelemetry;
  greenFunnel: CbGreenFunnelTelemetry;
  retention: CbRetentionTelemetry;
  comboOrderCount: number;
}

export function CbAttributionCard({ attribution, greenFunnel, retention, comboOrderCount }: CbAttributionCardProps) {
  const isMatched = attribution.reconciliationStatus === 'MATCHED';
  const totalNet = Math.max(1, attribution.totalComboSalesNet || 0);
  const vxPct = Math.round(((attribution.vongXanh.comboSalesNet || 0) / totalNet) * 100);
  const dgPct = Math.round(((attribution.dungGoiNgoaiVx.comboSalesNet || 0) / totalNet) * 100);
  const lkPct = Math.max(0, 100 - vxPct - dgPct);

  const hasAnySales = (attribution.totalComboSalesNet || 0) > 0;

  const vxWidth = attribution.vongXanh.comboSalesNet > 0 ? Math.max(2, vxPct) : 0;
  const dgWidth = attribution.dungGoiNgoaiVx.comboSalesNet > 0 ? Math.max(2, dgPct) : 0;
  const lkWidth = attribution.leKhac.comboSalesNet > 0 ? Math.max(2, 100 - vxWidth - dgWidth) : 0;
  const sumW = Math.max(1, vxWidth + dgWidth + lkWidth);
  const vxSvgW = (vxWidth / sumW) * 100;
  const dgSvgW = (dgWidth / sumW) * 100;
  const lkSvgW = (lkWidth / sumW) * 100;

  return (
    <div className="bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 shadow-xs">
      {/* Top compact row */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
            Đối Soát Nguồn Doanh Số Gói
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
              isMatched
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35'
                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35'
            }`}
          >
            {isMatched ? (
              <CheckCircle2 className="w-3 h-3" aria-hidden />
            ) : (
              <AlertTriangle className="w-3 h-3" aria-hidden />
            )}
            <span>{isMatched ? 'Khớp 100% Ba Nguồn Gói' : 'Cần kiểm tra'}</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-300 tabular-nums">
            {formatMillions(attribution.totalComboSalesNet)} · {comboOrderCount} đơn
          </span>
          <CbInfoPopover
            label="Chi tiết đối soát 3 nguồn gói"
            title="Phân Rã Loại Trừ Nhau 100%"
            content={
              <>
                <div>
                  <strong>• Tổng đối soát:</strong> {formatVnd(attribution.totalComboSalesNet)} (
                  {attribution.vongXanh.comboOrderCount} + {attribution.dungGoiNgoaiVx.comboOrderCount} +{' '}
                  {attribution.leKhac.comboOrderCount} = {attribution.totalComboOrderCount} đơn)
                </div>
                <div>
                  <strong>1. Vòng Xanh:</strong> {greenFunnel.greenVisitsCount} Done VX ·{' '}
                  {attribution.vongXanh.comboOrderCount} đơn · {greenFunnel.closingRatePercent}% chốt
                </div>
                <div>
                  <strong>2. Dùng Gói Ngoài VX:</strong> {retention.packageUsageNonGreenVisitsCount} Done ·{' '}
                  {attribution.dungGoiNgoaiVx.comboOrderCount} đơn gia hạn/mua tiếp
                </div>
                <div>
                  <strong>3. Khách Lẻ Khác:</strong> {attribution.leKhac.doneVisitsCount} Done ·{' '}
                  {attribution.leKhac.comboOrderCount} đơn lẻ mua gói
                </div>
              </>
            }
          />
        </div>
      </div>

      {/* Proportional horizontal stacked bar */}
      <div
        className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800/90 overflow-hidden mb-2.5"
        role="img"
        aria-label={`Tỷ trọng nguồn gói: Vòng Xanh ${vxPct}%, Dùng gói ngoài VX ${dgPct}%, Khách lẻ khác ${lkPct}%`}
      >
        {hasAnySales ? (
          <svg className="w-full h-full block" viewBox="0 0 100 10" preserveAspectRatio="none">
            {vxSvgW > 0 && (
              <Tooltip title={`1. Vòng Xanh: ${formatMillions(attribution.vongXanh.comboSalesNet)} (${vxPct}%)`}>
                <rect x={0} y={0} width={vxSvgW} height={10} fill="currentColor" className="text-emerald-500" />
              </Tooltip>
            )}
            {dgSvgW > 0 && (
              <Tooltip
                title={`2. Dùng Gói Ngoài VX: ${formatMillions(attribution.dungGoiNgoaiVx.comboSalesNet)} (${dgPct}%)`}
              >
                <rect x={vxSvgW} y={0} width={dgSvgW} height={10} fill="currentColor" className="text-purple-500" />
              </Tooltip>
            )}
            {lkSvgW > 0 && (
              <Tooltip title={`3. Khách Lẻ Khác: ${formatMillions(attribution.leKhac.comboSalesNet)} (${lkPct}%)`}>
                <rect
                  x={vxSvgW + dgSvgW}
                  y={0}
                  width={lkSvgW}
                  height={10}
                  fill="currentColor"
                  className="text-sky-500"
                />
              </Tooltip>
            )}
          </svg>
        ) : (
          <div className="h-full w-full bg-slate-200 dark:bg-slate-800" />
        )}
      </div>

      {/* 3 compact inline summary chips */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs tabular-nums">
        <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-emerald-200/70 dark:border-emerald-500/20">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden />
            1. Vòng Xanh
          </span>
          <span className="font-mono text-slate-800 dark:text-slate-100 font-bold">
            {formatMillions(attribution.vongXanh.comboSalesNet)}{' '}
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
              · {attribution.vongXanh.comboOrderCount}đ · {greenFunnel.closingRatePercent}%
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-purple-200/70 dark:border-purple-500/20">
          <span className="inline-flex items-center gap-1.5 font-semibold text-purple-700 dark:text-purple-400">
            <span className="w-2 h-2 rounded-full bg-purple-500" aria-hidden />
            2. Dùng Gói
          </span>
          <span className="font-mono text-slate-800 dark:text-slate-100 font-bold">
            {formatMillions(attribution.dungGoiNgoaiVx.comboSalesNet)}{' '}
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
              · {attribution.dungGoiNgoaiVx.comboOrderCount}đ · {retention.packageUsageNonGreenVisitsCount} Done
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-sky-200/70 dark:border-sky-500/20">
          <span className="inline-flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-400">
            <span className="w-2 h-2 rounded-full bg-sky-500" aria-hidden />
            3. Lẻ Khác
          </span>
          <span className="font-mono text-slate-800 dark:text-slate-100 font-bold">
            {formatMillions(attribution.leKhac.comboSalesNet)}{' '}
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
              · {attribution.leKhac.comboOrderCount}đ · {attribution.leKhac.doneVisitsCount} Done
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
