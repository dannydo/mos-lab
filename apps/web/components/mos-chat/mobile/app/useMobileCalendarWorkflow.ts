'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { message as antdMessage } from 'antd';
import {
  canCreateCalendarEvents,
  isAdminOrSuperAdminRole,
  type MosCalendarDelegationDto,
  type MosCalendarEditScope,
  type MosCalendarEventDto,
  type MosCalendarRsvpStatus,
  type MosCalendarSavedLocation,
  type MosChatConversation,
  type MosChatMessage,
  type MosChatStaffMember,
  type SafeAny,
  type SaveMosCalendarLocationRequest,
} from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';
import type { CalendarEventDraft } from '../../../calendar/CalendarEventModal';
import type { MosChatActiveSubtab, MosChatMobileView } from '../../types/mos-chat-types';

export interface UseMobileCalendarWorkflowParams {
  currentUser: SafeAny;
  activeConversation: MosChatConversation | null | undefined;
  staffDirectory: MosChatStaffMember[];
  setActiveConvId: (cid: string) => void;
  setActiveSubtab: (tab: MosChatActiveSubtab) => void;
  setMobileView: (view: MosChatMobileView) => void;
  refresh?: () => Promise<unknown>;
}

/**
 * Resolves CRM staff primary id (`crm_staff.id`), never `legacyStaffId`,
 * and manages stable calendar modal/drawer state across mobile chat re-renders.
 */
