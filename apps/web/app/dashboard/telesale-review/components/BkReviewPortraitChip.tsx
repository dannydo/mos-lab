'use client';

import type { BkReviewRankBadge } from '@mos-lab/shared';
import { Flame } from 'lucide-react';
import BkAvatar from '../../bk/components/BkAvatar';
import { CLEAN_RACER_PORTRAITS } from '../../bk/components/bk-game-idol/bkGameIdolHelpers';
import { RankBadgePill } from './BkReviewCelebrationOverlay';

interface BkReviewPortraitChipProps {
  legacyStaffId: number;
  staffName: string;
  avatarUrl?: string | null;
  doneActual: number;
  kpiDoneTarget: number;
  rankBadge?: BkReviewRankBadge;
  commitmentStreak?: number;
  isSelected: boolean;
  onClick: () => void;
}

export function resolveBkIdolPortrait(legacyStaffId: number, avatarUrl?: string | null): string | null {
  if (CLEAN_RACER_PORTRAITS[legacyStaffId]) {
    return CLEAN_RACER_PORTRAITS[legacyStaffId];
  }
  return avatarUrl || null;
}

export function BkReviewPortraitChip({
  legacyStaffId,
  staffName,
  avatarUrl,
  doneActual,
  kpiDoneTarget,
  rankBadge,
  commitmentStreak = 0,
  isSelected,
  onClick,
}: BkReviewPortraitChipProps) {
  const portraitSrc = resolveBkIdolPortrait(legacyStaffId, avatarUrl);
  const ringClass = rankBadge === 'S+' || isSelected ? 'bk-avatar-ring bk-avatar-ring-top1' : 'bk-avatar-ring';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`bk-portrait-chip ${isSelected ? 'bk-portrait-chip-active' : ''}`}
    >
      <span className={ringClass}>
        <BkAvatar name={staffName} src={portraitSrc} size={34} />
      </span>
      <div className="text-left leading-tight">
        <div className="text-xs font-extrabold whitespace-nowrap">{staffName}</div>
        <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-bold opacity-90 tabular-nums">
          <span>
            {doneActual}/{kpiDoneTarget}
          </span>
          {rankBadge && <RankBadgePill rank={rankBadge} />}
          {commitmentStreak > 0 && (
            <span className="inline-flex items-center gap-0.5 text-amber-400">
              <Flame className="w-3 h-3" />
              {commitmentStreak}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
