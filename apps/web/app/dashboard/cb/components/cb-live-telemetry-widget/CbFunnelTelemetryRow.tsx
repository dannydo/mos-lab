'use client';

import React from 'react';
import { ChevronRight, RefreshCw, Target, Users } from 'lucide-react';
import { Tooltip } from 'antd';
import type { CbGreenFunnelTelemetry, CbRetentionTelemetry, CbRevenueTelemetry, CbTargetConfig } from '@mos-lab/shared';
import { ComboIcon } from '~/components/ui';
import type { CbCumulativeChartData, CbDrilldownCategory } from './cb-live-telemetry-types';
import {
  type CbFunnelPaceMetrics,
  computeFunnelPaceMetrics,
  formatMillions,
  formatVnd,
} from './cb-live-telemetry-utils';
import { CbRunRateChartCard } from './CbRunRateChartCard';
import { CbInfoPopover } from './CbInfoPopover';

interface CbFunnelTelemetryRowProps {
  chartPoints: CbCumulativeChartData;
  isConfigured: boolean;
  revenue: CbRevenueTelemetry;
  targets: CbTargetConfig;
  greenFunnel: CbGreenFunnelTelemetry;
  retention: CbRetentionTelemetry;
  elapsedRatioPercent?: number;
  daysInMonth?: number;
  periodState?: 'future' | 'in_progress' | 'closed';
  onOpenDrilldown: (category: CbDrilldownCategory, title: string) => void;
}

function renderPaceDeltaBadge(pace: CbFunnelPaceMetrics, periodState: 'future' | 'in_progress' | 'closed') {
  if (periodState === 'future') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:border-white/[0.08] tabular-nums">
        Chưa chạy
      </span>
    );
  }
  if (periodState === 'closed') {
    return (
      <span
        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${
          pace.actualPercent >= 100
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35'
            : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:border-white/[0.08]'
        }`}
      >
        {pace.actualPercent}% MT
      </span>
    );
  }

  const arrow = pace.deltaToPace >= 0 ? '▲' : pace.paceTone === 'near' ? '≈' : '▼';
  const sign = pace.deltaToPace > 0 ? '+' : '';
  const cls =
    pace.paceTone === 'ahead'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35'
      : pace.paceTone === 'near'
        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35'
        : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/35';

  return (
    <Tooltip
      title={`So với nhịp thời gian hiện tại (⏱ ${pace.expectedByNow.toLocaleString('vi-VN')} Done ở mức ${pace.elapsedPercent}% tháng)`}
    >
      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${cls}`}>
        {arrow} {sign}
        {pace.deltaToPace.toLocaleString('vi-VN')}
      </span>
    </Tooltip>
  );
}

function DualSignalPaceBar({
  actual,
  target,
  pace,
  fillClass,
  label,
  periodState,
}: {
  actual: number;
  target: number;
  pace: CbFunnelPaceMetrics;
  fillClass: string;
  label: string;
  periodState: 'future' | 'in_progress' | 'closed';
}) {
  const fillWidth = Math.min(100, Math.max(0, pace.actualPercent));
  const markerLeft = Math.min(99, Math.max(1, pace.elapsedPercent));

  return (
    <div className="space-y-1.5">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={actual}
        aria-valuemin={0}
        aria-valuemax={target}
        className="w-full"
      >
        <svg className="w-full h-4 block overflow-visible" viewBox="0 0 200 16" preserveAspectRatio="none">
          <rect
            x={0}
            y={5}
            width={200}
            height={6}
            rx={3}
            fill="currentColor"
            className="text-slate-200 dark:text-slate-800"
          />
          {fillWidth > 0 && (
            <rect x={0} y={5} width={fillWidth * 2} height={6} rx={3} fill="currentColor" className={fillClass} />
          )}
          {periodState === 'in_progress' && pace.elapsedPercent > 0 && (
            <Tooltip
              title={`Vạch thời gian đã chạy: ${pace.elapsedPercent}% (N${pace.daysElapsed}) · Nhịp chuẩn: ${pace.expectedByNow.toLocaleString('vi-VN')} Done`}
            >
              <g data-testid="funnel-time-marker">
                <line
                  x1={markerLeft * 2}
                  y1={1}
                  x2={markerLeft * 2}
                  y2={15}
                  stroke="currentColor"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  className="text-slate-900 dark:text-amber-300"
                />
              </g>
            </Tooltip>
          )}
        </svg>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
        <span>
          {periodState === 'future'
            ? '⏱ Chưa bắt đầu'
            : periodState === 'closed'
              ? '⏱ Đã chốt kỳ (100%)'
              : `⏱ Nhịp nay: ${pace.expectedByNow.toLocaleString('vi-VN')} (${pace.elapsedPercent}%)`}
        </span>
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          {periodState === 'closed' ? `Đạt ${pace.actualPercent}%` : `🔮 ~${pace.projectedEom.toLocaleString('vi-VN')}`}
        </span>
      </div>
    </div>
  );
}

