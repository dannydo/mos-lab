'use client';

import React, { useMemo } from 'react';
import { Calendar as CalendarIcon, CheckCircle2, Circle, ExternalLink, MessageSquare, Rocket } from 'lucide-react';
import {
  toVnDateParts,
  type MosCalendarAttendeeDto,
  type MosCalendarOccurrenceDto,
  type MosCalendarRsvpStatus,
  type MosCalendarTaskOverlayItem,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import { StatePanel, StatusTag } from '../ui';
import { type CalendarAttendeeActionHandlers } from './CalendarAttendeeAvatars';
import { CalendarEventCard } from './CalendarEventCard';
import type { CalendarAnchorRect } from './calendar-types';
import { formatVnEventDateHeading } from './calendar-ui-helpers';

export interface CalendarAgendaViewProps {
  occurrences: MosCalendarOccurrenceDto[];
  tasks: MosCalendarTaskOverlayItem[];
  showTasks: boolean;
  currentStaffId?: number | null;
  actingForStaffId?: number | null;
  currentUser?: CalendarAttendeeActionHandlers['currentUser'];
  staffDirectory?: MosChatStaffMember[];
  onSelectEvent: (occ: MosCalendarOccurrenceDto) => void;
  onRsvp: (
    eventId: string,
    status: MosCalendarRsvpStatus,
    note?: string | null,
    onBehalfOfStaffId?: number | null
  ) => void | Promise<void>;
  onApproveProposal?: (
    eventId: string,
    decision: 'APPROVE' | 'REJECT',
    note?: string | null
  ) => Promise<boolean | void> | void;
  onJoinVoiceCall?: (conversationId: string) => void;
  onDirectChatAttendee?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
  onDirectVoiceCallAttendee?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
  onSelectTask?: (task: MosCalendarTaskOverlayItem, anchorRect?: CalendarAnchorRect) => void;
  onToggleTaskDone?: (task: MosCalendarTaskOverlayItem) => void;
  onJumpToTask?: (task: MosCalendarTaskOverlayItem) => void;
}

export const CalendarAgendaView: React.FC<CalendarAgendaViewProps> = ({
  occurrences,
  tasks,
  showTasks,
  currentStaffId,
  actingForStaffId = null,
  currentUser,
  staffDirectory,
  onSelectEvent,
  onRsvp,
  onApproveProposal,
  onJoinVoiceCall,
  onDirectChatAttendee,
  onDirectVoiceCallAttendee,
  onSelectTask,
  onToggleTaskDone,
  onJumpToTask,
}) => {
  const grouped = useMemo(() => {
    const map = new Map<
      string,
      {
        ymd: string;
        sampleIso: string;
        events: MosCalendarOccurrenceDto[];
        tasks: MosCalendarTaskOverlayItem[];
      }
    >();

    for (const occ of occurrences) {
      const ymd = occ.occurrenceDate || toVnDateParts(occ.startAt).ymd;
      const group = map.get(ymd) || { ymd, sampleIso: occ.startAt, events: [], tasks: [] };
      group.events.push(occ);
      map.set(ymd, group);
    }

    for (const t of tasks) {
      if (!t.dueAt) continue;
      if (t.source !== 'MOS_MISSION' && !showTasks) continue;
      const ymd = toVnDateParts(t.dueAt).ymd;
      const group = map.get(ymd) || { ymd, sampleIso: t.dueAt, events: [], tasks: [] };
      group.tasks.push(t);
      map.set(ymd, group);
    }

    return Array.from(map.values()).sort((a, b) => a.ymd.localeCompare(b.ymd));
  }, [occurrences, tasks, showTasks]);

  if (grouped.length === 0) {
    return (
      <StatePanel
        kind="empty"
        title="Chưa có lịch hẹn hay công việc nào trong khoảng thời gian này"
        description="Bấm nút + Tạo lịch hẹn hoặc gắn deadline cho công việc trong mOS Chat."
      />
    );
  }

  return (
    <div className="space-y-4">
      {grouped.map((group) => (
        <div
          key={group.ymd}
          className="rounded-2xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface)] p-4"
        >
          <div className="flex items-center gap-2 pb-2.5 mb-3 border-b border-[var(--mos-surface-border)]">
            <CalendarIcon size={15} className="text-mos-accent-text" />
            <h3 className="m-0 text-sm font-extrabold text-[var(--mos-text)] tabular-nums">
              {formatVnEventDateHeading(group.sampleIso)}
            </h3>
            <StatusTag status="default" label={`${group.events.length} lịch`} />
            {group.tasks.length > 0 && <StatusTag status="success" label={`${group.tasks.length} việc`} />}
          </div>

          {group.events.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {group.events.map((occ) => (
                <CalendarEventCard
                  key={occ.occurrenceKey}
                  event={occ}
                  currentStaffId={currentStaffId}
                  actingForStaffId={actingForStaffId}
                  currentUser={currentUser}
                  staffDirectory={staffDirectory}
                  onOpenDetail={() => {
                    if (occ.isPrivateMaskedForDelegate) return;
                    onSelectEvent(occ);
                  }}
                  onRsvp={(id, st, behalf) => onRsvp(id, st, undefined, behalf)}
                  onApproveProposal={onApproveProposal}
                  onJoinVoiceCall={onJoinVoiceCall}
                  onDirectChatAttendee={onDirectChatAttendee}
                  onDirectVoiceCallAttendee={onDirectVoiceCallAttendee}
                />
              ))}
            </div>
          )}

          {group.tasks.length > 0 && (
            <div
              className={`${group.events.length > 0 ? 'mt-3 pt-2.5 border-t border-dashed border-[var(--mos-surface-border)]' : ''} flex flex-wrap gap-2`}
            >
              {group.tasks.map((t) => {
                const isMission = t.source === 'MOS_MISSION';
                return (
                  <div
                    key={t.id}
                    className={`inline-flex max-w-full items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs border cursor-pointer transition-colors ${
                      isMission
                        ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
                        : 'border-dashed border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                    } ${t.done ? 'line-through opacity-60' : ''}`}
                  >
                    {isMission ? (
                      <Rocket size={13} className="shrink-0" />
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
                        {t.done ? <CheckCircle2 size={13} /> : <Circle size={13} />}
                      </button>
                    )}
                    <button
                      type="button"
                      className="min-w-0 wrap-anywhere text-left min-h-9"
                      onClick={(e) => onSelectTask?.(t, e.currentTarget.getBoundingClientRect())}
                    >
                      <span className="font-semibold">{t.title}</span>
                      <span className="opacity-75">· #{t.conversationName}</span>
                    </button>
                    {onJumpToTask && (
                      <button
                        type="button"
                        title={isMission ? 'Mở trong mOS Mission' : 'Mở trong mOS Chat'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToTask(t);
                        }}
                        className="ml-1 opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        {isMission ? <ExternalLink size={12} /> : <MessageSquare size={12} />}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
