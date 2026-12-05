'use client';

import { useEffect, useState } from 'react';
import type { BkReviewRankBadge } from '@mos-lab/shared';
import { Flame } from 'lucide-react';

export function useAnimatedCount(targetValue: number, durationMs = 700): number {
  const [displayValue, setDisplayValue] = useState(targetValue);

  useEffect(() => {
    if (!Number.isFinite(targetValue) || targetValue <= 0) {
      setDisplayValue(0);
      return;
    }
    let frameId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(targetValue * eased));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };
    setDisplayValue(0);
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [targetValue, durationMs]);

  return displayValue;
}

export function RankBadgePill({ rank }: { rank?: BkReviewRankBadge }) {
  const safeRank: BkReviewRankBadge = rank || 'B';
  const cls =
    safeRank === 'S+' ? 'bk-rank-splus' : safeRank === 'S' ? 'bk-rank-s' : safeRank === 'A' ? 'bk-rank-a' : 'bk-rank-b';

  return <span className={`bk-rank-pill ${cls} tabular-nums`}>RANK {safeRank}</span>;
}

export function StreakPill({ streak }: { streak?: number }) {
  const count = Number(streak || 0);
  return (
    <span className="bk-streak-pill tabular-nums">
      <Flame className="w-3.5 h-3.5 text-orange-500" />
      <span>Chuỗi {count} kỳ cam kết</span>
    </span>
  );
}

export function BkReviewCelebrationOverlay({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="bk-confetti-burst" aria-hidden="true">
      <span className="bk-confetti-piece bk-confetti-p1" />
      <span className="bk-confetti-piece bk-confetti-p2" />
      <span className="bk-confetti-piece bk-confetti-p3" />
      <span className="bk-confetti-piece bk-confetti-p4" />
      <span className="bk-confetti-piece bk-confetti-p5" />
      <span className="bk-confetti-piece bk-confetti-p6" />
      <span className="bk-confetti-piece bk-confetti-p7" />
      <span className="bk-confetti-piece bk-confetti-p8" />
      <span className="bk-confetti-piece bk-confetti-p9" />
      <span className="bk-confetti-piece bk-confetti-p10" />
      <span className="bk-confetti-piece bk-confetti-p11" />
      <span className="bk-confetti-piece bk-confetti-p12" />
    </div>
  );
}
