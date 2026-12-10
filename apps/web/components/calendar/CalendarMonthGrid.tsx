'use client';

import React, { useMemo, useState } from 'react';
import type { Dayjs } from 'dayjs';
import { CheckCircle2, Circle, Repeat, Rocket, X } from 'lucide-react';
import {
  fromVnDateParts,
  toVnDateParts,
  type MosCalendarOccurrenceDto,
  type MosCalendarTaskOverlayItem,
} from '@mos-lab/shared';
import type { CalendarAnchorRect } from './calendar-types';
import { CALENDAR_COLOR_STYLES, getVnMondayOfWeek, VN_WEEKDAY_FULL } from './calendar-ui-helpers';

export interface CalendarMonthGridProps {
  anchorDate: Dayjs;
  occurrences: MosCalendarOccurrenceDto[];
  tasks: MosCalendarTaskOverlayItem[];
  showTasks: boolean;
  isAdmin: boolean;
  canCreate?: boolean;
  onSelectEvent: (occ: MosCalendarOccurrenceDto, anchorRect?: CalendarAnchorRect) => void;
  onSelectDay: (day: Dayjs) => void;
  onCreateOnDay: (startIso: string, endIso: string, anchorRect?: CalendarAnchorRect) => void;
  onMoveEventToDay?: (occ: MosCalendarOccurrenceDto, nextStartIso: string, nextEndIso: string) => void;
  onSelectTask?: (task: MosCalendarTaskOverlayItem, anchorRect?: CalendarAnchorRect) => void;
  onToggleTaskDone?: (task: MosCalendarTaskOverlayItem) => void;
  onRescheduleTask?: (task: MosCalendarTaskOverlayItem, nextDueIso: string) => void;
}

const HEADERS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'] as const;

