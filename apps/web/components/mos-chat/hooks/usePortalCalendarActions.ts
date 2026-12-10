'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MessageInstance } from 'antd/es/message/interface';
import {
  canCreateCalendarEvents,
  isAdminOrSuperAdminRole,
  type MosCalendarDelegationDto,
  type MosCalendarEditScope,
  type MosCalendarEventCardSummary,
  type MosCalendarEventDto,
  type MosCalendarReminderAlertPayload,
  type MosCalendarRsvpStatus,
  type MosChatConversation,
  type MosChatMessage,
  type SafeAny,
} from '@mos-lab/shared';
import { apiClient, resolveApiBaseUrl } from '../../../lib/api-client';
import type { CalendarEventDraft } from '../../calendar/CalendarEventModal';

export interface UsePortalCalendarActionsParams {
  currentUser?: SafeAny;
  currentStaffId?: number | null;
  setConversations: React.Dispatch<React.SetStateAction<MosChatConversation[]>>;
  fetchBootstrap: (skipCache?: boolean) => Promise<SafeAny>;
  antdMessage: MessageInstance;
}

function toSummaryFromDto(event: MosCalendarEventDto): MosCalendarEventCardSummary {
  return {
    eventId: event.id,
    title: event.title,
    description: event.description ?? null,
    startAt: event.startAt,
    endAt: event.endAt,
    allDay: event.allDay,
    timezone: event.timezone,
    color: event.color,
    category: event.category,
    locationType: event.locationType,
    locationLabel: event.locationLabel ?? null,
    meetingUrl: event.meetingUrl ?? null,
    conversationId: event.conversationId ?? null,
    conversationName: event.conversationName ?? null,
    sourceMessageId: event.sourceMessageId ?? null,
    isPrivate: event.isPrivate,
    status: event.status,
    recurrenceFreq: event.recurrenceFreq,
    recurrenceInterval: event.recurrenceInterval,
    recurrenceByDay: event.recurrenceByDay ?? null,
    creatorStaffId: event.creatorStaffId,
    creatorName: event.creatorName,
    attendees: event.attendees,
    rsvpSummary: event.rsvpSummary,
  };
}

