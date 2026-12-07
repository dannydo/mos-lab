'use client';

import React, { useMemo } from 'react';
import { Calendar as CalendarIcon, CheckCircle2 } from 'lucide-react';
import {
  toVnDateParts,
  type MosCalendarOccurrenceDto,
  type MosCalendarRsvpStatus,
  type MosCalendarTaskOverlayItem,
} from '@mos-lab/shared';
import { StatePanel, StatusTag } from '../ui';
import { CalendarEventCard } from './CalendarEventCard';
import { formatVnEventDateHeading } from './calendar-ui-helpers';

export interface CalendarAgendaViewProps {
  occurrences: MosCalendarOccurrenceDto[];
  tasks: MosCalendarTaskOverlayItem[];
  showTasks: boolean;
  currentStaffId?: number | null;
  onSelectEvent: (occ: MosCalendarOccurrenceDto) => void;
  onRsvp: (eventId: string, status: MosCalendarRsvpStatus) => void | Promise<void>;
  onJoinVoiceCall?: (conversationId: string) => void;
}

export const CalendarAgendaView: React.FC<CalendarAgendaViewProps> = ({
  occurrences,
  tasks,
  showTasks,
  currentStaffId,
  onSelectEvent,
  onRsvp,
  onJoinVoiceCall,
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

    if (showTasks) {
      for (const t of tasks) {
        const ymd = toVnDateParts(t.dueAt).ymd;
        const group = map.get(ymd) || { ymd, sampleIso: t.dueAt, events: [], tasks: [] };
        group.tasks.push(t);
        map.set(ymd, group);
      }
    }

    return Array.from(map.values()).sort((a, b) => a.ymd.localeCompare(b.ymd));
  }, [occurrences, tasks, showTasks]);

  if (grouped.length === 0) {
    return (
      <StatePanel
        kind="empty"
        title="Chưa có lịch hẹn nào trong khoảng thời gian này"
        description="Bấm nút + Tạo lịch hẹn hoặc tạo nhanh từ tin nhắn trong mOS Chat."
      />
    );
  }

  return (
    <div className="space-y-4">
      {grouped.map((group) => (
        <div
          key={group.ymd}
          className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4"
        >
          <div className="flex items-center gap-2 pb-2.5 mb-3 border-b border-neutral-100 dark:border-neutral-800">
            <CalendarIcon size={15} className="text-amber-500" />
            <h3 className="m-0 text-sm font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums">
              {formatVnEventDateHeading(group.sampleIso)}
            </h3>
            <StatusTag status="default" label={`${group.events.length} lịch`} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {group.events.map((occ) => (
              <CalendarEventCard
                key={occ.occurrenceKey}
                event={occ}
                currentStaffId={currentStaffId}
                onOpenDetail={() => onSelectEvent(occ)}
                onRsvp={onRsvp}
                onJoinVoiceCall={onJoinVoiceCall}
              />
            ))}
          </div>

          {group.tasks.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-dashed border-neutral-200 dark:border-neutral-800 flex flex-wrap gap-2">
              {group.tasks.map((t) => (
                <div
                  key={t.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ${
                    t.done ? 'line-through opacity-60' : ''
                  }`}
                >
                  <CheckCircle2 size={13} />
                  <span className="font-semibold">{t.title}</span>
                  <span className="opacity-75">· #{t.conversationName}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
