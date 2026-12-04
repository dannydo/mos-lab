'use client';

import React, { useState } from 'react';
import { Button } from 'antd';
import { Award, CheckCircle2, Flame, ShieldAlert } from 'lucide-react';
import type { BkGame, BkGameParticipant, BkGameParticipantStageSummary } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';
import BkAvatar from '../BkAvatar';
import { formatDateShortVi, formatVnd, resolveRacerPortrait } from './bkGameIdolHelpers';
import styles from './bkGameIdol.module.css';

interface BkIdolShowcaseGridProps {
  game: BkGame;
  leaderboard: BkGameParticipant[];
  unit: string;
  stageSummaryMap: Map<number, BkGameParticipantStageSummary>;
  totalStagesCount: number;
  currentStaffId: number | null;
  canManageGames: boolean;
  onCheer: (staffId: number, emoji: 'heart' | 'fuel' | 'clap') => Promise<void> | void;
  onToggleFeePaid?: (participantId: number, nextFeePaid: boolean) => Promise<void> | void;
}

interface BurstEffect {
  id: number;
  emoji: string;
}

function getRankBadgeText(rank: number, isLastPlaceRisk: boolean): string {
  if (rank === 1) return '👑 TOP 1 IDOL';
  if (rank === 2) return '🥈 Á QUÂN';
  if (rank === 3) return '🥉 TOP 3';
  if (isLastPlaceRisk) return '🆘 ĐANG VỀ CUỐI';
  return `🏁 HẠNG #${rank}`;
}

const CHEER_EMOJIS: Array<{ key: 'heart' | 'fuel' | 'clap'; symbol: string; label: string }> = [
  { key: 'heart', symbol: '❤️', label: 'Tim' },
  { key: 'fuel', symbol: '⛽', label: 'Xăng' },
  { key: 'clap', symbol: '👏', label: 'Vỗ tay' },
];

