'use client';

import React from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { Select } from 'antd';
import { AlertTriangle, Users } from 'lucide-react';
import {
  toVnDateParts,
  vietnameseSearchFilter,
  type MosCalendarConflictItem,
  type MosChatConversation,
  type MosChatStaffMember,
} from '@mos-lab/shared';

function isoToVnDayjs(iso: string): Dayjs {
  const p = toVnDateParts(iso);
  return dayjs(
    `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
    'YYYY-MM-DD HH:mm'
  );
}

export interface CalendarEventAttendeesSectionProps {
  attendeeIds: number[];
  setAttendeeIds: React.Dispatch<React.SetStateAction<number[]>>;
  staffDirectory: MosChatStaffMember[];
  linkedConversation: MosChatConversation | null;
  uniqueRoles: Array<{ role: string; ids: number[] }>;
  conflicts: MosCalendarConflictItem[];
  onInviteWholeConversation: () => void;
}

export const CalendarEventAttendeesSection: React.FC<CalendarEventAttendeesSectionProps> = ({
  attendeeIds,
  setAttendeeIds,
  staffDirectory,
  linkedConversation,
  uniqueRoles,
  conflicts,
  onInviteWholeConversation,
}) => (
  <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300">
        <Users size={14} className="text-amber-500" />
        <span>Người tham gia & Nhận thông báo ({attendeeIds.length})</span>
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {linkedConversation && (
          <button
            type="button"
            onClick={onInviteWholeConversation}
            className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 cursor-pointer"
          >
            + Cả nhóm {linkedConversation.name}
          </button>
        )}
        <Select
          size="small"
          placeholder="+ Theo vai trò"
          value={undefined}
          onChange={(roleKey: string) => {
            const found = uniqueRoles.find((r) => r.role === roleKey);
            if (found) {
              setAttendeeIds((prev) => Array.from(new Set([...prev, ...found.ids])));
            }
          }}
          className="w-[130px]"
          getPopupContainer={(n) => n.parentElement || document.body}
          options={uniqueRoles.map((r) => ({
            value: r.role,
            label: `${r.role.toUpperCase()} (${r.ids.length})`,
          }))}
        />
      </div>
    </div>

    <Select
      mode="multiple"
      showSearch
      filterOption={vietnameseSearchFilter}
      value={attendeeIds}
      onChange={(vals: number[]) => setAttendeeIds(vals)}
      placeholder="Chọn nhân sự được mời..."
      className="w-full"
      getPopupContainer={(n) => n.parentElement || document.body}
      options={staffDirectory.map((s) => ({
        value: s.id,
        label: `${s.displayName} (${String(s.role || '').toUpperCase()})`,
      }))}
    />

    {conflicts.length > 0 && (
      <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-300 space-y-1">
        <div className="flex items-center gap-1.5 font-bold">
          <AlertTriangle size={14} className="shrink-0" />
          <span>Cảnh báo trùng lịch ({conflicts.length}):</span>
        </div>
        {conflicts.slice(0, 3).map((c, idx) => (
          <div key={`${c.staffId}-${c.conflictingEventId}-${idx}`} className="pl-5 tabular-nums">
            • <strong>{c.staffName}</strong> trùng với “{c.conflictingTitle}” ({isoToVnDayjs(c.startAt).format('HH:mm')}
            –{isoToVnDayjs(c.endAt).format('HH:mm')})
          </div>
        ))}
      </div>
    )}
  </div>
);
