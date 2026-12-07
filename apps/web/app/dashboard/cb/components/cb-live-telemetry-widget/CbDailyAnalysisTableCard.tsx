'use client';

import React from 'react';
import { Calendar } from 'lucide-react';
import type { CbDailyRecord } from '@mos-lab/shared';
import type { CbDailyTotals, CbDailyViewMode } from './cb-live-telemetry-types';
import { formatMillions } from './cb-live-telemetry-utils';
import { CbInfoPopover } from './CbInfoPopover';

interface CbDailyAnalysisTableCardProps {
  records: CbDailyRecord[];
  totalDaysCount: number;
  dailyTotals: CbDailyTotals;
  dailyViewMode: CbDailyViewMode;
  onChangeDailyViewMode: (mode: CbDailyViewMode) => void;
  isConfigured: boolean;
  totalAttainmentPercent?: number;
}

const VIEW_MODES: Array<{ mode: CbDailyViewMode; label: string }> = [
  { mode: 'RECENT_7', label: '7N' },
  { mode: 'TO_TODAY', label: 'Đến nay' },
  { mode: 'ALL_MONTH', label: 'Cả tháng' },
];

export function CbDailyAnalysisTableCard({
  records,
  totalDaysCount,
  dailyTotals,
  dailyViewMode,
  onChangeDailyViewMode,
  isConfigured,
  totalAttainmentPercent,
}: CbDailyAnalysisTableCardProps) {
  return (
    <div className="lg:col-span-8 bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
            Phân Tích Theo Ngày
          </span>
          <CbInfoPopover
            label="Giải thích bảng theo ngày"
            title="Chi Tiết Theo Ngày (Net · Đơn vị M)"
            content={
              <>
                <div>• Doanh số Net chưa VAT, đơn vị triệu đồng (M).</div>
                <div>
                  • Dòng Tổng Cộng khớp 100% với 4 thẻ KPI phía trên khi xem Đến nay / Cả tháng ({totalDaysCount}N).
                </div>
              </>
            }
          />
        </div>

        <div
          role="group"
          aria-label="Phạm vi ngày hiển thị"
          className="flex items-center gap-0.5 bg-slate-100 dark:bg-white/[0.05] p-0.5 rounded-lg border border-slate-200 dark:border-white/[0.08]"
        >
          {VIEW_MODES.map((item) => {
            const active = dailyViewMode === item.mode;
            return (
              <button
                key={item.mode}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeDailyViewMode(item.mode)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-blue-600 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {item.mode === 'ALL_MONTH' ? `${item.label} (${totalDaysCount})` : item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable semantic table with sticky thead and sticky date column */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Bảng phân tích doanh số theo ngày"
        className="overflow-auto max-h-[420px] rounded-xl border border-slate-200/80 dark:border-slate-800/80"
      >
        <table className="w-full text-left text-xs border-separate border-spacing-0">
          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900">
            <tr className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
              <th className="sticky left-0 z-20 bg-slate-50 dark:bg-slate-900 py-2 px-2.5 border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                Ngày
              </th>
              <th className="py-2 px-2 text-right border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                Gói
              </th>
              <th className="py-2 px-2 text-right border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                SP
              </th>
              <th className="py-2 px-2 text-right border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                Tổng
              </th>
              <th className="py-2 px-2 text-right border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                VX
              </th>
              <th className="py-2 px-2 text-right border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                Dùng gói
              </th>
              <th className="py-2 px-2.5 text-right border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                ± Nhịp
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono tabular-nums">
            {records.map((r) => {
              const isPositive = r.varianceToPace >= 0;
              return (
                <tr key={r.date} className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors group">
                  <th
                    scope="row"
                    className="sticky left-0 bg-white dark:bg-slate-950 group-hover:bg-slate-50 dark:group-hover:bg-slate-900 py-2 px-2.5 text-slate-700 dark:text-slate-300 font-semibold text-left whitespace-nowrap border-b border-slate-100 dark:border-slate-800/60"
                  >
                    {r.displayDate}
                  </th>
                  <td className="py-2 px-2 text-right text-blue-600 dark:text-blue-400 whitespace-nowrap border-b border-slate-100 dark:border-slate-800/60">
                    {formatMillions(r.comboSalesNet)}
                  </td>
                  <td className="py-2 px-2 text-right text-purple-600 dark:text-purple-400 whitespace-nowrap border-b border-slate-100 dark:border-slate-800/60">
                    {formatMillions(r.productSalesNet)}
                  </td>
                  <td className="py-2 px-2 text-right text-amber-600 dark:text-amber-300 font-bold whitespace-nowrap border-b border-slate-100 dark:border-slate-800/60">
                    <div>{formatMillions(r.totalSalesNet)}</div>
                    {(r.debtCollectedNet || 0) > 0 && (
                      <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                        +{formatMillions(r.debtCollectedNet)} nợ
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-2 text-right text-emerald-600 dark:text-emerald-400 whitespace-nowrap border-b border-slate-100 dark:border-slate-800/60">
                    {r.greenVisitsCount}
                  </td>
                  <td className="py-2 px-2 text-right text-purple-600 dark:text-purple-400 whitespace-nowrap border-b border-slate-100 dark:border-slate-800/60">
                    {r.packageUsageVisitsCount}
                  </td>
                  <td className="py-2 px-2.5 text-right whitespace-nowrap border-b border-slate-100 dark:border-slate-800/60">
                    {isConfigured ? (
                      <span
                        className={`inline-flex items-center gap-0.5 font-bold ${
                          isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {formatMillions(r.varianceToPace)}
                      </span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-600">---</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 z-10 bg-slate-100 dark:bg-slate-900 font-mono tabular-nums font-bold">
            <tr>
              <td className="sticky left-0 z-20 bg-slate-100 dark:bg-slate-900 py-2.5 px-2.5 text-amber-700 dark:text-amber-300 border-t border-slate-200 dark:border-slate-700 whitespace-nowrap">
                ∑ ({records.length}N)
              </td>
              <td className="py-2.5 px-2 text-right text-blue-600 dark:text-blue-400 border-t border-slate-200 dark:border-slate-700 whitespace-nowrap">
                {formatMillions(dailyTotals.combo)}
              </td>
              <td className="py-2.5 px-2 text-right text-purple-600 dark:text-purple-400 border-t border-slate-200 dark:border-slate-700 whitespace-nowrap">
                {formatMillions(dailyTotals.product)}
              </td>
              <td className="py-2.5 px-2 text-right text-amber-700 dark:text-amber-300 border-t border-slate-200 dark:border-slate-700 whitespace-nowrap">
                <div>{formatMillions(dailyTotals.total)}</div>
                {dailyTotals.debt > 0 && (
                  <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                    +{formatMillions(dailyTotals.debt)} nợ
                  </div>
                )}
              </td>
              <td className="py-2.5 px-2 text-right text-emerald-600 dark:text-emerald-400 border-t border-slate-200 dark:border-slate-700 whitespace-nowrap">
                {dailyTotals.greenVisits}
              </td>
              <td className="py-2.5 px-2 text-right text-purple-600 dark:text-purple-400 border-t border-slate-200 dark:border-slate-700 whitespace-nowrap">
                {dailyTotals.packageUsageVisits}
              </td>
              <td className="py-2.5 px-2.5 text-right text-slate-600 dark:text-slate-300 border-t border-slate-200 dark:border-slate-700 whitespace-nowrap">
                {isConfigured ? `${Math.round(totalAttainmentPercent || 0)}%` : '---'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
