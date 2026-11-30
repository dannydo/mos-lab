'use client';

import React from 'react';
import { Tooltip } from 'antd';
import { formatCompactVND } from '~/lib/format-utils';

export interface CcForecastSubtextProps {
  projectedValue: number;
  isPastPeriod: boolean;
  periodNoun: string;
  elapsedRatioPercent: number;
  formatter?: (value: number) => string;
  hasComparison?: boolean;
  isMobile?: boolean;
  compact?: boolean;
  showWhenZero?: boolean;
  onDarkSurface?: boolean;
}

/**
 * Canonical forecast subtext line matching the "Doanh Thu Combo" card:
 * shows "Thực tế chốt <kỳ>" when closed, or "🔮 Dự kiến: ~<value>" when active.
 */
export function CcForecastSubtext({
  projectedValue,
  isPastPeriod,
  periodNoun,
  elapsedRatioPercent,
  formatter = formatCompactVND,
  hasComparison = false,
  isMobile = false,
  compact = false,
  showWhenZero = true,
  onDarkSurface = false,
}: CcForecastSubtextProps) {
  if (!showWhenZero && !projectedValue) return null;

  const sizeClass = isMobile ? 'text-[10px] leading-[1.35]' : compact ? 'text-[11px] leading-[1.35]' : 'text-xs';
  const formattedValue = formatter(projectedValue || 0);
  const labelColorClass = onDarkSurface ? 'text-slate-400' : 'text-slate-600 dark:text-slate-400';
  const closedValClass = onDarkSurface ? 'text-slate-300' : 'text-slate-700 dark:text-slate-300';
  const activeValClass = onDarkSurface ? 'text-emerald-400' : 'text-emerald-600 dark:text-emerald-400';
  const borderColorClass = onDarkSurface ? 'border-slate-700/50' : 'border-slate-300/60 dark:border-slate-700/30';

  if (isPastPeriod) {
    return (
      <Tooltip title={`Dữ liệu ${periodNoun} đã chốt (100% thời gian)`}>
        <div
          className={`${sizeClass} font-medium ${labelColorClass} flex items-center justify-between gap-1 cursor-help opacity-75 ${
            hasComparison ? 'mt-1' : `mt-2 border-t ${borderColorClass} pt-1.5`
          }`}
        >
          <span className="truncate">Thực tế chốt {periodNoun}:</span>
          <span className={`tabular-nums font-medium ${closedValClass} whitespace-nowrap`}>
            {formattedValue}
          </span>
        </div>
      </Tooltip>
    );
  }

  return (
    <Tooltip
      title={`Đã trôi qua ${elapsedRatioPercent.toFixed(1)}% thời gian ${periodNoun} (Ca 09:00 - 21:00 + 2h buffer checkout)`}
    >
      <div
        className={`${sizeClass} font-medium ${labelColorClass} flex items-center justify-between gap-1 cursor-help ${
          hasComparison ? 'mt-1' : `mt-2 border-t ${borderColorClass} pt-1.5`
        }`}
      >
        <span className="shrink-0 inline-flex items-center gap-1">
          <span role="img" aria-label={`Dự kiến cuối ${periodNoun}`}>
            🔮
          </span>
          <span>Dự kiến:</span>
        </span>
        <span className={`tabular-nums font-semibold ${activeValClass} whitespace-nowrap`}>
          ~{formattedValue}
        </span>
      </div>
    </Tooltip>
  );
}
