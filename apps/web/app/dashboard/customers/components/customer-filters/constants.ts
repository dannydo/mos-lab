import type { CustomerBookingStatusFilter, CustomerComboFilterStatus } from '@mos-lab/shared';

export const FILTER_DRAWER_WIDTH_STORAGE_KEY = 'mos_filter_drawer_width';
export const DEFAULT_FILTER_DRAWER_WIDTH = 620;
export const MIN_FILTER_DRAWER_WIDTH = 420;
export const MAX_FILTER_DRAWER_WIDTH = 1200;
export const MAX_DRAG_DRAWER_WIDTH = 1150;
export const DRAWER_VIEWPORT_MARGIN = 60;

export const COMBO_STATUS_OPTIONS: ReadonlyArray<{
  value: CustomerComboFilterStatus;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    value: 'ALL_OWNED',
    label: 'Đã từng mua (Tất cả)',
    shortLabel: 'Đã từng mua',
    hint: 'Tất cả khách đã từng sở hữu gói Combo đã chọn (kể cả còn lượt hay đã hết)',
  },
  {
    value: 'LIVE',
    label: 'Đang còn lượt · Còn hạn',
    shortLabel: 'Đang còn lượt',
    hint: 'Khách đang có số lượt > 0 và chưa hết hạn của đúng dòng/gói Combo này',
  },
  {
    value: 'EXPIRED',
    label: 'Đã hết lượt · Hết hạn',
    shortLabel: 'Đã hết lượt/hạn',
    hint: 'Khách đã từng mua Combo này nhưng hiện không còn lượt hợp lệ nào',
  },
  {
    value: 'NOT_OWNED',
    label: 'Chưa từng mua (Loại trừ)',
    shortLabel: 'Chưa từng mua',
    hint: 'Loại trừ khách đã từng mua Combo này — lý tưởng để lọc tệp upsell chéo (VD: chưa từng mua Under Mink)',
  },
];

export const LAST_VISIT_PRESETS: ReadonlyArray<{
  key: string;
  label: string;
  min: number | undefined;
  max: number | undefined;
}> = [
  { key: '0-30', label: '≤ 30 ngày', min: 0, max: 30 },
  { key: '30-60', label: '30–60 ngày', min: 30, max: 60 },
  { key: '61-90', label: '61–90 ngày', min: 61, max: 90 },
  { key: 'gt-90', label: '> 90 ngày', min: 91, max: undefined },
  { key: 'gt-180', label: '> 180 ngày', min: 181, max: undefined },
];

export const TOTAL_SPENT_PRESETS: ReadonlyArray<{
  key: string;
  label: string;
  min: number | undefined;
  max: number | undefined;
}> = [
  { key: '5m', label: '≥ 5 triệu', min: 5_000_000, max: undefined },
  { key: '10m', label: '≥ 10 triệu', min: 10_000_000, max: undefined },
  { key: '20m', label: '≥ 20 triệu', min: 20_000_000, max: undefined },
  { key: '50m', label: '≥ 50 triệu', min: 50_000_000, max: undefined },
];

export const TOTAL_VISITS_PRESETS: ReadonlyArray<{
  key: string;
  label: string;
  min: number | undefined;
  max: number | undefined;
}> = [
  { key: '1', label: '1 lần', min: 1, max: 1 },
  { key: '2-4', label: '2–4 lần', min: 2, max: 4 },
  { key: 'gte-3', label: '≥ 3 lần', min: 3, max: undefined },
  { key: 'gte-5', label: '≥ 5 lần', min: 5, max: undefined },
  { key: 'gte-10', label: '≥ 10 lần', min: 10, max: undefined },
];

export const DOB_MONTH_OPTIONS = [
  { label: 'Tháng 1', value: '1' },
  { label: 'Tháng 2', value: '2' },
  { label: 'Tháng 3', value: '3' },
  { label: 'Tháng 4', value: '4' },
  { label: 'Tháng 5', value: '5' },
  { label: 'Tháng 6', value: '6' },
  { label: 'Tháng 7', value: '7' },
  { label: 'Tháng 8', value: '8' },
  { label: 'Tháng 9', value: '9' },
  { label: 'Tháng 10', value: '10' },
  { label: 'Tháng 11', value: '11' },
  { label: 'Tháng 12', value: '12' },
];

