'use client';

import React from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { AppIcon } from '~/components/ui';

interface FilterCollapsibleSectionProps {
  id: string;
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  activeCount: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onClearSection?: () => void;
  children: React.ReactNode;
}

/**
 * Collapsible filter group card with active criteria badge, per-group clear button,
 * and WCAG-compliant light/dark borders & contrast.
 */
export const FilterCollapsibleSection: React.FC<FilterCollapsibleSectionProps> = ({
  id,
  icon,
  title,
  subtitle,
  activeCount,
  expanded,
  onToggleExpand,
  onClearSection,
  children,
}) => {
  return (
    <section
      id={id}
      className={`scroll-mt-24 rounded-xl border transition-colors duration-150 ${
        activeCount > 0
          ? 'border-[var(--mos-accent-border)] bg-white shadow-sm dark:bg-slate-900/95'
          : 'border-slate-200 bg-white shadow-xs dark:border-slate-700/80 dark:bg-slate-900/90'
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggleExpand}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mos-accent)]"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--mos-accent-soft)] text-[var(--mos-accent)]">
            {icon}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{title}</span>
              {activeCount > 0 && (
                <span className="inline-flex h-5 items-center justify-center rounded-full border border-[var(--mos-accent-border)] bg-[var(--mos-accent-soft)] px-2 text-[11px] font-semibold leading-none text-[var(--mos-accent)] tabular-nums">
                  {activeCount} đang bật
                </span>
              )}
            </div>
            {subtitle && (
              <div className="mt-0.5 truncate text-[11.5px] text-slate-500 dark:text-slate-400">{subtitle}</div>
            )}
          </div>
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-transform duration-150 dark:text-slate-400 ${
              expanded ? 'rotate-180' : ''
            }`}
          >
            <AppIcon icon={ChevronDown} size={16} />
          </span>
        </button>

        {activeCount > 0 && onClearSection && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClearSection();
            }}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-500/40 dark:hover:bg-red-950/40 dark:hover:text-red-400"
            title={`Xóa nhanh bộ lọc ${title}`}
          >
            <AppIcon icon={RotateCcw} size={11} />
            <span>Xóa nhóm</span>
          </button>
        )}
      </div>

      {expanded && (
        <div className="border-t border-slate-200/80 px-4 pt-3.5 pb-4 dark:border-slate-800">{children}</div>
      )}
    </section>
  );
};
