'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Dayjs } from 'dayjs';
import { CheckCircle2, Circle, PhoneCall, Repeat, Rocket, Video } from 'lucide-react';
import {
  fromVnDateParts,
  toVnDateParts,
  type MosCalendarOccurrenceDto,
  type MosCalendarTaskOverlayItem,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import { CalendarBlockAvatarStack } from './CalendarAttendeeAvatars';
import type { CalendarAnchorRect } from './calendar-types';
import { CALENDAR_COLOR_STYLES, formatVnEventTimeRange, VN_WEEKDAY_SHORT } from './calendar-ui-helpers';

export interface CalendarWeekDayGridProps {
  days: Dayjs[]; // 1 day (Day), 3 days (Mobile 3-Day), or 7 days (Week)
  occurrences: MosCalendarOccurrenceDto[];
  tasks: MosCalendarTaskOverlayItem[];
  showTasks: boolean;
  isAdmin: boolean;
  staffDirectory?: MosChatStaffMember[];
  onSelectEvent: (occ: MosCalendarOccurrenceDto, anchorRect?: CalendarAnchorRect) => void;
  onCreateSlot: (startIso: string, endIso: string, anchorRect?: CalendarAnchorRect) => void;
  onMoveOrResizeEvent: (occ: MosCalendarOccurrenceDto, nextStartIso: string, nextEndIso: string) => void;
  onSelectTask?: (task: MosCalendarTaskOverlayItem, anchorRect?: CalendarAnchorRect) => void;
  onToggleTaskDone?: (task: MosCalendarTaskOverlayItem) => void;
  onRescheduleTask?: (task: MosCalendarTaskOverlayItem, nextDueIso: string) => void;
}

const START_HOUR = 0;
const END_HOUR = 23;
const HOUR_HEIGHT_PX = 62;
const QUARTER_HEIGHT_PX = HOUR_HEIGHT_PX / 4;
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);

interface PositionedOcc {
  occ: MosCalendarOccurrenceDto;
  topPx: number;
  heightPx: number;
  colIndex: number;
  colCount: number;
}

interface SlotSelectState {
  dayIndex: number;
  anchorMin: number;
  currentMin: number;
}

interface ResizeState {
  occ: MosCalendarOccurrenceDto;
  startY: number;
  origEndMins: number;
  previewEndMins: number;
}

function snapToQuarterMinutes(mins: number): number {
  return Math.max(0, Math.min(24 * 60, Math.round(mins / 15) * 15));
}

