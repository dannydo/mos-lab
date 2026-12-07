'use client';

import React from 'react';
import { ArrowDownRight, ArrowUpRight, Sliders, Sparkles, Users } from 'lucide-react';
import type { CbForecastTelemetry, CbLiveTelemetryResponse } from '@mos-lab/shared';
import { formatMillions } from './cb-live-telemetry-utils';
import { CbInfoPopover } from './CbInfoPopover';

interface CbMonthlyForecastCardProps {
  forecast: CbForecastTelemetry;
  totalSalesTarget: number;
  isConfigured: boolean;
  uniquePaxCount?: number;
  totalDoneVisits?: number;
  uniquePaxPerVisit?: number;
  pacingStatus?: CbLiveTelemetryResponse['meta']['pacingStatus'];
  dailyPlanPace?: number;
  packageUsageDoneTarget?: number;
  onOpenTargetConfig?: () => void;
}

export function CbMonthlyForecastCard({
  forecast,
  totalSalesTarget,
  isConfigured,
  uniquePaxCount = 0,
  totalDoneVisits = 0,
  uniquePaxPerVisit = 0,
  pacingStatus = 'CHƯA CẤU HÌNH',
  dailyPlanPace = 0,
  packageUsageDoneTarget = 1000,
  onOpenTargetConfig,
}: CbMonthlyForecastCardProps) {
  const isPositiveVariance = forecast.forecastVariance >= 0;

  const dotColorClass =
    pacingStatus === 'ĐÚNG TIẾN ĐỘ'
      ? 'bg-emerald-500 animate-pulse'
      : pacingStatus === 'SÁT MỤC TIÊU'
        ? 'bg-amber-500'
        : pacingStatus === 'HỤT MỤC TIÊU'
          ? 'bg-rose-500 animate-pulse'
          : 'bg-slate-400';

  const statusTextColorClass =
    pacingStatus === 'ĐÚNG TIẾN ĐỘ'
      ? 'text-emerald-600 dark:text-emerald-400'
      : pacingStatus === 'SÁT MỤC TIÊU'
        ? 'text-amber-600 dark:text-amber-400'
        : pacingStatus === 'HỤT MỤC TIÊU'
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-slate-500 dark:text-slate-400';

  return (
    <div className="lg:col-span-4 flex flex-col gap-3.5">
      {/* Card 1: Dự Báo Chốt Tháng */}
      <div className="bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-400" aria-hidden />
              Dự Báo Chốt Tháng
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">7N gần nhất</span>
              <CbInfoPopover
                label="Công thức dự báo chốt tháng"
                title="Dự Báo Theo Nhịp 7 Ngày"
                content={
                  <>
                    <div>{forecast.summaryFormula}</div>
                    <div>
                      • TB 7 ngày: <span className="font-mono">{formatMillions(forecast.last7DaysAvg)}/ngày</span> • Còn{' '}
                      {forecast.remainingDays} ngày.
                    </div>
                  </>
                }
              />
            </div>
          </div>

          <div className="flex items-baseline gap-2 mb-2 font-mono tabular-nums">
            <span className="text-3xl sm:text-4xl font-black text-emerald-600 dark:text-emerald-400">
              {isConfigured ? formatMillions(forecast.forecastTotal) : '---'}
            </span>
            <span className="text-slate-400 dark:text-slate-500 text-sm font-semibold">
              / {isConfigured ? formatMillions(totalSalesTarget) : '---'}
            </span>
          </div>

          {isConfigured ? (
            <>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                  {forecast.forecastPercent}%
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">dự báo đạt</span>
              </div>

              <div
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 tabular-nums ${
                  isPositiveVariance
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                    : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30'
                }`}
              >
                {isPositiveVariance ? (
                  <ArrowUpRight className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden />
                ) : (
                  <ArrowDownRight className="w-4 h-4 text-rose-500 shrink-0" aria-hidden />
                )}
                <span>
                  {isPositiveVariance ? '+' : ''}
                  {formatMillions(forecast.forecastVariance)} so với mục tiêu
                </span>
              </div>
            </>
          ) : (
            <div className="mt-2 p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
              <span>Chưa cấu hình mục tiêu tháng</span>
              {onOpenTargetConfig && (
                <button
                  type="button"
                  onClick={onOpenTargetConfig}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30 font-semibold cursor-pointer shrink-0"
                >
                  <Sliders className="w-3 h-3" aria-hidden />
                  Đặt mục tiêu
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
          <span>Trạng thái dự báo:</span>
          <span
            className={`font-bold ${
              forecast.status === 'ON_TRACK'
                ? 'text-emerald-600 dark:text-emerald-400'
                : forecast.status === 'BORDERLINE'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {forecast.status === 'ON_TRACK'
              ? 'Đúng nhịp'
              : forecast.status === 'BORDERLINE'
                ? 'Sát mục tiêu'
                : 'Nguy cơ hụt'}
          </span>
        </div>
      </div>

      {/* Card 2: Unique Pax + Cảnh Báo Nhịp (merged compact card) */}
      <div className="bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden />
              <span>Khách Hàng Duy Nhất (Unique Pax)</span>
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-0.5">
              {uniquePaxCount.toLocaleString('vi-VN')}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">khách</span>
            </div>
          </div>

          <div className="text-right text-xs font-mono tabular-nums">
            <div className="text-slate-600 dark:text-slate-300 font-semibold">{totalDoneVisits} lượt Done</div>
            <div className="text-amber-600 dark:text-amber-300 font-semibold">{uniquePaxPerVisit} lượt / khách</div>
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Cảnh Báo Nhịp:
            </span>
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotColorClass}`} />
            <span className={`text-xs font-black tracking-wide truncate ${statusTextColorClass}`}>{pacingStatus}</span>
          </div>

          <CbInfoPopover
            label="Chi tiết ngưỡng cảnh báo nhịp"
            title="Chuẩn Nhịp & Mốc Dùng Gói"
            content={
              <>
                <div>• Nhịp ngày: {isConfigured ? `${formatMillions(dailyPlanPace)}/ngày` : 'Chưa đặt mục tiêu'}</div>
                <div>• Mốc dùng gói: {packageUsageDoneTarget || 1000} lượt Done</div>
                <div>• Tần suất: {uniquePaxPerVisit} lượt Done / khách duy nhất trong tháng</div>
              </>
            }
          />
        </div>
      </div>
    </div>
  );
}
