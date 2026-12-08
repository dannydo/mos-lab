'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { App, Checkbox, DatePicker, Select, Switch, TimePicker } from 'antd';
import { BookmarkPlus, CalendarPlus, Crown, Eye, Lock, MapPin, Sparkles, Users, X } from 'lucide-react';
import {
  fromVnDateParts,
  isCalendarHttpUrl,
  toVnDateParts,
  vietnameseSearchFilter,
  type MosCalendarCategory,
  type MosCalendarColor,
  type MosCalendarEventDto,
  type MosCalendarSavedLocation,
  type MosChatConversation,
  type MosChatStaffMember,
  type SaveMosCalendarLocationRequest,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import { renderTextWithVectorFeather } from './CalendarAttendeeAvatars';
import type { CalendarEventDraft } from './CalendarEventModal';
import type { CalendarAnchorRect } from './calendar-types';
import { CALENDAR_CATEGORY_LABELS, CALENDAR_COLOR_STYLES } from './calendar-ui-helpers';

export interface CalendarQuickCreatePopoverProps {
  open: boolean;
  initialStartIso: string;
  initialEndIso: string;
  initialConversationId?: string | null;
  anchorRect?: CalendarAnchorRect | null;
  staffDirectory: MosChatStaffMember[];
  conversations: MosChatConversation[];
  currentStaffId: number | null;
  savedLocations?: MosCalendarSavedLocation[];
  onSaveLocation?: (payload: SaveMosCalendarLocationRequest) => Promise<MosCalendarSavedLocation | null>;
  onClose: () => void;
  onOpenFullModal: (draft: CalendarEventDraft) => void;
  onSaved: (event: MosCalendarEventDto) => void;
}

function isoToVnDayjs(iso: string): Dayjs {
  const p = toVnDateParts(iso);
  return dayjs(
    `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
  );
}

function combineVnDateAndTime(d: Dayjs, t: Dayjs): string {
  return fromVnDateParts(d.year(), d.month() + 1, d.date(), t.hour(), t.minute(), 0).toISOString();
}

function computeCreatePopoverStyle(anchorRect?: CalendarAnchorRect | null): React.CSSProperties {
  if (typeof window === 'undefined' || !anchorRect || window.innerWidth < 768) {
    return {};
  }
  const width = 410;
  const approxHeight = 470;
  const margin = 12;
  const preferRight = anchorRect.right + width + margin <= window.innerWidth;
  const left = preferRight ? anchorRect.right + margin : Math.max(margin, anchorRect.left - width - margin);
  const top = Math.max(60, Math.min(anchorRect.top, window.innerHeight - approxHeight - margin));
  return {
    position: 'fixed',
    top,
    left,
    width,
  };
}

export const CalendarQuickCreatePopover: React.FC<CalendarQuickCreatePopoverProps> = ({
  open,
  initialStartIso,
  initialEndIso,
  initialConversationId,
  anchorRect,
  staffDirectory,
  conversations,
  currentStaffId,
  savedLocations = [],
  onSaveLocation,
  onClose,
  onOpenFullModal,
  onSaved,
}) => {
  const { message } = App.useApp();
  const cardRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [smartText, setSmartText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [title, setTitle] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dateVal, setDateVal] = useState<Dayjs>(() => dayjs());
  const [startTime, setStartTime] = useState<Dayjs>(() => dayjs());
  const [endTime, setEndTime] = useState<Dayjs>(() => dayjs().add(1, 'hour'));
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
  const [savingLocation, setSavingLocation] = useState(false);
  const [saving, setSaving] = useState(false);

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
    setHostIds(currentStaffId ? [currentStaffId] : []);
    setInvitedIds([]);
    setAudienceIds([]);
    setIsPrivate(false);
    setLocationInput('');
    setSelectedSavedMapUrl(null);
  }, [open, initialStartIso, initialEndIso, initialConversationId, currentStaffId]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (cardRef.current?.contains(target)) return;
      // Do not dismiss when interacting with Antd dropdown portals (DatePicker/TimePicker/Select)
      if (target.closest('.ant-picker-dropdown') || target.closest('.ant-select-dropdown')) return;
      onClose();
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [open, onClose]);

  const floatingStyle = useMemo(() => computeCreatePopoverStyle(anchorRect), [anchorRect]);
  const linkedConversation = useMemo(
    () => conversations.find((c) => c.id === conversationId) || null,
    [conversations, conversationId]
  );

  if (!open) return null;

  const staffOptions = staffDirectory.map((s) => ({
    value: s.id,
    label: `${s.displayName} (${s.role})`,
  }));

  const handleAddConvAsAudience = () => {
    if (!linkedConversation) return;
    const convMembers = (linkedConversation.memberIds || []).map(Number).filter((id) => Number.isFinite(id) && id > 0);
    const pool = convMembers.length > 0 ? convMembers : staffDirectory.map((s) => s.id);
    const busySet = new Set([...hostIds, ...invitedIds]);
    setAudienceIds((prev) => Array.from(new Set([...prev, ...pool.filter((id) => !busySet.has(id))])));
  };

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
    };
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
        className="pointer-events-auto w-full max-w-[410px] rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#131926] shadow-2xl overflow-hidden text-neutral-900 dark:text-neutral-100"
      >
        {/* Header */}
        <div className="px-3.5 py-2.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between bg-neutral-50/70 dark:bg-white/[0.03]">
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

        <div className="p-3.5 space-y-3 text-xs">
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
          <div className="space-y-1.5">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent px-2 py-1">
                <MapPin size={12} className="text-rose-500 shrink-0" />
                <input
                  type="text"
                  data-testid="calendar-quick-location-input"
                  value={locationInput}
                  onChange={(e) => {
                    setLocationInput(e.target.value);
                    setSelectedSavedMapUrl(null);
                  }}
                  placeholder="Địa điểm / link Google Maps (tùy chọn)..."
                  className="flex-1 bg-transparent text-xs focus:outline-none placeholder:text-neutral-400"
                />
                {onSaveLocation && locationInput.trim() && !selectedSavedMapUrl && (
                  <button
                    type="button"
                    disabled={savingLocation}
                    title="Lưu vào địa điểm thường đến"
                    onClick={() => {
                      const val = locationInput.trim();
                      setSavingLocation(true);
                      void onSaveLocation({
                        label: isCalendarHttpUrl(val) ? '' : val,
                        mapUrl: isCalendarHttpUrl(val) ? val : null,
                      })
                        .then((saved) => {
                          if (saved) {
                            setLocationInput(saved.label);
                            setSelectedSavedMapUrl(saved.mapUrl || null);
                          }
                        })
                        .finally(() => setSavingLocation(false));
                    }}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold hover:bg-amber-500/25 cursor-pointer shrink-0"
                  >
                    <BookmarkPlus size={10} />
                    <span>Lưu</span>
                  </button>
                )}
              </div>

              {savedLocations.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {savedLocations.slice(0, 5).map((loc) => {
                    const active = locationInput.trim() === loc.label;
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => {
                          setLocationInput(loc.label);
                          setSelectedSavedMapUrl(loc.mapUrl || null);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-rose-500/15 border-rose-500/50 text-rose-700 dark:text-rose-300'
                            : 'bg-neutral-50 dark:bg-white/5 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-rose-400'
                        }`}
                      >
                        <MapPin size={9} className="text-rose-500 shrink-0" />
                        <span className="truncate max-w-[140px]">{loc.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <Select
              allowClear
              showSearch
              size="small"
              filterOption={vietnameseSearchFilter}
              placeholder="Gắn nhóm mOS Chat (tùy chọn)"
              value={conversationId || undefined}
              onChange={(v) => setConversationId(v || null)}
              className="w-full"
              options={conversations.filter((c) => c.type === 'space').map((c) => ({ value: c.id, label: c.name }))}
            />

            <div className="flex items-center gap-1.5">
              <Crown size={12} className="text-amber-500 shrink-0" />
              <Select
                mode="multiple"
                allowClear
                showSearch
                size="small"
                maxTagCount="responsive"
                filterOption={vietnameseSearchFilter}
                placeholder="Host / Chủ trì..."
                value={hostIds}
                onChange={(ids: number[]) => {
                  const s = new Set(ids);
                  setHostIds(ids);
                  setInvitedIds((prev) => prev.filter((id) => !s.has(id)));
                  setAudienceIds((prev) => prev.filter((id) => !s.has(id)));
                }}
                className="flex-1"
                options={staffOptions}
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Users size={12} className="text-sky-500 shrink-0" />
              <Select
                mode="multiple"
                allowClear
                showSearch
                size="small"
                maxTagCount="responsive"
                filterOption={vietnameseSearchFilter}
                placeholder="Người được mời..."
                value={invitedIds}
                onChange={(ids: number[]) => {
                  const hostSet = new Set(hostIds);
                  const clean = ids.filter((id) => !hostSet.has(id));
                  const cleanSet = new Set(clean);
                  setInvitedIds(clean);
                  setAudienceIds((prev) => prev.filter((id) => !cleanSet.has(id)));
                }}
                className="flex-1"
                options={staffOptions.filter((o) => !hostIds.includes(o.value))}
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <Eye size={12} className="text-neutral-400 shrink-0" />
                <Select
                  mode="multiple"
                  allowClear
                  showSearch
                  size="small"
                  maxTagCount="responsive"
                  filterOption={vietnameseSearchFilter}
                  placeholder="Khán giả (tùy chọn)..."
                  value={audienceIds}
                  onChange={(ids: number[]) => {
                    const busy = new Set([...hostIds, ...invitedIds]);
                    setAudienceIds(ids.filter((id) => !busy.has(id)));
                  }}
                  className="flex-1"
                  options={staffOptions.filter((o) => !hostIds.includes(o.value) && !invitedIds.includes(o.value))}
                />
              </div>
              {linkedConversation && (
                <button
                  type="button"
                  onClick={handleAddConvAsAudience}
                  className="ml-4 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                >
                  + Cả nhóm {renderTextWithVectorFeather(linkedConversation.name)} làm Khán giả
                </button>
              )}
            </div>
          </div>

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

        {/* Footer */}
        <div className="px-3.5 py-2.5 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/70 dark:bg-white/[0.03] flex items-center justify-between gap-2">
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
            className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs shadow-sm cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </div>
      </div>
    </div>
  );
};
