'use client';

export const dynamic = 'force-dynamic';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dayjs, { type Dayjs } from 'dayjs';
import { App } from 'antd';
import { CalendarDays, ChevronLeft, ChevronRight, Lock, Plus, RefreshCw } from 'lucide-react';
import {
  fromVnDateParts,
  isAdminOrSuperAdminRole,
  type MosCalendarCategory,
  type MosCalendarEditScope,
  type MosCalendarEventDto,
  type MosCalendarOccurrenceDto,
  type MosCalendarRsvpStatus,
  type MosCalendarTaskOverlayItem,
  type MosChatConversation,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import { apiClient } from '../../../lib/api-client';
import { useResponsiveTier } from '../../../hooks/useResponsiveTier';
import { PageHeader, StatePanel, StatusTag } from '../../../components/ui';
import { CalendarAgendaView } from '../../../components/calendar/CalendarAgendaView';
import { CalendarEventDetailDrawer } from '../../../components/calendar/CalendarEventDetailDrawer';
import { CalendarEventModal, type CalendarEventDraft } from '../../../components/calendar/CalendarEventModal';
import { CalendarMiniSidebar } from '../../../components/calendar/CalendarMiniSidebar';
import { CalendarMonthGrid } from '../../../components/calendar/CalendarMonthGrid';
import { CalendarWeekDayGrid } from '../../../components/calendar/CalendarWeekDayGrid';
import { getVnMondayOfWeek } from '../../../components/calendar/calendar-ui-helpers';

type CalendarViewMode = 'day' | 'week' | 'month' | 'agenda';

export default function InternalCalendarPage() {
  const { message } = App.useApp();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tier = useResponsiveTier();

  const [currentUser, setCurrentUser] = useState<{ id?: number | string; role?: string } | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem('user') || localStorage.getItem('mos_user');
      if (raw) setCurrentUser(JSON.parse(raw));
    } catch {
      // ignore invalid stored user
    }
  }, []);

  const isAdmin = isAdminOrSuperAdminRole(currentUser?.role);
  const currentStaffId = currentUser?.id ? Number(currentUser.id) : null;

  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Dayjs>(() => dayjs().startOf('day'));
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<MosCalendarCategory | 'ALL'>('ALL');
  const [showTasks, setShowTasks] = useState<boolean>(true);

  const [occurrences, setOccurrences] = useState<MosCalendarOccurrenceDto[]>([]);
  const [tasks, setTasks] = useState<MosCalendarTaskOverlayItem[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<MosChatStaffMember[]>([]);
  const [conversations, setConversations] = useState<MosChatConversation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<MosCalendarEventDto | null>(null);
  const [modalOccurrenceDate, setModalOccurrenceDate] = useState<string | null>(null);
  const [draft, setDraft] = useState<CalendarEventDraft | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailEvent, setDetailEvent] = useState<MosCalendarEventDto | null>(null);
  const [detailOccurrenceDate, setDetailOccurrenceDate] = useState<string | null>(null);

  useEffect(() => {
    if (tier === 'mobile') {
      setViewMode((prev) => (prev === 'week' ? 'agenda' : prev));
    }
  }, [tier]);

  const { rangeFromIso, rangeToIso, weekDays, headerTitle } = useMemo(() => {
    const monday = getVnMondayOfWeek(anchorDate);
    if (viewMode === 'day') {
      const from = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 0, 0, 0);
      const to = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: [anchorDate],
        headerTitle: anchorDate.format('DD/MM/YYYY'),
      };
    }
    if (viewMode === 'week') {
      const days = Array.from({ length: 7 }, (_, i) => monday.add(i, 'day'));
      const sunday = days[6];
      const from = fromVnDateParts(monday.year(), monday.month() + 1, monday.date(), 0, 0, 0);
      const to = fromVnDateParts(sunday.year(), sunday.month() + 1, sunday.date(), 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: days,
        headerTitle: `${monday.format('DD/MM')} – ${sunday.format('DD/MM/YYYY')}`,
      };
    }
    if (viewMode === 'month') {
      const monthGridStart = getVnMondayOfWeek(anchorDate.startOf('month'));
      const monthGridEnd = monthGridStart.add(41, 'day');
      const from = fromVnDateParts(monthGridStart.year(), monthGridStart.month() + 1, monthGridStart.date(), 0, 0, 0);
      const to = fromVnDateParts(monthGridEnd.year(), monthGridEnd.month() + 1, monthGridEnd.date(), 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: [anchorDate],
        headerTitle: `Tháng ${anchorDate.month() + 1}, ${anchorDate.year()}`,
      };
    }
    // Agenda: 21-day lookahead from anchorDate
    const endAgenda = anchorDate.add(21, 'day');
    const from = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 0, 0, 0);
    const to = fromVnDateParts(endAgenda.year(), endAgenda.month() + 1, endAgenda.date(), 23, 59, 59);
    return {
      rangeFromIso: from.toISOString(),
      rangeToIso: to.toISOString(),
      weekDays: [anchorDate],
      headerTitle: `Lịch trình từ ${anchorDate.format('DD/MM/YYYY')}`,
    };
  }, [anchorDate, viewMode]);

  const fetchCalendarData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.calendar.listEvents({
        from: rangeFromIso,
        to: rangeToIso,
        conversationId: selectedConversationId || undefined,
        includeTasks: showTasks,
      });
      setOccurrences(res.occurrences || []);
      setTasks(res.tasks || []);
    } catch {
      message.error('Không thể tải dữ liệu lịch hẹn.');
    } finally {
      setLoading(false);
    }
  }, [rangeFromIso, rangeToIso, selectedConversationId, showTasks, message]);

  useEffect(() => {
    void fetchCalendarData();
  }, [fetchCalendarData]);

  // Load chat conversations & staff directory once for filters and invites
  useEffect(() => {
    apiClient.chat
      .bootstrap()
      .then((res) => {
        setStaffDirectory(res.staffDirectory || []);
        setConversations(res.conversations || []);
      })
      .catch(() => {});
  }, []);

  // Support deep-linking via ?eventId=...
  const deepLinkedEventId = searchParams.get('eventId');
  useEffect(() => {
    if (!deepLinkedEventId) return;
    apiClient.calendar
      .getEvent(deepLinkedEventId)
      .then((res) => {
        if (res.event) {
          setDetailEvent(res.event);
          setDetailOccurrenceDate(null);
          setDetailOpen(true);
        }
      })
      .catch(() => {});
  }, [deepLinkedEventId]);

  const filteredOccurrences = useMemo(() => {
    if (selectedCategory === 'ALL') return occurrences;
    return occurrences.filter((occ) => occ.category === selectedCategory);
  }, [occurrences, selectedCategory]);

  const handleStepDate = (direction: -1 | 1) => {
    if (viewMode === 'day') setAnchorDate((d) => d.add(direction, 'day'));
    else if (viewMode === 'week') setAnchorDate((d) => d.add(direction * 7, 'day'));
    else if (viewMode === 'month') setAnchorDate((d) => d.add(direction, 'month'));
    else setAnchorDate((d) => d.add(direction * 14, 'day'));
  };

  const handleOpenCreate = (startIso?: string, endIso?: string) => {
    if (!isAdmin) return;
    setEditingEvent(null);
    setModalOccurrenceDate(null);
    setDraft({
      startAt: startIso,
      endAt: endIso,
      conversationId: selectedConversationId,
    });
    setModalOpen(true);
  };

  const handleSelectOccurrence = (occ: MosCalendarOccurrenceDto) => {
    setDetailEvent(occ);
    setDetailOccurrenceDate(occ.occurrenceDate);
    setDetailOpen(true);
  };

  const handleRsvp = async (eventId: string, rsvpStatus: MosCalendarRsvpStatus, rsvpNote?: string | null) => {
    try {
      const res = await apiClient.calendar.rsvpEvent(eventId, { rsvpStatus, rsvpNote });
      setDetailEvent((prev) => (prev && prev.id === eventId ? res.event : prev));
      message.success('Đã cập nhật trạng thái tham gia.');
      void fetchCalendarData();
    } catch {
      message.error('Không thể cập nhật RSVP.');
    }
  };

  const handleMoveOrResize = async (occ: MosCalendarOccurrenceDto, nextStartIso: string, nextEndIso: string) => {
    if (!isAdmin) return;
    try {
      await apiClient.calendar.updateEvent(occ.seriesMasterId || occ.id, {
        startAt: nextStartIso,
        endAt: nextEndIso,
        editScope: occ.isRecurringInstance ? 'SINGLE' : 'ALL',
        occurrenceDate: occ.occurrenceDate,
      });
      message.success('Đã dời lịch hẹn.');
      void fetchCalendarData();
    } catch {
      message.error('Không thể cập nhật giờ lịch hẹn.');
    }
  };

  const handleCancelEvent = async (eventId: string, scope: MosCalendarEditScope, occurrenceDate?: string | null) => {
    try {
      await apiClient.calendar.cancelEvent(eventId, {
        editScope: scope,
        occurrenceDate: occurrenceDate || undefined,
      });
      message.success('Đã hủy lịch hẹn.');
      setDetailOpen(false);
      void fetchCalendarData();
    } catch {
      message.error('Không thể hủy lịch hẹn.');
    }
  };

  const handleJumpToChat = (convId: string, msgId?: string | null) => {
    const query = msgId
      ? `/chat?convId=${encodeURIComponent(convId)}&msgId=${encodeURIComponent(msgId)}`
      : `/chat?convId=${encodeURIComponent(convId)}`;
    router.push(query);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Lịch hẹn nội bộ mOS"
        subtitle={
          isAdmin
            ? 'Lập lịch họp, thông báo đa kênh, RSVP và đồng bộ thẻ sự kiện trực tiếp từ mOS Chat'
            : 'Lịch cá nhân của bạn — chỉ hiển thị các lịch hẹn bạn được mời tham gia'
        }
        icon={<CalendarDays size={20} />}
        extra={
          <div className="flex flex-wrap items-center gap-2">
            {!isAdmin && <StatusTag status="warning" icon={<Lock size={11} />} label="Lịch của tôi (Chỉ xem & RSVP)" />}
            <button
              type="button"
              onClick={() => void fetchCalendarData()}
              className="h-9 px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-amber-500 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Làm mới</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleOpenCreate()}
                className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} />
                <span>Tạo lịch hẹn</span>
              </button>
            )}
          </div>
        }
      />

      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <CalendarMiniSidebar
          anchorDate={anchorDate}
          onSelectDate={(d) => setAnchorDate(d)}
          isAdmin={isAdmin}
          onOpenCreate={() => handleOpenCreate()}
          conversations={conversations}
          selectedConversationId={selectedConversationId}
          onChangeConversationId={setSelectedConversationId}
          selectedCategory={selectedCategory}
          onChangeCategory={setSelectedCategory}
          showTasks={showTasks}
          onToggleShowTasks={setShowTasks}
          upcomingCount={filteredOccurrences.length}
        />

        <div className="flex-1 min-w-0 w-full space-y-3">
          {/* Google Calendar-style Top Navigation Bar */}
          <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAnchorDate(dayjs().startOf('day'))}
                className="h-8 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-bold hover:border-amber-500 cursor-pointer"
              >
                Hôm nay
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Khoảng trước"
                  onClick={() => handleStepDate(-1)}
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  aria-label="Khoảng sau"
                  onClick={() => handleStepDate(1)}
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <h2 className="m-0 text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums">
                {headerTitle}
              </h2>
            </div>

            <div className="inline-flex items-center rounded-xl p-1 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              {(
                [
                  { id: 'day', label: 'Ngày' },
                  { id: 'week', label: 'Tuần' },
                  { id: 'month', label: 'Tháng' },
                  { id: 'agenda', label: 'Lịch trình' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    viewMode === tab.id
                      ? 'bg-white dark:bg-neutral-800 text-amber-600 dark:text-amber-400 shadow-sm'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading && occurrences.length === 0 ? (
            <StatePanel kind="loading" title="Đang tải lịch hẹn nội bộ..." />
          ) : viewMode === 'day' || viewMode === 'week' ? (
            <CalendarWeekDayGrid
              days={weekDays}
              occurrences={filteredOccurrences}
              tasks={tasks}
              showTasks={showTasks}
              isAdmin={isAdmin}
              onSelectEvent={handleSelectOccurrence}
              onCreateSlot={(s, e) => handleOpenCreate(s, e)}
              onMoveOrResizeEvent={handleMoveOrResize}
            />
          ) : viewMode === 'month' ? (
            <CalendarMonthGrid
              anchorDate={anchorDate}
              occurrences={filteredOccurrences}
              tasks={tasks}
              showTasks={showTasks}
              isAdmin={isAdmin}
              onSelectEvent={handleSelectOccurrence}
              onSelectDay={(d) => {
                setAnchorDate(d);
                setViewMode('day');
              }}
              onCreateOnDay={(s, e) => handleOpenCreate(s, e)}
            />
          ) : (
            <CalendarAgendaView
              occurrences={filteredOccurrences}
              tasks={tasks}
              showTasks={showTasks}
              currentStaffId={currentStaffId}
              onSelectEvent={handleSelectOccurrence}
              onRsvp={handleRsvp}
              onJoinVoiceCall={(convId) => handleJumpToChat(convId)}
            />
          )}
        </div>
      </div>

      <CalendarEventModal
        open={modalOpen}
        editingEvent={editingEvent}
        occurrenceDate={modalOccurrenceDate}
        draft={draft}
        staffDirectory={staffDirectory}
        conversations={conversations}
        currentStaffId={currentStaffId}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          message.success(editingEvent ? 'Đã cập nhật lịch hẹn.' : 'Đã tạo lịch hẹn & gửi thông báo.');
          void fetchCalendarData();
        }}
      />

      <CalendarEventDetailDrawer
        open={detailOpen}
        event={detailEvent}
        occurrenceDate={detailOccurrenceDate}
        currentStaffId={currentStaffId}
        isAdmin={isAdmin}
        onClose={() => setDetailOpen(false)}
        onRsvp={handleRsvp}
        onEdit={(ev, occDate) => {
          setDetailOpen(false);
          setEditingEvent(ev);
          setModalOccurrenceDate(occDate || null);
          setDraft(null);
          setModalOpen(true);
        }}
        onCancelEvent={handleCancelEvent}
        onJumpToChat={handleJumpToChat}
        onJoinVoiceCall={(convId) => handleJumpToChat(convId)}
      />
    </div>
  );
}
