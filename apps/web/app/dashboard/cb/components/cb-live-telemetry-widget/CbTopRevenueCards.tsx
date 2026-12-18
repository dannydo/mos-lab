'use client';

import React from 'react';
import { ChevronRight, Gauge, ShoppingBag, Sliders, TrendingUp } from 'lucide-react';
import type { CbRevenueTelemetry, CbTargetConfig } from '@mos-lab/shared';
import { ComboIcon } from '~/components/ui';
import PeriodComparison from '~/components/ui/PeriodComparison';
import { CcForecastSubtext } from '~/app/dashboard/cc/components/CcForecastSubtext';
import type { CbDrilldownCategory } from './cb-live-telemetry-types';
import { formatMillions, formatVnd } from './cb-live-telemetry-utils';
import { CbInfoPopover } from './CbInfoPopover';

interface CbTopRevenueCardsProps {
  revenue: CbRevenueTelemetry;
  targets: CbTargetConfig;
  isConfigured: boolean;
  periodState?: 'future' | 'in_progress' | 'closed';
  onOpenDrilldown: (category: CbDrilldownCategory, title: string) => void;
  onOpenTargetConfig?: () => void;
}

const CARD_BASE_CLASS =
  'bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xs flex flex-col justify-between transition-colors';

export function CbTopRevenueCards({
  revenue,
  targets,
  isConfigured,
  periodState = 'in_progress',
  onOpenDrilldown,
  onOpenTargetConfig,
}: CbTopRevenueCardsProps) {
  const showPeriodMetrics = periodState !== 'future';
  const isPastPeriod = periodState === 'closed';
  const elapsedRatioPercent = revenue.elapsedRatioPercent ?? (isPastPeriod ? 100 : 50);
  const projectedCombo = revenue.projectedComboSalesNet ?? revenue.comboSalesNet;
  const projectedProduct = revenue.projectedProductSalesNet ?? revenue.productSalesNet;
  const projectedTotal = revenue.projectedTotalSalesNet ?? revenue.totalSalesNet;
  const debtCollectedNet = revenue.debtCollectedNet || 0;
  const hasDebtCollected = debtCollectedNet > 0;
  const hasComparison = Boolean(revenue.comparison);
  const hasCcComboDiff =
    revenue.ccGroupComboSalesNet !== undefined &&
    Math.abs(Math.round(revenue.comboSalesNet) - Math.round(revenue.ccGroupComboSalesNet)) >= 1000;
  const nonCcComboNet =
    revenue.nonCcComboSalesNet !== undefined
      ? Math.round(revenue.nonCcComboSalesNet)
      : revenue.ccGroupComboSalesNet !== undefined
        ? Math.max(0, Math.round(revenue.comboSalesNet) - Math.round(revenue.ccGroupComboSalesNet))
        : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {/* DOANH SỐ GÓI */}
      <div
        onClick={() => onOpenDrilldown('COMBO', 'Danh sách Đơn Bán Gói (Chưa VAT)')}
        className={`${CARD_BASE_CLASS} hover:border-blue-400 dark:hover:border-blue-500/60 cursor-pointer group`}
      >
        <div>
          <div className="flex items-center justify-between gap-1.5 text-xs mb-2">
            <span className="inline-flex items-center gap-1.5 font-bold tracking-wide text-slate-700 dark:text-slate-200">
              <ComboIcon size={15} />
              <span>DOANH SỐ GÓI</span>
              <span className="rounded px-1.5 py-0.2 text-[10px] font-semibold tracking-normal bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                Toàn salon
              </span>
            </span>
            <div className="flex items-center gap-1">
              <CbInfoPopover
                label="Chi tiết Doanh số Gói"
                title="Doanh Số Gói (Chưa VAT)"
                content={
                  <>
                    <div>
                      <strong>• Phạm vi:</strong> Toàn chi nhánh (CC + CVL/Training) • Chưa VAT 8%
                    </div>
                    <div>
                      <strong>• Thực thu Net:</strong>{' '}
                      <span className="font-mono tabular-nums">{formatVnd(revenue.comboSalesNet)}</span>
                    </div>
                    {hasCcComboDiff && revenue.ccGroupComboSalesNet !== undefined && (
                      <>
                        <div>
                          <strong>• Nhóm CC (Daily Bonus):</strong>{' '}
                          <span className="font-mono tabular-nums">{formatVnd(revenue.ccGroupComboSalesNet)}</span>
                        </div>
                        <div>
                          <strong>• Ngoài CC / Training (CC-006):</strong>{' '}
                          <span className="font-mono tabular-nums">{formatVnd(nonCcComboNet)}</span>
                        </div>
                      </>
                    )}
                    <div>
                      <strong>• Số lượng:</strong> {revenue.comboOrderCount} đơn ({revenue.comboItemCount} gói)
                    </div>
                    <div>
                      <strong>• AOV gói:</strong>{' '}
                      <span className="font-mono tabular-nums">{formatVnd(revenue.comboAov)}</span>
                    </div>
                    <div>
                      <strong>• Mục tiêu:</strong>{' '}
                      {isConfigured
                        ? `${formatVnd(targets.comboSalesTarget)} (${revenue.comboAttainmentPercent}%)`
                        : 'Chưa cấu hình'}
                    </div>
                  </>
                }
              />
              <ChevronRight
                className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-500 transition-colors"
                aria-hidden
              />
            </div>
          </div>

          <div className="flex items-baseline gap-1.5 mb-1 font-mono tabular-nums">
            <span className="text-2xl sm:text-3xl font-black text-blue-600 dark:text-blue-400 tracking-tight">
              {formatMillions(revenue.comboSalesNet)}
            </span>
            <span className="text-slate-400 dark:text-slate-500 text-xs sm:text-sm font-semibold">
              / {isConfigured ? formatMillions(targets.comboSalesTarget) : '---'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-[11px] tabular-nums">
            <span className="px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300 font-semibold">
              {revenue.comboOrderCount} đơn
            </span>
            {isConfigured ? (
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                {revenue.comboAttainmentPercent}% MT
              </span>
            ) : (
              <span className="text-slate-400 dark:text-slate-500 italic">Chưa đặt MT</span>
            )}
          </div>
          {hasCcComboDiff && revenue.ccGroupComboSalesNet !== undefined && (
            <div
              data-testid="cb-combo-cc-reconciliation"
              className="mt-2 rounded-lg border border-blue-200/80 bg-blue-50/75 px-2 py-1 text-[11px] text-blue-700 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-blue-300 tabular-nums"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-medium truncate">Daily Bonus (Nhóm CC):</span>
                <span className="font-bold whitespace-nowrap">{formatMillions(revenue.ccGroupComboSalesNet)}</span>
              </div>
              {nonCcComboNet >= 1000 && (
                <div className="text-[10px] text-slate-600 dark:text-slate-400 truncate">
                  +{formatMillions(nonCcComboNet)} Ngoài CC / CVL Training
                </div>
              )}
            </div>
          )}
        </div>

        {showPeriodMetrics && (
          <div>
            <PeriodComparison
              comparison={revenue.comparison}
              currentValue={revenue.comboSalesNet}
              previousValue={revenue.comparison?.comboSalesNet || 0}
              formatter={(v) => formatMillions(v)}
            />
            <CcForecastSubtext
              projectedValue={projectedCombo}
              formatter={(v) => formatMillions(v)}
              hasComparison={hasComparison}
              isPastPeriod={isPastPeriod}
              periodNoun="tháng"
              elapsedRatioPercent={elapsedRatioPercent}
            />
          </div>
        )}
      </div>

      {/* SẢN PHẨM */}
      <div
        onClick={() => onOpenDrilldown('PRODUCT', 'Danh sách Đơn Bán Sản Phẩm (Chưa VAT)')}
        className={`${CARD_BASE_CLASS} hover:border-purple-400 dark:hover:border-purple-500/60 cursor-pointer group`}
      >
        <div>
          <div className="flex items-center justify-between gap-1.5 text-xs mb-2">
            <span className="inline-flex items-center gap-1.5 font-bold tracking-wide text-slate-700 dark:text-slate-200">
              <ShoppingBag className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" aria-hidden />
              <span>SẢN PHẨM</span>
            </span>
            <div className="flex items-center gap-1">
              <CbInfoPopover
                label="Chi tiết Sản Phẩm"
                title="Doanh Số Sản Phẩm (Chưa VAT)"
                content={
                  <>
                    <div>
                      <strong>• Phạm vi:</strong> Toàn chi nhánh (CC + CVL/Training) • Chưa VAT 8%
                    </div>
                    <div>
                      <strong>• Thực thu Net:</strong>{' '}
                      <span className="font-mono tabular-nums">{formatVnd(revenue.productSalesNet)}</span>
                    </div>
                    <div>
                      <strong>• Số lượng:</strong> {revenue.productOrderCount} đơn ({revenue.productItemCount} SP)
                    </div>
                    <div>
                      <strong>• Mục tiêu:</strong>{' '}
                      {isConfigured
                        ? `${formatVnd(targets.productSalesTarget)} (${revenue.productAttainmentPercent}%)`
                        : 'Chưa cấu hình'}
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

          <div className="flex items-baseline gap-1.5 mb-1 font-mono tabular-nums">
            <span className="text-2xl sm:text-3xl font-black text-purple-600 dark:text-purple-400 tracking-tight">
              {formatMillions(revenue.productSalesNet)}
            </span>
            <span className="text-slate-400 dark:text-slate-500 text-xs sm:text-sm font-semibold">
              / {isConfigured ? formatMillions(targets.productSalesTarget) : '---'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-[11px] tabular-nums">
            <span className="px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300 font-semibold">
              {revenue.productOrderCount} đơn
            </span>
            {isConfigured ? (
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                {revenue.productAttainmentPercent}% MT
              </span>
            ) : (
              <span className="text-slate-400 dark:text-slate-500 italic">Chưa đặt MT</span>
            )}
          </div>
        </div>

        {showPeriodMetrics && (
          <div>
            <PeriodComparison
              comparison={revenue.comparison}
              currentValue={revenue.productSalesNet}
              previousValue={revenue.comparison?.productSalesNet || 0}
              formatter={(v) => formatMillions(v)}
            />
            <CcForecastSubtext
              projectedValue={projectedProduct}
              formatter={(v) => formatMillions(v)}
              hasComparison={hasComparison}
              isPastPeriod={isPastPeriod}
              periodNoun="tháng"
              elapsedRatioPercent={elapsedRatioPercent}
            />
          </div>
        )}
      </div>

      {/* TỔNG DOANH SỐ */}
      <div
        onClick={
          hasDebtCollected
            ? () => onOpenDrilldown('DEBT_COLLECTION', 'Danh sách Thu Nợ Hóa Đơn Cũ (Chưa VAT)')
            : undefined
        }
        className={`${CARD_BASE_CLASS} border-amber-300/80 dark:border-amber-500/40 relative overflow-hidden ${
          hasDebtCollected ? 'cursor-pointer hover:border-amber-500 dark:hover:border-amber-400/70 group' : ''
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-1.5 text-xs mb-2">
            <span className="inline-flex items-center gap-1.5 font-bold tracking-wide text-amber-700 dark:text-amber-300">
              <TrendingUp className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
              <span>TỔNG DOANH SỐ</span>
            </span>
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                {hasDebtCollected ? 'Gói + SP + Thu nợ' : 'Gói + SP'}
              </span>
              <CbInfoPopover
                label="Chi tiết Tổng Doanh Số"
                title="Tổng Doanh Số Net (MOS-002)"
                content={
                  <>
                    <div>
                      <strong>• Tổng Net:</strong>{' '}
                      <span className="font-mono tabular-nums">{formatVnd(revenue.totalSalesNet)}</span>
                    </div>
                    <div>
                      <strong>• Gói:</strong> {formatVnd(revenue.comboSalesNet)} • <strong>SP:</strong>{' '}
                      {formatVnd(revenue.productSalesNet)}
                    </div>
                    {hasDebtCollected && (
                      <div>
                        <strong>• Thu nợ cũ:</strong> +{formatVnd(debtCollectedNet)} (
                        {revenue.debtCollectedOrderCount || 0} phiếu) — bấm thẻ để xem danh sách
                      </div>
                    )}
                    <div>
                      <strong>• Mục tiêu:</strong>{' '}
                      {isConfigured
                        ? `${formatVnd(targets.totalSalesTarget)} (${revenue.totalAttainmentPercent}%)`
                        : 'Chưa cấu hình'}
                    </div>
                  </>
                }
              />
            </div>
          </div>

          <div className="flex items-baseline gap-1.5 mb-1 font-mono tabular-nums">
            <span className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-300 tracking-tight">
              {formatMillions(revenue.totalSalesNet)}
            </span>
            <span className="text-slate-400 dark:text-slate-500 text-xs sm:text-sm font-semibold">
              / {isConfigured ? formatMillions(targets.totalSalesTarget) : '---'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums flex-wrap">
            {hasDebtCollected ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                + Thu nợ cũ: {formatVnd(debtCollectedNet)} ({revenue.debtCollectedOrderCount || 0} phiếu)
              </span>
            ) : (
              <span className="text-slate-500 dark:text-slate-400 font-medium">{formatVnd(revenue.totalSalesNet)}</span>
            )}
            {isConfigured && (
              <span className="text-amber-700 dark:text-amber-300 font-semibold">
                {revenue.totalAttainmentPercent}%
              </span>
            )}
          </div>
        </div>

        {showPeriodMetrics && (
          <div>
            <PeriodComparison
              comparison={revenue.comparison}
              currentValue={revenue.totalSalesNet}
              previousValue={revenue.comparison?.totalSalesNet || 0}
              formatter={(v) => formatMillions(v)}
            />
            <CcForecastSubtext
              projectedValue={projectedTotal}
              formatter={(v) => formatMillions(v)}
              hasComparison={hasComparison}
              isPastPeriod={isPastPeriod}
              periodNoun="tháng"
              elapsedRatioPercent={elapsedRatioPercent}
            />
          </div>
        )}
      </div>

      {/* NHỊP KẾ HOẠCH */}
      <div className={CARD_BASE_CLASS}>
        <div>
          <div className="flex items-center justify-between gap-1.5 text-xs mb-2">
            <span className="inline-flex items-center gap-1.5 font-bold tracking-wide text-slate-700 dark:text-slate-200">
              <Gauge className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
              <span>NHỊP KẾ HOẠCH</span>
            </span>
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {targets.daysInMonth}N
              </span>
              <CbInfoPopover
                label="Chi tiết Nhịp Kế Hoạch"
                title="Nhịp Kế Hoạch Ngày"
                content={
                  isConfigured ? (
                    <>
                      <div>
                        <strong>• Công thức:</strong> {formatMillions(targets.totalSalesTarget)} ÷ {targets.daysInMonth}{' '}
                        ngày = <span className="font-mono">{formatVnd(targets.dailyPlanPace)}/ngày</span>
                      </div>
                      <div>Dùng làm chuẩn so sánh ± Nhịp trên bảng theo ngày.</div>
                    </>
                  ) : (
                    <div>Chưa cấu hình mục tiêu tháng này. Nhấn &ldquo;Đặt mục tiêu&rdquo; để thiết lập nhịp ngày.</div>
                  )
                }
              />
            </div>
          </div>

          <div className="flex items-baseline gap-1.5 mb-1 font-mono tabular-nums">
            <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
              {isConfigured ? formatMillions(targets.dailyPlanPace) : '---'}
            </span>
            <span className="text-slate-400 dark:text-slate-500 text-xs sm:text-sm font-semibold">/ ngày</span>
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1">
            {isConfigured ? (
              <span>
                {formatMillions(targets.totalSalesTarget)} ÷ {targets.daysInMonth} ngày
              </span>
            ) : onOpenTargetConfig ? (
              <button
                type="button"
                onClick={onOpenTargetConfig}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 mt-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-300 dark:border-amber-500/30 font-semibold cursor-pointer transition-colors"
              >
                <Sliders className="w-3 h-3" aria-hidden />
                <span>Đặt mục tiêu</span>
              </button>
            ) : (
              <span className="italic text-slate-400 dark:text-slate-500">Chưa cấu hình nhịp</span>
            )}
          </div>
        </div>

        {isConfigured && showPeriodMetrics && (
          <div className="mt-2 pt-1.5 border-t border-slate-200/80 dark:border-slate-700/50 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>Lũy kế chuẩn ({Math.round(elapsedRatioPercent)}%):</span>
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
              {formatMillions(Math.round((targets.totalSalesTarget * elapsedRatioPercent) / 100))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
