'use client';

import React from 'react';
import { Button } from 'antd';
import { CheckCircle2, Clock, Copy, Edit3, Flag, Flame } from 'lucide-react';
import type { BkGame, BkGameParticipant, BkGameStageProgress } from '@mos-lab/shared';
import { AppIcon, StatusTag } from '~/components/ui';
import {
  computePkGapLabels,
  formatDateShortVi,
  formatVnd,
  getCadenceBadgeLabel,
  resolveStageArtworkUrl,
} from './bkGameIdolHelpers';
import styles from './bkGameIdol.module.css';

interface BkIdolCoverAndPkHeaderProps {
  game: BkGame;
  leaderboard: BkGameParticipant[];
  unit: string;
  currentStage: BkGameStageProgress | null;
  totalMaxRewardPerPerson: number;
  secondsRemaining: number;
  canManageGames: boolean;
  canSelfOptIn: boolean;
  optInLoading: boolean;
  onOptIn: () => void;
  onOpenCloneModal: () => void;
  onOpenEditModal: () => void;
  onOpenFinalizeModal: () => void;
}

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return 'Đã hết hạn';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `Còn ${days} ngày ${hours} giờ`;
  return `Còn ${hours}h ${mins}m`;
}

/** Cover Hero (Clean Artwork + Dynamic Overlay) + PK Gap Bar & Escape Penalty Bar */
export function BkIdolCoverAndPkHeader({
  game,
  leaderboard,
  unit,
  currentStage,
  totalMaxRewardPerPerson,
  secondsRemaining,
  canManageGames,
  canSelfOptIn,
  optInLoading,
  onOptIn,
  onOpenCloneModal,
  onOpenEditModal,
  onOpenFinalizeModal,
}: BkIdolCoverAndPkHeaderProps) {
  const coverSrc = game.coverUrl || '/images/bk-games/cover-default.webp';
  const focusBgSrc = currentStage ? resolveStageArtworkUrl(currentStage) : '/images/bk-games/stage-1.webp';
  const maxPrize = totalMaxRewardPerPerson > 0 ? totalMaxRewardPerPerson : game.rewardPool;
  const { topGapLabel, top1Percent, escapeGapLabel } = computePkGapLabels(leaderboard, unit, currentStage, game);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      {/* Clean Cover Artwork Card with Dynamic Text Overlay (No Duplication!) */}
      <div className={`${styles.glamCard} lg:col-span-5 p-2.5 flex flex-col justify-between gap-2`}>
        <div className={styles.coverCard}>
          <img src={coverSrc} alt={game.title} className="w-full h-full object-cover" />
          <div className={styles.coverScrim} />
          <div className="absolute inset-y-0 right-3.5 left-3.5 flex flex-col justify-between py-3 text-white">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black shadow">
                {getCadenceBadgeLabel(game.cadenceType)}
              </span>
              <StatusTag
                status={game.status === 'ACTIVE' ? 'success' : game.status === 'COMPLETED' ? 'default' : 'warning'}
                label={game.status === 'ACTIVE' ? 'LIVE' : game.status === 'COMPLETED' ? 'Đã chốt' : 'Nháp'}
              />
            </div>

            <div className="text-right ml-auto max-w-[78%]">
              <h2 className="text-sm sm:text-base font-black text-white leading-tight drop-shadow">{game.title}</h2>
              <div className="text-[11px] font-bold text-pink-200 mt-0.5">
                {formatDateShortVi(game.startDate)} → {formatDateShortVi(game.endDate)}
              </div>
              <div className="text-xl sm:text-2xl font-black text-amber-300 tabular-nums mt-0.5 drop-shadow">
                {formatVnd(maxPrize)}
              </div>
              <div className="text-[11px] font-semibold text-amber-100">
                {game.stages && game.stages.length > 1
                  ? `Tối đa ${game.stages.length} chặng cộng dồn / người`
                  : 'Quỹ giải thưởng'}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
            <AppIcon icon={Clock} size="sm" className="text-pink-500" />
            <span>{formatCountdown(secondsRemaining)}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canSelfOptIn && (
              <Button
                type="primary"
                size="small"
                loading={optInLoading}
                icon={<AppIcon icon={CheckCircle2} size="sm" />}
                onClick={onOptIn}
                data-testid="bk-idol-opt-in-btn"
              >
                ✋ Tui Tham Gia & Cam Kết
              </Button>
            )}
            {canManageGames && (
              <>
                <Button size="small" icon={<AppIcon icon={Copy} size="sm" />} onClick={onOpenCloneModal}>
                  Nhân bản kỳ sau
                </Button>
                <Button size="small" icon={<AppIcon icon={Edit3} size="sm" />} onClick={onOpenEditModal}>
                  Sửa
                </Button>
                {game.status === 'ACTIVE' && (
                  <Button size="small" icon={<AppIcon icon={Flag} size="sm" />} onClick={onOpenFinalizeModal}>
                    Chốt
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right Panel: Live PK Gap + Escape Last Place Box */}
      <div className={`${styles.pkPanel} lg:col-span-7 p-4 flex flex-col justify-between gap-3`}>
        <img src={focusBgSrc} alt="" className={styles.pkBackdropImg} />
        <div className={styles.pkScrim} />

        <div className="relative z-10 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black">
            <span className="text-pink-300 flex items-center gap-1.5">
              <AppIcon icon={Flame} size="sm" className="text-amber-400" />
              <span>
                ⚔️ ĐẠI CHIẾN TOP 1 VS TOP 2{currentStage ? ` · ${currentStage.shortName || currentStage.name}` : ''}
              </span>
            </span>
            <span className="text-amber-300 tabular-nums">{topGapLabel}</span>
          </div>

          <progress
            className={styles.stageProgress}
            value={top1Percent}
            max={100}
            aria-label="Tương quan Top 1 và Top 2"
          />

          {currentStage && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-pink-100 tabular-nums">
              <span>
                🎯 Mốc chặng hiện tại: {currentStage.targetScore} {unit} (+{formatVnd(currentStage.rewardAmount)})
              </span>
              <span>⏳ Hạn chót: {formatDateShortVi(currentStage.deadlineAt)}</span>
            </div>
          )}
        </div>

        <div className={`${styles.pkEscapeAlert} relative z-10 px-3.5 py-2.5`}>
          <div className="text-[11px] font-black text-rose-200 tracking-wide">🆘 CỬA THOÁT HIỂM PHẠT VỀ CUỐI</div>
          <div className="text-xs font-bold text-white mt-0.5 tabular-nums">{escapeGapLabel}</div>
        </div>
      </div>
    </div>
  );
}
