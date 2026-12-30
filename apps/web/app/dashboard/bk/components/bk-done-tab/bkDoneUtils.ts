import dayjs from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';
import {
  calculateFractionToday,
  removeVietnameseTones,
  shouldMaskCustomerPhone,
  type BkDoneDetailsFilter,
  type BkDoneRecord,
  type BookerReport,
  type ReportComparisonMode,
} from '@mos-lab/shared';

dayjs.extend(isoWeek);

/** Canonical column header labels for the BK Done leaderboard table. */
export const BK_DONE_LEADERBOARD_LABELS = {
  booker: 'Booker',
  incoming: 'Incoming',
  done: 'Done (Lẻ / Combo)',
  newCustomerDone: 'Done Khách Mới',
  newCustomerRate: '% Khách Mới',
  missed: 'Missed',
  doneBonus: 'Thưởng Done',
  rankBonus: 'Thưởng Hạng',
  missedBonus: 'Thưởng/Phạt Missed',
  totalDoneBonus: '∑ Thưởng Done',
} as const;

export interface BkDoneTabProps {
  dateRange: [SafeAny, SafeAny];
  selectedStore: string;
  selectedBooker: string;
  report?: BookerReport;
  comparisonMode: ReportComparisonMode;
}

export interface BkDoneSummary {
  totalIncoming?: number;
  totalDone: number;
  totalNewCustomerDone?: number;
  avgNewCustomerRate?: number;
  avgDoneRate: number;
  totalDoneBonus: number;
  totalSingleDone?: number;
  totalComboLiveDone?: number;
  totalComboSold?: number;
  comboRevenue?: number;
  singleToComboRate?: number;
}

export const EMPTY_BK_DONE_SUMMARY: BkDoneSummary = {
  totalIncoming: 0,
  totalDone: 0,
  totalNewCustomerDone: 0,
  avgNewCustomerRate: 0,
  avgDoneRate: 0,
  totalDoneBonus: 0,
  totalSingleDone: 0,
  totalComboLiveDone: 0,
  totalComboSold: 0,
  comboRevenue: 0,
  singleToComboRate: 0,
};

export interface BkDoneDetailRow extends BkDoneRecord {
  rowKeyId: string;
}

export interface BkDoneForecast {
  isDayMode: boolean;
  isPastPeriod: boolean;
  elapsedRatioPercent: number;
  periodNoun: string;
  projectedDone: number;
  projectedSingleDone: number;
  projectedComboLiveDone: number;
  projectedDoneBonus: number;
}

export interface BkDoneRecordStatus {
  kind: 'done' | 'cancelled' | 'future' | 'missed';
  statusType: 'success' | 'error' | 'processing' | 'orange';
  label: string;
}

const BK_DONE_FILTER_DESCRIPTIONS: Partial<Record<BkDoneDetailsFilter, string>> = {
  INCOMING:
    'Đang hiển thị danh sách lịch hẹn Incoming (từ 00:00:00 hôm nay ICT trong kỳ lọc, trạng thái New / Confirmed)',
  SINGLE: 'Đang hiển thị danh sách Khách hàng LẺ DONE (không có gói combo active, tính KPI Rank)',
  COMBO_LIVE: 'Đang hiển thị danh sách Khách hàng COMBO LIVE DONE (làm bằng gói combo, +1.000đ/lượt)',
  COMBO_SOLD: 'Đang hiển thị các đơn Completed có bán gói combo mới',
  NEW_CUSTOMER: 'Đang hiển thị danh sách Khách hàng MỚI DONE (lần đầu hoàn thành dịch vụ trong lịch sử hệ thống)',
  COMPLETED: 'Đang hiển thị tất cả Khách hàng DONE (cả Lẻ và Combo)',
  MISSED:
    'Đang hiển thị danh sách Khách hàng Missed trong kỳ lọc (đã qua ngày phục vụ hoặc đã chốt Cancelled / Missed)',
  TIP: 'Đang hiển thị các đơn Completed có tiền tip',
};

const DEFAULT_FILTER_DESCRIPTION = 'Hiển thị tất cả đơn hàng hoàn thành (Done) của Booker';

/** Formats a store name or code into a compact branch abbreviation (defaults to HQ for BK views). */
export const formatStoreCode = (store?: string | null): string => {
  if (!store) return 'HQ';
  const s = String(store).toUpperCase().trim();
  if (s.includes('ESTELLA') || s.includes('EP')) return 'EP';
  if (s.includes('THAM') || s.includes('DE') || s.includes('DT')) return 'DT';
  if (s.includes('HQ') || s.includes('HEAD')) return 'HQ';
  if (s.includes('PXL') || s.includes('PHAN')) return 'PXL';
  return s;
};

/** Formats a numeric VND amount using Vietnamese currency locale formatting. */
export function formatBkDoneCurrency(val: number): string {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(val);
}

/** Reads the authenticated user role from localStorage to determine phone masking. */
export function readIsMaskedRole(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const stored = localStorage.getItem('mos_user');
    if (stored) {
      const user = JSON.parse(stored);
      return shouldMaskCustomerPhone(user?.role);
    }
  } catch {
    return false;
  }
  return false;
}

