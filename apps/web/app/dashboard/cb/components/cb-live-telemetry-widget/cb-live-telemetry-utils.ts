import dayjs from 'dayjs';
import type { CbDailyRecord } from '@mos-lab/shared';
import type {
  CbCumulativeChartData,
  CbCumulativeChartPoint,
  CbDailyTotals,
  CbDailyViewMode,
  CbStoreScope,
} from './cb-live-telemetry-types';

export interface CbFunnelPaceMetrics {
  actualPercent: number;
  elapsedPercent: number;
  daysElapsed: number;
  expectedByNow: number;
  deltaToPace: number;
  projectedEom: number;
  paceTone: 'ahead' | 'near' | 'behind' | 'neutral';
}

export function buildCbMonthOptions(centerMonth?: string): { value: string; label: string }[] {
  const anchor = dayjs();
  const months = new Set<string>();
  for (let offset = -6; offset <= 2; offset += 1) {
    months.add(anchor.add(offset, 'month').format('YYYY-MM'));
  }
  if (centerMonth && /^\d{4}-\d{2}$/.test(centerMonth)) {
    months.add(centerMonth);
  }
  return Array.from(months)
    .sort()
    .map((value) => ({
      value,
      label: `Tháng ${dayjs(`${value}-01`).format('MM/YYYY')}`,
    }));
}

export const CB_MONTH_OPTIONS: { value: string; label: string }[] = buildCbMonthOptions();

export const CB_STORE_SCOPE_OPTIONS: { value: CbStoreScope; label: string }[] = [
  { value: 'DE_THAM_ESTELLA', label: 'Tất cả (Đề Thám + Estella)' },
  { value: 'DE_THAM', label: 'Đề Thám (ID 6)' },
  { value: 'ESTELLA', label: 'Estella (ID 16)' },
];

export const CB_STORE_SCOPE_PILLS: Array<{ value: CbStoreScope; shortLabel: string; fullLabel: string }> = [
  { value: 'DE_THAM_ESTELLA', shortLabel: 'All', fullLabel: 'Tất cả (Đề Thám + Estella)' },
  { value: 'DE_THAM', shortLabel: 'ĐT', fullLabel: 'Đề Thám (ID 6)' },
  { value: 'ESTELLA', shortLabel: 'EP', fullLabel: 'Estella (ID 16)' },
];

export const CB_CHART_GUIDE_VALUES = [0, 140, 280, 420, 560] as const;

export function formatVnd(val?: number): string {
  if (val === undefined || val === null || isNaN(val)) return '0 đ';
  return new Intl.NumberFormat('vi-VN').format(Math.round(val)) + ' đ';
}

export function formatMillions(val?: number, decimals = 1): string {
  if (val === undefined || val === null || isNaN(val)) return '0M';
  const m = val / 1_000_000;
  if (m === 0) return '0M';
  if (Number.isInteger(m)) return `${m}M`;
  return `${m.toFixed(decimals).replace('.', ',')}M`;
}

export function formatMonthSubtitle(selectedMonth: string): string {
  if (/^\d{4}-\d{2}$/.test(selectedMonth)) {
    return `Tháng ${dayjs(`${selectedMonth}-01`).format('MM/YYYY')}`;
  }
  return selectedMonth;
}

export function formatStoreScopeLabel(storeScope: CbStoreScope): string {
  if (storeScope === 'DE_THAM_ESTELLA') return 'ĐỀ THÁM + ESTELLA';
  if (storeScope === 'DE_THAM') return 'ĐỀ THÁM';
  if (storeScope === 'ESTELLA') return 'ESTELLA';
  return 'TẤT CẢ CHI NHÁNH';
}

export function computeFunnelPaceMetrics(params: {
  actual: number;
  target: number;
  elapsedRatioPercent: number;
  daysInMonth: number;
  periodState: 'future' | 'in_progress' | 'closed';
}): CbFunnelPaceMetrics {
  const safeTarget = Math.max(0, Number(params.target) || 0);
  const safeActual = Math.max(0, Number(params.actual) || 0);
  const elapsedPercent =
    params.periodState === 'future'
      ? 0
      : params.periodState === 'closed'
        ? 100
        : Math.min(100, Math.max(0, Number(params.elapsedRatioPercent) || 0));
  const daysInMonthSafe = Math.max(1, Number(params.daysInMonth) || 30);
  const daysElapsed = Number(((elapsedPercent / 100) * daysInMonthSafe).toFixed(1));
  const expectedByNow = Math.round((safeTarget * elapsedPercent) / 100);
  const deltaToPace = Math.round(safeActual - expectedByNow);
  const actualPercent = safeTarget > 0 ? Number(((safeActual / safeTarget) * 100).toFixed(1)) : 0;
  const projectedEom =
    params.periodState === 'closed'
      ? safeActual
      : elapsedPercent > 0
        ? Math.round(safeActual / (elapsedPercent / 100))
        : 0;

  let paceTone: CbFunnelPaceMetrics['paceTone'] = 'neutral';
  if (params.periodState !== 'future' && safeTarget > 0 && elapsedPercent > 0) {
    if (deltaToPace >= 0) {
      paceTone = 'ahead';
    } else if (safeActual >= expectedByNow * 0.9) {
      paceTone = 'near';
    } else {
      paceTone = 'behind';
    }
  }

  return {
    actualPercent,
    elapsedPercent: Number(elapsedPercent.toFixed(1)),
    daysElapsed,
    expectedByNow,
    deltaToPace,
    projectedEom,
    paceTone,
  };
}

