'use client';

import React, { useMemo } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { CheckCircle2, Repeat } from 'lucide-react';
import {
  fromVnDateParts,
  toVnDateParts,
  type MosCalendarOccurrenceDto,
  type MosCalendarTaskOverlayItem,
} from '@mos-lab/shared';
import { CALENDAR_COLOR_STYLES, getVnMondayOfWeek } from './calendar-ui-helpers';

export interface CalendarMonthGridProps {
  anchorDate: Dayjs;
  occurrences: MosCalendarOccurrenceDto[];
  tasks: MosCalendarTaskOverlayItem[];
  showTasks: boolean;
  isAdmin: boolean;
  onSelectEvent: (occ: MosCalendarOccurrenceDto) => void;
  onSelectDay: (day: Dayjs) => void;
  onCreateOnDay: (startIso: string, endIso: string) => void;
}

const HEADERS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'] as const;

export const CalendarMonthGrid: React.FC<CalendarMonthGridProps> = ({
  anchorDate,
  occurrences,
  tasks,
  showTasks,
  isAdmin,
  onSelectEvent,
  onSelectDay,
  onCreateOnDay,
}) => {
  const nowYmd = toVnDateParts(new Date()).ymd;

  const cells = useMemo(() => {
    const firstOfMonth = anchorDate.startOf('month');
    const gridStart = getVnMondayOfWeek(firstOfMonth);
    return Array.from({ length: 42 }, (_, idx) => gridStart.add(idx, 'day'));
  }, [anchorDate]);

  const { occsByYmd, tasksByYmd } = useMemo(() => {
    const oMap = new Map<string, MosCalendarOccurrenceDto[]>();
    const tMap = new Map<string, MosCalendarTaskOverlayItem[]>();

    for (const occ of occurrences) {
      const ymd = occ.occurrenceDate || toVnDateParts(occ.startAt).ymd;
      const list = oMap.get(ymd) || [];
      list.push(occ);
      oMap.set(ymd, list);
    }

    if (showTasks) {
      for (const t of tasks) {
        const ymd = toVnDateParts(t.dueAt).ymd;
        const list = tMap.get(ymd) || [];
        list.push(t);
        tMap.set(ymd, list);
      }
    }

    return { occsByYmd: oMap, tasksByYmd: tMap };
  }, [occurrences, tasks, showTasks]);

  const activeMonth = anchorDate.month();

  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 overflow-hidden">
      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900">
        {HEADERS.map((h) => (
          <div
            key={h}
            className="py-2.5 text-center text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400 border-r last:border-r-0 border-neutral-200 dark:border-neutral-800"
          >
            {h}
          </div>
        ))}
      </div>

      {/* 6x7 Grid */}
      <div className="grid grid-cols-7">
        {cells.map((day) => {
          const ymd = day.format('YYYY-MM-DD');
          const isCurrentMonth = day.month() === activeMonth;
          const isToday = ymd === nowYmd;
          const dayOccs = occsByYmd.get(ymd) || [];
          const dayTasks = tasksByYmd.get(ymd) || [];
          const visibleOccs = dayOccs.slice(0, 3);
          const overflowCount = Math.max(0, dayOccs.length - 3);

          return (
            <div
              key={ymd}
              onClick={() => {
                if (isAdmin) {
                  const start = fromVnDateParts(day.year(), day.month() + 1, day.date(), 9, 0, 0);
                  const end = new Date(start.getTime() + 60 * 60 * 1000);
                  onCreateOnDay(start.toISOString(), end.toISOString());
                } else {
                  onSelectDay(day);
                }
              }}
              className={`min-h-[106px] p-1.5 border-r border-b border-neutral-100 dark:border-neutral-900 transition-colors ${
                isCurrentMonth ? '' : 'bg-neutral-50/50 dark:bg-neutral-900/30 opacity-60'
              } ${isAdmin ? 'hover:bg-amber-500/5 cursor-pointer' : ''}`}
            >
              <div className="flex items-center justify-between mb-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectDay(day);
                  }}
                  className={`w-6 h-6 rounded-full text-xs font-bold inline-flex items-center justify-center tabular-nums cursor-pointer ${
                    isToday
                      ? 'bg-amber-500 text-black'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-800'
                  }`}
                >
                  {day.date()}
                </button>
                {dayTasks.length > 0 && (
                  <span
                    title={`${dayTasks.length} công việc đến hạn`}
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums"
                  >
                    <CheckCircle2 size={10} />
                    {dayTasks.length}
                  </span>
                )}
              </div>

              <div className="space-y-1">
                {visibleOccs.map((occ) => {
                  const cs = CALENDAR_COLOR_STYLES[occ.color] || CALENDAR_COLOR_STYLES.amber;
                  const s = toVnDateParts(occ.startAt);
                  const hm = occ.allDay
                    ? 'Cả ngày'
                    : `${String(s.hour).padStart(2, '0')}:${String(s.minute).padStart(2, '0')}`;
                  return (
                    <button
                      key={occ.occurrenceKey}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEvent(occ);
                      }}
                      className={`w-full text-left px-1.5 py-0.5 rounded-md border text-[11px] font-semibold truncate flex items-center gap-1 cursor-pointer ${cs.chipClass}`}
                    >
                      <span className="tabular-nums opacity-80 shrink-0">{hm}</span>
                      <span className="truncate">{occ.title}</span>
                      {occ.recurrenceFreq !== 'NONE' && <Repeat size={9} className="shrink-0 opacity-75" />}
                    </button>
                  );
                })}
                {overflowCount > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDay(day);
                    }}
                    className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400 pl-1 hover:underline cursor-pointer tabular-nums"
                  >
                    +{overflowCount} lịch khác
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