export function useMobileCalendarWorkflow({
  currentUser,
  activeConversation,
  staffDirectory,
  setActiveConvId,
  setActiveSubtab,
  setMobileView,
  refresh,
}: UseMobileCalendarWorkflowParams) {
  const currentStaffId = useMemo<number | null>(() => {
    const directId = Number(currentUser?.id);
    if (Number.isFinite(directId) && directId > 0) return directId;
    const uname = typeof currentUser?.username === 'string' ? currentUser.username.trim().toLowerCase() : '';
    if (!uname) return null;
    const matched = staffDirectory.find((s) => String(s.username || '').trim().toLowerCase() === uname);
    return matched && Number.isFinite(Number(matched.id)) && Number(matched.id) > 0 ? Number(matched.id) : null;
  }, [currentUser, staffDirectory]);

  const isAdmin = isAdminOrSuperAdminRole(currentUser?.role);
  const [myExecutives, setMyExecutives] = useState<MosCalendarDelegationDto[]>([]);
  const [savedLocations, setSavedLocations] = useState<MosCalendarSavedLocation[]>([]);

  const canCreateCalendar =
    canCreateCalendarEvents(currentUser?.role) || myExecutives.some((d) => d.canDirectBook || d.canPropose);

  useEffect(() => {
    if (!currentStaffId || typeof apiClient?.calendar?.listDelegations !== 'function') {
      setMyExecutives([]);
      return;
    }
    let cancelled = false;
    void apiClient.calendar
      .listDelegations()
      .then((res) => {
        if (!cancelled) setMyExecutives(res?.myExecutives || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentStaffId]);

  useEffect(() => {
    if (!currentStaffId || !canCreateCalendar || typeof apiClient?.calendar?.listSavedLocations !== 'function') {
      setSavedLocations([]);
      return;
    }
    let cancelled = false;
    void apiClient.calendar
      .listSavedLocations()
      .then((res) => {
        if (!cancelled) setSavedLocations(res?.locations || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentStaffId, canCreateCalendar]);

  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [calendarDraft, setCalendarDraft] = useState<CalendarEventDraft | null>(null);
  const [editingCalendarEvent, setEditingCalendarEvent] = useState<MosCalendarEventDto | null>(null);
  const [calendarOccurrenceDate, setCalendarOccurrenceDate] = useState<string | null>(null);

  const [detailCalendarOpen, setDetailCalendarOpen] = useState(false);
  const [detailCalendarEvent, setDetailCalendarEvent] = useState<MosCalendarEventDto | null>(null);
  const [detailOccurrenceDate, setDetailOccurrenceDate] = useState<string | null>(null);
  const [calendarRefreshTick, setCalendarRefreshTick] = useState(0);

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

  const openCreateForConversation = useCallback(
    (conv?: MosChatConversation | null) => {
      if (!canCreateCalendar) {
        antdMessage.warning('Chỉ Admin, Giáo viên, Quản lý hoặc Thư ký được ủy quyền mới có quyền tạo lịch hẹn mới.');
        return;
      }
      const targetConv = conv ?? activeConversation ?? null;
      const defaultBehalf = resolveDefaultBehalfForConv(targetConv);
      setEditingCalendarEvent(null);
      setCalendarOccurrenceDate(null);
      setCalendarDraft(
        targetConv
          ? {
              conversationId: targetConv.id,
              conversationName: targetConv.name,
              locationType: targetConv.type === 'space' ? 'MOS_VOICE_CALL' : 'NONE',
              locationLabel: targetConv.name,
              onBehalfOfStaffId: defaultBehalf,
              hostStaffIds: defaultBehalf ? [defaultBehalf] : currentStaffId ? [currentStaffId] : [],
              attendeeStaffIds: currentStaffId && !defaultBehalf ? [currentStaffId] : [],
            }
          : {
              onBehalfOfStaffId: null,
              hostStaffIds: currentStaffId ? [currentStaffId] : [],
            }
      );
      setCalendarModalOpen(true);
    },
    [canCreateCalendar, activeConversation, currentStaffId, resolveDefaultBehalfForConv]
  );

  const openCreateFromMessage = useCallback(
    async (msg: MosChatMessage, conv?: MosChatConversation | null) => {
      if (!canCreateCalendar) {
        antdMessage.warning('Chỉ Admin, Giáo viên, Quản lý hoặc Thư ký được ủy quyền mới có quyền tạo lịch hẹn mới.');
        return;
      }
      const targetConv = conv ?? activeConversation ?? null;
      const defaultBehalf = resolveDefaultBehalfForConv(targetConv);
      const targetConvId = targetConv?.id || msg.conversationId;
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
        if (typeof apiClient?.calendar?.parseMessage === 'function') {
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
            conversationName: targetConv?.name || null,
            sourceMessageId: msg.id,
            locationType: targetConv?.type === 'space' ? 'MOS_VOICE_CALL' : 'NONE',
            locationLabel: targetConv?.name || null,
            onBehalfOfStaffId: defaultBehalf,
            hostStaffIds: defaultBehalf ? [defaultBehalf] : currentStaffId ? [currentStaffId] : [],
            attendeeStaffIds: Array.from(new Set([...(parsed.suggestedAttendeeStaffIds || []), ...fallbackAttendeeIds])),
            parsedConfidence: parsed.confidence,
            matchedLabels: parsed.matchedLabels,
          });
          setCalendarModalOpen(true);
          return;
        }
      } catch {
        // Fallback below if message parsing fails
      }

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
        conversationName: targetConv?.name || null,
        sourceMessageId: msg.id,
        locationType: targetConv?.type === 'space' ? 'MOS_VOICE_CALL' : 'NONE',
        locationLabel: targetConv?.name || null,
        onBehalfOfStaffId: defaultBehalf,
        hostStaffIds: defaultBehalf ? [defaultBehalf] : currentStaffId ? [currentStaffId] : [],
        attendeeStaffIds: fallbackAttendeeIds,
      });
      setCalendarModalOpen(true);
    },
    [canCreateCalendar, activeConversation, currentStaffId, resolveDefaultBehalfForConv]
  );

  const openEventDetail = useCallback(async (eventId: string) => {
    if (typeof apiClient?.calendar?.getEvent !== 'function') return;
    try {
      const res = await apiClient.calendar.getEvent(eventId);
      if (res?.event) {
        setDetailCalendarEvent(res.event);
        setDetailOccurrenceDate(null);
        setDetailCalendarOpen(true);
      }
    } catch {
      antdMessage.error('Không thể mở chi tiết lịch hẹn.');
    }
  }, []);

  const openEditEvent = useCallback((ev: MosCalendarEventDto, occDate?: string | null) => {
    setDetailCalendarOpen(false);
    setEditingCalendarEvent(ev);
    setCalendarOccurrenceDate(occDate || null);
    setCalendarDraft(null);
    setCalendarModalOpen(true);
  }, []);

  const handleCalendarSaved = useCallback(
    (event: MosCalendarEventDto) => {
      setDetailCalendarEvent((prev) => (prev && prev.id === event.id ? event : prev));
      setCalendarRefreshTick((t) => t + 1);
      antdMessage.success(editingCalendarEvent ? 'Đã cập nhật lịch hẹn.' : 'Đã tạo lịch hẹn & gửi thông báo.');
      void refresh?.();
    },
    [editingCalendarEvent, refresh]
  );

  const handleCalendarRsvp = useCallback(
    async (eventId: string, rsvpStatus: MosCalendarRsvpStatus, rsvpNote?: string | null) => {
      if (typeof apiClient?.calendar?.rsvpEvent !== 'function') return;
      try {
        const res = await apiClient.calendar.rsvpEvent(eventId, { rsvpStatus, rsvpNote });
        setDetailCalendarEvent((prev) => (prev && prev.id === eventId ? res.event : prev));
        setCalendarRefreshTick((t) => t + 1);
        antdMessage.success('Đã cập nhật phản hồi tham gia.');
        void refresh?.();
      } catch {
        antdMessage.error('Không thể cập nhật RSVP.');
      }
    },
    [refresh]
  );

  const handleCalendarApproveProposal = useCallback(
    async (eventId: string, decision: 'APPROVE' | 'REJECT', note?: string | null): Promise<boolean> => {
      if (typeof apiClient?.calendar?.approveEvent !== 'function') return false;
      try {
        const res = await apiClient.calendar.approveEvent(eventId, { decision, note: note ?? null });
        setDetailCalendarEvent((prev) => (prev && prev.id === eventId ? res.event : prev));
        setCalendarRefreshTick((t) => t + 1);
        antdMessage.success(decision === 'APPROVE' ? 'Đã duyệt chốt lịch hẹn.' : 'Đã gửi phản hồi đổi giờ.');
        void refresh?.();
        return true;
      } catch {
        antdMessage.error('Không thể duyệt đề xuất lịch hẹn.');
        return false;
      }
    },
    [refresh]
  );

  const handleCancelCalendarEvent = useCallback(
    async (eventId: string, scope: MosCalendarEditScope, occDate?: string | null) => {
      if (typeof apiClient?.calendar?.cancelEvent !== 'function') return;
      try {
        await apiClient.calendar.cancelEvent(eventId, {
          editScope: scope,
          occurrenceDate: occDate || undefined,
        });
        setDetailCalendarOpen(false);
        setCalendarRefreshTick((t) => t + 1);
        antdMessage.success('Đã hủy lịch hẹn.');
        void refresh?.();
      } catch {
        antdMessage.error('Không thể hủy lịch hẹn.');
      }
    },
    [refresh]
  );

  const handleJumpToChat = useCallback(
    (convId: string, msgId?: string | null) => {
      setDetailCalendarOpen(false);
      if (convId) setActiveConvId(convId);
      setActiveSubtab('chat');
      setMobileView('room');
      if (msgId && typeof window !== 'undefined') {
        window.setTimeout(() => {
          const el = document.getElementById(`mos-chat-msg-${msgId}`);
          if (el && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.add('ring-2', 'ring-amber-400', 'bg-amber-500/10');
            window.setTimeout(() => {
              el.classList.remove('ring-2', 'ring-amber-400', 'bg-amber-500/10');
            }, 2500);
          }
        }, 150);
      }
    },
    [setActiveConvId, setActiveSubtab, setMobileView]
  );

  const handleSaveLocation = useCallback(
    async (payload: SaveMosCalendarLocationRequest): Promise<MosCalendarSavedLocation | null> => {
      if (typeof apiClient?.calendar?.saveLocation !== 'function') return null;
      try {
        const res = await apiClient.calendar.saveLocation(payload);
        if (res?.locations) setSavedLocations(res.locations);
        if (res?.location) {
          antdMessage.success(`Đã lưu "${res.location.label}" vào địa điểm thường đến`);
          return res.location;
        }
        return null;
      } catch {
        antdMessage.error('Không thể lưu địa điểm thường đến.');
        return null;
      }
    },
    []
  );

  const handleDeleteSavedLocation = useCallback(async (locationId: string) => {
    if (typeof apiClient?.calendar?.deleteSavedLocation !== 'function') return;
    try {
      const res = await apiClient.calendar.deleteSavedLocation(locationId);
      if (res?.locations) {
        setSavedLocations(res.locations);
      } else {
        setSavedLocations((prev) => prev.filter((item) => item.id !== locationId));
      }
      antdMessage.success('Đã xóa địa điểm đã lưu');
    } catch {
      antdMessage.error('Không thể xóa địa điểm đã lưu.');
    }
  }, []);

  return {
    currentStaffId,
    isAdmin,
    canCreateCalendar,
    myExecutives,
    savedLocations,
    calendarModalOpen,
    setCalendarModalOpen,
    calendarDraft,
    editingCalendarEvent,
    calendarOccurrenceDate,
    detailCalendarOpen,
    setDetailCalendarOpen,
    detailCalendarEvent,
    detailOccurrenceDate,
    calendarRefreshTick,
    openCreateForConversation,
    openCreateFromMessage,
    openEventDetail,
    openEditEvent,
    handleCalendarSaved,
    handleCalendarRsvp,
    handleCalendarApproveProposal,
    handleCancelCalendarEvent,
    handleJumpToChat,
    handleSaveLocation,
    handleDeleteSavedLocation,
  };
}
