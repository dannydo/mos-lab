'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { DatePicker, TimePicker } from 'antd';
import { CalendarClock, CheckCircle2, Circle, ExternalLink, Flag, MessageSquare, Rocket, User, X } from 'lucide-react';
import { fromVnDateParts, toVnDateParts, type MosCalendarTaskOverlayItem } from '@mos-lab/shared';
import type { CalendarAnchorRect } from './calendar-types';

export interface CalendarTaskQuickPopoverProps {
  task: MosCalendarTaskOverlayItem | null;
  anchorRect?: CalendarAnchorRect | null;
  onClose: () => void;
  onToggleTaskDone: (task: MosCalendarTaskOverlayItem) => Promise<void> | void;
  onRescheduleTask: (task: MosCalendarTaskOverlayItem, nextDueIso: string | null) => Promise<void> | void;
  onJumpToTask: (task: MosCalendarTaskOverlayItem) => void;
}

function isoToVnDayjs(iso: string): Dayjs {
  const p = toVnDateParts(iso);
  return dayjs(
    `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
  );
}

function computeTaskPopoverStyle(anchorRect?: CalendarAnchorRect | null): React.CSSProperties {
  if (typeof window === 'undefined' || !anchorRect || window.innerWidth < 768) {
    return {};
  }
  const width = 372;
  const approxHeight = 360;
  const margin = 12;
  const preferRight = anchorRect.right + width + margin <= window.innerWidth;
  const left = preferRight ? anchorRect.right + margin : Math.max(margin, anchorRect.left - width - margin);
  const top = Math.max(64, Math.min(anchorRect.top, window.innerHeight - approxHeight - margin));
  return {
    position: 'fixed',
    top,
    left,
    width,
  };
}

export const CalendarTaskQuickPopover: React.FC<CalendarTaskQuickPopoverProps> = ({
  task,
  anchorRect,
  onClose,
  onToggleTaskDone,
  onRescheduleTask,
  onJumpToTask,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [dateVal, setDateVal] = useState<Dayjs>(() => dayjs());
  const [timeVal, setTimeVal] = useState<Dayjs>(() => dayjs().hour(17).minute(0));
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!task) return;
    if (task.dueAt) {
      const d = isoToVnDayjs(task.dueAt);
      setDateVal(d);
      setTimeVal(task.hasSpecificTime ? d : d.hour(17).minute(0));
    } else {
      const nowVn = toVnDateParts(new Date());
      const base = dayjs(`${nowVn.year}-${String(nowVn.month).padStart(2, '0')}-${String(nowVn.day).padStart(2, '0')}`);
      setDateVal(base);
      setTimeVal(base.hour(17).minute(0));
    }
  }, [task]);

  useEffect(() => {
    if (!task) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (cardRef.current?.contains(target)) return;
      if (target.closest('.ant-picker-dropdown') || target.closest('.ant-select-dropdown')) return;
      onClose();
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [task, onClose]);

  const floatingStyle = useMemo(() => computeTaskPopoverStyle(anchorRect), [anchorRect]);

  if (!task) return null;

  const isMission = task.source === 'MOS_MISSION';
  const isMobileOverlay = Object.keys(floatingStyle).length === 0;

  const handleSaveDeadline = async () => {
    if (isMission) return;
    setSubmitting(true);
    try {
      const nextIso = fromVnDateParts(
        dateVal.year(),
        dateVal.month() + 1,
        dateVal.date(),
        timeVal.hour(),
        timeVal.minute(),
        0
      ).toISOString();
      await onRescheduleTask(task, nextIso);
    } finally {
      setSubmitting(false);
    }
  };

  const applyPreset = async (daysToAdd: number | null, hour = 17, minute = 0) => {
    if (isMission) return;
    setSubmitting(true);
    try {
      if (daysToAdd === null) {
        await onRescheduleTask(task, null);
        return;
      }
      const nowParts = toVnDateParts(new Date());
      const base = dayjs(
        `${nowParts.year}-${String(nowParts.month).padStart(2, '0')}-${String(nowParts.day).padStart(2, '0')}`
      ).add(daysToAdd, 'day');
      const nextIso = fromVnDateParts(base.year(), base.month() + 1, base.date(), hour, minute, 0).toISOString();
      await onRescheduleTask(task, nextIso);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDone = async () => {
    if (isMission) return;
    setSubmitting(true);
    try {
      await onToggleTaskDone(task);
    } finally {
      setSubmitting(false);
    }
  };

  const dueSummary = task.dueAt
    ? (() => {
        const p = toVnDateParts(task.dueAt);
        const pad = (n: number) => String(n).padStart(2, '0');
        const dateStr = `${pad(p.day)}/${pad(p.month)}/${p.year}`;
        return task.hasSpecificTime ? `${dateStr} · ${pad(p.hour)}:${pad(p.minute)}` : `${dateStr} (Cả ngày)`;
      })()
    : 'Chưa đặt hạn';

  return (
    <div
      className={
        isMobileOverlay
          ? 'fixed inset-0 z-[1000] bg-black/45 flex items-center justify-center p-4'
          : 'pointer-events-none fixed inset-0 z-[1000]'
      }
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-label={`Chi tiết công việc: ${task.title}`}
        data-testid="calendar-task-quick-popover"
        style={floatingStyle}
        className="pointer-events-auto w-full max-w-[372px] rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#131926] shadow-2xl overflow-hidden text-neutral-900 dark:text-neutral-100"
      >
        {/* Header */}
        <div className="px-3.5 py-2.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2 bg-neutral-50/70 dark:bg-white/[0.03]">
          <div className="flex items-center gap-1.5 flex-wrap">
            {isMission ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-extrabold bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30">
                <Rocket size={11} />
                <span>mOS Mission</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-extrabold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                <CheckCircle2 size={11} />
                <span>Chat Task</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-200/70 dark:bg-white/10 text-neutral-700 dark:text-neutral-200">
              <Flag size={10} />
              <span>{task.priority}</span>
            </span>
            {isMission && task.missionStatus && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                {task.missionStatus}
              </span>
            )}
          </div>

          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-7 h-7 rounded-full inline-flex items-center justify-center text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 text-xs">
          <div>
            <h3
              className={`m-0 text-[14.5px] font-extrabold leading-snug ${
                task.done ? 'line-through text-neutral-400' : ''
              }`}
            >
              {task.title}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-600 dark:text-neutral-300 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <CalendarClock size={12} className="text-amber-500" />
                <span>{dueSummary}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <User size={12} className="text-neutral-400" />
                <span>{task.assigneeName}</span>
              </span>
            </div>
            {!isMission && task.conversationName && (
              <div className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                Nhóm: <span className="font-semibold">#{task.conversationName}</span>
              </div>
            )}
          </div>

          {!isMission && (
            <>
              {/* Toggle Done */}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleToggleDone()}
                className={`w-full h-9 px-3 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60 ${
                  task.done
                    ? 'border border-neutral-300 dark:border-neutral-700 hover:border-amber-500 text-neutral-700 dark:text-neutral-200'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-sm'
                }`}
              >
                {task.done ? <Circle size={14} /> : <CheckCircle2 size={14} />}
                <span>{task.done ? 'Mở lại công việc' : 'Đánh dấu hoàn thành'}</span>
              </button>

              {/* Reschedule Deadline Section */}
              <div className="pt-2.5 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
                <div className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">Đổi hạn hoàn thành</div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <DatePicker
                    value={dateVal}
                    onChange={(d) => d && setDateVal(d)}
                    format="DD/MM/YYYY"
                    allowClear={false}
                    size="small"
                    className="w-[122px]"
                  />
                  <TimePicker
                    value={timeVal}
                    onChange={(t) => t && setTimeVal(t)}
                    format="HH:mm"
                    minuteStep={15}
                    allowClear={false}
                    size="small"
                    className="w-[88px]"
                  />
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSaveDeadline()}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    Lưu hạn
                  </button>
                </div>

                {/* Quick Reschedule Presets */}
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void applyPreset(0, 17, 0)}
                    className="px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700 text-[10.5px] font-semibold hover:border-amber-500 cursor-pointer"
                  >
                    Hôm nay 17:00
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void applyPreset(1, 9, 0)}
                    className="px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700 text-[10.5px] font-semibold hover:border-amber-500 cursor-pointer"
                  >
                    Ngày mai 09:00
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void applyPreset(7, 9, 0)}
                    className="px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700 text-[10.5px] font-semibold hover:border-amber-500 cursor-pointer"
                  >
                    Tuần sau
                  </button>
                  {task.dueAt && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void applyPreset(null)}
                      className="px-2 py-0.5 rounded-md border border-rose-500/30 text-rose-600 dark:text-rose-400 text-[10.5px] font-semibold hover:bg-rose-500/10 cursor-pointer"
                    >
                      Bỏ hạn
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Jump */}
        <div className="px-3.5 py-2.5 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/70 dark:bg-white/[0.03] flex justify-end">
          <button
            type="button"
            onClick={() => {
              onClose();
              onJumpToTask(task);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 dark:bg-white/10 hover:bg-neutral-800 dark:hover:bg-white/15 text-white text-xs font-bold cursor-pointer"
          >
            {isMission ? <ExternalLink size={13} /> : <MessageSquare size={13} />}
            <span>{isMission ? 'Mở trong mOS Mission' : 'Mở trong mOS Chat'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
