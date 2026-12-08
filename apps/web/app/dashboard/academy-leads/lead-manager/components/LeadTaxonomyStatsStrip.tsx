'use client';

import React from 'react';
import { Button } from 'antd';
import { BarChart3, ChevronDown, ChevronUp } from 'lucide-react';
import type { AcademyLeadTaxonomyStat } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';

export interface LeadTaxonomyStatsStripProps {
  sourceBreakdown?: AcademyLeadTaxonomyStat[];
  categoryBreakdown?: AcademyLeadTaxonomyStat[];
  selectedSourceId: number | 'ALL';
  selectedCategoryId: number | 'ALL';
  onSelectSource: (sourceId: number | 'ALL') => void;
  onSelectCategory: (categoryId: number | 'ALL') => void;
}

export function LeadTaxonomyStatsStrip({
  sourceBreakdown = [],
  categoryBreakdown = [],
  selectedSourceId,
  selectedCategoryId,
  onSelectSource,
  onSelectCategory,
}: LeadTaxonomyStatsStripProps) {
  const [open, setOpen] = React.useState(false);

  const maxSource = Math.max(1, ...sourceBreakdown.map((item) => item.total));
  const maxCategory = Math.max(1, ...categoryBreakdown.map((item) => item.total));
  const hasFilter = selectedSourceId !== 'ALL' || selectedCategoryId !== 'ALL';

  return (
    <div className="mb-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 overflow-hidden">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setOpen((prev) => !prev);
        }}
        className="flex items-center justify-between gap-2 px-3.5 py-2.5 cursor-pointer select-none hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex items-center gap-2 flex-wrap">
          <AppIcon icon={BarChart3} className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Thống kê Nguồn &amp; Thể loại (bấm vào dòng để lọc nhanh)
          </span>
          {hasFilter && (
            <Button
              size="small"
              type="link"
              className="px-1 h-auto text-xs"
              onClick={(e) => {
                e.stopPropagation();
                onSelectSource('ALL');
                onSelectCategory('ALL');
              }}
            >
              Xóa lọc biểu đồ
            </Button>
          )}
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
          {open ? 'Thu gọn' : 'Mở thống kê'}
          <AppIcon icon={open ? ChevronUp : ChevronDown} className="w-3.5 h-3.5" />
        </span>
      </div>

      {open && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 px-3.5 py-3 border-t border-slate-200/80 dark:border-slate-800">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
              Theo Nguồn Lead
            </div>
            {sourceBreakdown.length === 0 ? (
              <div className="text-xs text-slate-400 italic">Chưa có dữ liệu nguồn.</div>
            ) : (
              <div className="flex flex-col gap-1">
                {sourceBreakdown.map((item) => {
                  const active = item.id !== null && selectedSourceId === item.id;
                  return (
                    <button
                      key={`${item.id ?? 'txt'}-${item.name}`}
                      type="button"
                      disabled={item.id === null}
                      onClick={() => item.id !== null && onSelectSource(active ? 'ALL' : item.id)}
                      className={`grid grid-cols-[150px_1fr_92px] items-center gap-2.5 px-2 py-1 rounded-lg text-left text-xs transition-colors ${
                        active
                          ? 'bg-purple-50 dark:bg-purple-950/60 ring-1 ring-purple-300 dark:ring-purple-700'
                          : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                      } ${item.id === null ? 'opacity-65 cursor-default' : 'cursor-pointer'}`}
                    >
                      <span className="font-medium truncate text-slate-700 dark:text-slate-200">{item.name}</span>
                      <span className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                        <progress
                          max={maxSource}
                          value={item.total}
                          className="w-full h-1.5 block appearance-none [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-purple-600 dark:[&::-webkit-progress-value]:bg-purple-400 [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-purple-600"
                        />
                      </span>
                      <span className="text-right tabular-nums text-slate-600 dark:text-slate-300">
                        <strong>{item.total}</strong> · {item.conversionRate}%
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
              Theo Thể loại Học viên
            </div>
            {categoryBreakdown.length === 0 ? (
              <div className="text-xs text-slate-400 italic">Chưa có dữ liệu thể loại.</div>
            ) : (
              <div className="flex flex-col gap-1">
                {categoryBreakdown.map((item) => {
                  const active = item.id !== null && selectedCategoryId === item.id;
                  return (
                    <button
                      key={`${item.id ?? 'none'}-${item.name}`}
                      type="button"
                      disabled={item.id === null}
                      onClick={() => item.id !== null && onSelectCategory(active ? 'ALL' : item.id)}
                      className={`grid grid-cols-[150px_1fr_92px] items-center gap-2.5 px-2 py-1 rounded-lg text-left text-xs transition-colors ${
                        active
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 ring-1 ring-emerald-300 dark:ring-emerald-700'
                          : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                      } ${item.id === null ? 'opacity-65 cursor-default' : 'cursor-pointer'}`}
                    >
                      <span className="font-medium truncate text-slate-700 dark:text-slate-200">{item.name}</span>
                      <span className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                        <progress
                          max={maxCategory}
                          value={item.total}
                          className="w-full h-1.5 block appearance-none [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-emerald-600 dark:[&::-webkit-progress-value]:bg-emerald-400 [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-emerald-600"
                        />
                      </span>
                      <span className="text-right tabular-nums text-slate-600 dark:text-slate-300">
                        <strong>{item.total}</strong> · {item.conversionRate}%
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
