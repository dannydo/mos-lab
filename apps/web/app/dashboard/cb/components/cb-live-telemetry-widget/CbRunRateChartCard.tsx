'use client';

import React from 'react';
import { TrendingUp } from 'lucide-react';
import type { CbCumulativeChartData } from './cb-live-telemetry-types';
import { formatMillions } from './cb-live-telemetry-utils';
import { CbInfoPopover } from './CbInfoPopover';

interface CbRunRateChartCardProps {
  chartPoints: CbCumulativeChartData;
  isConfigured: boolean;
  totalSalesNet: number;
  totalSalesTarget: number;
}

export function CbRunRateChartCard({
  chartPoints,
  isConfigured,
  totalSalesNet,
  totalSalesTarget,
}: CbRunRateChartCardProps) {
  const latestPoint = chartPoints.points.length > 0 ? chartPoints.points[chartPoints.points.length - 1] : null;
  const maxValM = Math.max(1, chartPoints.maxVal / 1_000_000);
  const guideValues = chartPoints.guideValues?.length ? chartPoints.guideValues : [0, 140, 280, 420, 560];

  return (
    <div className="lg:col-span-5 bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden />
            Nhịp Doanh Số Lũy Kế
          </span>

          <div className="flex items-center gap-2.5 text-[11px]">
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
              <span className="w-2.5 h-0.5 bg-amber-500 inline-block rounded-full" /> Thực tế
            </span>
            {isConfigured && (
              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
                <span className="w-2.5 h-0.5 border-b border-dashed border-slate-400 inline-block" /> Kế hoạch
              </span>
            )}
            <CbInfoPopover
              label="Giải thích biểu đồ lũy kế"
              title="Đường Lũy Kế Doanh Số (M)"
              content={
                <>
                  <div>• Đường cam: doanh số Net lũy kế (Gói + Sản phẩm + Thu nợ) tính tới ngày hiện tại.</div>
                  <div>• Đường nét đứt: tốc độ tuyến tính mục tiêu tháng.</div>
                </>
              }
            />
          </div>
        </div>

        {/* SVG Cumulative Run-Rate Chart */}
        <div className="relative w-full h-40 bg-slate-50 dark:bg-slate-950/60 rounded-xl p-2 border border-slate-200/80 dark:border-slate-800/80">
          <svg className="w-full h-full" viewBox="0 0 420 150" role="img" aria-label="Biểu đồ doanh số lũy kế">
            {/* Horizontal dynamic guide lines */}
            {guideValues.map((v) => {
              const y = 132 - (v / maxValM) * 114;
              return (
                <g key={v}>
                  <line
                    x1="28"
                    y1={y}
                    x2="392"
                    y2={y}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                    strokeDasharray="2 2"
                    strokeWidth="0.8"
                  />
                  <text
                    x="4"
                    y={y + 3}
                    fill="currentColor"
                    className="text-slate-400 dark:text-slate-500"
                    fontSize="8"
                    fontFamily="monospace"
                  >
                    {v}
                  </text>
                </g>
              );
            })}

            {/* Today vertical marker */}
            {chartPoints.todayX !== null && chartPoints.todayX !== undefined && (
              <g>
                <line
                  x1={chartPoints.todayX}
                  y1="14"
                  x2={chartPoints.todayX}
                  y2="132"
                  stroke="currentColor"
                  className="text-amber-500/40"
                  strokeDasharray="2 2"
                  strokeWidth="1"
                />
              </g>
            )}

            {/* Plan target line */}
            {isConfigured && chartPoints.planPath && (
              <path
                d={chartPoints.planPath}
                fill="none"
                stroke="currentColor"
                className="text-slate-400 dark:text-slate-600"
                strokeDasharray="3 3"
                strokeWidth="1.5"
              />
            )}

            {/* Actual cumulative line */}
            {chartPoints.actualPath && (
              <path
                d={chartPoints.actualPath}
                fill="none"
                stroke="currentColor"
                className="text-amber-500"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Latest actual point dot */}
            {latestPoint && (
              <circle
                cx={latestPoint.x}
                cy={latestPoint.y}
                r="4"
                fill="currentColor"
                stroke="currentColor"
                className="text-amber-500 stroke-white dark:stroke-amber-100"
                strokeWidth="2"
              />
            )}
          </svg>
        </div>
      </div>

      <div className="mt-3 pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
        <span>
          Thực tế: <strong className="text-amber-600 dark:text-amber-400">{formatMillions(totalSalesNet)}</strong>
        </span>
        <span>
          Mục tiêu:{' '}
          <strong className="text-slate-700 dark:text-slate-300">
            {isConfigured ? formatMillions(totalSalesTarget) : '---'}
          </strong>
        </span>
      </div>
    </div>
  );
}