/** Top Idol Showcase Character Cards Grid */
export function BkIdolShowcaseGrid({
  game,
  leaderboard,
  unit,
  stageSummaryMap,
  totalStagesCount,
  currentStaffId,
  canManageGames,
  onCheer,
  onToggleFeePaid,
}: BkIdolShowcaseGridProps) {
  const [burstsByStaff, setBurstsByStaff] = useState<Record<number, BurstEffect[]>>({});
  const [optimisticCheers, setOptimisticCheers] = useState<Record<number, number>>({});

  const triggerCheer = (staffId: number, emojiKey: 'heart' | 'fuel' | 'clap', symbol: string) => {
    const burstId = Date.now() + Math.floor(Math.random() * 1000);
    setBurstsByStaff((prev) => ({
      ...prev,
      [staffId]: [...(prev[staffId] || []).slice(-3), { id: burstId, emoji: symbol }],
    }));
    setOptimisticCheers((prev) => ({ ...prev, [staffId]: (prev[staffId] || 0) + 1 }));
    window.setTimeout(() => {
      setBurstsByStaff((prev) => ({
        ...prev,
        [staffId]: (prev[staffId] || []).filter((b) => b.id !== burstId),
      }));
    }, 950);
    void onCheer(staffId, emojiKey);
  };

  return (
    <div className="space-y-3">
      <div className={`${styles.glamCard} px-4 py-2.5 flex flex-wrap items-center justify-between gap-2`}>
        <h3 className="text-sm sm:text-base font-black text-slate-800 dark:text-pink-50 m-0 flex items-center gap-2">
          <AppIcon icon={Award} size="sm" className="text-pink-500" />
          <span>🌟 Thẻ Bài Tay Đua (Bấm thả tim & bơm xăng cổ vũ nhau!)</span>
        </h3>
        <span className="text-xs font-extrabold text-pink-700 dark:text-pink-300 tabular-nums">
          {leaderboard.length} chiến binh trên đường đua
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" data-testid="bk-idol-cards-grid">
        {leaderboard.map((p, idx) => {
          const rank = p.rank || idx + 1;
          const summary = stageSummaryMap.get(p.staffId);
          const isLast =
            Boolean(summary?.isPenaltyRiskNow) || (leaderboard.length > 1 && idx === leaderboard.length - 1);
          const isMe = currentStaffId !== null && p.staffId === currentStaffId;
          const portraitSrc = resolveRacerPortrait(p);

          const nextTarget = summary?.nextStageTarget ?? game.targetScore ?? 100;
          const progressValue = nextTarget > 0 ? Math.min(100, Math.round((p.score / nextTarget) * 100)) : 100;
          const earnedCash = summary?.totalEarnedReward ?? p.rewardAmount ?? 0;
          const displayCheers = (p.cheersCount || 0) + (optimisticCheers[p.staffId] || 0);
          const bursts = burstsByStaff[p.staffId] || [];

          return (
            <article
              key={p.id}
              className={styles.idolCard}
              data-rank={rank}
              data-last={isLast ? 'true' : 'false'}
              data-testid={`idol-card-${p.staffId}`}
            >
              {/* Top Rank & Self Badge */}
              <div className="flex items-center justify-between gap-1.5 mb-2.5">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-pink-100 text-pink-800 dark:bg-pink-950/70 dark:text-pink-200">
                  {getRankBadgeText(rank, isLast)}
                </span>
                {isMe && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                    ✨ Bạn
                  </span>
                )}
              </div>

              {/* Clean Tight Face Portrait + Name */}
              <div className="flex flex-col items-center text-center gap-2">
                <div className={`${styles.avatarRing} ${rank === 1 ? styles.avatarRingTop1 : ''}`}>
                  <BkAvatar src={portraitSrc} name={p.staffName} size={78} />
                </div>

                <div>
                  <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-tight">
                    {p.staffName}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1 mt-1">
                    {summary && !summary.isEligible && summary.ineligibleReason ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-200 flex items-center gap-1">
                        <AppIcon icon={ShieldAlert} size="sm" />
                        <span>{summary.ineligibleReason}</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 flex items-center gap-1">
                        <AppIcon icon={CheckCircle2} size="sm" />
                        <span>{p.optedIn === false ? 'Chưa chốt kèo' : 'Đã vào đường đua'}</span>
                      </span>
                    )}

                    {game.entryFee > 0 && canManageGames && onToggleFeePaid && (
                      <Button
                        size="small"
                        type="text"
                        onClick={() => onToggleFeePaid(p.id, !p.feePaid)}
                        className="text-[10px] font-bold !px-1.5 !h-5"
                      >
                        {p.feePaid ? '💵 Đã đóng phí' : '⏳ Chưa đóng phí'}
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {/* Big Score & Cumulative Cash Earned */}
              <div className="grid grid-cols-2 gap-2 mt-3 p-2.5 rounded-2xl bg-pink-50/90 dark:bg-slate-900/60 border border-pink-200/70 dark:border-pink-900/40">
                <div className="text-center">
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">TÍCH LŨY</div>
                  <div className="text-lg font-black text-pink-600 dark:text-pink-300 tabular-nums">
                    {p.score} <span className="text-[11px] font-bold">{unit}</span>
                  </div>
                </div>
                <div className="text-center border-l border-pink-200/70 dark:border-pink-900/40">
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">ĐÃ HỐT THƯỞNG</div>
                  <div className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-300 tabular-nums">
                    +{formatVnd(earnedCash)}
                  </div>
                </div>
              </div>

              {/* Progress to Next Stage */}
              <div className="mt-2.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  {summary?.nextStageOrder ? (
                    <>
                      <span>
                        Tới C{summary.nextStageOrder} (+{formatVnd(summary.nextStageReward || 0)})
                      </span>
                      <span>
                        {summary.gapToNextStage === 0 ? (
                          <span className="text-emerald-600 dark:text-emerald-300 font-black">Đã đủ mốc!</span>
                        ) : (
                          `Còn ${summary.gapToNextStage} ${unit}`
                        )}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>Đã hoàn thành hết chặng</span>
                      <span className="text-emerald-600 dark:text-emerald-300 font-black">MAX!</span>
                    </>
                  )}
                </div>
                <progress
                  className={styles.stageProgress}
                  value={progressValue}
                  max={100}
                  aria-label={`Tiến độ chặng tiếp theo của ${p.staffName}`}
                />
                {totalStagesCount > 0 && summary && (
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      Đã mở: {summary.stagesUnlocked}/{totalStagesCount} chặng
                    </span>
                    {summary.nextStageDeadlineAt && <span>Hạn: {formatDateShortVi(summary.nextStageDeadlineAt)}</span>}
                  </div>
                )}
              </div>

              {/* Interactive Cheer Bar */}
              <div className="mt-3 pt-2.5 border-t border-pink-100 dark:border-pink-900/40 flex items-center justify-between gap-1.5 relative">
                {bursts.map((b) => (
                  <span key={b.id} className={styles.cheerBurst} aria-hidden="true">
                    {b.emoji}
                  </span>
                ))}
                <div className="flex items-center gap-1">
                  {CHEER_EMOJIS.map((ch) => (
                    <button
                      key={ch.key}
                      type="button"
                      onClick={() => triggerCheer(p.staffId, ch.key, ch.symbol)}
                      className={styles.cheerBtn}
                      aria-label={`Gửi ${ch.label} cho ${p.staffName}`}
                      data-testid={`cheer-${ch.key}-${p.staffId}`}
                    >
                      <span>{ch.symbol}</span>
                      <span>{ch.label}</span>
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-black text-rose-600 dark:text-rose-300 tabular-nums flex items-center gap-0.5">
                  <AppIcon icon={Flame} size="sm" />
                  <span data-testid={`cheer-count-${p.staffId}`}>{displayCheers}</span>
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
