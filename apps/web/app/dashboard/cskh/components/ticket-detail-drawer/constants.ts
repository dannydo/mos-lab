import type { StatusType } from '~/components/ui';

export const DEFAULT_INSPECTION_STORE = 'Store Đề Thám (Quận 1)';

export const PRIORITY_STATUS_MAP: Record<string, { status: StatusType; label: string }> = {
  URGENT: { status: 'error', label: 'Khẩn cấp' },
  HIGH: { status: 'orange', label: 'Cao' },
  MEDIUM: { status: 'processing', label: 'Trung bình' },
  LOW: { status: 'default', label: 'Thấp' },
};

export const DEPARTMENT_STATUS_MAP: Record<string, StatusType> = {
  CV: 'purple',
  CC: 'cyan',
  BK: 'processing',
};

export const TECHNICAL_ISSUE_TAG_LABELS: Record<string, string> = {
  EYE_STINGING: '👁️ Cay mắt/Đỏ',
  FAST_SHEDDING: '⚡ Rụng mi nhanh',
  EYELID_POKING: '📌 Cộm/Đâm mí',
  GLUE_CLUMPING: '💧 Bết keo',
  WRONG_STYLE: '📐 Sai dáng mi',
  SERVICE_PAINFUL_TOO_LONG: '⌛ Thô bạo/Lâu',
};

export const WARRANTY_TYPE_SUMMARY_LABELS: Record<string, string> = {
  LOG_FREE: '📋 Log (Khách đổi ý · 0đ — chờ duyệt giải trình)',
  FIX_25M_FREE: '🛠️ Fix (Lỗi kỹ thuật CV · 0đ)',
  ADJUST_FREE: '📐 Adjust (Lỗi tư vấn CC · 0đ — thu hồi CC gốc)',
  REPLACE_FULL_FREE: '🔄 Replace (Nối lại bộ mới 100% · 0đ)',
};

export const WARRANTY_TYPE_SELECT_OPTIONS = [
  {
    label:
      '🛠️ FIX (Lỗi kỹ thuật CV · 0đ) — Thu hồi CV gốc; ca mới ≤25p (+15 Chuối CV / +5 CC, tua đầu), >25p (Normal, tua cuối)',
    value: 'FIX_25M_FREE',
  },
  {
    label:
      '📐 ADJUST (Lỗi tư vấn CC · 0đ) — Thu hồi CC gốc (giữ CV gốc); ca mới ≤25p (+15 Chuối CV / +5 CC, tua đầu), >25p (Normal)',
    value: 'ADJUST_FREE',
  },
  {
    label:
      '📋 LOG (Khách đổi ý · 0đ) — Giữ nguyên ca gốc; ca mới chờ Admin/Manager/CHO duyệt giải trình mới tính thưởng',
    value: 'LOG_FREE',
  },
  {
    label: '🔄 REPLACE (Nối lại bộ mới 100% · 0đ) — Thu hồi CV gốc; CV mới hưởng thưởng Full bộ mới',
    value: 'REPLACE_FULL_FREE',
  },
];

export const INSPECTION_STORE_OPTIONS = [
  { label: '🏪 Store Đề Thám (Quận 1)', value: 'Store Đề Thám (Quận 1)' },
  { label: '🏪 Store Estella Place (Quận 2)', value: 'Store Estella Place (Quận 2)' },
];