/** Computes elapsed percentage within the active report period for run-rate forecasting. */
export function computeElapsedRatioPercent(
  dateRange: [SafeAny, SafeAny] | undefined,
  comparisonMode: ReportComparisonMode
): number {
  const now = dayjs();
  const currentHour = now.hour();
  const fractionToday = calculateFractionToday(currentHour);

  const start = dateRange?.[0] ? dayjs(dateRange[0]) : dayjs().startOf(comparisonMode === 'week' ? 'isoWeek' : 'month');
  const end = dateRange?.[1] ? dayjs(dateRange[1]) : dayjs().endOf(comparisonMode === 'week' ? 'isoWeek' : 'month');

  if (now.isBefore(start, 'day')) return 0.1;
  if (now.isAfter(end, 'day')) return 100;

  const totalDays = end.diff(start, 'day') + 1;
  const daysPassed = now.diff(start, 'day');
  const elapsedDays = daysPassed + fractionToday;
  const ratioValue = Math.min(1.0, Math.max(0.001, elapsedDays / totalDays));
  return Math.round(ratioValue * 1000) / 10;
}

/** Projects end-of-period BK Done counts and bonus amounts based on elapsed period progress. */
export function computeBkDoneForecast(
  dateRange: [SafeAny, SafeAny] | undefined,
  comparisonMode: ReportComparisonMode,
  summary: BkDoneSummary
): BkDoneForecast {
  const isDayMode = comparisonMode === 'day';
  const periodNoun = comparisonMode === 'week' ? 'tuần' : 'tháng';
  const elapsedRatioPercent = computeElapsedRatioPercent(dateRange, comparisonMode);
  const isPastPeriod = elapsedRatioPercent >= 100;
  const ratio = (elapsedRatioPercent || 100) / 100;

  return {
    isDayMode,
    isPastPeriod,
    elapsedRatioPercent,
    periodNoun,
    projectedDone: Math.round((summary.totalDone || 0) / (ratio || 1)),
    projectedSingleDone: Math.round(((summary.totalSingleDone ?? summary.totalDone) || 0) / (ratio || 1)),
    projectedComboLiveDone: Math.round((summary.totalComboLiveDone || 0) / (ratio || 1)),
    projectedDoneBonus: Math.round((summary.totalDoneBonus || 0) / (ratio || 1)),
  };
}

/** Filters BK Done detail rows by accent-insensitive search across customer, order, phone, booker, and service. */
export function filterBkDoneDetails(records: BkDoneDetailRow[], searchText: string): BkDoneDetailRow[] {
  if (!searchText) return records;
  const query = removeVietnameseTones(searchText);
  return records.filter(
    (record) =>
      removeVietnameseTones(record.clientName).includes(query) ||
      removeVietnameseTones(record.orderKey).includes(query) ||
      (record.clientPhone && removeVietnameseTones(record.clientPhone).includes(query)) ||
      (record.bookerName && removeVietnameseTones(record.bookerName).includes(query)) ||
      (record.serviceName && removeVietnameseTones(record.serviceName).includes(query))
  );
}

/** Returns the human-readable description matching the active BK Done detail filter. */
export function getBkDoneFilterDescription(filterStatus: BkDoneDetailsFilter): string {
  return BK_DONE_FILTER_DESCRIPTIONS[filterStatus] ?? DEFAULT_FILTER_DESCRIPTION;
}

const IN_SERVICE_ORDER_STATES = new Set([
  'Parking',
  'CheckIn',
  'Consultation',
  'Preparation',
  'ServiceStart',
  'ServiceCleaned',
  'ServiceEnd',
  'ServiceCompleted',
]);

function formatIctDateOnly(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
}

function extractOrderDateIct(orderDate?: string | null): string {
  const raw = String(orderDate || '').trim();
  if (!raw) return '';
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? '' : formatIctDateOnly(parsed);
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? '' : formatIctDateOnly(parsed);
}

/** Derives normalized display status metadata for a BK Done detail record. */
export function resolveBkDoneRecordStatus(record: BkDoneRecord, now: Date = new Date()): BkDoneRecordStatus {
  const status = String(record.status || '').trim();
  const isComp =
    status === 'Completed' ||
    status === 'CheckOut' ||
    (record.netRevenue || 0) > 0 ||
    (record.totalPrice || 0) > 0 ||
    status === 'Check-in thành công';

  if (isComp) {
    return { kind: 'done', statusType: 'success', label: 'Done' };
  }
  if (status === 'Cancelled') {
    return { kind: 'cancelled', statusType: 'error', label: 'Đã hủy' };
  }
  if (status === 'Missed') {
    return { kind: 'missed', statusType: 'orange', label: 'Missed' };
  }

  const todayIct = formatIctDateOnly(now);
  const orderDateIct = extractOrderDateIct(record.orderDate);

  if ((status === 'New' || status === 'Confirmed') && orderDateIct >= todayIct) {
    return { kind: 'future', statusType: 'processing', label: 'Sắp tới' };
  }
  if (IN_SERVICE_ORDER_STATES.has(status)) {
    return { kind: 'future', statusType: 'processing', label: 'Đang phục vụ' };
  }

  return { kind: 'missed', statusType: 'orange', label: 'Missed' };
}