function formatHm(totalMins: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, totalMins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function layoutDayOccurrences(dayOccs: MosCalendarOccurrenceDto[]): PositionedOcc[] {
  const sorted = [...dayOccs].sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  const items = sorted.map((occ) => {
    const s = toVnDateParts(occ.startAt);
    const e = toVnDateParts(occ.endAt);
    const startMins = Math.max(0, s.hour * 60 + s.minute);
    const rawEnd = e.ymd !== s.ymd ? 24 * 60 : e.hour * 60 + e.minute;
    const endMins = Math.min(24 * 60, Math.max(startMins + 25, rawEnd));
    return {
      occ,
      startMins,
      endMins,
      topPx: (startMins / 60) * HOUR_HEIGHT_PX,
      heightPx: Math.max(24, ((endMins - startMins) / 60) * HOUR_HEIGHT_PX),
    };
  });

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
  staffDirectory,
  onSelectEvent,
  onCreateSlot,
  onMoveOrResizeEvent,
  onSelectTask,
  onToggleTaskDone,
  onRescheduleTask,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const columnRefs = useRef<Array<HTMLDivElement | null>>([]);
  const didInitialScrollRef = useRef(false);

  const [draggingOcc, setDraggingOcc] = useState<MosCalendarOccurrenceDto | null>(null);
  const [draggingTask, setDraggingTask] = useState<MosCalendarTaskOverlayItem | null>(null);
  const [slotSelect, setSlotSelect] = useState<SlotSelectState | null>(null);
  const [resizing, setResizing] = useState<ResizeState | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const nowParts = useMemo(() => toVnDateParts(new Date(nowTick)), [nowTick]);
  const nowMins = nowParts.hour * 60 + nowParts.minute;
  const nowTopPx = (nowMins / 60) * HOUR_HEIGHT_PX;

  useEffect(() => {
    if (didInitialScrollRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const focusHour = nowParts.hour >= 7 && nowParts.hour <= 21 ? Math.max(0, nowParts.hour - 1.5) : 7.5;
    container.scrollTop = Math.round(focusHour * HOUR_HEIGHT_PX);
    didInitialScrollRef.current = true;
  }, [days.length, nowParts.hour]);

  const { allDayByYmd, timedByYmd, allDayTasksByYmd, timedTasksByYmd } = useMemo(() => {
    const allDayMap = new Map<string, MosCalendarOccurrenceDto[]>();
    const timedMap = new Map<string, MosCalendarOccurrenceDto[]>();
    const allDayTaskMap = new Map<string, MosCalendarTaskOverlayItem[]>();
    const timedTaskMap = new Map<string, MosCalendarTaskOverlayItem[]>();

    for (const occ of occurrences) {
      const ymd = occ.occurrenceDate || toVnDateParts(occ.startAt).ymd;
      const target = occ.allDay ? allDayMap : timedMap;
      const list = target.get(ymd) || [];
      list.push(occ);
      target.set(ymd, list);
    }

    for (const task of tasks) {
      if (!task.dueAt) continue;
      if (task.source !== 'MOS_MISSION' && !showTasks) continue;
      const p = toVnDateParts(task.dueAt);
      const isTimed = Boolean(task.hasSpecificTime);
      const target = isTimed ? timedTaskMap : allDayTaskMap;
      const list = target.get(p.ymd) || [];
      list.push(task);
      target.set(p.ymd, list);
    }

    return {
      allDayByYmd: allDayMap,
      timedByYmd: timedMap,
      allDayTasksByYmd: allDayTaskMap,
      timedTasksByYmd: timedTaskMap,
    };
  }, [occurrences, tasks, showTasks]);

  useEffect(() => {
    if (!slotSelect) return;
    const handleMove = (e: PointerEvent) => {
      const colEl = columnRefs.current[slotSelect.dayIndex];
      if (!colEl) return;
      const rect = colEl.getBoundingClientRect();
      const relY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const snappedMin = Math.floor(relY / QUARTER_HEIGHT_PX) * 15;
      setSlotSelect((prev) => (prev ? { ...prev, currentMin: snappedMin } : null));
    };

    const handleUp = () => {
      const sel = slotSelect;
      setSlotSelect(null);
      if (!sel || !isAdmin) return;
      const day = days[sel.dayIndex];
      if (!day) return;

      const minM = Math.min(sel.anchorMin, sel.currentMin);
      const maxM = Math.max(sel.anchorMin, sel.currentMin);
      const startMin = minM;
      const endMin = maxM - minM < 15 ? Math.min(24 * 60, startMin + 60) : Math.min(24 * 60, maxM + 15);

      const startDate = fromVnDateParts(
        day.year(),
        day.month() + 1,
        day.date(),
        Math.floor(startMin / 60),
        startMin % 60,
        0
      );
      const endDate = fromVnDateParts(day.year(), day.month() + 1, day.date(), Math.floor(endMin / 60), endMin % 60, 0);
      const colRect = columnRefs.current[sel.dayIndex]?.getBoundingClientRect();
      const topPx = (startMin / 60) * HOUR_HEIGHT_PX;
      const anchorRect: CalendarAnchorRect | undefined = colRect
        ? {
            top: colRect.top + topPx,
            bottom: colRect.top + (endMin / 60) * HOUR_HEIGHT_PX,
            left: colRect.left,
            right: colRect.right,
            width: colRect.width,
            height: Math.max(36, ((endMin - startMin) / 60) * HOUR_HEIGHT_PX),
          }
        : undefined;
      onCreateSlot(startDate.toISOString(), endDate.toISOString(), anchorRect);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [slotSelect, days, isAdmin, onCreateSlot]);

  useEffect(() => {
    if (!resizing) return;
    const handleMove = (e: PointerEvent) => {
      const deltaPx = e.clientY - resizing.startY;
      const deltaMins = snapToQuarterMinutes((deltaPx / HOUR_HEIGHT_PX) * 60);
      const s = toVnDateParts(resizing.occ.startAt);
      const startMins = s.hour * 60 + s.minute;
      const nextEnd = Math.min(24 * 60, Math.max(startMins + 15, resizing.origEndMins + deltaMins));
      setResizing((prev) => (prev ? { ...prev, previewEndMins: nextEnd } : null));
    };

    const handleUp = () => {
      const r = resizing;
      setResizing(null);
      if (!r || !isAdmin || r.previewEndMins === r.origEndMins) return;
      const s = toVnDateParts(r.occ.startAt);
      const nextEnd = fromVnDateParts(
        s.year,
        s.month,
        s.day,
        Math.floor(r.previewEndMins / 60),
        r.previewEndMins % 60,
        0
      );
      onMoveOrResizeEvent(r.occ, r.occ.startAt, nextEnd.toISOString());
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [resizing, isAdmin, onMoveOrResizeEvent]);

  const handleDropOnColumn = (e: React.DragEvent<HTMLDivElement>, day: Dayjs, dayIdx: number) => {
    e.preventDefault();
    const colEl = columnRefs.current[dayIdx];
    const rect = colEl?.getBoundingClientRect();
    const relY = rect ? Math.max(0, e.clientY - rect.top) : 9 * HOUR_HEIGHT_PX;
    const rawMins = Math.floor((relY / HOUR_HEIGHT_PX) * 60);
    const snappedMins = Math.min(23 * 60 + 45, Math.floor(rawMins / 15) * 15);
    const targetStart = fromVnDateParts(
      day.year(),
      day.month() + 1,
      day.date(),
      Math.floor(snappedMins / 60),
      snappedMins % 60,
      0
    );

    if (draggingTask && onRescheduleTask) {
      onRescheduleTask(draggingTask, targetStart.toISOString());
      setDraggingTask(null);
      return;
    }

    if (!isAdmin || !draggingOcc) return;
    const durationMs = Math.max(
      15 * 60 * 1000,
      new Date(draggingOcc.endAt).getTime() - new Date(draggingOcc.startAt).getTime()
    );
    const endDate = new Date(targetStart.getTime() + durationMs);
    onMoveOrResizeEvent(draggingOcc, targetStart.toISOString(), endDate.toISOString());
    setDraggingOcc(null);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#0b0f17] overflow-hidden">
      {/* Sticky Day Header + All-Day Strip */}
      <div className="flex shrink-0 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0e131f] z-20">
        <div className="w-14 sm:w-16 shrink-0 py-2.5 text-center text-[10px] font-bold text-neutral-400 border-r border-neutral-200 dark:border-neutral-800 flex flex-col justify-end">
          <span>GMT+7</span>
        </div>
        <div className="flex-1 grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const ymd = d.format('YYYY-MM-DD');
            const isToday = ymd === nowParts.ymd;
            const allDayItems = allDayByYmd.get(ymd) || [];
            const dayTasks = allDayTasksByYmd.get(ymd) || [];

            return (
              <div
                key={ymd}
                className="px-1.5 sm:px-2 py-2 border-r last:border-r-0 border-neutral-200 dark:border-neutral-800 min-w-0"
              >
                <div className="flex flex-col items-center">
                  <span
                    className={`text-[10.5px] font-bold uppercase ${
                      isToday ? 'text-amber-500' : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {VN_WEEKDAY_SHORT[d.day()]}
                  </span>
                  <span
                    className={`mt-0.5 w-8 h-8 rounded-full inline-flex items-center justify-center text-sm font-extrabold tabular-nums ${
                      isToday ? 'bg-amber-500 text-black shadow-sm' : 'text-neutral-900 dark:text-neutral-100'
                    }`}
                  >
                    {d.date()}
                  </span>
                </div>

                {(allDayItems.length > 0 || dayTasks.length > 0) && (
                  <div className="mt-1.5 space-y-1">
                    {allDayItems.map((occ) => {
                      const cs = CALENDAR_COLOR_STYLES[occ.color] || CALENDAR_COLOR_STYLES.amber;
                      return (
                        <button
                          key={occ.occurrenceKey}
                          type="button"
                          onClick={(e) => onSelectEvent(occ, e.currentTarget.getBoundingClientRect())}
                          className={`w-full text-left px-1.5 py-0.5 rounded text-[10.5px] font-semibold truncate border cursor-pointer ${cs.chipClass}`}
                        >
                          {occ.title}
                        </button>
                      );
                    })}
                    {dayTasks.map((t) => {
                      const isMission = t.source === 'MOS_MISSION';
                      return (
                        <div
                          key={t.id}
                          draggable={!isMission}
                          onDragStart={() => setDraggingTask(t)}
                          onDragEnd={() => setDraggingTask(null)}
                          onClick={(e) => onSelectTask?.(t, e.currentTarget.getBoundingClientRect())}
                          title={`${isMission ? 'mOS Mission' : 'Chat Task'}: ${t.title}`}
                          className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold truncate border cursor-pointer transition-colors ${
                            isMission
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
                              : 'border-dashed border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                          } ${t.done ? 'line-through opacity-60' : ''}`}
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
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Scrollable 24-Hour Body */}
      <div ref={scrollContainerRef} className="flex-1 flex overflow-y-auto relative min-h-0">
        {/* Time Gutter */}
        <div className="w-14 sm:w-16 shrink-0 border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/40 dark:bg-[#0e131f]/60 select-none">
          {HOURS.map((h) => (
            <div
              key={h}
              style={{ height: `${HOUR_HEIGHT_PX}px` }}
              className="relative pr-2 text-right text-[10.5px] font-medium text-neutral-400 tabular-nums"
            >
              {h > 0 && <span className="-top-2 relative">{String(h).padStart(2, '0')}:00</span>}
            </div>
          ))}
        </div>

        {/* Day Columns */}
        <div
          className="flex-1 grid relative"
          style={{
            gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
            height: `${HOURS.length * HOUR_HEIGHT_PX}px`,
          }}
        >
          {days.map((d, dayIdx) => {
            const ymd = d.format('YYYY-MM-DD');
            const isToday = ymd === nowParts.ymd;
            const dayOccs = timedByYmd.get(ymd) || [];
            const dayTimedTasks = timedTasksByYmd.get(ymd) || [];
            const positioned = layoutDayOccurrences(dayOccs);

            const isSelectingThisCol = slotSelect?.dayIndex === dayIdx;
            const selMinStart = isSelectingThisCol ? Math.min(slotSelect.anchorMin, slotSelect.currentMin) : 0;
            const selMinEnd = isSelectingThisCol
              ? Math.min(24 * 60, Math.max(slotSelect.anchorMin, slotSelect.currentMin) + 15)
              : 0;

            return (
              <div
                key={ymd}
                ref={(el) => {
                  columnRefs.current[dayIdx] = el;
                }}
                onDragOver={(e) => {
                  if ((isAdmin && draggingOcc) || draggingTask) e.preventDefault();
                }}
                onDrop={(e) => handleDropOnColumn(e, d, dayIdx)}
                onPointerDown={(e) => {
                  if (!isAdmin || e.button !== 0) return;
                  if ((e.target as HTMLElement).closest('[data-calendar-event-block="true"]')) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
                  const startMin = Math.floor(relY / QUARTER_HEIGHT_PX) * 15;
                  setSlotSelect({ dayIndex: dayIdx, anchorMin: startMin, currentMin: startMin });
                }}
                className={`relative border-r last:border-r-0 border-neutral-200 dark:border-neutral-800/80 min-w-0 select-none ${
                  isAdmin ? 'cursor-crosshair' : ''
                }`}
              >
                {HOURS.map((h) => (
                  <div
                    key={h}
                    style={{ height: `${HOUR_HEIGHT_PX}px` }}
                    className="border-b border-neutral-100 dark:border-neutral-800/60 pointer-events-none"
                  />
                ))}

                {/* Drag-to-Select Ghost Slot */}
                {isSelectingThisCol && (
                  <div
                    style={{
                      top: `${(selMinStart / 60) * HOUR_HEIGHT_PX}px`,
                      height: `${Math.max(20, ((selMinEnd - selMinStart) / 60) * HOUR_HEIGHT_PX)}px`,
                    }}
                    className="absolute left-1 right-1 z-20 rounded-lg border-2 border-amber-500 bg-amber-500/20 px-2 py-1 pointer-events-none"
                  >
                    <div className="text-[10.5px] font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                      {formatHm(selMinStart)} – {formatHm(selMinEnd)}
                    </div>
                  </div>
                )}

                {/* Live Current-Time Red Line */}
                {isToday && (
                  <div
                    style={{ top: `${nowTopPx}px` }}
                    className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                  >
                    <span className="w-2.5 h-2.5 -ml-1.5 rounded-full bg-rose-500 shadow" />
                    <div className="flex-1 h-[2px] bg-rose-500" />
                  </div>
                )}

                {/* Timed Event Blocks */}
                {positioned.map(({ occ, topPx, heightPx, colIndex, colCount }) => {
                  const cs = CALENDAR_COLOR_STYLES[occ.color] || CALENDAR_COLOR_STYLES.amber;
                  const widthPct = 100 / colCount;
                  const leftPct = colIndex * widthPct;
                  const isBeingResized = resizing?.occ.occurrenceKey === occ.occurrenceKey;
                  const sParts = toVnDateParts(occ.startAt);
                  const startMins = sParts.hour * 60 + sParts.minute;
                  const effectiveHeightPx = isBeingResized
                    ? Math.max(20, ((resizing.previewEndMins - startMins) / 60) * HOUR_HEIGHT_PX)
                    : heightPx;

                  return (
                    <div
                      key={occ.occurrenceKey}
                      data-calendar-event-block="true"
                      draggable={isAdmin && !occ.allDay && !isBeingResized}
                      onDragStart={() => setDraggingOcc(occ)}
                      onDragEnd={() => setDraggingOcc(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEvent(occ, e.currentTarget.getBoundingClientRect());
                      }}
                      style={{
                        top: `${topPx + 1}px`,
                        height: `${effectiveHeightPx - 2}px`,
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                      }}
                      className={`group absolute z-10 rounded-lg px-2 py-1 shadow-sm overflow-hidden cursor-pointer transition-shadow hover:shadow-md ${cs.blockClass}`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] font-bold leading-tight">
                        <span className="truncate">{occ.title}</span>
                        <span className="shrink-0 flex items-center gap-1 opacity-90">
                          {effectiveHeightPx < 46 && occ.attendees.length > 0 && (
                            <CalendarBlockAvatarStack
                              attendees={occ.attendees}
                              staffDirectory={staffDirectory}
                              compact
                              maxInvited={2}
                            />
                          )}
                          {occ.recurrenceFreq !== 'NONE' && <Repeat size={10} />}
                          {occ.locationType === 'MOS_VOICE_CALL' && <PhoneCall size={10} />}
                          {occ.locationType === 'ONLINE_LINK' && <Video size={10} />}
                        </span>
                      </div>
                      {effectiveHeightPx >= 34 && (
                        <div className="text-[10px] opacity-85 truncate tabular-nums mt-0.5">
                          {isBeingResized
                            ? `${formatHm(startMins)} – ${formatHm(resizing.previewEndMins)}`
                            : formatVnEventTimeRange(occ.startAt, occ.endAt, occ.allDay)}
                        </div>
                      )}
                      {effectiveHeightPx >= 46 && occ.attendees.length > 0 && (
                        <div className="mt-1">
                          <CalendarBlockAvatarStack
                            attendees={occ.attendees}
                            staffDirectory={staffDirectory}
                            compact={effectiveHeightPx < 68}
                            maxInvited={4}
                          />
                        </div>
                      )}
                      {isAdmin && (
                        <div
                          role="separator"
                          aria-orientation="horizontal"
                          title="Kéo cạnh dưới để đổi thời lượng"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            const endParts = toVnDateParts(occ.endAt);
                            const origEndMins =
                              endParts.ymd !== sParts.ymd ? 24 * 60 : endParts.hour * 60 + endParts.minute;
                            setResizing({
                              occ,
                              startY: e.clientY,
                              origEndMins,
                              previewEndMins: origEndMins,
                            });
                          }}
                          className="opacity-0 group-hover:opacity-100 absolute bottom-0 left-0 right-0 h-2 bg-black/20 dark:bg-white/25 cursor-ns-resize transition-opacity"
                        />
                      )}
                    </div>
                  );
                })}

                {/* Timed Chat Tasks rendered directly at their HH:mm slot */}
                {dayTimedTasks.map((t) => {
                  const tp = toVnDateParts(t.dueAt!);
                  const mins = tp.hour * 60 + tp.minute;
                  const topPx = Math.min((23 * 60 + 30) / 60, mins / 60) * HOUR_HEIGHT_PX;
                  return (
                    <div
                      key={t.id}
                      data-calendar-event-block="true"
                      draggable={t.source !== 'MOS_MISSION'}
                      onDragStart={() => setDraggingTask(t)}
                      onDragEnd={() => setDraggingTask(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTask?.(t, e.currentTarget.getBoundingClientRect());
                      }}
                      style={{ top: `${topPx + 1}px`, height: '26px' }}
                      title={`Task hạn ${formatHm(mins)}: ${t.title}`}
                      className={`absolute left-1 right-1 z-[15] rounded-lg px-2 py-0.5 border border-dashed border-emerald-500/70 bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-100 text-[10.5px] font-bold flex items-center gap-1.5 shadow-sm cursor-pointer hover:bg-emerald-500/25 ${
                        t.done ? 'line-through opacity-60' : ''
                      }`}
                    >
                      <button
                        type="button"
                        aria-label={`Hoàn thành ${t.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTaskDone?.(t);
                        }}
                        className="shrink-0 text-emerald-600 dark:text-emerald-300 hover:scale-110 cursor-pointer"
                      >
                        {t.done ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                      </button>
                      <span className="tabular-nums opacity-80 shrink-0">{formatHm(mins)}</span>
                      <span className="truncate">{t.title}</span>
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
