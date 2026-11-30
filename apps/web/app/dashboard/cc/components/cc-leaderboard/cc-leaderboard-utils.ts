import { Dayjs } from 'dayjs';
import { CcLeaderboardEntry, calculateWheelBonusCap } from '@mos-lab/shared';
import { computeCcElapsedRatioPercent } from '../cc-period-utils';

export const fmtVnd = (v: number) => Math.round(v).toLocaleString('vi-VN');

export function calculateProjectedCcXoay(
  checkinCount: number,
  currentBonus: number,
  ratio: number,
  monthlyDailyBonus?: number
): number {
  if (ratio <= 0) return currentBonus;
  const safeRatio = Math.max(0.001, Math.min(1.0, ratio));
  if (checkinCount <= 0 && currentBonus <= 0) return 0;

  const nHat = checkinCount > 0 ? Math.round(checkinCount / safeRatio) : 0;
  if (nHat <= 0) return currentBonus;

  let c = 3.65;
  if (checkinCount >= 4 && currentBonus > 0) {
    const rawC = (currentBonus - 45 * checkinCount) / (checkinCount * (checkinCount - 1));
    if (!isNaN(rawC) && rawC >= 1.5 && rawC <= 8.0) {
      c = rawC;
    }
  }

  const rawProjected = Math.max(currentBonus, Math.round(c * nHat * (nHat - 1) + 45 * nHat));

  if (monthlyDailyBonus && monthlyDailyBonus > 0) {
    const projectedDailyBonus = Math.round(monthlyDailyBonus / safeRatio);
    const maxAllowed = Math.round(projectedDailyBonus * 1.5);
    return Math.min(rawProjected, maxAllowed);
  }

  return rawProjected;
}

export function computeElapsedRatioPercent(
  dateRange?: [Dayjs, Dayjs],
  comparisonMode: 'month' | 'week' | 'day' = 'month'
): number {
  return computeCcElapsedRatioPercent(dateRange, comparisonMode);
}

export function computeMaxBarValue(leaderboard: CcLeaderboardEntry[]): number {
  if (!leaderboard?.length) return 1;
  return Math.max(
    ...leaderboard.map((cc) => {
      const d = cc.monthlyDailyBonus || 0;
      const w = cc.monthlyWheelBonus || 0;
      const cap = calculateWheelBonusCap(d, w);
      return Math.max(cap.maxWheelBonusAllowed, cap.rawWheelBonus, cap.monthlyDailyBonus);
    }),
    1
  );
}

export function computeCapSummary(leaderboard: CcLeaderboardEntry[]): {
  hardcapped: number;
  warning: number;
  normal: number;
} {
  let hardcapped = 0;
  let warning = 0;
  let normal = 0;
  leaderboard.forEach((cc) => {
    const s = calculateWheelBonusCap(cc.monthlyDailyBonus || 0, cc.monthlyWheelBonus || 0).capStatus;
    if (s === 'HARDCAPPED') hardcapped++;
    else if (s === 'WARNING') warning++;
    else normal++;
  });
  return { hardcapped, warning, normal };
}
