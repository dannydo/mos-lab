'use client';

import React from 'react';
import { Tooltip } from 'antd';
import { AlertTriangle, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import {
  fromVnDateParts,
  toVnDateParts,
  type MosCalendarAttendeeAvailability,
  type MosCalendarConflictItem,
  type MosCalendarSuggestedSlot,
} from '@mos-lab/shared';

const TIMELINE_START_HOUR = 8;
const TIMELINE_END_HOUR = 21;
const TIMELINE_SPAN_MINS = (TIMELINE_END_HOUR - TIMELINE_START_HOUR) * 60;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatHmVn(iso: string): string {
  const p = toVnDateParts(iso);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

function computeBarPercent(
  startIso: string,
  endIso: string,
  dayReferenceIso?: string | null
): { leftPct: number; widthPct: number } | null {
  const refParts = toVnDateParts(dayReferenceIso || startIso);
  const windowStartMs = fromVnDateParts(
    refParts.year,
    refParts.month,
    refParts.day,
    TIMELINE_START_HOUR,
    0,
    0
  ).getTime();
  const windowEndMs = fromVnDateParts(refParts.year, refParts.month, refParts.day, TIMELINE_END_HOUR, 0, 0).getTime();
  const totalMs = TIMELINE_SPAN_MINS * 60 * 1000;

  const sMs = new Date(startIso).getTime();
  const eMs = new Date(endIso).getTime();
  if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs <= windowStartMs || sMs >= windowEndMs) {
    return null;
  }

  const clampedStart = Math.max(sMs, windowStartMs);
  const clampedEnd = Math.min(eMs, windowEndMs);
  const leftPct = ((clampedStart - windowStartMs) / totalMs) * 100;
  const widthPct = Math.max(2, ((clampedEnd - clampedStart) / totalMs) * 100);
  return { leftPct, widthPct };
}

export interface CalendarAvailabilityPanelProps {
  checking?: boolean;
  conflicts: MosCalendarConflictItem[];
  attendeeAvailability: MosCalendarAttendeeAvailability[];
  suggestedSlots: MosCalendarSuggestedSlot[];
  requestedStartAt?: string | null;
  requestedEndAt?: string | null;
  allDay?: boolean;
  compact?: boolean;
  onSelectSuggestedSlot?: (slot: MosCalendarSuggestedSlot) => void;
}

export const CalendarAvailabilityPanel: React.FC<CalendarAvailabilityPanelProps> = ({
  checking,
  conflicts,
  attendeeAvailability,
  suggestedSlots,
  requestedStartAt,
  requestedEndAt,
  allDay,
  compact = false,
  onSelectSuggestedSlot,
}) => {
  if (allDay) {
    return (
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/50 px-2.5 py-2 text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
        <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
        <span>Lịch Cả ngày không chặn khung giờ có sẵn của người tham gia.</span>
      </div>
    );
  }

  if (!checking && attendeeAvailability.length === 0 && conflicts.length === 0) {
    return null;
  }

  const hasBusyTimeline = attendeeAvailability.some((a) => a.busyBlocks.length > 0);
  const showTimeline = !compact ? attendeeAvailability.length > 0 : hasBusyTimeline;
  const proposedBar =
    requestedStartAt && requestedEndAt ? computeBarPercent(requestedStartAt, requestedEndAt, requestedStartAt) : null;

  return (
    <div
      data-testid="calendar-availability-panel"
      className={`rounded-xl border p-2.5 space-y-2 text-xs ${
        conflicts.length > 0
          ? 'border-rose-500/40 bg-rose-500/[0.07] dark:bg-rose-500/10'
          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/50'
      }`}
    >
      {/* Status & Per-attendee Rảnh/Bận badges */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-neutral-600 dark:text-neutral-300 mr-0.5">
          <Clock size={12} className={conflicts.length > 0 ? 'text-rose-500' : 'text-emerald-500'} />
          <span>{checking ? 'Đang kiểm tra lịch...' : 'Trạng thái rảnh/bận:'}</span>
        </span>
        {attendeeAvailability.map((att) => {
          const isBusy = att.status === 'BUSY';
          return (
            <span
              key={att.staffId}
              data-testid={`availability-badge-${att.staffId}`}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums border ${
                isBusy
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <span>{att.staffName}</span>
              <span>·</span>
              <span>{isBusy ? `Bận (${att.conflictingCount})` : 'Rảnh'}</span>
            </span>
          );
        })}
      </div>

      {/* Conflict details */}
      {conflicts.length > 0 && (
        <div className="space-y-1 text-[11.5px] text-rose-700 dark:text-rose-300">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle size={13} className="shrink-0" />
            <span>Trùng lịch ngay lúc này ({conflicts.length}):</span>
          </div>
          {conflicts.slice(0, compact ? 2 : 4).map((c, idx) => (
            <div key={`${c.staffId}-${c.conflictingEventId}-${idx}`} className="pl-5 tabular-nums truncate">
              • <strong>{c.staffName}</strong>:{' '}
              {c.isPrivateMasked ? 'Đang bận (lịch riêng tư)' : `“${c.conflictingTitle}”`} ({formatHmVn(c.startAt)}–
              {formatHmVn(c.endAt)})
            </div>
          ))}
        </div>
      )}

      {/* Compact Daily Free/Busy Mini-Timeline (08:00–21:00 VN) */}
      {showTimeline && (
        <div className="space-y-1 pt-0.5">
          <div className="flex items-center justify-between text-[10px] text-neutral-400 tabular-nums pl-[96px]">
            <span>08h</span>
            <span>12h</span>
            <span>16h</span>
            <span>20h</span>
          </div>
          <div className="space-y-1">
            {attendeeAvailability.slice(0, compact ? 4 : 6).map((att) => (
              <div key={`tl-${att.staffId}`} className="flex items-center gap-2">
                <span className="w-[88px] shrink-0 truncate text-[10.5px] font-medium text-neutral-600 dark:text-neutral-300">
                  {att.staffName}
                </span>
                <div className="relative flex-1 h-3 rounded bg-neutral-200/80 dark:bg-neutral-800 overflow-hidden">
                  {proposedBar && (
                    <div
                      title={`Khung giờ đang chọn: ${requestedStartAt ? formatHmVn(requestedStartAt) : ''}–${requestedEndAt ? formatHmVn(requestedEndAt) : ''}`}
                      style={{ left: `${proposedBar.leftPct}%`, width: `${proposedBar.widthPct}%` }}
                      className={`absolute top-0 bottom-0 border-x ${
                        conflicts.length > 0
                          ? 'bg-amber-400/25 border-amber-500/80'
                          : 'bg-emerald-500/20 border-emerald-500/70'
                      }`}
                    />
                  )}
                  {att.busyBlocks.map((block, bIdx) => {
                    const bar = computeBarPercent(block.startAt, block.endAt, requestedStartAt);
                    if (!bar) return null;
                    const tooltipText = `${block.isPrivateMasked ? 'Đang bận (lịch riêng tư)' : block.title} · ${formatHmVn(block.startAt)}–${formatHmVn(block.endAt)}`;
                    return (
                      <Tooltip key={`${att.staffId}-b-${bIdx}`} title={tooltipText}>
                        <div
                          style={{ left: `${bar.leftPct}%`, width: `${bar.widthPct}%` }}
                          className={`absolute top-0.5 bottom-0.5 rounded-sm ${
                            block.isConflicting ? 'bg-rose-500' : 'bg-rose-400/70 dark:bg-rose-500/60'
                          }`}
                        />
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1-Click Suggested Free Times */}
      {conflicts.length > 0 && suggestedSlots.length > 0 && onSelectSuggestedSlot && (
        <div className="pt-1 space-y-1">
          <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <Sparkles size={12} />
            <span>Gợi ý giờ trống gần nhất (bấm chọn ngay):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {suggestedSlots.map((slot) => (
              <button
                key={`${slot.startAt}-${slot.endAt}`}
                type="button"
                onClick={() => onSelectSuggestedSlot(slot)}
                className="px-2 py-0.5 rounded-lg border border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold tabular-nums cursor-pointer transition-colors"
              >
                {slot.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
