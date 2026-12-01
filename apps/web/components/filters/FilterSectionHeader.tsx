import React from 'react';

interface FilterSectionHeaderProps {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  extra?: React.ReactNode;
  themeMode?: string;
}

export const FilterSectionHeader: React.FC<FilterSectionHeaderProps> = ({ icon, title, subtitle, extra }) => {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--mos-accent-soft)] text-[var(--mos-accent)]">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="truncate text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">{title}</div>
          {subtitle && <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</div>}
        </div>
      </div>
      {extra && <div className="shrink-0">{extra}</div>}
    </div>
  );
};
export default FilterSectionHeader;
