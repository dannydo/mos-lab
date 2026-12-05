'use client';

import { useState } from 'react';
import { DEFAULT_BK_GAME_WORLD_THEMES } from '@mos-lab/shared';
import { Sparkles } from 'lucide-react';

interface BkReviewSceneryBarProps {
  selectedWorld: string;
  onSelectWorld: (worldKey: string) => void;
}

export function BkReviewSceneryBar({ selectedWorld, onSelectWorld }: BkReviewSceneryBarProps) {
  const [burst, setBurst] = useState<{ key: number; emoji: string } | null>(null);

  const activeMeta =
    DEFAULT_BK_GAME_WORLD_THEMES.find((w) => w.key === selectedWorld) ||
    DEFAULT_BK_GAME_WORLD_THEMES.find((w) => w.key === 'stage-1')!;

  const triggerCheer = (emoji: string) => {
    setBurst({ key: Date.now(), emoji });
    setTimeout(() => setBurst(null), 950);
  };

  return (
    <div className="bk-glam-card px-4 py-3 flex flex-col gap-2.5 wings-no-print">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="bk-hero-badge px-3 py-1 rounded-full text-xs font-black tracking-wide">
            👑 ĐẤU TRƯỜNG BK IDOL
          </span>
          <span className="text-xs font-bold text-slate-700 dark:text-pink-100 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Sân khấu: {activeMeta.label}</span>
          </span>
        </div>

        <div className="relative flex items-center gap-1.5">
          {burst && (
            <span key={burst.key} className="bk-cheer-burst">
              {burst.emoji}
            </span>
          )}
          <button type="button" className="bk-cheer-btn" onClick={() => triggerCheer('🔥')}>
            <span>🔥</span>
            <span>Cháy lên!</span>
          </button>
          <button type="button" className="bk-cheer-btn" onClick={() => triggerCheer('💖')}>
            <span>💖</span>
            <span>Happy Call!</span>
          </button>
          <button type="button" className="bk-cheer-btn" onClick={() => triggerCheer('👑')}>
            <span>👑</span>
            <span>Top 1!</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-2 border-t border-pink-200/70 dark:border-pink-800/40">
        <span className="text-[11px] font-extrabold text-pink-800 dark:text-pink-200 shrink-0 mr-1">
          🌍 Đổi Sân Khấu:
        </span>
        {DEFAULT_BK_GAME_WORLD_THEMES.map((theme) => {
          const isActive = selectedWorld === theme.key;
          return (
            <button
              key={theme.key}
              type="button"
              onClick={() => onSelectWorld(theme.key)}
              className={`bk-world-chip ${isActive ? 'bk-world-chip-active' : ''}`}
            >
              <span>{theme.emoji}</span>
              <span>{theme.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
