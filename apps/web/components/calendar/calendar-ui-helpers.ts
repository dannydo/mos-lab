import dayjs from 'dayjs';
import {
  toVnDateParts,
  type MosCalendarCategory,
  type MosCalendarColor,
  type MosCalendarLocationType,
  type MosCalendarRecurrenceFreq,
  type MosCalendarRsvpStatus,
} from '@mos-lab/shared';

export const CALENDAR_COLOR_STYLES: Record<
  MosCalendarColor,
  {
    label: string;
    dotClass: string;
    blockClass: string;
    chipClass: string;
    accentBorderClass: string;
  }
> = {
  amber: {
    label: 'Vàng Gold',
    dotClass: 'bg-amber-500',
    blockClass:
      'bg-amber-500/15 dark:bg-amber-500/20 border-l-4 border-amber-500 text-amber-950 dark:text-amber-100 hover:bg-amber-500/25',
    chipClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    accentBorderClass: 'border-amber-500/40',
  },
  blue: {
    label: 'Xanh dương',
    dotClass: 'bg-sky-500',
    blockClass:
      'bg-sky-500/15 dark:bg-sky-500/20 border-l-4 border-sky-500 text-sky-950 dark:text-sky-100 hover:bg-sky-500/25',
    chipClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    accentBorderClass: 'border-sky-500/40',
  },
  emerald: {
    label: 'Xanh ngọc',
    dotClass: 'bg-emerald-500',
    blockClass:
      'bg-emerald-500/15 dark:bg-emerald-500/20 border-l-4 border-emerald-500 text-emerald-950 dark:text-emerald-100 hover:bg-emerald-500/25',
    chipClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    accentBorderClass: 'border-emerald-500/40',
  },
  violet: {
    label: 'Tím AI',
    dotClass: 'bg-violet-500',
    blockClass:
      'bg-violet-500/15 dark:bg-violet-500/20 border-l-4 border-violet-500 text-violet-950 dark:text-violet-100 hover:bg-violet-500/25',
    chipClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
    accentBorderClass: 'border-violet-500/40',
  },
  rose: {
    label: 'Hồng đỏ',
    dotClass: 'bg-rose-500',
    blockClass:
      'bg-rose-500/15 dark:bg-rose-500/20 border-l-4 border-rose-500 text-rose-950 dark:text-rose-100 hover:bg-rose-500/25',
    chipClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    accentBorderClass: 'border-rose-500/40',
  },
  slate: {
    label: 'Trung tính',
    dotClass: 'bg-slate-500',
    blockClass:
      'bg-slate-500/15 dark:bg-slate-500/25 border-l-4 border-slate-500 text-slate-900 dark:text-slate-100 hover:bg-slate-500/25',
    chipClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
    accentBorderClass: 'border-slate-500/40',
  },
};

export const CALENDAR_CATEGORY_LABELS: Record<MosCalendarCategory, string> = {
  MEETING: 'Cuộc họp',
  CVL_SESSION: 'Họp CV Lông',
  TRAINING: 'Đào tạo / Coaching',
  OPERATION: 'Vận hành',
  PERSONAL: 'Cá nhân / Riêng tư',
};

export const CALENDAR_LOCATION_LABELS: Record<MosCalendarLocationType, string> = {
  NONE: 'Không có địa điểm',
  MOS_VOICE_CALL: 'mOS Voice Call (Phòng chat)',
  ONLINE_LINK: 'Link họp Online (Meet / Zoom)',
  BRANCH: 'Chi nhánh Wings',
};

export const CALENDAR_REMINDER_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 5, label: '5 phút' },
  { value: 10, label: '10 phút' },
  { value: 15, label: '15 phút' },
  { value: 30, label: '30 phút' },
  { value: 60, label: '1 giờ' },
  { value: 1440, label: '1 ngày' },
];

export const CALENDAR_RSVP_LABELS: Record<MosCalendarRsvpStatus, string> = {
  ACCEPTED: 'Tham gia',
  MAYBE: 'Có thể',
  DECLINED: 'Từ chối',
  PENDING: 'Chờ phản hồi',
};

export const CALENDAR_RSVP_STATUS_TYPE: Record<MosCalendarRsvpStatus, 'success' | 'warning' | 'error' | 'default'> = {
  ACCEPTED: 'success',
  MAYBE: 'warning',
  DECLINED: 'error',
  PENDING: 'default',
};

export const VN_WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;
export const VN_WEEKDAY_FULL = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'] as const;

export function formatVnEventTimeRange(startAt: string, endAt: string, allDay: boolean): string {
  if (allDay) return 'Cả ngày';
  const s = toVnDateParts(startAt);
  const e = toVnDateParts(endAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(s.hour)}:${pad(s.minute)} – ${pad(e.hour)}:${pad(e.minute)}`;
}

export function formatVnEventDateHeading(iso: string): string {
  const p = toVnDateParts(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${VN_WEEKDAY_FULL[p.dayOfWeek]}, ${pad(p.day)}/${pad(p.month)}/${p.year}`;
}

export function formatRecurrenceSummary(
  freq: MosCalendarRecurrenceFreq,
  interval = 1,
  startAt?: string
): string | null {
  if (!freq || freq === 'NONE') return null;
  const every = interval > 1 ? `mỗi ${interval} ` : 'hàng ';
  if (freq === 'DAILY') return `Lặp ${every}ngày`;
  if (freq === 'WEEKLY') {
    const dayStr = startAt ? ` vào ${VN_WEEKDAY_FULL[toVnDateParts(startAt).dayOfWeek]}` : '';
    return `Lặp ${every}tuần${dayStr}`;
  }
  if (freq === 'MONTHLY') {
    const dayNum = startAt ? ` ngày ${toVnDateParts(startAt).day}` : '';
    return `Lặp ${every}tháng${dayNum}`;
  }
  return null;
}

export function getVnMondayOfWeek(anchorDate: dayjs.Dayjs): dayjs.Dayjs {
  const dow = anchorDate.day(); // 0=Sun..6=Sat
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  return anchorDate.add(diffToMon, 'day').startOf('day');
}
