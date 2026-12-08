import dayjs, { type Dayjs } from 'dayjs';
import {
  fromVnDateParts,
  toVnDateParts,
  type MosCalendarAttendeeDto,
  type MosCalendarAttendeeRole,
  type MosCalendarCategory,
  type MosCalendarColor,
  type MosCalendarLocationType,
  type MosCalendarRecurrenceFreq,
  type MosCalendarRsvpStatus,
} from '@mos-lab/shared';
import type { CalendarAnchorRect } from './calendar-types';

export function isoToVnDayjs(iso?: string | null): Dayjs {
  if (!iso) return dayjs();
  const p = toVnDateParts(iso);
  return dayjs(
    `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
    'YYYY-MM-DD HH:mm'
  );
}

export function combineVnDateAndTime(dateVal: Dayjs, timeVal: Dayjs): string {
  return fromVnDateParts(
    dateVal.year(),
    dateVal.month() + 1,
    dateVal.date(),
    timeVal.hour(),
    timeVal.minute(),
    0
  ).toISOString();
}

export function computeCreatePopoverStyle(
  anchorRect?: CalendarAnchorRect | null,
  measuredHeight = 470
): React.CSSProperties {
  if (typeof window === 'undefined' || !anchorRect || window.innerWidth < 768) {
    return {};
  }
  const width = 410;
  const margin = 12;
  const maxViewportHeight = Math.max(280, window.innerHeight - margin * 2);
  const effectiveHeight = Math.min(measuredHeight || 470, maxViewportHeight);
  const preferRight = anchorRect.right + width + margin <= window.innerWidth;
  const left = preferRight
    ? Math.min(anchorRect.right + margin, window.innerWidth - width - margin)
    : Math.max(margin, anchorRect.left - width - margin);
  const maxTop = Math.max(margin, window.innerHeight - effectiveHeight - margin);
  const top = Math.max(margin, Math.min(anchorRect.top, maxTop));
  return {
    position: 'fixed',
    top,
    left,
    width,
  };
}

export const CALENDAR_ATTENDEE_ROLE_LABELS: Record<MosCalendarAttendeeRole, string> = {
  HOST: 'Host',
  INVITED: 'Người được mời',
  AUDIENCE: 'Khán giả',
};

export function getCalendarAttendeeRole(att: MosCalendarAttendeeDto): MosCalendarAttendeeRole {
  if (att.attendeeRole === 'HOST' || att.isOrganizer) return 'HOST';
  if (att.attendeeRole === 'AUDIENCE') return 'AUDIENCE';
  return 'INVITED';
}

export function partitionCalendarAttendees(attendees: MosCalendarAttendeeDto[]): {
  hosts: MosCalendarAttendeeDto[];
  invited: MosCalendarAttendeeDto[];
  audience: MosCalendarAttendeeDto[];
} {
  const hosts: MosCalendarAttendeeDto[] = [];
  const invited: MosCalendarAttendeeDto[] = [];
  const audience: MosCalendarAttendeeDto[] = [];

  for (const att of attendees) {
    const role = getCalendarAttendeeRole(att);
    if (role === 'HOST') hosts.push(att);
    else if (role === 'AUDIENCE') audience.push(att);
    else invited.push(att);
  }

  return { hosts, invited, audience };
}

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
      'bg-gradient-to-r from-amber-500/[0.15] to-amber-500/[0.07] dark:from-amber-500/[0.22] dark:to-amber-950/55 border border-amber-500/25 dark:border-amber-400/25 border-l-[3.5px] border-l-amber-500 dark:border-l-amber-400 text-amber-950 dark:text-amber-50 hover:from-amber-500/[0.22] hover:to-amber-500/[0.12] dark:hover:from-amber-500/[0.30] dark:hover:to-amber-950/75',
    chipClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    accentBorderClass: 'border-amber-500/40',
  },
  blue: {
    label: 'Xanh dương',
    dotClass: 'bg-sky-500',
    blockClass:
      'bg-gradient-to-r from-sky-500/[0.15] to-sky-500/[0.07] dark:from-sky-500/[0.22] dark:to-sky-950/55 border border-sky-500/25 dark:border-sky-400/25 border-l-[3.5px] border-l-sky-500 dark:border-l-sky-400 text-sky-950 dark:text-sky-50 hover:from-sky-500/[0.22] hover:to-sky-500/[0.12] dark:hover:from-sky-500/[0.30] dark:hover:to-sky-950/75',
    chipClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    accentBorderClass: 'border-sky-500/40',
  },
  emerald: {
    label: 'Xanh ngọc',
    dotClass: 'bg-emerald-500',
    blockClass:
      'bg-gradient-to-r from-emerald-500/[0.15] to-emerald-500/[0.07] dark:from-emerald-500/[0.22] dark:to-emerald-950/55 border border-emerald-500/25 dark:border-emerald-400/25 border-l-[3.5px] border-l-emerald-500 dark:border-l-emerald-400 text-emerald-950 dark:text-emerald-50 hover:from-emerald-500/[0.22] hover:to-emerald-500/[0.12] dark:hover:from-emerald-500/[0.30] dark:hover:to-emerald-950/75',
    chipClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    accentBorderClass: 'border-emerald-500/40',
  },
  violet: {
    label: 'Tím AI',
    dotClass: 'bg-violet-500',
    blockClass:
      'bg-gradient-to-r from-violet-500/[0.15] to-violet-500/[0.07] dark:from-violet-500/[0.22] dark:to-violet-950/55 border border-violet-500/25 dark:border-violet-400/25 border-l-[3.5px] border-l-violet-500 dark:border-l-violet-400 text-violet-950 dark:text-violet-50 hover:from-violet-500/[0.22] hover:to-violet-500/[0.12] dark:hover:from-violet-500/[0.30] dark:hover:to-violet-950/75',
    chipClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
    accentBorderClass: 'border-violet-500/40',
  },
  rose: {
    label: 'Hồng đỏ',
    dotClass: 'bg-rose-500',
    blockClass:
      'bg-gradient-to-r from-rose-500/[0.15] to-rose-500/[0.07] dark:from-rose-500/[0.22] dark:to-rose-950/55 border border-rose-500/25 dark:border-rose-400/25 border-l-[3.5px] border-l-rose-500 dark:border-l-rose-400 text-rose-950 dark:text-rose-50 hover:from-rose-500/[0.22] hover:to-rose-500/[0.12] dark:hover:from-rose-500/[0.30] dark:hover:to-rose-950/75',
    chipClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    accentBorderClass: 'border-rose-500/40',
  },
  slate: {
    label: 'Trung tính',
    dotClass: 'bg-slate-500',
    blockClass:
      'bg-gradient-to-r from-slate-500/[0.15] to-slate-500/[0.07] dark:from-slate-500/[0.25] dark:to-slate-900/65 border border-slate-500/25 dark:border-slate-400/25 border-l-[3.5px] border-l-slate-500 dark:border-l-slate-400 text-slate-900 dark:text-slate-50 hover:from-slate-500/[0.22] hover:to-slate-500/[0.12] dark:hover:from-slate-500/[0.35] dark:hover:to-slate-900/80',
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
  PHYSICAL_LOCATION: 'Địa điểm trực tiếp (Google Maps)',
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
