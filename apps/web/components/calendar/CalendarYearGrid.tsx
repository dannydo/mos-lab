'use client';

import React, { useMemo, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { CheckCircle2, Rocket, X } from 'lucide-react';
import { toVnDateParts, type MosCalendarOccurrenceDto, type MosCalendarTaskOverlayItem } from '@mos-lab/shared';
import type { CalendarAnchorRect } from './calendar-types';
import { CALENDAR_COLOR_STYLES, getVnMondayOfWeek } from './calendar-ui-helpers';

export interface CalendarYearGridProps {
  year: number;
  occurrences: MosCalendarOccurrenceDto[];
  tasks?: MosCalendarTaskOverlayItem[];
  showTasks?: boolean;
  onSelectDay: (day: Dayjs) => void;
  onSelectEvent: (occ: MosCalendarOccurrenceDto, anchorRect?: CalendarAnchorRect) => void;
  onSelectTask?: (task: MosCalendarTaskOverlayItem, anchorRect?: CalendarAnchorRect) => void;
}

const MINI_WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

export const CalendarYearGrid: React.FC<CalendarYearGridProps> = ({
  year,
  occurrences,
  tasks = [],
  showTasks = true,
  onSelectDay,
  onSelectEvent,
  onSelectTask,
}) => {
  const nowYmd = toVnDateParts(new Date()).ymd;
  const [selectedDayPopup, setSelectedDayPopup] = useState<{ day: Dayjs; ymd: string } | null>(null);

  const { occsByYmd, tasksByYmd } = useMemo(() => {
    const oMap = new Map<string, MosCalendarOccurrenceDto[]>();
    const tMap = new Map<string, MosCalendarTaskOverlayItem[]>();
    for (const occ of occurrences) {
      const ymd = occ.occurrenceDate || toVnDateParts(occ.startAt).ymd;
      const list = oMap.get(ymd) || [];
      list.push(occ);
      oMap.set(ymd, list);
    }
    for (const t of tasks) {
      if (!t.dueAt) continue;
      if (t.source !== 'MOS_MISSION' && !showTasks) continue;
      const ymd = toVnDateParts(t.dueAt).ymd;
      const list = tMap.get(ymd) || [];
      list.push(t);
      tMap.set(ymd, list);
    }
    return { occsByYmd: oMap, tasksByYmd: tMap };
  }, [occurrences, tasks, showTasks]);

  const months = useMemo(
    () =>
      Array.from({ length: 12 }, (_, mIdx) => {
        const firstDay = dayjs(`${year}-${String(mIdx + 1).padStart(2, '0')}-01`);
        const gridStart = getVnMondayOfWeek(firstDay);
        const days = Array.from({ length: 42 }, (_, idx) => gridStart.add(idx, 'day'));
        return { monthIndex: mIdx, firstDay, days };
      }),
    [year]
  );

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0b0f17] p-4 sm:p-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 max-w-7xl mx-auto">
        {months.map(({ monthIndex, days }) => (
          <div
            key={monthIndex}
            className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0e131f] p-3.5"
          >
            <div className="text-xs font-extrabold text-neutral-900 dark:text-neutral-100 mb-2 pl-1 tabular-nums">
              Tháng {monthIndex + 1}
            </div>

            <div className="grid grid-cols-7 gap-y-0.5 text-center">
              {MINI_WEEKDAYS.map((w) => (
                <div key={w} className="text-[10px] font-bold text-neutral-400 py-0.5">
                  {w}
                </div>
              ))}
              {days.map((d) => {
                const ymd = d.format('YYYY-MM-DD');
                const inMonth = d.month() === monthIndex;
                const isToday = ymd === nowYmd;
                const dayOccs = occsByYmd.get(ymd) || [];
                const dayTasks = tasksByYmd.get(ymd) || [];
                const hasEvents = inMonth && dayOccs.length > 0;
                const hasOnlyTasks = inMonth && !hasEvents && dayTasks.length > 0;
                return (
                  <button
                    key={ymd}
                    type="button"
                    onClick={() => {
                      if (dayOccs.length > 0 || dayTasks.length > 0) {
                        setSelectedDayPopup({ day: d, ymd });
                      } else {
                        onSelectDay(d);
                      }
                    }}
                    className={`w-7 h-7 mx-auto rounded-full text-[11px] font-semibold tabular-nums inline-flex flex-col items-center justify-center relative cursor-pointer transition-colors ${
                      !inMonth
                        ? 'text-neutral-400 opacity-30'
                        : isToday
                          ? 'bg-amber-500 text-black font-extrabold'
                          : hasEvents
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-500/25'
                            : hasOnlyTasks
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-500/25'
                              : 'text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-white/10'
                    }`}
                  >
                    <span>{d.date()}</span>
                    {hasEvents && !isToday && (
                      <span className="w-1 h-1 rounded-full bg-amber-500 absolute bottom-0.5" aria-hidden="true" />
                    )}
                    {hasOnlyTasks && !isToday && (
                      <span className="w-1 h-1 rounded-full bg-emerald-500 absolute bottom-0.5" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Day Summary Popover in Year View */}
      {selectedDayPopup && (
        <div
          className="fixed inset-0 z-40 bg-black/35 flex items-center justify-center p-4"
          onClick={() => setSelectedDayPopup(null)}
        >
          <div
            role="dialog"
            aria-label="Lịch hẹn & công việc trong ngày"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#131926] shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-2">
              <div className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums">
                Ngày {selectedDayPopup.day.format('DD/MM/YYYY')}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectDay(selectedDayPopup.day);
                    setSelectedDayPopup(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/25 cursor-pointer"
                >
                  Xem ngày này
                </button>
                <button
                  type="button"
                  aria-label="Đóng"
                  onClick={() => setSelectedDayPopup(null)}
                  className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {(occsByYmd.get(selectedDayPopup.ymd) || []).map((occ) => {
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
                      const rect = e.currentTarget.getBoundingClientRect();
                      setSelectedDayPopup(null);
                      onSelectEvent(occ, rect);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-2 cursor-pointer ${cs.chipClass}`}
                  >
                    <span className="tabular-nums opacity-80 shrink-0">{hm}</span>
                    <span className="truncate">{occ.title}</span>
                  </button>
                );
              })}
              {(tasksByYmd.get(selectedDayPopup.ymd) || []).map((t) => {
                const isMission = t.source === 'MOS_MISSION';
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setSelectedDayPopup(null);
                      onSelectTask?.(t, rect);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                      isMission
                        ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : 'border-dashed border-emerald-500/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    } ${t.done ? 'line-through opacity-60' : ''}`}
                  >
                    {isMission ? (
                      <Rocket size={12} className="shrink-0" />
                    ) : (
                      <CheckCircle2 size={12} className="shrink-0" />
                    )}
                    <span className="truncate">{t.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
