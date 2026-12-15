'use client';

import React, { useEffect, useRef, useState } from 'react';
import { App } from 'antd';
import {
  toVnDateParts,
  type MosCalendarAttendeeAvailability,
  type MosCalendarConflictItem,
  type MosCalendarSuggestedSlot,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatHmVn(iso: string): string {
  const p = toVnDateParts(iso);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

export interface UseCalendarConflictCheckParams {
  open: boolean;
  startAt?: string | null;
  endAt?: string | null;
  allDay?: boolean;
  hostStaffIds: number[];
  attendeeStaffIds: number[];
  excludeEventId?: string | null;
}

export interface CalendarConflictCheckState {
  checking: boolean;
  conflicts: MosCalendarConflictItem[];
  attendeeAvailability: MosCalendarAttendeeAvailability[];
  suggestedSlots: MosCalendarSuggestedSlot[];
}

export function useCalendarConflictCheck({
  open,
  startAt,
  endAt,
  allDay,
  hostStaffIds,
  attendeeStaffIds,
  excludeEventId,
}: UseCalendarConflictCheckParams): CalendarConflictCheckState {
  const [checking, setChecking] = useState(false);
  const [conflicts, setConflicts] = useState<MosCalendarConflictItem[]>([]);
  const [attendeeAvailability, setAttendeeAvailability] = useState<MosCalendarAttendeeAvailability[]>([]);
  const [suggestedSlots, setSuggestedSlots] = useState<MosCalendarSuggestedSlot[]>([]);
  const requestSeqRef = useRef(0);

  const hostKey = hostStaffIds.join(',');
  const invitedKey = attendeeStaffIds.join(',');

  useEffect(() => {
    const activeIds = Array.from(new Set([...hostStaffIds, ...attendeeStaffIds].filter((id) => Number(id) > 0)));
    if (!open || !startAt || !endAt || activeIds.length === 0) {
      setChecking(false);
      setConflicts([]);
      setAttendeeAvailability([]);
      setSuggestedSlots([]);
      return;
    }

    const startMs = new Date(startAt).getTime();
    const endMs = new Date(endAt).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      setChecking(false);
      return;
    }

    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;

    const timer = window.setTimeout(() => {
      setChecking(true);
      apiClient.calendar
        .checkConflicts({
          startAt,
          endAt,
          allDay: Boolean(allDay),
          hostStaffIds,
          attendeeStaffIds,
          excludeEventId: excludeEventId || null,
        })
        .then((res) => {
          if (requestSeqRef.current !== seq) return;
          setConflicts(res.conflicts || []);
          setAttendeeAvailability(res.attendeeAvailability || []);
          setSuggestedSlots(res.suggestedSlots || []);
        })
        .catch(() => {
          if (requestSeqRef.current !== seq) return;
          setConflicts([]);
          setAttendeeAvailability([]);
          setSuggestedSlots([]);
        })
        .finally(() => {
          if (requestSeqRef.current === seq) setChecking(false);
        });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [open, startAt, endAt, allDay, hostKey, invitedKey, excludeEventId]);

  return { checking, conflicts, attendeeAvailability, suggestedSlots };
}

export interface ConfirmCalendarConflictSaveParams {
  modal: {
    confirm: ReturnType<typeof App.useApp>['modal']['confirm'];
  };
  conflicts: MosCalendarConflictItem[];
  suggestedSlots?: MosCalendarSuggestedSlot[];
  actionLabel: string;
  zIndex?: number;
  onApplySlot?: (slot: MosCalendarSuggestedSlot) => void;
  onConfirmProceed: () => Promise<void> | void;
}

export function confirmCalendarConflictSave({
  modal,
  conflicts,
  suggestedSlots = [],
  actionLabel,
  zIndex,
  onApplySlot,
  onConfirmProceed,
}: ConfirmCalendarConflictSaveParams): void {
  const nearestSlot = suggestedSlots[0];
  const modalInstance = modal.confirm({
    zIndex: Math.max(1300, zIndex ?? 1300),
    centered: true,
    title: `Xác nhận tạo/cập nhật lịch trùng (${conflicts.length})`,
    okText: actionLabel,
    cancelText: 'Quay lại chỉnh giờ',
    okButtonProps: { danger: true },
    content: (
      <div className="space-y-2.5 text-xs leading-relaxed">
        <p className="text-neutral-700 dark:text-neutral-200 font-medium">
          Khung giờ bạn chọn đang trùng với lịch có sẵn của người tham gia:
        </p>
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 space-y-1 text-rose-700 dark:text-rose-200 max-h-40 overflow-y-auto">
          {conflicts.slice(0, 6).map((c, idx) => (
            <div key={`${c.staffId}-${c.conflictingEventId}-${idx}`} className="tabular-nums">
              • <strong>{c.staffName}</strong>:{' '}
              {c.isPrivateMasked ? 'Đang bận (lịch riêng tư)' : `“${c.conflictingTitle}”`} ({formatHmVn(c.startAt)}–
              {formatHmVn(c.endAt)})
            </div>
          ))}
          {conflicts.length > 6 && (
            <div className="text-[11px] opacity-80">... và {conflicts.length - 6} lịch trùng khác</div>
          )}
        </div>
        {nearestSlot && onApplySlot && (
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => {
                modalInstance.destroy();
                onApplySlot(nearestSlot);
              }}
              className="w-full px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-xs cursor-pointer transition-colors"
            >
              Chuyển nhanh sang giờ trống: {nearestSlot.label}
            </button>
          </div>
        )}
        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
          Nếu vẫn tiếp tục, hệ thống sẽ gắn cảnh báo <strong>⚠️ Trùng lịch</strong> trên thông báo mời gửi cho người bị
          trùng.
        </p>
      </div>
    ),
    onOk: async () => {
      await onConfirmProceed();
    },
  });
}
