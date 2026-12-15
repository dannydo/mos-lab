'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, ExternalLink, Plus, RefreshCw } from 'lucide-react';
import {
  fromVnDateParts,
  toVnDateParts,
  type MosCalendarOccurrenceDto,
  type MosCalendarRsvpStatus,
  type MosChatConversation,
} from '@mos-lab/shared';
import { apiClient } from '../../../lib/api-client';
import { StatePanel, StatusTag } from '../../ui';
import { CalendarEventCard } from '../../calendar/CalendarEventCard';

export interface MosChatCalendarPaneProps {
  activeConversation: MosChatConversation | null;
  currentStaffId?: number | null;
  isAdmin: boolean;
  isDark: boolean;
  surfaceBg: string;
  borderColor: string;
  refreshTick: number;
  onOpenCreate: (conv: MosChatConversation | null) => void;
  onOpenDetail: (eventId: string) => void;
  onRsvp: (eventId: string, status: MosCalendarRsvpStatus) => Promise<void> | void;
  onApproveProposal?: (
    eventId: string,
    decision: 'APPROVE' | 'REJECT',
    note?: string | null
  ) => Promise<boolean | void> | void;
  onJoinVoiceCall?: (conversationId: string) => void;
  onBeforeOpenFullCalendar?: () => void;
}

export const MosChatCalendarPane: React.FC<MosChatCalendarPaneProps> = ({
  activeConversation,
  currentStaffId,
  isAdmin,
  isDark,
  surfaceBg,
  borderColor,
  refreshTick,
  onOpenCreate,
  onOpenDetail,
  onRsvp,
  onApproveProposal,
  onJoinVoiceCall,
  onBeforeOpenFullCalendar,
}) => {
  const router = useRouter();
  const [occurrences, setOccurrences] = useState<MosCalendarOccurrenceDto[]>([]);
  const [loading, setLoading] = useState(false);

  const loadRoomEvents = useCallback(async () => {
    if (!activeConversation?.id) return;
    setLoading(true);
    try {
      const nowParts = toVnDateParts(new Date());
      const anchor = fromVnDateParts(nowParts.year, nowParts.month, nowParts.day, 0, 0, 0);
      const from = new Date(anchor.getTime() - 14 * 24 * 3600 * 1000).toISOString();
      const to = new Date(anchor.getTime() + 60 * 24 * 3600 * 1000).toISOString();

      const res = await apiClient.calendar.listEvents({
        from,
        to,
        conversationId: activeConversation.id,
        includeTasks: false,
      });
      setOccurrences(res.occurrences || []);
    } catch {
      setOccurrences([]);
    } finally {
      setLoading(false);
    }
  }, [activeConversation]);

  useEffect(() => {
    void loadRoomEvents();
  }, [loadRoomEvents, refreshTick]);

  const { upcoming, past } = useMemo(() => {
    const nowMs = Date.now() - 30 * 60 * 1000;
    const up: MosCalendarOccurrenceDto[] = [];
    const old: MosCalendarOccurrenceDto[] = [];
    for (const occ of occurrences) {
      if (new Date(occ.endAt).getTime() >= nowMs) {
        up.push(occ);
      } else {
        old.push(occ);
      }
    }
    return { upcoming: up, past: old.reverse() };
  }, [occurrences]);

  return (
    <div
      className="flex-1 flex flex-col min-h-0 overflow-y-auto p-4 space-y-4"
      style={{ background: isDark ? undefined : surfaceBg }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor }}>
        <div className="flex items-center gap-2">
          <CalendarDays size={18} className="text-amber-500" />
          <div>
            <div className="text-sm font-extrabold">Lịch hẹn của #{activeConversation?.name || 'Nhóm'}</div>
            <div className="text-[11px] text-neutral-500 tabular-nums">
              {upcoming.length} sắp tới · {past.length} đã qua
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadRoomEvents()}
            className="h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-amber-500"
            style={{ borderColor }}
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Tải lại</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onBeforeOpenFullCalendar?.();
              router.push('/dashboard/calendar');
            }}
            className="h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-amber-500"
            style={{ borderColor }}
          >
            <ExternalLink size={13} />
            <span>Mở Lịch đầy đủ</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => onOpenCreate(activeConversation)}
              className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus size={14} />
              <span>Tạo lịch hẹn</span>
            </button>
          )}
        </div>
      </div>

      {loading && occurrences.length === 0 ? (
        <StatePanel kind="loading" title="Đang tải lịch hẹn của nhóm..." />
      ) : occurrences.length === 0 ? (
        <StatePanel
          kind="empty"
          title="Nhóm này chưa có lịch hẹn nào"
          description={
            isAdmin
              ? 'Bấm nút "Tạo lịch hẹn" ở trên hoặc bấm biểu tượng Lịch ngay trên bất kỳ tin nhắn nào để lên lịch 1 chạm.'
              : 'Khi Admin tạo lịch hẹn và mời bạn trong nhóm này, lịch sẽ tự động xuất hiện tại đây.'
          }
        />
      ) : (
        <div className="space-y-5">
          {upcoming.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center gap-2">
                <StatusTag status="processing" label={`Sắp diễn ra (${upcoming.length})`} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {upcoming.map((occ) => (
                  <CalendarEventCard
                    key={occ.occurrenceKey}
                    event={occ}
                    currentStaffId={currentStaffId}
                    onOpenDetail={onOpenDetail}
                    onRsvp={onRsvp}
                    onApproveProposal={onApproveProposal}
                    onJoinVoiceCall={onJoinVoiceCall}
                  />
                ))}
              </div>
            </section>
          )}

          {past.length > 0 && (
            <section className="space-y-2.5 opacity-80">
              <div className="flex items-center gap-2">
                <StatusTag status="default" label={`Đã diễn ra (${past.length})`} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {past.slice(0, 8).map((occ) => (
                  <CalendarEventCard
                    key={occ.occurrenceKey}
                    event={occ}
                    currentStaffId={currentStaffId}
                    onOpenDetail={onOpenDetail}
                    onRsvp={onRsvp}
                    onApproveProposal={onApproveProposal}
                    onJoinVoiceCall={onJoinVoiceCall}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
