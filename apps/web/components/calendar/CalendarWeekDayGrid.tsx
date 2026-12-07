'use client';

import React, { useMemo, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { CheckCircle2, PhoneCall, Repeat, Video } from 'lucide-react';
import {
  fromVnDateParts,
  toVnDateParts,
  type MosCalendarOccurrenceDto,
  type MosCalendarTaskOverlayItem,
} from '@mos-lab/shared';
import { CALENDAR_COLOR_STYLES, formatVnEventTimeRange, VN_WEEKDAY_SHORT } from './calendar-ui-helpers';

export interface CalendarWeekDayGridProps {
  days: Dayjs[]; // 1 day for Day view, 7 days for Week view
  occurrences: MosCalendarOccurrenceDto[];
  tasks: MosCalendarTaskOverlayItem[];
  showTasks: boolean;
  isAdmin: boolean;
  onSelectEvent: (occ: MosCalendarOccurrenceDto) => void;
  onCreateSlot: (startIso: string, endIso: string) => void;
  onMoveOrResizeEvent: (occ: MosCalendarOccurrenceDto, nextStartIso: string, nextEndIso: string) => void;
}

const START_HOUR = 6;
const END_HOUR = 22;
const HOUR_HEIGHT_PX = 56;
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);

interface PositionedOcc {
  occ: MosCalendarOccurrenceDto;
  topPx: number;
  heightPx: number;
  colIndex: number;
  colCount: number;
}

function layoutDayOccurrences(dayOccs: MosCalendarOccurrenceDto[]): PositionedOcc[] {
  const sorted = [...dayOccs].sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  const items = sorted.map((occ) => {
    const s = toVnDateParts(occ.startAt);
    const e = toVnDateParts(occ.endAt);
    const startMins = Math.max(START_HOUR * 60, s.hour * 60 + s.minute);
    const endMins = Math.min((END_HOUR + 1) * 60, Math.max(startMins + 25, e.hour * 60 + e.minute));
    return {
      occ,
      startMins,
      endMins,
      topPx: ((startMins - START_HOUR * 60) / 60) * HOUR_HEIGHT_PX,
      heightPx: Math.max(24, ((endMins - startMins) / 60) * HOUR_HEIGHT_PX),
    };
  });

  // Simple sweep-line column assignment for overlapping events
  const columnsEnd: number[] = [];
  const placed: Array<PositionedOcc & { startMins: number; endMins: number }> = [];

  for (const item of items) {
    let colIdx = columnsEnd.findIndex((endM) => endM <= item.startMins);
    if (colIdx === -1) {
      colIdx = columnsEnd.length;
      columnsEnd.push(item.endMins);
    } else {
      columnsEnd[colIdx] = item.endMins;
    }
    placed.push({ ...item, colIndex: colIdx, colCount: 1 });
  }

  for (let i = 0; i < placed.length; i += 1) {
    let maxCol = placed[i].colIndex + 1;
    for (let j = 0; j < placed.length; j += 1) {
      if (placed[j].startMins < placed[i].endMins && placed[j].endMins > placed[i].startMins) {
        maxCol = Math.max(maxCol, placed[j].colIndex + 1);
      }
    }
    placed[i].colCount = maxCol;
  }

  return placed;
}

