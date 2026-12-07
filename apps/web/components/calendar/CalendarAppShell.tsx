'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dayjs, { type Dayjs } from 'dayjs';
import { App } from 'antd';
import { Plus } from 'lucide-react';
import {
  fromVnDateParts,
  isAdminOrSuperAdminRole,
  removeVietnameseTones,
  toVnDateParts,
  type MosCalendarCategory,
  type MosCalendarEditScope,
  type MosCalendarEventDto,
  type MosCalendarOccurrenceDto,
  type MosCalendarRsvpStatus,
  type MosCalendarTaskOverlayItem,
  type MosChatConversation,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import { useResponsiveTier } from '../../hooks/useResponsiveTier';
import { StatePanel } from '../ui';
import { CalendarAgendaView } from './CalendarAgendaView';
import { CalendarEventDetailDrawer } from './CalendarEventDetailDrawer';
import { CalendarEventModal, type CalendarEventDraft } from './CalendarEventModal';
import { CalendarEventQuickPopover } from './CalendarEventQuickPopover';
import { CalendarMiniSidebar } from './CalendarMiniSidebar';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { CalendarQuickCreatePopover } from './CalendarQuickCreatePopover';
import { CalendarTopBar, type CalendarTopBarCurrentUser } from './CalendarTopBar';
import { CalendarWeekDayGrid } from './CalendarWeekDayGrid';
import { CalendarYearGrid } from './CalendarYearGrid';
import {
  ALL_CALENDAR_CATEGORIES,
  MOBILE_VIEW_OPTIONS,
  type CalendarAnchorRect,
  type CalendarViewMode,
} from './calendar-types';
import { getVnMondayOfWeek } from './calendar-ui-helpers';

export interface CalendarAppShellProps {
  currentUser: CalendarTopBarCurrentUser | null;
}

export const CalendarAppShell: React.FC<CalendarAppShellProps> = ({ currentUser }) => {
  const { message } = App.useApp();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tier = useResponsiveTier();

  const isAdmin = isAdminOrSuperAdminRole(currentUser?.role);
  const currentStaffId = currentUser?.id ? Number(currentUser.id) : null;

  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Dayjs>(() => dayjs().startOf('day'));
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleCategories, setVisibleCategories] = useState<Set<MosCalendarCategory>>(
    () => new Set(ALL_CALENDAR_CATEGORIES)
  );
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [showTasks, setShowTasks] = useState<boolean>(true);

  const [occurrences, setOccurrences] = useState<MosCalendarOccurrenceDto[]>([]);
  const [tasks, setTasks] = useState<MosCalendarTaskOverlayItem[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<MosChatStaffMember[]>([]);
  const [conversations, setConversations] = useState<MosChatConversation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [quickView, setQuickView] = useState<{
    occ: MosCalendarOccurrenceDto;
    anchorRect?: CalendarAnchorRect | null;
  } | null>(null);
  const [quickCreate, setQuickCreate] = useState<{
    startIso: string;
    endIso: string;
    anchorRect?: CalendarAnchorRect | null;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<MosCalendarEventDto | null>(null);
  const [modalOccurrenceDate, setModalOccurrenceDate] = useState<string | null>(null);
  const [draft, setDraft] = useState<CalendarEventDraft | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailEvent, setDetailEvent] = useState<MosCalendarEventDto | null>(null);
  const [detailOccurrenceDate, setDetailOccurrenceDate] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tier === 'mobile') {
      setSidebarOpen(false);
      setViewMode((prev) => (prev === 'week' ? 'three_day' : prev));
    } else if (tier === 'desktop') {
      setSidebarOpen(true);
    }
  }, [tier]);

  // Honor ?view=... and ?date=... query parameters
  useEffect(() => {
    const viewParam = searchParams?.get('view') as CalendarViewMode | null;
    if (viewParam && ['day', 'three_day', 'week', 'month', 'year', 'agenda'].includes(viewParam)) {
      setViewMode(viewParam);
    }
    const dateParam = searchParams?.get('date');
    if (dateParam && dayjs(dateParam).isValid()) {
      setAnchorDate(dayjs(dateParam).startOf('day'));
    }
  }, [searchParams]);

  const { rangeFromIso, rangeToIso, weekDays, headerTitle } = useMemo(() => {
    const monday = getVnMondayOfWeek(anchorDate);
    if (viewMode === 'day') {
      const from = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 0, 0, 0);
      const to = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: [anchorDate],
        headerTitle: `${anchorDate.format('DD')} Tháng ${anchorDate.month() + 1}, ${anchorDate.year()}`,
      };
    }
    if (viewMode === 'three_day') {
      const days = [anchorDate, anchorDate.add(1, 'day'), anchorDate.add(2, 'day')];
      const end = days[2];
      const from = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 0, 0, 0);
      const to = fromVnDateParts(end.year(), end.month() + 1, end.date(), 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: days,
        headerTitle: `${anchorDate.format('DD/MM')} – ${end.format('DD/MM/YYYY')}`,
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
        headerTitle:
          monday.month() === sunday.month()
            ? `Tháng ${monday.month() + 1}, ${monday.year()}`
            : `Thg ${monday.month() + 1} – Thg ${sunday.month() + 1}, ${sunday.year()}`,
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
    if (viewMode === 'year') {
      const y = anchorDate.year();
      const from = fromVnDateParts(y, 1, 1, 0, 0, 0);
      const to = fromVnDateParts(y, 12, 31, 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: [anchorDate],
        headerTitle: `Năm ${y}`,
      };
    }
    // Agenda: 60-day lookahead from anchorDate
    const endAgenda = anchorDate.add(60, 'day');
    const from = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 0, 0, 0);
    const to = fromVnDateParts(endAgenda.year(), endAgenda.month() + 1, endAgenda.date(), 23, 59, 59);
    return {
      rangeFromIso: from.toISOString(),
      rangeToIso: to.toISOString(),
      weekDays: [anchorDate],
      headerTitle: `Lịch biểu từ ${anchorDate.format('DD/MM/YYYY')}`,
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

  useEffect(() => {
    apiClient.chat
      .bootstrap()
      .then((res) => {
        setStaffDirectory(res.staffDirectory || []);
        setConversations(res.conversations || []);
      })
      .catch(() => {});
  }, []);

  // Deep-link via ?eventId=...
  const deepLinkedEventId = searchParams?.get('eventId');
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
    const qNorm = removeVietnameseTones(searchQuery.trim());
    return occurrences.filter((occ) => {
      if (!visibleCategories.has(occ.category)) return false;
      if (!qNorm) return true;
      const haystack = removeVietnameseTones(
        [
          occ.title,
          occ.description || '',
          occ.conversationName || '',
          occ.locationLabel || '',
          occ.creatorName || '',
          ...(occ.attendees || []).map((a) => a.staffName),
        ].join(' ')
      );
      return haystack.includes(qNorm);
    });
  }, [occurrences, visibleCategories, searchQuery]);

  const eventDatesSet = useMemo(() => {
    const set = new Set<string>();
    for (const occ of filteredOccurrences) {
      set.add(occ.occurrenceDate || toVnDateParts(occ.startAt).ymd);
    }
    return set;
  }, [filteredOccurrences]);

  const handleStepDate = useCallback(
    (direction: -1 | 1) => {
      setQuickView(null);
      setQuickCreate(null);
      if (viewMode === 'day') setAnchorDate((d) => d.add(direction, 'day'));
      else if (viewMode === 'three_day') setAnchorDate((d) => d.add(direction * 3, 'day'));
      else if (viewMode === 'week') setAnchorDate((d) => d.add(direction * 7, 'day'));
      else if (viewMode === 'month') setAnchorDate((d) => d.add(direction, 'month'));
      else if (viewMode === 'year') setAnchorDate((d) => d.add(direction, 'year'));
      else setAnchorDate((d) => d.add(direction * 14, 'day'));
    },
    [viewMode]
  );

  const handleOpenQuickCreate = useCallback(
    (startIso?: string, endIso?: string, anchorRect?: CalendarAnchorRect | null) => {
      if (!isAdmin) return;
      setQuickView(null);
      const baseDate = startIso ? dayjs(startIso) : anchorDate;
      const defaultStart =
        startIso || fromVnDateParts(baseDate.year(), baseDate.month() + 1, baseDate.date(), 9, 0, 0).toISOString();
      const defaultEnd = endIso || new Date(new Date(defaultStart).getTime() + 60 * 60 * 1000).toISOString();
      setQuickCreate({
        startIso: defaultStart,
        endIso: defaultEnd,
        anchorRect,
      });
    },
    [isAdmin, anchorDate]
  );

  // Google Calendar Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

      const key = e.key.toLowerCase();
      if (key === 'escape') {
        setQuickView(null);
        setQuickCreate(null);
        return;
      }
      if (modalOpen || detailOpen || quickCreate) return;

      if (key === 'd') setViewMode('day');
      else if (key === 'w') setViewMode('week');
      else if (key === 'm') setViewMode('month');
      else if (key === 'y') setViewMode('year');
      else if (key === 'a') setViewMode('agenda');
      else if (key === 't') setAnchorDate(dayjs().startOf('day'));
      else if (key === 'j' || key === 'n') handleStepDate(1);
      else if (key === 'k' || key === 'p') handleStepDate(-1);
      else if (key === 'c' && isAdmin) {
        e.preventDefault();
        handleOpenQuickCreate();
      } else if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, detailOpen, quickCreate, isAdmin, handleStepDate, handleOpenQuickCreate]);

  const handleToggleCategory = (cat: MosCalendarCategory) => {
    setVisibleCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const handleSelectOccurrence = useCallback((occ: MosCalendarOccurrenceDto, anchorRect?: CalendarAnchorRect) => {
    setQuickCreate(null);
    setQuickView({ occ, anchorRect });
  }, []);

  const handleRsvp = async (eventId: string, rsvpStatus: MosCalendarRsvpStatus, rsvpNote?: string | null) => {
    try {
      const res = await apiClient.calendar.rsvpEvent(eventId, { rsvpStatus, rsvpNote });
      setDetailEvent((prev) => (prev && prev.id === eventId ? res.event : prev));
      setQuickView((prev) =>
        prev && (prev.occ.id === eventId || prev.occ.seriesMasterId === eventId)
          ? { ...prev, occ: { ...prev.occ, ...res.event, occurrenceKey: prev.occ.occurrenceKey } }
          : prev
      );
      message.success('Đã cập nhật trạng thái tham gia.');
      void fetchCalendarData();
    } catch {
      message.error('Không thể cập nhật RSVP.');
    }
  };

  const handleMoveOrResize = useCallback(
    async (occ: MosCalendarOccurrenceDto, nextStartIso: string, nextEndIso: string) => {
      if (!isAdmin) return;
      try {
        await apiClient.calendar.updateEvent(occ.seriesMasterId || occ.id, {
          startAt: nextStartIso,
          endAt: nextEndIso,
          editScope: occ.isRecurringInstance ? 'SINGLE' : 'ALL',
          occurrenceDate: occ.occurrenceDate,
        });
        message.success('Đã cập nhật thời gian lịch hẹn.');
        void fetchCalendarData();
      } catch {
        message.error('Không thể cập nhật giờ lịch hẹn.');
      }
    },
    [isAdmin, message, fetchCalendarData]
  );

  const handleCancelEvent = async (eventId: string, scope: MosCalendarEditScope, occurrenceDate?: string | null) => {
    try {
      await apiClient.calendar.cancelEvent(eventId, {
        editScope: scope,
        occurrenceDate: occurrenceDate || undefined,
      });
      message.success('Đã hủy lịch hẹn.');
      setQuickView(null);
      setDetailOpen(false);
      void fetchCalendarData();
    } catch {
      message.error('Không thể hủy lịch hẹn.');
    }
  };

  const handleJumpToChat = (convId?: string, msgId?: string | null) => {
    if (!convId) {
      router.push('/chat');
      return;
    }
    const query = msgId
      ? `/chat?convId=${encodeURIComponent(convId)}&msgId=${encodeURIComponent(msgId)}`
      : `/chat?convId=${encodeURIComponent(convId)}`;
    router.push(query);
  };

  const sidebarNode = (
    <CalendarMiniSidebar
      anchorDate={anchorDate}
      viewMode={viewMode}
      onSelectDate={(d) => {
        setAnchorDate(d.startOf('day'));
        if (tier === 'mobile') setSidebarOpen(false);
      }}
      isAdmin={isAdmin}
      onOpenCreate={(rect) => {
        if (tier === 'mobile') setSidebarOpen(false);
        handleOpenQuickCreate(undefined, undefined, rect);
      }}
      conversations={conversations}
      selectedConversationId={selectedConversationId}
      onChangeConversationId={setSelectedConversationId}
      visibleCategories={visibleCategories}
      onToggleCategory={handleToggleCategory}
      showTasks={showTasks}
      onToggleShowTasks={setShowTasks}
      eventDatesSet={eventDatesSet}
      upcomingCount={filteredOccurrences.length}
    />
  );

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden bg-white dark:bg-[#0b0f17] text-neutral-900 dark:text-neutral-100">
      <CalendarTopBar
        currentUser={currentUser}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        headerTitle={headerTitle}
        onToday={() => setAnchorDate(dayjs().startOf('day'))}
        onStepDate={handleStepDate}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        searchInputRef={searchInputRef}
        loading={loading}
        onRefresh={() => void fetchCalendarData()}
        onNavigateChat={(convId, msgId) => handleJumpToChat(convId, msgId)}
      />

      {/* Mobile Compact View Switcher Strip */}
      <div className="md:hidden shrink-0 px-3 py-1.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0e131f] flex items-center gap-1 overflow-x-auto">
        {MOBILE_VIEW_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setViewMode(opt.id)}
            className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              viewMode === opt.id
                ? 'bg-amber-500 text-black'
                : 'text-neutral-600 dark:text-neutral-300 bg-white dark:bg-white/5 border border-neutral-200 dark:border-neutral-700'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Desktop Collapsible Left Sidebar */}
        {sidebarOpen && tier === 'desktop' && <div className="h-full shrink-0">{sidebarNode}</div>}

        {/* Mobile / Tablet Slide-over Sidebar */}
        {sidebarOpen && tier !== 'desktop' && (
          <div className="fixed inset-0 top-14 z-40 bg-black/45 flex" onClick={() => setSidebarOpen(false)}>
            <div className="h-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
              {sidebarNode}
            </div>
          </div>
        )}

        {/* Calendar Canvas */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {loading && occurrences.length === 0 ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <StatePanel kind="loading" title="Đang tải mOS Calendar..." />
            </div>
          ) : viewMode === 'day' || viewMode === 'three_day' || viewMode === 'week' ? (
            <CalendarWeekDayGrid
              days={weekDays}
              occurrences={filteredOccurrences}
              tasks={tasks}
              showTasks={showTasks}
              isAdmin={isAdmin}
              onSelectEvent={handleSelectOccurrence}
              onCreateSlot={(s, e, rect) => handleOpenQuickCreate(s, e, rect)}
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
              onCreateOnDay={(s, e, rect) => handleOpenQuickCreate(s, e, rect)}
              onMoveEventToDay={handleMoveOrResize}
            />
          ) : viewMode === 'year' ? (
            <CalendarYearGrid
              year={anchorDate.year()}
              occurrences={filteredOccurrences}
              onSelectDay={(d) => {
                setAnchorDate(d);
                setViewMode('day');
              }}
              onSelectEvent={handleSelectOccurrence}
            />
          ) : (
            <div className="flex-1 overflow-y-auto p-3 sm:p-5">
              <CalendarAgendaView
                occurrences={filteredOccurrences}
                tasks={tasks}
                showTasks={showTasks}
                currentStaffId={currentStaffId}
                onSelectEvent={(occ) => handleSelectOccurrence(occ)}
                onRsvp={handleRsvp}
                onJoinVoiceCall={(convId) => handleJumpToChat(convId)}
              />
            </div>
          )}
        </main>
      </div>

      {/* Mobile Floating + FAB */}
      {isAdmin && (
        <button
          type="button"
          aria-label="Tạo lịch hẹn mới"
          onClick={() => handleOpenQuickCreate()}
          className="md:hidden fixed right-4 bottom-5 z-30 w-13 h-13 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black shadow-xl flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
        >
          <Plus size={24} strokeWidth={2.6} />
        </button>
      )}

      {/* Floating Quick-View Popover */}
      <CalendarEventQuickPopover
        occurrence={quickView?.occ || null}
        anchorRect={quickView?.anchorRect}
        currentStaffId={currentStaffId}
        isAdmin={isAdmin}
        onClose={() => setQuickView(null)}
        onExpandDetail={(occ) => {
          setQuickView(null);
          setDetailEvent(occ);
          setDetailOccurrenceDate(occ.occurrenceDate);
          setDetailOpen(true);
        }}
        onEdit={(ev, occDate) => {
          setQuickView(null);
          setEditingEvent(ev);
          setModalOccurrenceDate(occDate || null);
          setDraft(null);
          setModalOpen(true);
        }}
        onCancelEvent={handleCancelEvent}
        onRsvp={handleRsvp}
        onJumpToChat={handleJumpToChat}
        onJoinVoiceCall={(convId) => handleJumpToChat(convId)}
      />

      {/* Floating Quick-Create Popover */}
      <CalendarQuickCreatePopover
        open={Boolean(quickCreate)}
        initialStartIso={quickCreate?.startIso || new Date().toISOString()}
        initialEndIso={quickCreate?.endIso || new Date(Date.now() + 3600000).toISOString()}
        initialConversationId={selectedConversationId}
        anchorRect={quickCreate?.anchorRect}
        staffDirectory={staffDirectory}
        conversations={conversations}
        currentStaffId={currentStaffId}
        onClose={() => setQuickCreate(null)}
        onOpenFullModal={(nextDraft) => {
          setEditingEvent(null);
          setModalOccurrenceDate(null);
          setDraft(nextDraft);
          setModalOpen(true);
        }}
        onSaved={() => {
          message.success('Đã tạo lịch hẹn & gửi thông báo.');
          void fetchCalendarData();
        }}
      />

      {/* Full Modal (from "Tùy chọn khác..." or Edit) */}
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

      {/* Full Detail Drawer */}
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
};
