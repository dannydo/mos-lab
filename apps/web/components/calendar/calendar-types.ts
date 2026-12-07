import type { MosCalendarCategory } from '@mos-lab/shared';

export type CalendarViewMode = 'day' | 'three_day' | 'week' | 'month' | 'year' | 'agenda';

export interface CalendarAnchorRect {
  top: number;
  left: number;
  width: number;
  height: number;
  bottom: number;
  right: number;
}

export const ALL_CALENDAR_CATEGORIES: readonly MosCalendarCategory[] = [
  'MEETING',
  'CVL_SESSION',
  'TRAINING',
  'OPERATION',
  'PERSONAL',
] as const;

export const CALENDAR_CATEGORY_ACCENTS: Record<
  MosCalendarCategory,
  {
    dotClass: string;
    checkboxAccentClass: string;
    pillClass: string;
  }
> = {
  MEETING: {
    dotClass: 'bg-sky-500',
    checkboxAccentClass: 'accent-sky-500',
    pillClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  },
  CVL_SESSION: {
    dotClass: 'bg-amber-500',
    checkboxAccentClass: 'accent-amber-500',
    pillClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  TRAINING: {
    dotClass: 'bg-violet-500',
    checkboxAccentClass: 'accent-violet-500',
    pillClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
  },
  OPERATION: {
    dotClass: 'bg-emerald-500',
    checkboxAccentClass: 'accent-emerald-500',
    pillClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  PERSONAL: {
    dotClass: 'bg-rose-500',
    checkboxAccentClass: 'accent-rose-500',
    pillClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  },
};

export const DESKTOP_VIEW_OPTIONS: ReadonlyArray<{ id: CalendarViewMode; label: string; shortcut: string }> = [
  { id: 'day', label: 'Ngày', shortcut: 'D' },
  { id: 'week', label: 'Tuần', shortcut: 'W' },
  { id: 'month', label: 'Tháng', shortcut: 'M' },
  { id: 'year', label: 'Năm', shortcut: 'Y' },
  { id: 'agenda', label: 'Lịch biểu', shortcut: 'A' },
];

export const MOBILE_VIEW_OPTIONS: ReadonlyArray<{ id: CalendarViewMode; label: string }> = [
  { id: 'day', label: 'Ngày' },
  { id: 'three_day', label: '3 ngày' },
  { id: 'month', label: 'Tháng' },
  { id: 'agenda', label: 'Lịch biểu' },
];
