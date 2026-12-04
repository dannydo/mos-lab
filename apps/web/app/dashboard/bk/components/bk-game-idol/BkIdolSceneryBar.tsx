'use client';

import React from 'react';
import { Button } from 'antd';
import { Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { DEFAULT_BK_GAME_WORLD_THEMES, type BkGameStageProgress } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';
import styles from './bkGameIdol.module.css';

interface BkIdolSceneryBarProps {
  selectedWorld: string;
  onSelectWorld: (worldKey: string) => void;
  activeWorldLabel: string;
  stages: BkGameStageProgress[];
  tvMode: boolean;
  onToggleTvMode: () => void;
}

/** 1-Click Dynamic 8-World Background Switcher + TV Mode Toggle Bar */
export function BkIdolSceneryBar({
  selectedWorld,
  onSelectWorld,
  activeWorldLabel,
  stages,
  tvMode,
  onToggleTvMode,
}: BkIdolSceneryBarProps) {
  const stageByThemeKey = new Map(stages.map((s) => [s.themeKey, s]));

  return (
    <div className={`${styles.glamCard} px-3.5 py-2.5 flex flex-col gap-2`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`${styles.heroBrandBadge} px-2.5 py-1 rounded-full text-xs font-black tracking-wide`}>
            👑 ĐẤU TRƯỜNG IDOL
          </span>
          <span className="text-xs font-bold text-slate-700 dark:text-pink-100 flex items-center gap-1">
            <AppIcon icon={Sparkles} size="sm" className="text-amber-500" />
            <span>Nền đường đua: {activeWorldLabel}</span>
          </span>
        </div>

        <Button
          size="small"
          type={tvMode ? 'primary' : 'default'}
          icon={<AppIcon icon={tvMode ? Minimize2 : Maximize2} size="sm" />}
          onClick={onToggleTvMode}
          className="font-bold"
          data-testid="bk-idol-tv-toggle"
        >
          {tvMode ? 'Thoát TV Mode (Esc)' : '📺 TV Mode Fullscreen'}
        </Button>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-1.5 border-t border-pink-200/70 dark:border-pink-800/40">
        <span className="text-[11px] font-extrabold text-pink-800 dark:text-pink-200 shrink-0 mr-1">🌍 Đổi Nền:</span>

        <button
          type="button"
          onClick={() => onSelectWorld('auto')}
          className={`${styles.worldChip} ${selectedWorld === 'auto' ? styles.worldChipActive : ''}`}
          data-testid="world-chip-auto"
        >
          <span>✨ Auto (Chặng hiện tại)</span>
        </button>

        {DEFAULT_BK_GAME_WORLD_THEMES.map((theme) => {
          const matchedStage = stageByThemeKey.get(theme.key);
          const chipLabel = matchedStage?.shortName || theme.shortLabel;
          const isActive = selectedWorld === theme.key;
          return (
            <button
              key={theme.key}
              type="button"
              onClick={() => onSelectWorld(theme.key)}
              className={`${styles.worldChip} ${isActive ? styles.worldChipActive : ''}`}
              data-testid={`world-chip-${theme.key}`}
            >
              <span>{matchedStage?.badgeEmoji || theme.emoji}</span>
              <span>{chipLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
