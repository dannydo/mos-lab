import dayjs, { type Dayjs } from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';
import { calculateFractionToday } from '@mos-lab/shared';

dayjs.extend(isoWeek);

export type CcComparisonMode = 'month' | 'week' | 'day';

export function getCcPeriodNoun(comparisonMode: CcComparisonMode = 'month'): string {
  if (comparisonMode === 'week') return 'tuần';
  if (comparisonMode === 'day') return 'ngày';
  return 'tháng';
}

export function computeCcElapsedRatioPercent(
  dateRange?: [Dayjs, Dayjs],
  comparisonMode: CcComparisonMode = 'month'
): number {
  const now = dayjs();
  const fractionToday = calculateFractionToday(now.hour());

  const defaultUnit = comparisonMode === 'week' ? 'isoWeek' : comparisonMode === 'day' ? 'day' : 'month';
  const start = dateRange?.[0] ? dayjs(dateRange[0]) : dayjs().startOf(defaultUnit);
  const end = dateRange?.[1] ? dayjs(dateRange[1]) : dayjs().endOf(defaultUnit);

  if (now.isBefore(start, 'day')) return 0.1;
  if (now.isAfter(end, 'day')) return 100;

  const totalDays = Math.max(1, end.diff(start, 'day') + 1);
  const daysPassed = Math.max(0, now.diff(start, 'day'));
  const elapsedDays = daysPassed + fractionToday;
  const ratio = Math.min(1.0, Math.max(0.001, elapsedDays / totalDays));
  return Math.round(ratio * 1000) / 10;
}

export interface CcComparisonTrend {
  difference: number;
  trend: 'positive' | 'negative' | 'neutral';
  percentage: string;
}

export function computeCcComparisonTrend(currentValue: number, previousValue: number): CcComparisonTrend {
  const difference = Math.round(currentValue - previousValue);
  const trend = difference > 0 ? 'positive' : difference < 0 ? 'negative' : 'neutral';
  const percentage =
    previousValue === 0
      ? currentValue === 0
        ? '0%'
        : 'Mới'
      : `${difference > 0 ? '+' : ''}${((difference / previousValue) * 100).toFixed(1)}%`;
  return { difference, trend, percentage };
}

export function getCcComparisonModeLabel(mode: CcComparisonMode): string {
  if (mode === 'month') return 'tháng trước';
  if (mode === 'week') return 'tuần trước';
  return 'ngày trước';
}
