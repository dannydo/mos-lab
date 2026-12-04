'use client';

import React from 'react';
import { ClipboardCheck, Gift, Mic2 } from 'lucide-react';
import type { BkGame, BkGameStageProgress } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';
import { formatVnd } from './bkGameIdolHelpers';
import styles from './bkGameIdol.module.css';

interface BkIdolThreePillarsStripProps {
  game: BkGame;
  currentStage: BkGameStageProgress | null;
  totalMaxRewardPerPerson: number;
}

/** Displays the 3 Mandatory Pillars present on EVERY Booking Game */
export function BkIdolThreePillarsStrip({ game, currentStage, totalMaxRewardPerPerson }: BkIdolThreePillarsStripProps) {
  const entryRules = game.entryRulesConfig;
  const maxReward = totalMaxRewardPerPerson > 0 ? totalMaxRewardPerPerson : game.rewardPool;

  const entrySummary =
    entryRules?.summary ||
    game.description ||
    `Đội BK Telesales · Phí vào sới: ${game.entryFee > 0 ? formatVnd(game.entryFee) : 'Miễn phí 0đ'}`;

  const rewardSummary =
    game.rewardDescription ||
    (game.stages && game.stages.length > 0
      ? `Vượt ${game.stages.length} chặng nhận thưởng cộng dồn — tối đa ${formatVnd(maxReward)}/chiến binh.`
      : `Quỹ thưởng ${formatVnd(maxReward)}.`);

  const penaltySummary = currentStage?.penaltyDescription
    ? `Chặng hiện tại: "${currentStage.penaltyDescription}". ${game.penaltyDescription || ''}`.trim()
    : game.penaltyDescription || 'Về cuối ở mỗi chặng sẽ thực hiện thử thách vui của đội.';

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3" data-testid="bk-idol-three-pillars">
      {/* 1. Điều Kiện Tham Gia */}
      <div className={`${styles.glamCard} p-3.5 space-y-1.5`}>
        <div className="flex items-center gap-1.5 text-xs font-black text-purple-700 dark:text-purple-300">
          <AppIcon icon={ClipboardCheck} size="sm" />
          <span>1. ĐIỀU KIỆN THAM GIA</span>
        </div>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 m-0 leading-relaxed">{entrySummary}</p>
        {entryRules?.checklist && entryRules.checklist.length > 0 && (
          <ul className="text-[11px] font-medium text-slate-600 dark:text-slate-300 pl-4 m-0 space-y-0.5 list-disc">
            {entryRules.checklist.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-bold">
          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-200">
            {game.entryFee > 0 ? `Phí góp quỹ: ${formatVnd(game.entryFee)}` : 'Miễn phí 0đ'}
          </span>
          {entryRules?.minCalls ? (
            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
              ≥ {entryRules.minCalls} cuộc gọi
            </span>
          ) : null}
          {entryRules?.minDoneRate ? (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              Done rate ≥ {entryRules.minDoneRate}%
            </span>
          ) : null}
        </div>
      </div>

      {/* 2. Phần Thưởng */}
      <div className={`${styles.glamCard} p-3.5 space-y-1.5`}>
        <div className="flex items-center gap-1.5 text-xs font-black text-amber-700 dark:text-amber-300">
          <AppIcon icon={Gift} size="sm" />
          <span>2. PHẦN THƯỞNG CHẶNG</span>
        </div>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 m-0 leading-relaxed">{rewardSummary}</p>
        <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-bold">
          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 tabular-nums">
            Tối đa: {formatVnd(maxReward)}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-pink-100 text-pink-800 dark:bg-pink-950/60 dark:text-pink-200">
            {game.progressionMode === 'SEQUENTIAL_LOCK' ? 'Mở nối tiếp' : 'Mở khoá độc lập'}
          </span>
        </div>
      </div>

      {/* 3. Hình Phạt */}
      <div className={`${styles.glamCard} p-3.5 space-y-1.5`}>
        <div className="flex items-center gap-1.5 text-xs font-black text-rose-700 dark:text-rose-300">
          <AppIcon icon={Mic2} size="sm" />
          <span>3. HÌNH PHẠT VỀ CUỐI</span>
        </div>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 m-0 leading-relaxed">{penaltySummary}</p>
        <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-bold">
          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
            {entryRules?.exemptPenaltyIfTargetReached ? 'Đạt mốc sẽ được miễn phạt' : 'Thấp nhất chặng chịu phạt'}
          </span>
        </div>
      </div>
    </div>
  );
}
