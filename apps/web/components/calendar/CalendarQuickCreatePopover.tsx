'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Dayjs } from 'dayjs';
import { App, Checkbox, DatePicker, Select, Switch, TimePicker } from 'antd';
import { CalendarPlus, Lock, Sparkles, X } from 'lucide-react';
import {
  fromVnDateParts,
  isCalendarHttpUrl,
  type MosCalendarCategory,
  type MosCalendarColor,
  type MosCalendarDelegationDto,
  type MosCalendarEventDto,
  type MosCalendarSavedLocation,
  type MosCalendarSuggestedSlot,
  type MosChatConversation,
  type MosChatStaffMember,
  type SaveMosCalendarLocationRequest,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import { CalendarAvailabilityPanel } from './CalendarAvailabilityPanel';
import { CalendarQuickCreateExtras } from './CalendarQuickCreateExtras';
import type { CalendarEventDraft } from './CalendarEventModal';
import { confirmCalendarConflictSave, useCalendarConflictCheck } from './useCalendarConflictCheck';
import type { CalendarAnchorRect } from './calendar-types';
import {
  CALENDAR_CATEGORY_LABELS,
  CALENDAR_COLOR_STYLES,
  combineVnDateAndTime,
  computeCreatePopoverStyle,
  isoToVnDayjs,
} from './calendar-ui-helpers';

export interface CalendarQuickCreatePopoverProps {
  open: boolean;
  initialStartIso: string;
  initialEndIso: string;
  initialConversationId?: string | null;
  anchorRect?: CalendarAnchorRect | null;
  staffDirectory: MosChatStaffMember[];
  conversations: MosChatConversation[];
  currentStaffId: number | null;
  myExecutives?: MosCalendarDelegationDto[];
  defaultOnBehalfOfStaffId?: number | null;
  savedLocations?: MosCalendarSavedLocation[];
  onSaveLocation?: (payload: SaveMosCalendarLocationRequest) => Promise<MosCalendarSavedLocation | null>;
  onClose: () => void;
  onOpenFullModal: (draft: CalendarEventDraft) => void;
  onSaved: (event: MosCalendarEventDto) => void;
}

const EMPTY_DELEGATIONS: MosCalendarDelegationDto[] = [];
const EMPTY_SAVED_LOCATIONS: MosCalendarSavedLocation[] = [];

export const CalendarQuickCreatePopover: React.FC<CalendarQuickCreatePopoverProps> = ({
  open,
  initialStartIso,
  initialEndIso,
  initialConversationId,
  anchorRect,
  staffDirectory,
  conversations,
  currentStaffId,
  myExecutives = EMPTY_DELEGATIONS,
  defaultOnBehalfOfStaffId = null,
  savedLocations = EMPTY_SAVED_LOCATIONS,
  onSaveLocation,
  onClose,
  onOpenFullModal,
  onSaved,
}) => {
  const { message, modal } = App.useApp();
  const cardRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const myExecutivesRef = useRef(myExecutives);
  myExecutivesRef.current = myExecutives;

  const [smartText, setSmartText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [title, setTitle] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dateVal, setDateVal] = useState<Dayjs>(() => isoToVnDayjs());
  const [startTime, setStartTime] = useState<Dayjs>(() => isoToVnDayjs());
  const [endTime, setEndTime] = useState<Dayjs>(() => isoToVnDayjs().add(1, 'hour'));
  const [allDay, setAllDay] = useState(false);
  const [color, setColor] = useState<MosCalendarColor>('amber');
  const [category, setCategory] = useState<MosCalendarCategory>('MEETING');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [hostIds, setHostIds] = useState<number[]>([]);
  const [invitedIds, setInvitedIds] = useState<number[]>([]);
  const [audienceIds, setAudienceIds] = useState<number[]>([]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [locationInput, setLocationInput] = useState('');
  const [selectedSavedMapUrl, setSelectedSavedMapUrl] = useState<string | null>(null);
  const [onBehalfOfStaffId, setOnBehalfOfStaffId] = useState<number | null>(null);
  const [proposeForApproval, setProposeForApproval] = useState(false);
  const [saving, setSaving] = useState(false);
  const [popoverSize, setPopoverSize] = useState<{ height: number; viewportVersion: number }>({
    height: 560,
    viewportVersion: 0,
  });

  useEffect(() => {
    if (!open) return;
    const s = isoToVnDayjs(initialStartIso);
    const e = isoToVnDayjs(initialEndIso);
    setSmartText('');
    setTitle('');
    setErrorMsg(null);
    setDateVal(s);
    setStartTime(s);
    setEndTime(e);
    setAllDay(false);
    setColor('amber');
    setCategory('MEETING');
    setConversationId(initialConversationId || null);
    const initBehalf = defaultOnBehalfOfStaffId ?? null;
    const matchedDel = initBehalf ? myExecutivesRef.current.find((d) => d.executiveStaffId === initBehalf) : null;
    setOnBehalfOfStaffId(initBehalf);
    setProposeForApproval(Boolean(matchedDel && !matchedDel.canDirectBook && matchedDel.canPropose));
    setHostIds(initBehalf ? [initBehalf] : currentStaffId ? [currentStaffId] : []);
    setInvitedIds([]);
    setAudienceIds([]);
    setIsPrivate(false);
    setLocationInput('');
    setSelectedSavedMapUrl(null);
  }, [open, initialStartIso, initialEndIso, initialConversationId, currentStaffId, defaultOnBehalfOfStaffId]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (cardRef.current?.contains(target)) return;
      // Do not dismiss when interacting with Antd dropdowns or confirmation modal portals
      if (
        target.closest('.ant-picker-dropdown') ||
        target.closest('.ant-select-dropdown') ||
        target.closest('.ant-modal-root') ||
        target.closest('.ant-modal-wrap')
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [open, onClose]);

  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const h = cardRef.current?.getBoundingClientRect().height || 0;
      if (h > 0) {
        setPopoverSize((prev) => (Math.abs(prev.height - h) < 2 ? prev : { ...prev, height: Math.round(h) }));
      }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' && cardRef.current ? new ResizeObserver(measure) : null;
    if (ro && cardRef.current) ro.observe(cardRef.current);
    const onResize = () => {
      setPopoverSize((prev) => ({ ...prev, viewportVersion: prev.viewportVersion + 1 }));
      measure();
    };
    window.addEventListener('resize', onResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const currentStartIso = useMemo(
    () =>
      allDay
        ? fromVnDateParts(dateVal.year(), dateVal.month() + 1, dateVal.date(), 0, 0, 0).toISOString()
        : combineVnDateAndTime(dateVal, startTime),
    [allDay, dateVal, startTime]
  );
  const currentEndIso = useMemo(
    () =>
      allDay
        ? fromVnDateParts(dateVal.year(), dateVal.month() + 1, dateVal.date(), 23, 59, 0).toISOString()
        : combineVnDateAndTime(dateVal, endTime),
    [allDay, dateVal, endTime]
  );

  const { checking, conflicts, attendeeAvailability, suggestedSlots } = useCalendarConflictCheck({
    open,
    startAt: currentStartIso,
    endAt: currentEndIso,
    allDay,
    hostStaffIds: hostIds,
    attendeeStaffIds: invitedIds,
  });

  const floatingStyle = useMemo(() => {
    void popoverSize.viewportVersion;
    return computeCreatePopoverStyle(anchorRect, popoverSize.height);
  }, [anchorRect, popoverSize]);
  const linkedConversation = useMemo(
    () => conversations.find((c) => c.id === conversationId) || null,
    [conversations, conversationId]
  );

  if (!open) return null;

  const staffOptions = staffDirectory.map((s) => ({
    value: s.id,
    label: `${s.displayName} (${s.role})`,
  }));

  const handleSmartParse = async () => {
    const clean = smartText.trim();
    if (!clean) return;
    setParsing(true);
    try {
      const res = await apiClient.calendar.parseMessage({
        conversationId: conversationId || conversations[0]?.id || '',
        text: clean,
        senderStaffId: currentStaffId,
        referenceDateIso: new Date().toISOString(),
      });
      if (res.title) setTitle(res.title);
      if (res.startAt) {
        const s = isoToVnDayjs(res.startAt);
        setDateVal(s);
        setStartTime(s);
      }
      if (res.endAt) {
        setEndTime(isoToVnDayjs(res.endAt));
      }
      if (typeof res.allDay === 'boolean') setAllDay(res.allDay);
      if (Array.isArray(res.suggestedAttendeeStaffIds) && res.suggestedAttendeeStaffIds.length > 0) {
        const hostSet = new Set(hostIds);
        setInvitedIds(res.suggestedAttendeeStaffIds.filter((id) => !hostSet.has(id)));
      }
      message.success('Đã tách tự động thông tin lịch hẹn.');
    } catch {
      message.warning('Không thể phân tích câu gõ nhanh, anh có thể nhập trực tiếp bên dưới.');
    } finally {
      setParsing(false);
    }
  };

  const buildCurrentDraft = (): CalendarEventDraft => {
    const startAt = allDay
      ? fromVnDateParts(dateVal.year(), dateVal.month() + 1, dateVal.date(), 0, 0, 0).toISOString()
      : combineVnDateAndTime(dateVal, startTime);
    const endAt = allDay
      ? fromVnDateParts(dateVal.year(), dateVal.month() + 1, dateVal.date(), 23, 59, 0).toISOString()
      : combineVnDateAndTime(dateVal, endTime);
    const conv = conversations.find((c) => c.id === conversationId);
    const resolvedTitle = title.trim() || smartText.trim();
    const rawLocation = locationInput.trim();
    const locationIsUrl = isCalendarHttpUrl(rawLocation);
    const resolvedMapUrl = locationIsUrl ? rawLocation : selectedSavedMapUrl;
    return {
      title: resolvedTitle,
      startAt,
      endAt,
      allDay,
      color,
      category,
      locationType: rawLocation ? 'PHYSICAL_LOCATION' : conversationId ? 'MOS_VOICE_CALL' : 'NONE',
      locationLabel: rawLocation ? (locationIsUrl ? null : rawLocation) : conversationId ? 'mOS Voice Call' : null,
      meetingUrl: rawLocation && resolvedMapUrl ? resolvedMapUrl : null,
      conversationId,
      conversationName: conv?.name || null,
      isPrivate,
      attendeeStaffIds: invitedIds,
      hostStaffIds: hostIds,
      audienceStaffIds: audienceIds,
      onBehalfOfStaffId,
      proposeForApproval: Boolean(onBehalfOfStaffId && proposeForApproval),
    };
  };

  const applySuggestedSlot = (slot: MosCalendarSuggestedSlot) => {
    setAllDay(false);
    setDateVal(isoToVnDayjs(slot.startAt));
    setStartTime(isoToVnDayjs(slot.startAt));
    setEndTime(isoToVnDayjs(slot.endAt));
  };

  const performCreateEvent = async (cleanTitle: string, draft: CalendarEventDraft) => {
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await apiClient.calendar.createEvent({
        title: cleanTitle,
        startAt: draft.startAt!,
        endAt: draft.endAt!,
        allDay,
        color,
        category,
        locationType: draft.locationType || 'NONE',
        locationLabel: draft.locationLabel ?? null,
        meetingUrl: draft.meetingUrl ?? null,
        conversationId,
        conversationName: draft.conversationName || null,
        isPrivate,
        reminderMinutes: [30, 10],
        attendeeStaffIds: invitedIds,
        hostStaffIds: hostIds,
        audienceStaffIds: audienceIds,
        onBehalfOfStaffId,
        proposeForApproval: Boolean(onBehalfOfStaffId && proposeForApproval),
      });
      onSaved(res.event);
      onClose();
    } catch (err) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      const errText = apiMsg || (err instanceof Error ? err.message : 'Không thể lưu lịch hẹn.');
      setErrorMsg(errText);
      message.error(errText);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    const cleanTitle = title.trim() || smartText.trim();
    if (!cleanTitle) {
      const msg = 'Vui lòng nhập tiêu đề lịch hẹn.';
      setErrorMsg(msg);
      message.warning(msg);
      titleInputRef.current?.focus();
      return;
    }
    const draft = buildCurrentDraft();
    if (new Date(draft.endAt!).getTime() <= new Date(draft.startAt!).getTime()) {
      const msg = 'Giờ kết thúc phải sau giờ bắt đầu.';
      setErrorMsg(msg);
      message.warning(msg);
      return;
    }
    if (conflicts.length > 0) {
      confirmCalendarConflictSave({
        modal,
        conflicts,
        suggestedSlots,
        actionLabel: 'Vẫn tạo lịch trùng',
        onApplySlot: applySuggestedSlot,
        onConfirmProceed: () => performCreateEvent(cleanTitle, draft),
      });
      return;
    }
    await performCreateEvent(cleanTitle, draft);
  };

  const isMobileOverlay = Object.keys(floatingStyle).length === 0;

  return (
    <div
      className={
        isMobileOverlay
          ? 'fixed inset-0 z-[1000] bg-black/45 flex items-center justify-center p-4'
          : 'pointer-events-none fixed inset-0 z-[1000]'
      }
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-label="Tạo nhanh lịch hẹn"
        data-testid="calendar-quick-create-popover"
        style={floatingStyle}
        className="pointer-events-auto flex flex-col max-h-[calc(100vh-24px)] w-full max-w-[410px] rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#131926] shadow-2xl overflow-hidden text-neutral-900 dark:text-neutral-100"
      >
        {/* Header */}
        <div className="shrink-0 px-3.5 py-2.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between bg-neutral-50/70 dark:bg-white/[0.03]">
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <CalendarPlus size={14} className="text-amber-500" />
            <span>Tạo nhanh lịch hẹn</span>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-7 h-7 rounded-full inline-flex items-center justify-center text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-white/10 cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-3 text-xs">
          {/* Primary Title Input */}
          <input
            ref={titleInputRef}
            type="text"
            autoFocus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              }
            }}
            placeholder="Thêm tiêu đề"
            className="w-full px-1 pb-1.5 border-b-2 border-neutral-200 dark:border-neutral-700 focus:border-amber-500 bg-transparent text-base font-extrabold focus:outline-none"
          />

          {/* Optional Vietnamese Natural Language Quick Parse Bar */}
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/5 px-2.5 py-1.5">
            <Sparkles size={14} className="text-amber-500 shrink-0" />
            <input
              type="text"
              value={smartText}
              onChange={(e) => {
                setSmartText(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSmartParse();
                }
              }}
              placeholder="Hoặc gõ AI tách nhanh: Họp CVL 9h mai..."
              className="flex-1 bg-transparent text-xs focus:outline-none placeholder:text-neutral-400"
            />
            <button
              type="button"
              disabled={parsing || !smartText.trim()}
              onClick={() => void handleSmartParse()}
              className="px-2 py-0.5 rounded-lg bg-amber-500 text-black font-bold text-[11px] disabled:opacity-40 cursor-pointer shrink-0"
            >
              {parsing ? '...' : 'Tách'}
            </button>
          </div>

          {/* Date & Time Row */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <DatePicker
                value={dateVal}
                onChange={(d) => d && setDateVal(d)}
                format="DD/MM/YYYY"
                allowClear={false}
                size="small"
                className="w-[126px]"
              />
              {!allDay && (
                <>
                  <TimePicker
                    value={startTime}
                    onChange={(t) => t && setStartTime(t)}
                    format="HH:mm"
                    minuteStep={15}
                    allowClear={false}
                    size="small"
                    className="w-[90px]"
                  />
                  <span className="text-neutral-400">–</span>
                  <TimePicker
                    value={endTime}
                    onChange={(t) => t && setEndTime(t)}
                    format="HH:mm"
                    minuteStep={15}
                    allowClear={false}
                    size="small"
                    className="w-[90px]"
                  />
                </>
              )}
              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer ml-auto">
                <Switch size="small" checked={allDay} onChange={setAllDay} />
                <span>Cả ngày</span>
              </label>
            </div>
          </div>

          {/* Color Dots & Category */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(Object.keys(CALENDAR_COLOR_STYLES) as MosCalendarColor[]).map((c) => {
                const active = color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    aria-label={CALENDAR_COLOR_STYLES[c].label}
                    onClick={() => setColor(c)}
                    className={`w-5 h-5 rounded-full ${CALENDAR_COLOR_STYLES[c].dotClass} cursor-pointer transition-transform ${
                      active ? 'ring-2 ring-offset-2 ring-amber-500 scale-110' : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>
            <Select
              size="small"
              value={category}
              onChange={(v) => setCategory(v)}
              className="w-[155px]"
              options={(Object.keys(CALENDAR_CATEGORY_LABELS) as MosCalendarCategory[]).map((k) => ({
                value: k,
                label: CALENDAR_CATEGORY_LABELS[k],
              }))}
            />
          </div>

          {/* Chat Room + Physical Location + Host / Invited / Audience */}
          <CalendarQuickCreateExtras
            locationInput={locationInput}
            setLocationInput={setLocationInput}
            selectedSavedMapUrl={selectedSavedMapUrl}
            setSelectedSavedMapUrl={setSelectedSavedMapUrl}
            savedLocations={savedLocations}
            onSaveLocation={onSaveLocation}
            conversationId={conversationId}
            setConversationId={setConversationId}
            conversations={conversations}
            linkedConversation={linkedConversation}
            staffOptions={staffOptions}
            staffDirectory={staffDirectory}
            hostIds={hostIds}
            setHostIds={setHostIds}
            invitedIds={invitedIds}
            setInvitedIds={setInvitedIds}
            audienceIds={audienceIds}
            setAudienceIds={setAudienceIds}
            myExecutives={myExecutives}
            onBehalfOfStaffId={onBehalfOfStaffId}
            onChangeOnBehalfOfStaffId={(execId) => {
              setOnBehalfOfStaffId(execId);
              if (execId) {
                setHostIds((prev) => Array.from(new Set([execId, ...prev.filter((id) => id !== currentStaffId)])));
                setInvitedIds((prev) => prev.filter((id) => id !== execId));
              } else if (currentStaffId) {
                setHostIds([currentStaffId]);
              }
            }}
            proposeForApproval={proposeForApproval}
            onChangeProposeForApproval={setProposeForApproval}
          />

          {/* Live Free/Busy Availability + Suggested Times */}
          <CalendarAvailabilityPanel
            compact
            checking={checking}
            conflicts={conflicts}
            attendeeAvailability={attendeeAvailability}
            suggestedSlots={suggestedSlots}
            requestedStartAt={currentStartIso}
            requestedEndAt={currentEndIso}
            allDay={allDay}
            onSelectSuggestedSlot={applySuggestedSlot}
          />

          {/* Private Toggle */}
          <Checkbox checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)}>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
              <Lock size={11} />
              <span>Giữ riêng tư (chỉ người được mời thấy)</span>
            </span>
          </Checkbox>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 px-3.5 py-2.5 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/70 dark:bg-white/[0.03] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              const draft = buildCurrentDraft();
              onClose();
              onOpenFullModal(draft);
            }}
            className="text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:text-amber-500 cursor-pointer"
          >
            Tùy chọn khác...
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className={`px-4 py-1.5 rounded-xl font-extrabold text-xs shadow-sm cursor-pointer disabled:opacity-60 ${
              conflicts.length > 0
                ? 'bg-rose-500 hover:bg-rose-400 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-black'
            }`}
          >
            {saving
              ? 'Đang lưu...'
              : conflicts.length > 0
                ? `Vẫn tạo lịch trùng (${conflicts.length})`
                : onBehalfOfStaffId && proposeForApproval
                  ? 'Gửi đề xuất'
                  : 'Lưu'}
          </button>
        </div>
      </div>
    </div>
  );
};