export const BIRTHDAY_PRESETS: ReadonlyArray<{
  label: string;
  value: 'today' | 'this_month' | 'next_month';
}> = [
  { label: 'Hôm nay 🎂', value: 'today' },
  { label: 'Tháng này 🎉', value: 'this_month' },
  { label: 'Tháng sau 🎁', value: 'next_month' },
];

export const AGE_PRESETS: ReadonlyArray<{
  label: string;
  min: number | undefined;
  max: number | undefined;
}> = [
  { label: '< 25 tuổi', min: undefined, max: 24 },
  { label: '25 - 35 tuổi', min: 25, max: 35 },
  { label: '36 - 50 tuổi', min: 36, max: 50 },
  { label: '> 50 tuổi', min: 51, max: undefined },
];

export const FOREIGN_FILTER_OPTIONS = [
  { label: 'Tất cả (Việt Nam & Nước ngoài)', value: 'all' },
  { label: '🌐 Chỉ Khách nước ngoài', value: 'foreign' },
  { label: '🇻🇳 Chỉ Khách Việt Nam', value: 'local' },
];

export const PROMO_USED_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'yes', label: 'Đã dùng KM' },
  { value: 'no', label: 'Chưa dùng KM' },
];

export const REFERRAL_USED_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'yes', label: 'Đã giới thiệu bạn' },
  { value: 'no', label: 'Chưa giới thiệu ai' },
];

export const RETAINED_ONLY_OPTIONS = [
  { value: 'all', label: 'Tất cả (Không lọc giữ data)' },
  { value: 'yes', label: '📌 Chỉ hiển thị Data đã giữ lại' },
];

export const ASSIGNED_STAFF_BASE_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unassigned', label: 'Chưa phân bổ' },
  { value: 'me', label: 'Khách hàng của tôi' },
];

export const BOOKER_STAFF_ROLES = new Set(['telesales', 'executive', 'manager', 'admin']);

export const BOOKING_STATUS_OPTIONS: ReadonlyArray<{
  value: CustomerBookingStatusFilter;
  label: string;
}> = [
  { value: 'ALL', label: 'Tất cả (Không phân biệt)' },
  { value: 'BOOKED', label: '📅 Đang có lịch hẹn' },
  { value: 'NO_BOOKING', label: '⚪ Chưa có lịch hẹn' },
  { value: 'MISSED', label: '⚠️ Lỡ hẹn (Missed)' },
];

export const BOOKING_STATUS_LABEL_MAP: Record<string, string> = {
  BOOKED: 'Đang có lịch hẹn',
  NO_BOOKING: 'Chưa có lịch hẹn',
  MISSED: 'Lỡ hẹn (Missed)',
};

export const CALL_STATUS_GROUPED_OPTIONS: Array<{
  label: string;
  options: Array<{ value: string; label: string }>;
}> = [
  {
    label: 'Kết quả kết nối cuộc gọi',
    options: [
      { value: 'NOT_CALLED', label: '⚪ Chưa từng gọi' },
      { value: 'ANSWERED', label: '📞 Có bắt máy (Tất cả)' },
      { value: 'NO_ANSWER', label: '🔇 Không trả lời (Gọi nhỡ)' },
      { value: 'BUSY', label: '📵 Máy bận' },
      { value: 'WRONG_NUMBER', label: '⚠️ Sai số' },
      { value: 'FAILED', label: '❌ Lỗi cuộc gọi / Không liên lạc được' },
    ],
  },
  {
    label: 'Kết quả chi tiết (khi bắt máy)',
    options: [
      { value: 'BOOKED', label: '📅 Đã đặt lịch hẹn mới' },
      { value: 'CALL_BACK', label: '⏰ Hẹn gọi lại sau' },
      { value: 'PENDING', label: '🤔 Đang suy nghĩ / Chưa chốt' },
      { value: 'NO_NEED', label: '🚫 Không có nhu cầu' },
      { value: 'REFUSED', label: '✋ Từ chối / Không gọi nữa' },
    ],
  },
];

export const CALL_STATUS_OPTIONS = CALL_STATUS_GROUPED_OPTIONS.flatMap((group) => group.options);