export function usePortalCalendarActions({
  currentUser,
  currentStaffId,
  setConversations,
  fetchBootstrap,
  antdMessage,
}: UsePortalCalendarActionsParams) {
  const isAdmin = isAdminOrSuperAdminRole(currentUser?.role);
  const [myExecutives, setMyExecutives] = useState<MosCalendarDelegationDto[]>([]);
  const canCreateCalendar =
    canCreateCalendarEvents(currentUser?.role) || myExecutives.some((d) => d.canDirectBook || d.canPropose);

  useEffect(() => {
    if (!currentStaffId || typeof apiClient?.calendar?.listDelegations !== 'function') return;
    let cancelled = false;
    void apiClient.calendar
      .listDelegations()
      .then((res) => {
        if (!cancelled) setMyExecutives(res.myExecutives || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentStaffId]);

  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [calendarDraft, setCalendarDraft] = useState<CalendarEventDraft | null>(null);
  const [editingCalendarEvent, setEditingCalendarEvent] = useState<MosCalendarEventDto | null>(null);
  const [calendarOccurrenceDate, setCalendarOccurrenceDate] = useState<string | null>(null);

  const [detailCalendarOpen, setDetailCalendarOpen] = useState(false);
  const [detailCalendarEvent, setDetailCalendarEvent] = useState<MosCalendarEventDto | null>(null);
  const [activeCalendarReminderAlert, setActiveCalendarReminderAlert] =
    useState<MosCalendarReminderAlertPayload | null>(null);
  const [calendarRefreshTick, setCalendarRefreshTick] = useState(0);

  const snoozeTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = snoozeTimersRef.current;
    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, []);

  // Listen to SSE /api/chat/stream for live CALENDAR_EVENT_UPSERT & CALENDAR_REMINDER_ALERT
  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined' || !currentStaffId) return;
    const token = window.localStorage.getItem('token') || window.localStorage.getItem('mos_token');
    if (!token) return;

    let closed = false;
    let source: EventSource | null = null;
    try {
      const base = resolveApiBaseUrl();
      // Only attach when browser allows same-origin/cookie or token query
      const url = `${base}/chat/stream?token=${encodeURIComponent(token)}`;
      source = new EventSource(url, { withCredentials: true });
      source.onmessage = (evt) => {
        if (closed || !evt.data) return;
        try {
          const parsed = JSON.parse(evt.data) as { type?: string; payload?: SafeAny };
          if (parsed.type === 'CALENDAR_REMINDER_ALERT' && parsed.payload) {
            setActiveCalendarReminderAlert(parsed.payload as MosCalendarReminderAlertPayload);
          } else if (parsed.type === 'CALENDAR_EVENT_UPSERT' && parsed.payload?.cardSummary) {
            const summary = parsed.payload.cardSummary as MosCalendarEventCardSummary;
            setConversations((prev) =>
              prev.map((c) => ({
                ...c,
                messages: (c.messages || []).map((m) =>
                  m.calendarEventId === summary.eventId ? { ...m, calendarEvent: summary } : m
                ),
              }))
            );
            setCalendarRefreshTick((t) => t + 1);
          }
        } catch {
          // ignore malformed SSE chunk
        }
      };
    } catch {
      // ignore SSE setup error
    }

    return () => {
      closed = true;
      source?.close();
    };
  }, [currentStaffId, setConversations]);

  const resolveDefaultBehalfForConv = useCallback(
    (conv?: MosChatConversation | null): number | null => {
      if (!conv || myExecutives.length === 0) return null;
      if (conv.type === 'dm' && !conv.isSelf) {
        const matched = myExecutives.find(
          (ex) =>
            Number(conv.participantStaffId) === ex.executiveStaffId ||
            (Array.isArray(conv.memberIds) && conv.memberIds.map(Number).includes(ex.executiveStaffId))
        );
        if (matched) return matched.executiveStaffId;
      }
      return null;
    },
    [myExecutives]
  );

  const openCalendarModalFromMessage = useCallback(
    async (msg: MosChatMessage, conv?: MosChatConversation | null) => {
      if (!canCreateCalendar) {
        antdMessage.warning('Chỉ Admin, Giáo viên, Quản lý hoặc Thư ký được ủy quyền mới có quyền tạo lịch hẹn mới.');
        return;
      }

      const defaultBehalf = resolveDefaultBehalfForConv(conv);
      const targetConvId = conv?.id || msg.conversationId;
      const fallbackAttendeeIds = Array.from(
        new Set(
          [Number(msg.senderId), Number(currentStaffId), ...(defaultBehalf ? [defaultBehalf] : [])].filter(
            (n) => Number.isFinite(n) && n > 0
          )
        )
      );

      setEditingCalendarEvent(null);
      setCalendarOccurrenceDate(null);

      const normalizedMsgText = (msg.text || '').normalize('NFC').trim();

      try {
        const parsed = await apiClient.calendar.parseMessage({
          conversationId: targetConvId,
          messageId: msg.id,
          text: normalizedMsgText,
          senderStaffId: Number(msg.senderId) || null,
          senderName: msg.senderName,
          referenceDateIso: msg.createdAt,
        });

        setCalendarDraft({
          title: parsed.title,
          description: normalizedMsgText && normalizedMsgText !== parsed.title ? normalizedMsgText : null,
          startAt: parsed.startAt,
          endAt: parsed.endAt,
          allDay: parsed.allDay,
          conversationId: targetConvId,
          conversationName: conv?.name || null,
          sourceMessageId: msg.id,
          locationType: conv?.type === 'space' ? 'MOS_VOICE_CALL' : 'NONE',
          locationLabel: conv?.name || null,
          onBehalfOfStaffId: defaultBehalf,
          hostStaffIds: defaultBehalf ? [defaultBehalf] : currentStaffId ? [currentStaffId] : [],
          attendeeStaffIds: Array.from(new Set([...parsed.suggestedAttendeeStaffIds, ...fallbackAttendeeIds])),
          parsedConfidence: parsed.confidence,
          matchedLabels: parsed.matchedLabels,
        });
      } catch {
        const fallbackTitle =
          normalizedMsgText.length <= 120
            ? normalizedMsgText || 'Lịch họp mới'
            : normalizedMsgText
                .slice(0, 120)
                .replace(/\s+\S*$/, '')
                .trim();
        setCalendarDraft({
          title: fallbackTitle || 'Lịch họp mới',
          description: normalizedMsgText && normalizedMsgText !== fallbackTitle ? normalizedMsgText : null,
          conversationId: targetConvId,
          conversationName: conv?.name || null,
          sourceMessageId: msg.id,
          locationType: conv?.type === 'space' ? 'MOS_VOICE_CALL' : 'NONE',
          locationLabel: conv?.name || null,
          onBehalfOfStaffId: defaultBehalf,
          hostStaffIds: defaultBehalf ? [defaultBehalf] : currentStaffId ? [currentStaffId] : [],
          attendeeStaffIds: fallbackAttendeeIds,
        });
      }

      setCalendarModalOpen(true);
    },
    [canCreateCalendar, currentStaffId, antdMessage, resolveDefaultBehalfForConv]
  );

  const openNewCalendarEventForConversation = useCallback(
    (conv?: MosChatConversation | null) => {
      if (!canCreateCalendar) {
        antdMessage.warning('Chỉ Admin, Giáo viên, Quản lý hoặc Thư ký được ủy quyền mới có quyền tạo lịch hẹn mới.');
        return;
      }
      const defaultBehalf = resolveDefaultBehalfForConv(conv);
      setEditingCalendarEvent(null);
      setCalendarOccurrenceDate(null);
      setCalendarDraft({
        conversationId: conv?.id || null,
        conversationName: conv?.name || null,
        locationType: conv?.type === 'space' ? 'MOS_VOICE_CALL' : 'NONE',
        locationLabel: conv?.name || null,
        onBehalfOfStaffId: defaultBehalf,
        hostStaffIds: defaultBehalf ? [defaultBehalf] : currentStaffId ? [currentStaffId] : [],
        attendeeStaffIds: currentStaffId && !defaultBehalf ? [currentStaffId] : [],
      });
      setCalendarModalOpen(true);
    },
    [canCreateCalendar, currentStaffId, antdMessage, resolveDefaultBehalfForConv]
  );

  const openCalendarEventDetail = useCallback(
    async (eventId: string) => {
      try {
        const res = await apiClient.calendar.getEvent(eventId);
        if (res.event) {
          setDetailCalendarEvent(res.event);
          setDetailCalendarOpen(true);
        }
      } catch {
        antdMessage.error('Không thể mở chi tiết lịch hẹn.');
      }
    },
    [antdMessage]
  );

  const handleCalendarRsvp = useCallback(
    async (eventId: string, rsvpStatus: MosCalendarRsvpStatus, rsvpNote?: string | null) => {
      try {
        const res = await apiClient.calendar.rsvpEvent(eventId, { rsvpStatus, rsvpNote });
        const updatedSummary = toSummaryFromDto(res.event);
        setDetailCalendarEvent((prev) => (prev && prev.id === eventId ? res.event : prev));
        setConversations((prev) =>
          prev.map((c) => ({
            ...c,
            messages: (c.messages || []).map((m) =>
              m.calendarEventId === eventId ? { ...m, calendarEvent: updatedSummary } : m
            ),
          }))
        );
        setCalendarRefreshTick((t) => t + 1);
        antdMessage.success('Đã cập nhật phản hồi tham gia.');
      } catch {
        antdMessage.error('Không thể cập nhật RSVP.');
      }
    },
    [setConversations, antdMessage]
  );

  const handleCancelCalendarEvent = useCallback(
    async (eventId: string, scope: MosCalendarEditScope, occDate?: string | null) => {
      try {
        const res = await apiClient.calendar.cancelEvent(eventId, {
          editScope: scope,
          occurrenceDate: occDate || undefined,
        });
        const summary = toSummaryFromDto(res.event);
        setDetailCalendarOpen(false);
        setConversations((prev) =>
          prev.map((c) => ({
            ...c,
            messages: (c.messages || []).map((m) =>
              m.calendarEventId === eventId ? { ...m, calendarEvent: summary } : m
            ),
          }))
        );
        setCalendarRefreshTick((t) => t + 1);
        antdMessage.success('Đã hủy lịch hẹn.');
      } catch {
        antdMessage.error('Không thể hủy lịch hẹn.');
      }
    },
    [setConversations, antdMessage]
  );

  const handleCalendarEventSaved = useCallback(
    (event: MosCalendarEventDto) => {
      const summary = toSummaryFromDto(event);
      setDetailCalendarEvent((prev) => (prev && prev.id === event.id ? event : prev));
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          messages: (c.messages || []).map((m) =>
            m.calendarEventId === event.id ? { ...m, calendarEvent: summary } : m
          ),
        }))
      );
      setCalendarRefreshTick((t) => t + 1);
      antdMessage.success(editingCalendarEvent ? 'Đã cập nhật lịch hẹn.' : 'Đã tạo lịch hẹn & gửi thông báo.');
      void fetchBootstrap(true);
    },
    [editingCalendarEvent, setConversations, fetchBootstrap, antdMessage]
  );

  const handleSnoozeCalendarReminder = useCallback(
    (alert: MosCalendarReminderAlertPayload) => {
      setActiveCalendarReminderAlert(null);
      const timer = window.setTimeout(
        () => {
          setActiveCalendarReminderAlert(alert);
        },
        10 * 60 * 1000
      );
      snoozeTimersRef.current.push(timer);
      antdMessage.info('Sẽ nhắc lại lịch hẹn sau 10 phút.');
    },
    [antdMessage]
  );

  const handleCalendarApproval = useCallback(
    async (eventId: string, decision: 'APPROVE' | 'REJECT', note?: string | null): Promise<boolean> => {
      try {
        const res = await apiClient.calendar.approveEvent(eventId, { decision, note: note ?? null });
        const summary = toSummaryFromDto(res.event);
        setDetailCalendarEvent((prev) => (prev && prev.id === eventId ? res.event : prev));
        setConversations((prev) =>
          prev.map((c) => ({
            ...c,
            messages: (c.messages || []).map((m) =>
              m.calendarEventId === eventId ? { ...m, calendarEvent: summary } : m
            ),
          }))
        );
        setCalendarRefreshTick((t) => t + 1);
        antdMessage.success(
          decision === 'APPROVE' ? 'Đã duyệt chốt lịch hẹn & gửi lời mời.' : 'Đã phản hồi đổi giờ / từ chối cho Thư ký.'
        );
        void fetchBootstrap(true);
        return true;
      } catch {
        antdMessage.error('Không thể xử lý duyệt đề xuất lịch hẹn.');
        return false;
      }
    },
    [setConversations, fetchBootstrap, antdMessage]
  );

  return {
    isAdmin,
    canCreateCalendar,
    myExecutives,
    calendarModalOpen,
    setCalendarModalOpen,
    calendarDraft,
    editingCalendarEvent,
    setEditingCalendarEvent,
    calendarOccurrenceDate,
    setCalendarOccurrenceDate,
    detailCalendarOpen,
    setDetailCalendarOpen,
    detailCalendarEvent,
    activeCalendarReminderAlert,
    setActiveCalendarReminderAlert,
    calendarRefreshTick,
    openCalendarModalFromMessage,
    openNewCalendarEventForConversation,
    openCalendarEventDetail,
    handleCalendarRsvp,
    handleCalendarApproval,
    handleCancelCalendarEvent,
    handleCalendarEventSaved,
    handleSnoozeCalendarReminder,
  };
}