export const CalendarMonthGrid: React.FC<CalendarMonthGridProps> = ({
  anchorDate,
  occurrences,
  tasks,
  showTasks,
  isAdmin,
  canCreate,
  onSelectEvent,
  onSelectDay,
  onCreateOnDay,
  onMoveEventToDay,
  onSelectTask,
  onToggleTaskDone,
  onRescheduleTask,
}) => {
  const allowCreate = canCreate ?? isAdmin;
  const nowYmd = toVnDateParts(new Date()).ymd;
  const [draggingOcc, setDraggingOcc] = useState<MosCalendarOccurrenceDto | null>(null);
  const [draggingTask, setDraggingTask] = useState<MosCalendarTaskOverlayItem | null>(null);
  const [overflowDay, setOverflowDay] = useState<{ day: Dayjs; ymd: string } | null>(null);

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

  const activeMonth = anchorDate.month();

  const handleDropOnDay = (targetDay: Dayjs) => {
    if (draggingTask && onRescheduleTask) {
      const p = draggingTask.dueAt ? toVnDateParts(draggingTask.dueAt) : null;
      const hour = draggingTask.hasSpecificTime && p ? p.hour : 17;
      const minute = draggingTask.hasSpecificTime && p ? p.minute : 0;
      const nextIso = fromVnDateParts(
        targetDay.year(),
        targetDay.month() + 1,
        targetDay.date(),
        hour,
        minute,
        0
      ).toISOString();
      onRescheduleTask(draggingTask, nextIso);
      setDraggingTask(null);
      return;
    }

    if (
      !draggingOcc ||
      !(draggingOcc.canEdit ?? isAdmin) ||
      draggingOcc.isPrivateMaskedForDelegate ||
      !onMoveEventToDay
    )
      return;
    const s = toVnDateParts(draggingOcc.startAt);
    const durationMs = Math.max(
      15 * 60 * 1000,
      new Date(draggingOcc.endAt).getTime() - new Date(draggingOcc.startAt).getTime()
    );
    const nextStart = fromVnDateParts(targetDay.year(), targetDay.month() + 1, targetDay.date(), s.hour, s.minute, 0);
    const nextEnd = new Date(nextStart.getTime() + durationMs);
    onMoveEventToDay(draggingOcc, nextStart.toISOString(), nextEnd.toISOString());
    setDraggingOcc(null);
  };

  const renderTaskChip = (t: MosCalendarTaskOverlayItem, compact = true) => {
    const isMission = t.source === 'MOS_MISSION';
    return (
      <div
        key={t.id}
        draggable={!isMission}
        onDragStart={() => setDraggingTask(t)}
        onDragEnd={() => setDraggingTask(null)}
        onClick={(e) => {
          e.stopPropagation();
          onSelectTask?.(t, e.currentTarget.getBoundingClientRect());
        }}
        className={`w-full text-left px-1.5 py-0.5 rounded-md border text-[10.5px] font-semibold truncate flex items-center gap-1 cursor-pointer ${
          isMission
            ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
            : 'border-dashed border-emerald-500/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        } ${t.done ? 'line-through opacity-60' : ''} ${compact ? '' : 'py-1.5 px-2.5 text-xs'}`}
      >
        {isMission ? (
          <Rocket size={10} className="shrink-0" />
        ) : (
          <button
            type="button"
            aria-label={`Hoàn thành ${t.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleTaskDone?.(t);
            }}
            className="shrink-0 hover:scale-110 cursor-pointer"
          >
            {t.done ? <CheckCircle2 size={10} /> : <Circle size={10} />}
          </button>
        )}
        <span className="truncate">{t.title}</span>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#0b0f17] overflow-hidden relative">
      <div className="grid grid-cols-7 shrink-0 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0e131f]">
        {HEADERS.map((h) => (
          <div
            key={h}
            className="py-2 text-center text-[11px] font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400 border-r last:border-r-0 border-neutral-200 dark:border-neutral-800"
          >
            {h}
          </div>
        ))}
      </div>

      <div className="flex-1 grid grid-cols-7 grid-rows-6 min-h-0">
        {cells.map((day) => {
          const ymd = day.format('YYYY-MM-DD');
          const isCurrentMonth = day.month() === activeMonth;
          const isToday = ymd === nowYmd;
          const dayOccs = occsByYmd.get(ymd) || [];
          const dayTasks = tasksByYmd.get(ymd) || [];
          const visibleOccs = dayOccs.slice(0, 3);
          const remainingSlots = Math.max(0, 3 - visibleOccs.length);
          const visibleTasks = dayTasks.slice(0, remainingSlots);
          const overflowCount = Math.max(
            0,
            dayOccs.length + dayTasks.length - (visibleOccs.length + visibleTasks.length)
          );

          return (
            <div
              key={ymd}
              onDragOver={(e) => {
                if (((draggingOcc?.canEdit ?? isAdmin) && draggingOcc) || draggingTask) e.preventDefault();
              }}
              onDrop={() => handleDropOnDay(day)}
              onClick={(e) => {
                if (allowCreate) {
                  const start = fromVnDateParts(day.year(), day.month() + 1, day.date(), 9, 0, 0);
                  const end = new Date(start.getTime() + 60 * 60 * 1000);
                  onCreateOnDay(start.toISOString(), end.toISOString(), e.currentTarget.getBoundingClientRect());
                } else {
                  setOverflowDay({ day, ymd });
                }
              }}
              className={`min-h-[84px] p-1 sm:p-1.5 border-r border-b border-neutral-200/80 dark:border-neutral-800/80 flex flex-col overflow-hidden transition-colors ${
                isCurrentMonth ? '' : 'bg-neutral-50/70 dark:bg-white/[0.02] opacity-55'
              } ${allowCreate ? 'hover:bg-amber-500/5 cursor-pointer' : ''}`}
            >
              <div className="flex items-center justify-between mb-1 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectDay(day);
                  }}
                  title={`Xem chi tiết ngày ${day.format('DD/MM/YYYY')}`}
                  className={`w-6 h-6 rounded-full text-[11px] font-bold inline-flex items-center justify-center tabular-nums cursor-pointer ${
                    isToday
                      ? 'bg-amber-500 text-black font-extrabold'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/10'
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

              <div className="space-y-0.5 flex-1 min-h-0 overflow-hidden">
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
                      draggable={(occ.canEdit ?? isAdmin) && !occ.isPrivateMaskedForDelegate && !occ.allDay}
                      onDragStart={() => setDraggingOcc(occ)}
                      onDragEnd={() => setDraggingOcc(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (occ.isPrivateMaskedForDelegate) return;
                        onSelectEvent(occ, e.currentTarget.getBoundingClientRect());
                      }}
                      className={`w-full text-left px-1.5 py-0.5 rounded border text-[10.5px] font-semibold truncate flex items-center gap-1 ${
                        occ.isPrivateMaskedForDelegate
                          ? 'cursor-not-allowed bg-neutral-200/80 dark:bg-neutral-800/80 border-neutral-300 dark:border-neutral-700 text-neutral-500'
                          : `cursor-pointer ${cs.chipClass} ${occ.status === 'PROPOSED' ? 'border-dashed' : ''}`
                      }`}
                    >
                      <span className="tabular-nums opacity-80 shrink-0">{hm}</span>
                      <span className="truncate">
                        {occ.status === 'PROPOSED' && !occ.isPrivateMaskedForDelegate ? `⏳ ${occ.title}` : occ.title}
                      </span>
                      {occ.recurrenceFreq !== 'NONE' && <Repeat size={9} className="shrink-0 opacity-75" />}
                    </button>
                  );
                })}
                {visibleTasks.map((t) => renderTaskChip(t, true))}
                {overflowCount > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOverflowDay({ day, ymd });
                    }}
                    className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400 pl-1 hover:underline cursor-pointer tabular-nums"
                  >
                    +{overflowCount} mục khác
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* In-place Day Overflow Popover */}
      {overflowDay && (
        <div
          className="fixed inset-0 z-40 bg-black/30 flex items-center justify-center p-4"
          onClick={() => setOverflowDay(null)}
        >
          <div
            role="dialog"
            aria-label="Danh sách lịch & công việc trong ngày"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#131926] shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-2">
              <div>
                <div className="text-[11px] font-bold uppercase text-neutral-400">
                  {VN_WEEKDAY_FULL[overflowDay.day.day()]}
                </div>
                <div className="text-lg font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {overflowDay.day.format('DD/MM/YYYY')}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectDay(overflowDay.day);
                    setOverflowDay(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/25 cursor-pointer"
                >
                  Xem ngày
                </button>
                <button
                  type="button"
                  aria-label="Đóng"
                  onClick={() => setOverflowDay(null)}
                  className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {(occsByYmd.get(overflowDay.ymd) || []).map((occ) => {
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
                      setOverflowDay(null);
                      onSelectEvent(occ, rect);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-2 cursor-pointer ${cs.chipClass}`}
                  >
                    <span className="tabular-nums opacity-80 shrink-0">{hm}</span>
                    <span className="truncate">{occ.title}</span>
                  </button>
                );
              })}
              {(tasksByYmd.get(overflowDay.ymd) || []).map((t) => renderTaskChip(t, false))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
