'use client';

import React from 'react';
import { Check } from 'lucide-react';
import { AppIcon } from '~/components/ui';

export interface QuickChipOption {
  key: string;
  label: string;
  title?: string;
}

interface FilterQuickChipsProps {
  options: readonly QuickChipOption[];
  isSelected: (key: string) => boolean;
  onToggle: (key: string) => void;
  size?: 'xs' | 'sm';
  ariaLabel?: string;
}

/**
 * Accessible 1-tap preset chips using icon + border + fill parity in Light & Dark modes
 * so active states never rely on color alone (WCAG 1.4.1).
 */
export const FilterQuickChips: React.FC<FilterQuickChipsProps> = ({
  options,
  isSelected,
  onToggle,
  size = 'sm',
  ariaLabel,
}) => {
  if (options.length === 0) return null;

  const sizeClasses = size === 'xs' ? 'min-h-[26px] px-2.5 py-1 text-[11px]' : 'min-h-[28px] px-3 py-1 text-xs';

  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const selected = isSelected(opt.key);
        return (
          <button
            key={opt.key}
            type="button"
            title={opt.title}
            aria-pressed={selected}
            onClick={() => onToggle(opt.key)}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-full border font-medium leading-none transition-all duration-150 tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mos-accent)] ${sizeClasses} ${
              selected
                ? 'border-[var(--mos-accent)] bg-[var(--mos-accent)] text-[var(--mos-accent-contrast)] shadow-xs'
                : 'border-slate-300 bg-white text-slate-700 hover:border-[var(--mos-accent)] hover:text-slate-950 dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-[var(--mos-accent)] dark:hover:text-white'
            }`}
          >
            {selected && <AppIcon icon={Check} size={11} />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