function findLastActiveDayIndex(daily: CbDailyRecord[]): number {
  for (let idx = daily.length - 1; idx >= 0; idx -= 1) {
    const d = daily[idx];
    if (
      d.isClosedDate ||
      (d.totalSalesNet || 0) > 0 ||
      (d.greenVisitsCount || 0) > 0 ||
      (d.packageUsageVisitsCount || 0) > 0
    ) {
      return idx;
    }
  }
  return -1;
}

export function getDisplayedDailyRecords(
  daily: CbDailyRecord[] | undefined,
  dailyViewMode: CbDailyViewMode
): CbDailyRecord[] {
  if (!daily || daily.length === 0) return [];
  if (dailyViewMode === 'ALL_MONTH') {
    return daily;
  }

  const lastActiveIdx = findLastActiveDayIndex(daily);
  if (dailyViewMode === 'TO_TODAY') {
    return lastActiveIdx >= 0 ? daily.slice(0, lastActiveIdx + 1) : daily.slice(0, 7);
  }

  // RECENT_7: trailing 7 days up to the latest closed/active day
  if (lastActiveIdx >= 0) {
    return daily.slice(Math.max(0, lastActiveIdx - 6), lastActiveIdx + 1);
  }
  return daily.slice(0, 7);
}

export function computeDailyTotals(records: CbDailyRecord[]): CbDailyTotals {
  return records.reduce(
    (acc, r) => {
      acc.combo += r.comboSalesNet || 0;
      acc.product += r.productSalesNet || 0;
      acc.debt += r.debtCollectedNet || 0;
      acc.total += r.totalSalesNet || 0;
      acc.greenVisits += r.greenVisitsCount || 0;
      acc.packageUsageVisits += r.packageUsageVisitsCount || 0;
      return acc;
    },
    { combo: 0, product: 0, debt: 0, total: 0, greenVisits: 0, packageUsageVisits: 0 }
  );
}

export function buildCumulativeChartData(
  daily?: CbDailyRecord[],
  totalSalesTarget?: number,
  totalSalesNet?: number
): CbCumulativeChartData {
  if (!daily || daily.length === 0) {
    return {
      actualPath: '',
      planPath: '',
      maxVal: 560_000_000,
      guideValues: [...CB_CHART_GUIDE_VALUES],
      todayX: null,
      points: [],
    };
  }

  const rawMaxM = Math.max(totalSalesTarget || 0, (totalSalesNet || 0) * 1.15, 20_000_000) / 1_000_000;
  const quarterStep =
    rawMaxM <= 40
      ? Math.max(5, Math.ceil(rawMaxM / 4 / 5) * 5)
      : rawMaxM <= 200
        ? Math.ceil(rawMaxM / 4 / 10) * 10
        : Math.ceil(rawMaxM / 4 / 25) * 25;
  const topM = Math.max(20, quarterStep * 4);
  const maxVal = topM * 1_000_000;
  const guideValues = [0, quarterStep, quarterStep * 2, quarterStep * 3, topM];

  const width = 420;
  const height = 150;
  const paddingX = 28;
  const paddingY = 18;
  const plotW = width - paddingX * 2;
  const plotH = height - paddingY * 2;

  const daysCount = daily.length;
  const xStep = plotW / Math.max(1, daysCount - 1);

  const resolvedTarget = totalSalesTarget || 0;
  const planPath =
    resolvedTarget > 0
      ? `M ${paddingX} ${height - paddingY} L ${width - paddingX} ${
          height - paddingY - (resolvedTarget / maxVal) * plotH
        }`
      : '';

  const lastActiveIdx = findLastActiveDayIndex(daily);
  const activeSlice = lastActiveIdx >= 0 ? daily.slice(0, lastActiveIdx + 1) : [];

  const actualPoints: CbCumulativeChartPoint[] = [];
  let path = '';
  activeSlice.forEach((d, idx) => {
    const x = paddingX + idx * xStep;
    const y = height - paddingY - ((d.cumulativeSales || 0) / maxVal) * plotH;
    path += idx === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
    actualPoints.push({ x, y, val: d.cumulativeSales, day: d.displayDate });
  });

  const todayX = lastActiveIdx >= 0 && lastActiveIdx < daysCount - 1 ? paddingX + lastActiveIdx * xStep : null;

  return { actualPath: path, planPath, maxVal, guideValues, todayX, points: actualPoints };
}