export const CALL_STATUS_TAG_LABELS: Record<string, string> = {
  NOT_CALLED: 'Chưa từng gọi',
  ANSWERED: 'Có bắt máy',
  NO_ANSWER: 'Gọi nhỡ',
  BUSY: 'Máy bận',
  WRONG_NUMBER: 'Sai số',
  FAILED: 'Lỗi cuộc gọi',
  ERROR: 'Lỗi cuộc gọi',
  BOOKED: 'Đã đặt lịch',
  CALL_BACK: 'Hẹn gọi lại',
  CALLBACK: 'Hẹn gọi lại',
  PENDING: 'Đang suy nghĩ',
  CONSIDERING: 'Đang suy nghĩ',
  THINKING: 'Đang suy nghĩ',
  NO_NEED: 'Không nhu cầu',
  REFUSED: 'Từ chối',
  REJECTED: 'Từ chối',
  RENEWED: 'Gia hạn/Mua mới',
  AGREED: 'Đã đồng ý',
};

const LEGACY_CALL_STATUS_ALIASES: Record<string, string> = {
  CALLBACK: 'CALL_BACK',
  CONSIDERING: 'PENDING',
  THINKING: 'PENDING',
  REJECTED: 'REFUSED',
  ERROR: 'FAILED',
};

export function normalizeCallStatusFilterTokens(tokens: string[]): string[] {
  return Array.from(
    new Set(
      tokens
        .map((t) => String(t).trim().toUpperCase())
        .filter(Boolean)
        .map((t) => LEGACY_CALL_STATUS_ALIASES[t] || t)
    )
  );
}

export function formatCallStatusFilterLabel(code: string): string {
  const normalized = String(code).trim().toUpperCase();
  return CALL_STATUS_TAG_LABELS[normalized] || normalized;
}

export const CAMPAIGN_FILTER_MODE_OPTIONS = [
  { value: 'ALL', label: 'Tất cả (Không phân biệt)' },
  { value: 'IN', label: '🎯 Thuộc Campaign đã chọn' },
  { value: 'NOT_IN', label: '🛡️ Chưa từng thuộc Campaign này (Loại trừ)' },
];

export function getFilterCardClass(themeMode: string): string {
  return themeMode === 'dark'
    ? 'rounded-xl p-[18px] border border-slate-800 bg-slate-900 shadow-md'
    : 'rounded-xl p-[18px] border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:shadow-md';
}

export function getFilterFieldLabelClass(themeMode: string): string {
  return themeMode === 'dark' ? 'text-xs text-slate-400' : 'text-xs text-slate-500 dark:text-slate-400';
}

export const CUSTOMER_PRESET_FILTERS = [
  {
    id: 'preset_nyc_30',
    name: 'NYC 30 (0 - 30 ngày)',
    criteria: { bucket: 'NOT_COMBO_LIVE', daysSinceLastVisitMin: 0, daysSinceLastVisitMax: 30 },
  },
  {
    id: 'preset_nyc_60',
    name: 'NYC 60 (31 - 60 ngày)',
    criteria: { bucket: 'NOT_COMBO_LIVE', daysSinceLastVisitMin: 31, daysSinceLastVisitMax: 60 },
  },
  {
    id: 'preset_nyc_90',
    name: 'NYC 90 (61 - 90 ngày)',
    criteria: { bucket: 'NOT_COMBO_LIVE', daysSinceLastVisitMin: 61, daysSinceLastVisitMax: 90 },
  },
  {
    id: 'preset_nyc_180',
    name: 'NYC 180 (91 - 180 ngày)',
    criteria: { bucket: 'NOT_COMBO_LIVE', daysSinceLastVisitMin: 91, daysSinceLastVisitMax: 180 },
  },
  {
    id: 'preset_nyc_365',
    name: 'NYC 365 (181 - 365 ngày)',
    criteria: { bucket: 'NOT_COMBO_LIVE', daysSinceLastVisitMin: 181, daysSinceLastVisitMax: 365 },
  },
  {
    id: 'preset_nyc_365plus',
    name: 'NYC 365+ (> 365 ngày)',
    criteria: { bucket: 'NOT_COMBO_LIVE', daysSinceLastVisitMin: 366 },
  },
];

export const CUSTOMER_SORT_OPTIONS = [
  { value: 'assignedAt_desc', label: 'Phân bổ mới nhất' },
  { value: 'id_desc', label: 'Mới nhất' },
  { value: 'name_asc', label: 'Tên A → Z' },
  { value: 'name_desc', label: 'Tên Z → A' },
  { value: 'daysSinceLastVisit_desc', label: 'Chưa ghé lâu nhất' },
  { value: 'daysSinceLastVisit_asc', label: 'Chưa ghé gần đây' },
  { value: 'totalSpent_desc', label: 'Chi tiêu giảm dần' },
  { value: 'totalSpent_asc', label: 'Chi tiêu tăng dần' },
];
