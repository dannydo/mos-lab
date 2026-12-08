'use client';

import React, { useMemo } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { Select } from 'antd';
import { AlertTriangle, Crown, Eye, Users } from 'lucide-react';
import {
  toVnDateParts,
  vietnameseSearchFilter,
  type MosCalendarConflictItem,
  type MosChatConversation,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import { MosChatAvatar } from '../mos-chat/MosChatAvatar';
import { renderTextWithVectorFeather } from './CalendarAttendeeAvatars';

function isoToVnDayjs(iso: string): Dayjs {
  const p = toVnDateParts(iso);
  return dayjs(
    `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
    'YYYY-MM-DD HH:mm'
  );
}

export interface CalendarEventAttendeesSectionProps {
  hostIds: number[];
  setHostIds: React.Dispatch<React.SetStateAction<number[]>>;
  invitedIds: number[];
  setInvitedIds: React.Dispatch<React.SetStateAction<number[]>>;
  audienceIds: number[];
  setAudienceIds: React.Dispatch<React.SetStateAction<number[]>>;
  staffDirectory: MosChatStaffMember[];
  linkedConversation: MosChatConversation | null;
  uniqueRoles: Array<{ role: string; ids: number[] }>;
  conflicts: MosCalendarConflictItem[];
  onAddWholeConversationAsAudience: () => void;
  onAddWholeConversationAsInvited: () => void;
}

export const CalendarEventAttendeesSection: React.FC<CalendarEventAttendeesSectionProps> = ({
  hostIds,
  setHostIds,
  invitedIds,
  setInvitedIds,
  audienceIds,
  setAudienceIds,
  staffDirectory,
  linkedConversation,
  uniqueRoles,
  conflicts,
  onAddWholeConversationAsAudience,
  onAddWholeConversationAsInvited,
}) => {
  const staffById = useMemo(
    () => new Map<number, MosChatStaffMember>(staffDirectory.map((s) => [s.id, s])),
    [staffDirectory]
  );

  const staffOptions = useMemo(
    () =>
      staffDirectory.map((s) => ({
        value: s.id,
        label: `${s.displayName} (${String(s.role || '').toUpperCase()})`,
      })),
    [staffDirectory]
  );

  const invitedOptions = useMemo(() => {
    const hostSet = new Set(hostIds);
    return staffOptions.filter((opt) => !hostSet.has(opt.value));
  }, [staffOptions, hostIds]);

  const audienceOptions = useMemo(() => {
    const busySet = new Set([...hostIds, ...invitedIds]);
    return staffOptions.filter((opt) => !busySet.has(opt.value));
  }, [staffOptions, hostIds, invitedIds]);

  const renderStaffOption = (opt: { value?: unknown; label?: React.ReactNode }) => {
    const staffId = Number(opt.value);
    const staff = staffById.get(staffId);
    if (!staff) return <span>{opt.label}</span>;
    return (
      <div className="flex items-center gap-2 py-0.5">
        <MosChatAvatar
          src={staff.avatarUrl}
          name={staff.displayName}
          staffId={staff.id}
          staffDirectory={staffDirectory}
          size={18}
        />
        <span className="text-xs font-medium truncate">{staff.displayName}</span>
        <span className="ml-auto text-[10px] font-semibold uppercase text-neutral-400">{staff.role}</span>
      </div>
    );
  };

  return (
    <div className="space-y-3 rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 bg-neutral-50/40 dark:bg-neutral-900/40">
      {/* 1. Host (Chủ trì) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
            <Crown size={13} className="text-amber-500" />
            <span>Host / Chủ trì ({hostIds.length})</span>
          </span>
        </div>
        <Select
          mode="multiple"
          showSearch
          filterOption={vietnameseSearchFilter}
          optionRender={renderStaffOption}
          value={hostIds}
          onChange={(vals: number[]) => {
            const nextSet = new Set(vals);
            setHostIds(vals);
            setInvitedIds((prev) => prev.filter((id) => !nextSet.has(id)));
            setAudienceIds((prev) => prev.filter((id) => !nextSet.has(id)));
          }}
          placeholder="Chọn Host / Co-host..."
          className="w-full"
          getPopupContainer={(n) => n.parentElement || document.body}
          options={staffOptions}
        />
      </div>

      {/* 2. Người được mời (Required Participants) */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-200">
            <Users size={13} className="text-sky-500" />
            <span>Người được mời ({invitedIds.length})</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {linkedConversation && (
              <button
                type="button"
                onClick={onAddWholeConversationAsInvited}
                className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 cursor-pointer"
              >
                + Cả nhóm mời chính
              </button>
            )}
            <Select
              size="small"
              placeholder="+ Theo vai trò"
              value={undefined}
              onChange={(roleKey: string) => {
                const found = uniqueRoles.find((r) => r.role === roleKey);
                if (!found) return;
                const hostSet = new Set(hostIds);
                const toAdd = found.ids.filter((id) => !hostSet.has(id));
                const toAddSet = new Set(toAdd);
                setInvitedIds((prev) => Array.from(new Set([...prev, ...toAdd])));
                setAudienceIds((prev) => prev.filter((id) => !toAddSet.has(id)));
              }}
              className="w-[126px]"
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
          optionRender={renderStaffOption}
          value={invitedIds}
          onChange={(vals: number[]) => {
            const hostSet = new Set(hostIds);
            const clean = vals.filter((id) => !hostSet.has(id));
            const cleanSet = new Set(clean);
            setInvitedIds(clean);
            setAudienceIds((prev) => prev.filter((id) => !cleanSet.has(id)));
          }}
          placeholder="Chọn nhân sự được mời tham gia chính..."
          className="w-full"
          getPopupContainer={(n) => n.parentElement || document.body}
          options={invitedOptions}
        />
      </div>

      {/* 3. Khán giả (Audience / Observers) */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300">
            <Eye size={13} className="text-neutral-400" />
            <span>Khán giả ({audienceIds.length})</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {linkedConversation && (
              <button
                type="button"
                onClick={onAddWholeConversationAsAudience}
                className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 cursor-pointer"
              >
                + Cả nhóm {renderTextWithVectorFeather(linkedConversation.name)} làm Khán giả
              </button>
            )}
            <Select
              size="small"
              placeholder="+ Theo vai trò"
              value={undefined}
              onChange={(roleKey: string) => {
                const found = uniqueRoles.find((r) => r.role === roleKey);
                if (!found) return;
                const busySet = new Set([...hostIds, ...invitedIds]);
                const toAdd = found.ids.filter((id) => !busySet.has(id));
                setAudienceIds((prev) => Array.from(new Set([...prev, ...toAdd])));
              }}
              className="w-[126px]"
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
          optionRender={renderStaffOption}
          value={audienceIds}
          onChange={(vals: number[]) => {
            const busySet = new Set([...hostIds, ...invitedIds]);
            setAudienceIds(vals.filter((id) => !busySet.has(id)));
          }}
          placeholder="Chọn khán giả theo dõi / nhận thông báo..."
          className="w-full"
          getPopupContainer={(n) => n.parentElement || document.body}
          options={audienceOptions}
        />
        <div className="text-[10.5px] text-neutral-500 dark:text-neutral-400">
          Khán giả vẫn thấy lịch, nhận thông báo và phản hồi RSVP, nhưng không kích hoạt cảnh báo trùng lịch.
        </div>
      </div>

      {/* Conflict warnings for Host + Người được mời */}
      {conflicts.length > 0 && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-300 space-y-1">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle size={14} className="shrink-0" />
            <span>Cảnh báo trùng lịch ({conflicts.length}):</span>
          </div>
          {conflicts.slice(0, 3).map((c, idx) => (
            <div key={`${c.staffId}-${c.conflictingEventId}-${idx}`} className="pl-5 tabular-nums">
              • <strong>{c.staffName}</strong> trùng với “{c.conflictingTitle}” (
              {isoToVnDayjs(c.startAt).format('HH:mm')}–{isoToVnDayjs(c.endAt).format('HH:mm')})
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
