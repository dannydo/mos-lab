'use client';

import React from 'react';
import { Tooltip } from 'antd';
import { Sparkles } from 'lucide-react';

export interface AskMaiHeaderButtonProps {
  isOpen: boolean;
  themeMode: 'light' | 'dark';
  onClick: () => void;
  className?: string;
}

export const AskMaiHeaderButton: React.FC<AskMaiHeaderButtonProps> = ({
  isOpen,
  themeMode,
  onClick,
  className = '',
}) => {
  const isDark = themeMode === 'dark';

  return (
    <Tooltip title="Ask MAI — Personal AI at Work (⌘.)">
      <button
        type="button"
        data-testid="ask-mai-header-btn"
        aria-label="Ask MAI"
        aria-pressed={isOpen}
        onClick={onClick}
        className={`inline-flex items-center justify-center gap-1.5 h-11 px-3 rounded-full text-xs font-semibold leading-none transition-all cursor-pointer select-none border ${className} ${
          isDark
            ? isOpen
              ? 'bg-[#1f190d] text-[#f6d983] border-[#e6c77a] shadow-[0_0_0_2px_rgba(230,199,122,0.22)]'
              : 'bg-[#121215] text-[#e6c77a] border-[#d4a84b]/65 hover:border-[#e6c77a] hover:bg-[#1a160c]'
            : isOpen
              ? 'bg-amber-50 text-amber-900 border-amber-500 shadow-[0_0_0_2px_rgba(245,158,11,0.18)]'
              : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-amber-50/70 hover:border-amber-400'
        }`}
      >
        <Sparkles size={14} className={isDark ? 'text-[#f6d983]' : 'text-amber-600'} aria-hidden />
        <span className="whitespace-nowrap">Ask MAI</span>
      </button>
    </Tooltip>
  );
};