export const CalendarWeekDayGrid: React.FC<CalendarWeekDayGridProps> = ({
  days,
  occurrences,
  tasks,
  showTasks,
  isAdmin,
  onSelectEvent,
  onCreateSlot,
  onMoveOrResizeEvent,
}) => {
  const [draggingOcc, setDraggingOcc] = useState<MosCalendarOccurrenceDto | null>(null);
  const nowParts = toVnDateParts(new Date());
  const nowMins = nowParts.hour * 60 + nowParts.minute;
  const showNowLine = nowMins >= START_HOUR * 60 && nowMins <= (END_HOUR + 1) * 60;
  const nowTopPx = ((nowMins - START_HOUR * 60) / 60) * HOUR_HEIGHT_PX;

  const { allDayByYmd, timedByYmd, tasksByYmd } = useMemo(() => {
    const allDayMap = new Map<string, MosCalendarOccurrenceDto[]>();
    const timedMap = new Map<string, MosCalendarOccurrenceDto[]>();
    const taskMap = new Map<string, MosCalendarTaskOverlayItem[]>();

    for (const occ of occurrences) {
      const ymd = occ.occurrenceDate || toVnDateParts(occ.startAt).ymd;
      const target = occ.allDay ? allDayMap : timedMap;
      const list = target.get(ymd) || [];
      list.push(occ);
      target.set(ymd, list);
    }

    if (showTasks) {
      for (const task of tasks) {
        const ymd = toVnDateParts(task.dueAt).ymd;
        const list = taskMap.get(ymd) || [];
        list.push(task);
        taskMap.set(ymd, list);
      }
    }

    return { allDayByYmd: allDayMap, timedByYmd: timedMap, tasksByYmd: taskMap };
  }, [occurrences, tasks, showTasks]);

  const handleDropOnSlot = (day: Dayjs, hour: number) => {
    if (!isAdmin || !draggingOcc) return;
    const durationMs = Math.max(
      30 * 60 * 1000,
      new Date(draggingOcc.endAt).getTime() - new Date(draggingOcc.startAt).getTime()
    );
    const startDate = fromVnDateParts(day.year(), day.month() + 1, day.date(), hour, 0, 0);
    const endDate = new Date(startDate.getTime() + durationMs);
    onMoveOrResizeEvent(draggingOcc, startDate.toISOString(), endDate.toISOString());
    setDraggingOcc(null);
  };

  const handleQuickExtend30m = (e: React.MouseEvent, occ: MosCalendarOccurrenceDto) => {
    e.stopPropagation();
    if (!isAdmin) return;
    const nextEnd = new Date(new Date(occ.endAt).getTime() + 30 * 60 * 1000);
    onMoveOrResizeEvent(occ, occ.startAt, nextEnd.toISOString());
  };

  return (
    <div className="flex flex-col rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 overflow-hidden">
      {/* Sticky Day Header Row */}
      <div className="flex border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-900/90">
        <div className="w-14 sm:w-16 shrink-0 py-2.5 text-center text-[10px] font-bold text-neutral-400 border-r border-neutral-200 dark:border-neutral-800">
          GMT+7
        </div>
        <div className="flex-1 grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const ymd = d.format('YYYY-MM-DD');
            const isToday = ymd === nowParts.ymd;
            const allDayItems = allDayByYmd.get(ymd) || [];
            const dayTasks = tasksByYmd.get(ymd) || [];

            return (
              <div
                key={ymd}
                className="px-2 py-2 border-r last:border-r-0 border-neutral-200 dark:border-neutral-800 min-w-0"
              >
                <div className="flex flex-col items-center">
                  <span
                    className={`text-[11px] font-bold uppercase ${
                      isToday ? 'text-amber-500' : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {VN_WEEKDAY_SHORT[d.day()]}
                  </span>
                  <span
                    className={`mt-0.5 w-8 h-8 rounded-full inline-flex items-center justify-center text-sm font-extrabold tabular-nums ${
                      isToday ? 'bg-amber-500 text-black' : 'text-neutral-900 dark:text-neutral-100'
                    }`}
                  >
                    {d.date()}
                  </span>
                </div>

                {/* All-day events + Task overlays */}
                {(allDayItems.length > 0 || dayTasks.length > 0) && (
                  <div className="mt-1.5 space-y-1">
                    {allDayItems.map((occ) => {
                      const cs = CALENDAR_COLOR_STYLES[occ.color] || CALENDAR_COLOR_STYLES.amber;
                      return (
                        <button
                          key={occ.occurrenceKey}
                          type="button"
                          onClick={() => onSelectEvent(occ)}
                          className={`w-full text-left px-1.5 py-0.5 rounded text-[10.5px] font-semibold truncate border cursor-pointer ${cs.chipClass}`}
                        >
                          {occ.title}
                        </button>
                      );
                    })}
                    {dayTasks.map((t) => (
                      <div
                        key={t.id}
                        title={`Công việc: ${t.title} (#${t.conversationName})`}
                        className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium truncate border border-dashed border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ${
                          t.done ? 'line-through opacity-60' : ''
                        }`}
                      >
                        <CheckCircle2 size={10} className="shrink-0" />
                        <span className="truncate">{t.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Scrollable Hourly Body */}
      <div className="flex overflow-y-auto max-h-[640px] relative">
        {/* Time Gutter */}
        <div className="w-14 sm:w-16 shrink-0 border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/40 dark:bg-neutral-900/40 select-none">
          {HOURS.map((h) => (
            <div
              key={h}
              style={{ height: `${HOUR_HEIGHT_PX}px` }}
              className="relative pr-2 text-right text-[11px] font-medium text-neutral-400 tabular-nums"
            >
              <span className="-top-2 relative">{String(h).padStart(2, '0')}:00</span>
            </div>
          ))}
        </div>

        {/* Day Columns */}
        <div className="flex-1 grid relative" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const ymd = d.format('YYYY-MM-DD');
            const isToday = ymd === nowParts.ymd;
            const dayOccs = timedByYmd.get(ymd) || [];
            const positioned = layoutDayOccurrences(dayOccs);

            return (
              <div
                key={ymd}
                className="relative border-r last:border-r-0 border-neutral-200 dark:border-neutral-800 min-w-0"
              >
                {/* Hour Slots */}
                {HOURS.map((h) => (
                  <div
                    key={h}
                    style={{ height: `${HOUR_HEIGHT_PX}px` }}
                    onClick={() => {
                      if (!isAdmin) return;
                      const s = fromVnDateParts(d.year(), d.month() + 1, d.date(), h, 0, 0);
                      const e = new Date(s.getTime() + 60 * 60 * 1000);
                      onCreateSlot(s.toISOString(), e.toISOString());
                    }}
                    onDragOver={(e) => {
                      if (isAdmin && draggingOcc) e.preventDefault();
                    }}
                    onDrop={() => handleDropOnSlot(d, h)}
                    className={`border-b border-neutral-100 dark:border-neutral-900 transition-colors ${
                      isAdmin ? 'hover:bg-amber-500/5 cursor-pointer' : ''
                    }`}
                  />
                ))}

                {/* Current Time Red Line */}
                {isToday && showNowLine && (
                  <div
                    style={{ top: `${nowTopPx}px` }}
                    className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                  >
                    <span className="w-2.5 h-2.5 -ml-1.5 rounded-full bg-rose-500" />
                    <div className="flex-1 h-[2px] bg-rose-500" />
                  </div>
                )}

                {/* Event Blocks */}
                {positioned.map(({ occ, topPx, heightPx, colIndex, colCount }) => {
                  const cs = CALENDAR_COLOR_STYLES[occ.color] || CALENDAR_COLOR_STYLES.amber;
                  const widthPct = 100 / colCount;
                  const leftPct = colIndex * widthPct;
                  return (
                    <div
                      key={occ.occurrenceKey}
                      draggable={isAdmin && !occ.allDay}
                      onDragStart={() => setDraggingOcc(occ)}
                      onDragEnd={() => setDraggingOcc(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEvent(occ);
                      }}
                      style={{
                        top: `${topPx + 1}px`,
                        height: `${heightPx - 2}px`,
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                      }}
                      className={`group absolute z-10 rounded-lg px-2 py-1 shadow-sm overflow-hidden cursor-pointer transition-shadow hover:shadow-md ${cs.blockClass}`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] font-bold leading-tight">
                        <span className="truncate">{occ.title}</span>
                        <span className="shrink-0 flex items-center gap-0.5 opacity-80">
                          {occ.recurrenceFreq !== 'NONE' && <Repeat size={10} />}
                          {occ.locationType === 'MOS_VOICE_CALL' && <PhoneCall size={10} />}
                          {occ.locationType === 'ONLINE_LINK' && <Video size={10} />}
                        </span>
                      </div>
                      {heightPx >= 36 && (
                        <div className="text-[10px] opacity-85 truncate tabular-nums mt-0.5">
                          {formatVnEventTimeRange(occ.startAt, occ.endAt, occ.allDay)}
                        </div>
                      )}
                      {isAdmin && heightPx >= 42 && (
                        <button
                          type="button"
                          title="Kéo dài thêm 30 phút"
                          onClick={(e) => handleQuickExtend30m(e, occ)}
                          className="opacity-0 group-hover:opacity-100 absolute bottom-0 left-0 right-0 h-2 bg-black/15 dark:bg-white/15 cursor-ns-resize transition-opacity"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
