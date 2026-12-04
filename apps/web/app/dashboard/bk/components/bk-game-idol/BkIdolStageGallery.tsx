'use client';

import React from 'react';
import { Calendar, CheckCircle2, Sparkles } from 'lucide-react';
import type { BkGameStageProgress } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';
import BkAvatar from '../BkAvatar';
import { formatDateShortVi, formatVnd, resolveRacerPortrait, resolveStageArtworkUrl } from './bkGameIdolHelpers';
import styles from './bkGameIdol.module.css';

interface BkIdolStageGalleryProps {
  stages: BkGameStageProgress[];
  unit: string;
  currentStaffId: number | null;
  totalParticipants: number;
  onSelectStage: (stage: BkGameStageProgress) => void;
}

/** 8-Stage Clean Artwork Reward Cards Gallery (Zero Duplicated Text Inside Image) */
export function BkIdolStageGallery({
  stages,
  unit,
  currentStaffId,
  totalParticipants,
  onSelectStage,
}: BkIdolStageGalleryProps) {
  const viewerTotalUnlockedReward = stages.reduce((sum, s) => {
    const mine = currentStaffId !== null ? s.achievers.find((a) => a.staffId === currentStaffId) : null;
    if (mine) return sum + mine.rewardEarned;
    if (currentStaffId === null && s.achievers.length > 0) return sum + s.rewardAmount;
    return sum;
  }, 0);

  return (
    <div className={`${styles.glamCard} p-4 sm:p-5 space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-black text-slate-800 dark:text-pink-50 m-0 flex items-center gap-2">
            <AppIcon icon={Sparkles} size="sm" className="text-amber-500" />
            <span>🎁 Bộ Sưu Tập Rương Thưởng {stages.length} Chặng</span>
          </h3>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 m-0 mt-0.5">
            Bấm vào từng thẻ chặng để đổi nền sân khấu tương ứng & xem bảng thành tích tại hạn chót
          </p>
        </div>

        <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200 text-xs font-black tabular-nums">
          {currentStaffId ? 'Của bạn đã mở' : 'Mốc thưởng hiện đạt'}: +{formatVnd(viewerTotalUnlockedReward)}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5" data-testid="bk-idol-stage-gallery">
        {stages.map((stage) => {
          const artUrl = resolveStageArtworkUrl(stage);
          const achieversCount = stage.achievers.length;
          const viewerAchieved =
            currentStaffId !== null ? stage.achievers.some((a) => a.staffId === currentStaffId) : false;
          const statusLabel = viewerAchieved
            ? '✅ ĐÃ HỐT'
            : stage.isCurrentFocus
              ? '🔥 ĐANG ĐUA'
              : stage.isDeadlinePassed
                ? achieversCount > 0
                  ? `🏁 ${achieversCount}/${totalParticipants} ĐẠT`
                  : '⌛ ĐÃ QUA HẠN'
                : '🔒 SẮP TỚI';
          const lastOne = stage.lastPlaceParticipants[0];

          return (
            <button
              key={stage.id}
              type="button"
              onClick={() => onSelectStage(stage)}
              className={`${styles.stageCard} ${stage.isCurrentFocus ? styles.stageCardFocus : ''}`}
              data-testid={`stage-card-${stage.stageOrder}`}
            >
              <div className={styles.stageThumbWrap}>
                <img src={artUrl} alt={stage.name} className="w-full h-full object-cover" />
                <div className={styles.stageThumbScrim} />

                <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1">
                  <span className="px-2 py-0.5 rounded-full bg-slate-950/80 text-white text-[10px] font-black">
                    {statusLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black tabular-nums">
                    {stage.targetScore} {unit}
                  </span>
                </div>

                <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between gap-2 text-white">
                  <div className="text-xs font-black leading-snug drop-shadow truncate">
                    {stage.badgeEmoji || '🏁'} {stage.name}
                  </div>
                  <span className="text-xs font-black text-amber-300 tabular-nums shrink-0 drop-shadow">
                    +{formatVnd(stage.rewardAmount)}
                  </span>
                </div>
              </div>

              <div className="p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  <span className="flex items-center gap-1">
                    <AppIcon icon={Calendar} size="sm" className="text-pink-500" />
                    <span>{formatDateShortVi(stage.deadlineAt)}</span>
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-300">
                    {achieversCount}/{totalParticipants} đã qua
                  </span>
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-pink-100 dark:border-pink-900/40">
                  <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300 truncate">
                    😜 {stage.penaltyDescription || 'Không có phạt'}
                  </span>
                  {stage.penaltyCompleted && (
                    <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-300 shrink-0 flex items-center gap-0.5">
                      <AppIcon icon={CheckCircle2} size="sm" />
                      <span>Đã phạt</span>
                    </span>
                  )}
                </div>

                {lastOne && (
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span className="shrink-0">Đang cuối:</span>
                    <BkAvatar
                      src={resolveRacerPortrait({
                        id: 0,
                        gameId: stage.gameId,
                        staffId: lastOne.staffId,
                        staffName: lastOne.staffName,
                        avatar: lastOne.avatar,
                        betAmount: 0,
                        score: lastOne.scoreAtDeadline,
                        rewardAmount: 0,
                        status: 'ACTIVE',
                      })}
                      name={lastOne.staffName}
                      size={18}
                    />
                    <span className="truncate font-bold">{lastOne.staffName}</span>
                    <span className="ml-auto tabular-nums text-slate-500 dark:text-slate-400">
                      ({lastOne.scoreAtDeadline})
                    </span>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