export function CbFunnelTelemetryRow({
  chartPoints,
  isConfigured,
  revenue,
  targets,
  greenFunnel,
  retention,
  elapsedRatioPercent,
  daysInMonth,
  periodState = 'in_progress',
  onOpenDrilldown,
}: CbFunnelTelemetryRowProps) {
  const inGreenPackageVisits = Math.max(
    0,
    retention.balanceDeductionVisitsCount - retention.packageUsageNonGreenVisitsCount
  );
  const effectiveElapsed = elapsedRatioPercent ?? revenue.elapsedRatioPercent ?? (periodState === 'closed' ? 100 : 50);
  const effectiveDays = daysInMonth ?? targets.daysInMonth ?? 30;
  const repeatTarget = targets.repeatComboSalesTarget || 349_000_000;

  const vxPace = computeFunnelPaceMetrics({
    actual: greenFunnel.greenVisitsCount,
    target: greenFunnel.greenVisitsTarget,
    elapsedRatioPercent: effectiveElapsed,
    daysInMonth: effectiveDays,
    periodState,
  });

  const retPace = computeFunnelPaceMetrics({
    actual: retention.balanceDeductionVisitsCount,
    target: retention.targetVisits,
    elapsedRatioPercent: effectiveElapsed,
    daysInMonth: effectiveDays,
    periodState,
  });

  const isClosingHit = greenFunnel.closingRatePercent >= greenFunnel.benchmarkRatePercent;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
      <CbRunRateChartCard
        chartPoints={chartPoints}
        isConfigured={isConfigured}
        totalSalesNet={revenue.totalSalesNet}
        totalSalesTarget={targets.totalSalesTarget}
      />

      {/* Cột 2: VÒNG XANH (3 cols) */}
      <div
        onClick={() => onOpenDrilldown('GREEN_FUNNEL', 'Lượt Done Vòng Xanh')}
        className="lg:col-span-3 bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500/50 transition-colors rounded-2xl p-4 shadow-xs cursor-pointer flex flex-col justify-between group"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden />
              <span>Vòng Xanh</span>
            </span>
            <div className="flex items-center gap-1">
              {renderPaceDeltaBadge(vxPace, periodState)}
              <CbInfoPopover
                label="Chi tiết chỉ số Vòng Xanh"
                title="Động Cơ Vòng Xanh (Khách Lẻ)"
                content={
                  <>
                    <div>
                      <strong>• Ý nghĩa:</strong> Lượt Done khách lẻ có cờ Vòng Xanh cần tư vấn gói.
                    </div>
                    <div>
                      <strong>• Thời gian đã chạy:</strong> N{vxPace.daysElapsed}/{effectiveDays} (
                      {vxPace.elapsedPercent}
                      %) → nhịp chuẩn <strong>{vxPace.expectedByNow} Done</strong>.
                    </div>
                    <div>
                      <strong>• Kế hoạch tháng:</strong> {targets.greenFunnelBookTarget || 780} Book →{' '}
                      {greenFunnel.greenVisitsTarget} Done · Vạch chốt{' '}
                      <strong>{greenFunnel.benchmarkRatePercent}%</strong>.
                    </div>
                  </>
                }
              />
              <ChevronRight
                className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-500 transition-colors"
                aria-hidden
              />
            </div>
          </div>

          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-emerald-600 dark:text-emerald-400">
                {greenFunnel.greenVisitsCount}
              </span>
              <span className="text-slate-400 dark:text-slate-500 text-sm font-semibold">
                / {greenFunnel.greenVisitsTarget}
              </span>
            </div>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{vxPace.actualPercent}%</span>
          </div>

          <DualSignalPaceBar
            actual={greenFunnel.greenVisitsCount}
            target={greenFunnel.greenVisitsTarget}
            pace={vxPace}
            fillClass="text-emerald-500"
            label="Tiến độ Vòng Xanh so với thời gian"
            periodState={periodState}
          />
        </div>

        {/* Bottom symbol chips */}
        <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs tabular-nums">
          <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <ComboIcon size={13} /> Chốt
            </span>
            <strong className="font-mono text-emerald-600 dark:text-emerald-400">
              {greenFunnel.greenComboOrdersCount}đ
            </strong>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">🎯 Vạch {greenFunnel.benchmarkRatePercent}%</span>
            <strong
              className={`font-mono ${
                isClosingHit ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {greenFunnel.closingRatePercent}%
            </strong>
          </div>
        </div>
      </div>

      {/* Cột 3: KHÁCH ĐANG DÙNG GÓI (4 cols) */}
      <div
        onClick={() => onOpenDrilldown('PACKAGE_USAGE', 'Lượt Done Khách Dùng Gói (Trừ Số Dư)')}
        className="lg:col-span-4 bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 hover:border-purple-400 dark:hover:border-purple-500/50 transition-colors rounded-2xl p-4 shadow-xs cursor-pointer flex flex-col justify-between group"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" aria-hidden />
              <span>Khách Đang Dùng Gói</span>
            </span>
            <div className="flex items-center gap-1">
              {renderPaceDeltaBadge(retPace, periodState)}
              <CbInfoPopover
                label="Chi tiết chỉ số Khách Đang Dùng Gói"
                title="Động Cơ Giữ Chân & Mua Tiếp"
                content={
                  <>
                    <div>
                      <strong>• Ý nghĩa:</strong> Tổng lượt Done có giao dịch trừ lượt gói (
                      {retention.packageUsageNonGreenVisitsCount} ngoài VX + {inGreenPackageVisits} trong VX).
                    </div>
                    <div>
                      <strong>• Thời gian đã chạy:</strong> N{retPace.daysElapsed}/{effectiveDays} (
                      {retPace.elapsedPercent}%) → nhịp chuẩn <strong>{retPace.expectedByNow} Done</strong>.
                    </div>
                    <div>
                      <strong>• Renew / Upgrade:</strong> {retention.repurchaseOrdersCount} đơn ·{' '}
                      <span className="font-mono">{formatVnd(retention.repurchaseComboSalesNet)}</span> / mục tiêu{' '}
                      <span className="font-mono">{formatMillions(repeatTarget)}</span>.
                    </div>
                  </>
                }
              />
              <ChevronRight
                className="w-3.5 h-3.5 text-slate-400 group-hover:text-purple-500 transition-colors"
                aria-hidden
              />
            </div>
          </div>

          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-purple-600 dark:text-purple-400">
                {retention.balanceDeductionVisitsCount}
              </span>
              <span className="text-slate-400 dark:text-slate-500 text-sm font-semibold">
                / {retention.targetVisits.toLocaleString('vi-VN')}
              </span>
            </div>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{retPace.actualPercent}%</span>
          </div>

          <DualSignalPaceBar
            actual={retention.balanceDeductionVisitsCount}
            target={retention.targetVisits}
            pace={retPace}
            fillClass="text-purple-500"
            label="Tiến độ Khách Đang Dùng Gói so với thời gian"
            periodState={periodState}
          />
        </div>

        {/* Bottom symbol chips */}
        <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs tabular-nums">
          <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <RefreshCw className="w-3 h-3" aria-hidden /> Renew
            </span>
            <strong className="font-mono text-purple-600 dark:text-purple-400">
              {retention.repurchaseOrdersCount}đ
            </strong>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <ComboIcon size={13} />
            </span>
            <strong className="font-mono text-purple-600 dark:text-purple-400">
              {formatMillions(retention.repurchaseComboSalesNet)} / {formatMillions(repeatTarget)}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}
