'use client';

import React from 'react';
import { computeCcComparisonTrend } from './CcPeriodComparison';

export interface CcWalletStripMetric {
  key: string;
  label: string;
  value: React.ReactNode;
  subtext?: React.ReactNode;
  forecastSubtext?: React.ReactNode;
  comparison?: {
    currentValue: number;
    previousValue: number;
    formatter: (value: number) => string;
  };
  valueClassName?: string;
}

interface CcMobileWalletStripProps {
  items: readonly [CcWalletStripMetric, CcWalletStripMetric, CcWalletStripMetric];
  ariaLabel: string;
  testId?: string;
}

export const CcMobileWalletStrip: React.FC<CcMobileWalletStripProps> = ({ items, ariaLabel, testId }) => {
  return (
    <section
      data-testid={testId}
      aria-label={ariaLabel}
      className="rounded-2xl px-3 py-2.5 bg-white/95 border border-slate-200/80 shadow-xs dark:bg-white/[0.045] dark:border-white/[0.08]"
    >
      <div className="grid grid-cols-3 divide-x divide-slate-200/80 dark:divide-white/[0.08]">
        {items.map((item, idx) => {
          const padClass = idx === 0 ? 'pr-2' : idx === 1 ? 'px-2.5' : 'pl-2.5';
          const cmp = item.comparison
            ? computeCcComparisonTrend(item.comparison.currentValue, item.comparison.previousValue)
            : null;
          const trendColor =
            cmp?.trend === 'positive'
              ? 'text-emerald-600 dark:text-emerald-400'
              : cmp?.trend === 'negative'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-500 dark:text-slate-400';

          return (
            <div key={item.key} className={`${padClass} min-w-0`}>
              <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate">{item.label}</div>
              <div
                className={`mt-0.5 text-[16px] font-bold leading-tight tabular-nums truncate ${
                  item.valueClassName || 'text-slate-900 dark:text-slate-50'
                }`}
              >
                {item.value}
              </div>
              {item.subtext ? (
                <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                  {item.subtext}
                </div>
              ) : null}
              {item.forecastSubtext ? (
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium tabular-nums truncate">
                  {item.forecastSubtext}
                </div>
              ) : null}
              {item.comparison && cmp ? (
                <div className="text-[9.5px] leading-tight tabular-nums truncate mt-0.5">
                  <span className={`font-semibold ${trendColor}`}>{cmp.percentage}</span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    · KT {item.comparison.formatter(item.comparison.previousValue)}
                  </span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
};
