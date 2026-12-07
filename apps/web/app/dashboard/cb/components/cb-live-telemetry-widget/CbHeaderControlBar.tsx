'use client';

import React, { useMemo } from 'react';
import { Clock, Radio, RefreshCw, Sliders, Sparkles } from 'lucide-react';
import { Select, Tooltip } from 'antd';
import type { CbTargetConfig } from '@mos-lab/shared';
import { IconButton } from '~/components/ui';
import type { CbStoreScope } from './cb-live-telemetry-types';
import {
  CB_STORE_SCOPE_PILLS,
  buildCbMonthOptions,
  formatMillions,
  formatMonthSubtitle,
  formatStoreScopeLabel,
} from './cb-live-telemetry-utils';
import { CbInfoPopover } from './CbInfoPopover';

interface CbHeaderControlBarProps {
  embedded?: boolean;
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  storeScope: CbStoreScope;
  onSelectStoreScope: (scope: CbStoreScope) => void;
  isLive: boolean;
  onToggleLive: () => void;
  secondsAgo: number;
  isFuturePeriod: boolean;
  periodState?: 'future' | 'in_progress' | 'closed';
  elapsedRatioPercent?: number;
  daysInMonth?: number;
  targets: CbTargetConfig;
  onOpenTargetConfig: () => void;
}

export function CbHeaderControlBar({
  embedded = false,
  selectedMonth,
  onSelectMonth,
  storeScope,
  onSelectStoreScope,
  isLive,
  onToggleLive,
  secondsAgo,
  isFuturePeriod,
  periodState = isFuturePeriod ? 'future' : 'in_progress',
  elapsedRatioPercent = 0,
  daysInMonth = 30,
  targets,
  onOpenTargetConfig,
}: CbHeaderControlBarProps) {
  const monthOptions = useMemo(() => buildCbMonthOptions(selectedMonth), [selectedMonth]);
  const daysElapsed = ((Math.min(100, Math.max(0, elapsedRatioPercent)) / 100) * Math.max(1, daysInMonth)).toFixed(1);

  const timeChip =
    periodState === 'closed' ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:border-white/[0.08] tabular-nums">
        ✓ Chốt tháng
      </span>
    ) : periodState === 'future' ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30 tabular-nums">
        <Clock className="w-3 h-3" aria-hidden /> Kế hoạch
      </span>
    ) : (
      <Tooltip
        title={`Đã chạy ${elapsedRatioPercent.toFixed(1)}% thời gian tháng (${daysElapsed}/${daysInMonth} ngày)`}
      >
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/12 dark:text-amber-300 dark:border-amber-500/30 tabular-nums cursor-help">
          ⏱ N{daysElapsed}/{daysInMonth} · {elapsedRatioPercent.toFixed(1)}%
        </span>
      </Tooltip>
    );

  const storeScopePills = (
    <div
      role="group"
      aria-label="Phạm vi chi nhánh"
      className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200/80 dark:bg-white/[0.05] dark:border-white/[0.08]"
    >
      {CB_STORE_SCOPE_PILLS.map((pill) => {
        const active = storeScope === pill.value;
        return (
          <Tooltip key={pill.value} title={pill.fullLabel}>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onSelectStoreScope(pill.value)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-amber-400 dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {pill.shortLabel}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );

  const netBadge = (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:border-white/[0.08]">
      <span>Net</span>
      <CbInfoPopover
        label="Thông tin chuẩn số liệu Net MOS-002"
        title="Quy chuẩn $CB Live (MOS-002)"
        content={
          <>
            <div>
              <strong>• Phạm vi kỳ:</strong>{' '}
              {embedded
                ? `Đồng bộ theo ${formatMonthSubtitle(selectedMonth)} từ thanh lọc phía trên.`
                : `${formatMonthSubtitle(selectedMonth)} • ${formatStoreScopeLabel(storeScope)}.`}
            </div>
            <div>
              <strong>• Chuẩn Net (chưa VAT):</strong> Khớp 100% với mục tiêu tháng, không nhân công tắc VAT 8%.
            </div>
            <div>
              <strong>• Nguồn số liệu:</strong> Đơn Completed theo <code className="font-mono">booking_date_start</code>{' '}
              (Gói + Sản phẩm + Thu nợ).
            </div>
          </>
        }
      />
    </span>
  );

  const liveControls = (
    <div className="flex items-center gap-1.5 flex-wrap">
      {timeChip}
      <button
        type="button"
        onClick={onToggleLive}
        aria-pressed={isLive}
        title={isLive ? 'Đang tự động cập nhật — bấm để tạm dừng' : 'Đang tạm dừng — bấm để bật Live'}
        className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl border text-[11px] font-bold tracking-wide transition-colors cursor-pointer tabular-nums ${
          isLive
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:border-emerald-300 dark:bg-emerald-500/12 dark:text-emerald-400 dark:border-emerald-500/30'
            : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/[0.05] dark:text-slate-400 dark:border-white/[0.08]'
        }`}
      >
        <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
        <span>{isLive ? `LIVE · ${secondsAgo}s` : 'TẠM DỪNG'}</span>
        {!isLive ? <RefreshCw className="w-3 h-3" aria-hidden /> : <Radio className="w-3 h-3" aria-hidden />}
      </button>
      <IconButton
        label="Mục tiêu"
        icon={Sliders}
        tone="primary"
        onClick={onOpenTargetConfig}
        className="!h-8 !text-xs !text-amber-700 dark:!text-amber-300 !border-amber-300 dark:!border-amber-500/40"
      />
    </div>
  );

  const futureBanner = isFuturePeriod && (
    <div className="mt-2.5 px-3 py-2 bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-500/30 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-blue-800 dark:text-blue-200">
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-blue-500 dark:text-blue-400 shrink-0" aria-hidden />
        <span className="tabular-nums">
          <strong>{formatMonthSubtitle(selectedMonth)} chưa bắt đầu:</strong> Mục tiêu{' '}
          <strong className="font-mono">{formatMillions(targets.totalSalesTarget)}</strong> (nhịp{' '}
          <strong className="font-mono">{formatMillions(targets.dailyPlanPace)}/ngày</strong>).
        </span>
      </div>
      {!embedded && (
        <button
          type="button"
          onClick={() => onSelectMonth('2026-10')}
          className="px-2.5 py-1 bg-blue-600/15 hover:bg-blue-600/25 text-blue-700 dark:text-blue-200 border border-blue-400/40 rounded-lg text-[11px] font-semibold transition-colors shrink-0 cursor-pointer"
        >
          Xem T10 →
        </button>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div className="bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/90 dark:border-slate-800 rounded-2xl px-3 py-2 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            {storeScopePills}
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {formatMonthSubtitle(selectedMonth)}
            </span>
            {netBadge}
          </div>
          {liveControls}
        </div>
        {futureBanner}
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-amber-500/30 rounded-2xl p-3 md:p-4 shadow-sm">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-base md:text-xl font-black tracking-wide text-amber-600 dark:text-amber-300">
            $CB SALES COMMAND BOARD
          </span>
          {netBadge}
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {formatStoreScopeLabel(storeScope)}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Select<string>
            value={selectedMonth}
            onChange={onSelectMonth}
            className="w-36 text-xs"
            options={monthOptions}
          />
          {storeScopePills}
          {liveControls}
        </div>
      </div>
      {futureBanner}
    </div>
  );
}
