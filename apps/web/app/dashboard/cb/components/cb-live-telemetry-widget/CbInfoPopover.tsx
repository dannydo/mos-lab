'use client';

import React from 'react';
import { Popover } from 'antd';
import { Info } from 'lucide-react';

interface CbInfoPopoverProps {
  title: React.ReactNode;
  content: React.ReactNode;
  label?: string;
  placement?: 'top' | 'topLeft' | 'topRight' | 'bottom' | 'bottomLeft' | 'bottomRight';
  className?: string;
}

/**
 * Compact `(i)` trigger that keeps dashboard cards symbol-first and moves
 * verbose formulas/explanations into an on-demand popover.
 */
export function CbInfoPopover({
  title,
  content,
  label = 'Xem chi tiết chỉ số',
  placement = 'topRight',
  className = '',
}: CbInfoPopoverProps) {
  return (
    <span
      className="inline-flex items-center"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <Popover
        trigger={['click', 'hover']}
        placement={placement}
        zIndex={1050}
        title={<span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{title}</span>}
        content={
          <div className="max-w-72 text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-1.5">
            {content}
          </div>
        }
      >
        <button
          type="button"
          aria-label={label}
          className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-slate-400 hover:text-amber-600 dark:text-slate-500 dark:hover:text-amber-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer ${className}`}
        >
          <Info className="w-3.5 h-3.5" aria-hidden />
        </button>
      </Popover>
    </span>
  );
}
