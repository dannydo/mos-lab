'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { Alert, App, Input, Radio, Select, Switch } from 'antd';
import { Bell, CalendarPlus, Lock, Mail, Sparkles } from 'lucide-react';
import {
  fromVnDateParts,
  isCalendarHttpUrl,
  type CreateMosCalendarEventRequest,
  type MosCalendarCategory,
  type MosCalendarColor,
  type MosCalendarDelegationDto,
  type MosCalendarEditScope,
  type MosCalendarEventDto,
  type MosCalendarExternalGuestDto,
  type MosCalendarLocationType,
  type MosCalendarRecurrenceFreq,
  type MosCalendarSavedLocation,
  type MosCalendarSuggestedSlot,
  type MosChatConversation,
  type MosChatStaffMember,
  type SaveMosCalendarLocationRequest,
  type UpdateMosCalendarEventRequest,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import { AdaptiveModal, AdaptiveOverlayFooter } from '../ui';
import { CalendarEventAttendeesSection } from './CalendarEventAttendeesSection';
import { CalendarEventDateTimeSection } from './CalendarEventDateTimeSection';
import { CalendarEventLocationFields } from './CalendarEventLocationFields';
import { CalendarEventSecretaryAndGuestsSection } from './CalendarEventSecretaryAndGuestsSection';
import { partitionCalendarAttendees } from './CalendarAttendeeAvatars';
import { confirmCalendarConflictSave, useCalendarConflictCheck } from './useCalendarConflictCheck';
import {
  CALENDAR_CATEGORY_LABELS,
  CALENDAR_COLOR_STYLES,
  CALENDAR_REMINDER_OPTIONS,
  combineVnDateAndTime,
  isoToVnDayjs,
} from './calendar-ui-helpers';

export interface CalendarEventDraft {
  title?: string;
  description?: string | null;
  startAt?: string;
  endAt?: string;
  allDay?: boolean;
  color?: MosCalendarColor;
  category?: MosCalendarCategory;
  locationType?: MosCalendarLocationType;
  locationLabel?: string | null;
  meetingUrl?: string | null;
  conversationId?: string | null;
  conversationName?: string | null;
  sourceMessageId?: string | null;
  isPrivate?: boolean;
  recurrenceFreq?: MosCalendarRecurrenceFreq;
  recurrenceInterval?: number;
  recurrenceUntil?: string | null;
  reminderMinutes?: number[];
  sendEmailInvite?: boolean;
  attendeeStaffIds?: number[];
  hostStaffIds?: number[];
  audienceStaffIds?: number[];
  onBehalfOfStaffId?: number | null;
  proposeForApproval?: boolean;
  externalGuests?: MosCalendarExternalGuestDto[];
  parsedConfidence?: 'HIGH' | 'MEDIUM' | 'LOW';
  matchedLabels?: string[];
}

export interface CalendarEventModalProps {
  open: boolean;
  editingEvent?: MosCalendarEventDto | null;
  occurrenceDate?: string | null;
  draft?: CalendarEventDraft | null;
  staffDirectory: MosChatStaffMember[];
  conversations?: MosChatConversation[];
  currentStaffId?: number | null;
  myExecutives?: MosCalendarDelegationDto[];
  defaultOnBehalfOfStaffId?: number | null;
  savedLocations?: MosCalendarSavedLocation[];
  onSaveLocation?: (payload: SaveMosCalendarLocationRequest) => Promise<MosCalendarSavedLocation | null>;
  onDeleteSavedLocation?: (id: string) => Promise<void>;
  zIndex?: number;
  onClose: () => void;
  onSaved: (event: MosCalendarEventDto) => void;
}

const COLORS: MosCalendarColor[] = ['amber', 'blue', 'emerald', 'violet', 'rose', 'slate'];

const EMPTY_CONVERSATIONS: MosChatConversation[] = [];
const EMPTY_DELEGATIONS: MosCalendarDelegationDto[] = [];
const EMPTY_SAVED_LOCATIONS: MosCalendarSavedLocation[] = [];

export const CalendarEventModal: React.FC<CalendarEventModalProps> = ({
  open,
  editingEvent,
  occurrenceDate,
  draft,
  staffDirectory,
  conversations = EMPTY_CONVERSATIONS,
  currentStaffId,
  myExecutives = EMPTY_DELEGATIONS,
  defaultOnBehalfOfStaffId = null,
  savedLocations = EMPTY_SAVED_LOCATIONS,
  onSaveLocation,
  onDeleteSavedLocation,
  zIndex = 1050,
  onClose,
  onSaved,
}) => {
  const { modal } = App.useApp();
  const myExecutivesRef = useRef(myExecutives);
  myExecutivesRef.current = myExecutives;
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateVal, setDateVal] = useState<Dayjs>(() => dayjs());
  const [startTime, setStartTime] = useState<Dayjs>(() => dayjs().hour(9).minute(0));
  const [endTime, setEndTime] = useState<Dayjs>(() => dayjs().hour(10).minute(0));
  const [allDay, setAllDay] = useState(false);
  const [color, setColor] = useState<MosCalendarColor>('amber');
  const [category, setCategory] = useState<MosCalendarCategory>('MEETING');
  const [locationType, setLocationType] = useState<MosCalendarLocationType>('NONE');
  const [locationLabel, setLocationLabel] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [hostIds, setHostIds] = useState<number[]>([]);
  const [invitedIds, setInvitedIds] = useState<number[]>([]);
  const [audienceIds, setAudienceIds] = useState<number[]>([]);
  const [recurrenceFreq, setRecurrenceFreq] = useState<MosCalendarRecurrenceFreq>('NONE');
  const [recurrenceInterval, setRecurrenceInterval] = useState<number>(1);
  const [recurrenceUntil, setRecurrenceUntil] = useState<Dayjs | null>(null);
  const [reminderMinutes, setReminderMinutes] = useState<number[]>([30, 10]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [sendEmailInvite, setSendEmailInvite] = useState(false);
  const [editScope, setEditScope] = useState<MosCalendarEditScope>('ALL');
  const [onBehalfOfStaffId, setOnBehalfOfStaffId] = useState<number | null>(null);
  const [proposeForApproval, setProposeForApproval] = useState(false);
  const [externalGuests, setExternalGuests] = useState<MosCalendarExternalGuestDto[]>([]);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isRecurringEdit = Boolean(
    editingEvent && editingEvent.recurrenceFreq !== 'NONE' && !editingEvent.recurrenceParentId
  );

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setEditScope('ALL');
    if (editingEvent) {
      const s = isoToVnDayjs(editingEvent.startAt);
      const e = isoToVnDayjs(editingEvent.endAt);
      setTitle(editingEvent.title);
      setDescription(editingEvent.description || '');
      setDateVal(s);
      setStartTime(s);
      setEndTime(e);
      setAllDay(editingEvent.allDay);
      setColor(editingEvent.color);
      setCategory(editingEvent.category);
      setLocationType(editingEvent.locationType);
      setLocationLabel(editingEvent.locationLabel || '');
      setMeetingUrl(editingEvent.meetingUrl || '');
      setConversationId(editingEvent.conversationId || null);
      const grouped = partitionCalendarAttendees(editingEvent.attendees);
      setHostIds(grouped.hosts.map((a) => a.staffId));
      setInvitedIds(grouped.invited.map((a) => a.staffId));
      setAudienceIds(grouped.audience.map((a) => a.staffId));
      setRecurrenceFreq(editingEvent.recurrenceFreq);
      setRecurrenceInterval(editingEvent.recurrenceInterval || 1);
      setRecurrenceUntil(editingEvent.recurrenceUntil ? isoToVnDayjs(editingEvent.recurrenceUntil) : null);
      setReminderMinutes(editingEvent.reminderMinutes || [30, 10]);
      setIsPrivate(editingEvent.isPrivate);
      setSendEmailInvite(editingEvent.sendEmailInvite);
      setOnBehalfOfStaffId(editingEvent.onBehalfOfStaffId ?? null);
      setProposeForApproval(editingEvent.status === 'PROPOSED' || editingEvent.approvalStatus === 'REJECTED');
      setExternalGuests(editingEvent.externalGuests || []);
    } else {
      const s = draft?.startAt ? isoToVnDayjs(draft.startAt) : dayjs().add(1, 'hour').startOf('hour');
      const e = draft?.endAt ? isoToVnDayjs(draft.endAt) : s.add(1, 'hour');
      const initBehalf = draft?.onBehalfOfStaffId ?? defaultOnBehalfOfStaffId ?? null;
      const matchedDel = initBehalf ? myExecutivesRef.current.find((d) => d.executiveStaffId === initBehalf) : null;
      setTitle(draft?.title || '');
      setDescription(draft?.description || '');
      setDateVal(s);
      setStartTime(s);
      setEndTime(e);
      setAllDay(Boolean(draft?.allDay));
      setColor(draft?.color || 'amber');
      setCategory(draft?.category || 'MEETING');
      setLocationType(draft?.locationType || (draft?.conversationId ? 'MOS_VOICE_CALL' : 'NONE'));
      setLocationLabel(draft?.locationLabel || draft?.conversationName || '');
      setMeetingUrl(draft?.meetingUrl || '');
      setConversationId(draft?.conversationId || null);
      const nextHosts =
        draft?.hostStaffIds && draft.hostStaffIds.length > 0
          ? Array.from(new Set(draft.hostStaffIds))
          : initBehalf
            ? [initBehalf]
            : currentStaffId
              ? [currentStaffId]
              : [];
      const hostSet = new Set(nextHosts);
      const nextInvited = Array.from(new Set((draft?.attendeeStaffIds || []).filter((id) => !hostSet.has(id))));
      const busySet = new Set([...nextHosts, ...nextInvited]);
      const nextAudience = Array.from(new Set((draft?.audienceStaffIds || []).filter((id) => !busySet.has(id))));
      setHostIds(nextHosts);
      setInvitedIds(nextInvited);
      setAudienceIds(nextAudience);
      setRecurrenceFreq(draft?.recurrenceFreq || 'NONE');
      setRecurrenceInterval(draft?.recurrenceInterval || 1);
      setRecurrenceUntil(draft?.recurrenceUntil ? isoToVnDayjs(draft.recurrenceUntil) : null);
      setReminderMinutes(draft?.reminderMinutes || [30, 10]);
      setIsPrivate(Boolean(draft?.isPrivate));
      setSendEmailInvite(Boolean(draft?.sendEmailInvite));
      setOnBehalfOfStaffId(initBehalf);
      setProposeForApproval(
        draft?.proposeForApproval ?? Boolean(matchedDel && !matchedDel.canDirectBook && matchedDel.canPropose)
      );
      setExternalGuests(draft?.externalGuests || []);
    }
  }, [open, editingEvent, draft, currentStaffId, defaultOnBehalfOfStaffId]);

  const linkedConversation = useMemo(
    () => conversations.find((c) => c.id === conversationId) || null,
    [conversations, conversationId]
  );

  const uniqueRoles = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const s of staffDirectory) {
      const r = String(s.role || '').toLowerCase();
      if (!r) continue;
      const list = map.get(r) || [];
      list.push(s.id);
      map.set(r, list);
    }
    return Array.from(map.entries()).map(([role, ids]) => ({ role, ids }));
  }, [staffDirectory]);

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

  const {
    checking: checkingConflicts,
    conflicts,
    attendeeAvailability,
    suggestedSlots,
  } = useCalendarConflictCheck({
    open,
    startAt: currentStartIso,
    endAt: currentEndIso,
    allDay,
    hostStaffIds: hostIds,
    attendeeStaffIds: invitedIds,
    excludeEventId: editingEvent?.id || null,
  });

  const applySuggestedSlot = (slot: MosCalendarSuggestedSlot) => {
    setAllDay(false);
    setDateVal(isoToVnDayjs(slot.startAt));
    setStartTime(isoToVnDayjs(slot.startAt));
    setEndTime(isoToVnDayjs(slot.endAt));
  };

  const resolveConvMemberIds = () => {
    if (!linkedConversation) return [];
    const convMembers = (linkedConversation.memberIds || []).map(Number).filter((id) => Number.isFinite(id) && id > 0);
    return convMembers.length > 0 ? convMembers : staffDirectory.map((s) => s.id);
  };

  const handleAddWholeConversationAsAudience = () => {
    const busySet = new Set([...hostIds, ...invitedIds]);
    const targetIds = resolveConvMemberIds().filter((id) => !busySet.has(id));
    setAudienceIds((prev) => Array.from(new Set([...prev, ...targetIds])));
  };

  const handleAddWholeConversationAsInvited = () => {
    const hostSet = new Set(hostIds);
    const targetIds = resolveConvMemberIds().filter((id) => !hostSet.has(id));
    const targetSet = new Set(targetIds);
    setInvitedIds((prev) => Array.from(new Set([...prev, ...targetIds])));
    setAudienceIds((prev) => prev.filter((id) => !targetSet.has(id)));
  };

  const performSave = async (payloadBase: CreateMosCalendarEventRequest) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = editingEvent
        ? await apiClient.calendar.updateEvent(editingEvent.id, {
            ...payloadBase,
            editScope: isRecurringEdit ? editScope : 'ALL',
            occurrenceDate: occurrenceDate || undefined,
          } satisfies UpdateMosCalendarEventRequest)
        : await apiClient.calendar.createEvent(payloadBase);

      onSaved(res.event);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể lưu lịch hẹn.';
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Vui lòng nhập tiêu đề lịch hẹn.');
      return;
    }

    const startAt = currentStartIso;
    const endAt = currentEndIso;
    if (new Date(endAt).getTime() <= new Date(startAt).getTime()) {
      setErrorMsg('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }

    const rawLabel = locationLabel.trim();
    const rawUrl = meetingUrl.trim();
    const labelIsUrl = locationType === 'PHYSICAL_LOCATION' && isCalendarHttpUrl(rawLabel) && !rawUrl;
    const resolvedLabel =
      locationType === 'NONE'
        ? null
        : labelIsUrl
          ? null
          : rawLabel || (locationType === 'MOS_VOICE_CALL' ? 'mOS Voice Call' : null);
    const resolvedUrl =
      locationType === 'ONLINE_LINK' || locationType === 'PHYSICAL_LOCATION'
        ? rawUrl || (labelIsUrl ? rawLabel : null)
        : null;

    const payloadBase: CreateMosCalendarEventRequest = {
      title: cleanTitle,
      description: description.trim() || null,
      startAt,
      endAt,
      allDay,
      color,
      category,
      locationType,
      locationLabel: resolvedLabel,
      meetingUrl: resolvedUrl,
      conversationId,
      conversationName: linkedConversation?.name || draft?.conversationName || editingEvent?.conversationName || null,
      sourceMessageId: draft?.sourceMessageId || editingEvent?.sourceMessageId || null,
      isPrivate,
      recurrenceFreq,
      recurrenceInterval,
      recurrenceUntil: recurrenceUntil
        ? fromVnDateParts(
            recurrenceUntil.year(),
            recurrenceUntil.month() + 1,
            recurrenceUntil.date(),
            23,
            59,
            59
          ).toISOString()
        : null,
      reminderMinutes,
      sendEmailInvite,
      attendeeStaffIds: invitedIds,
      hostStaffIds: hostIds,
      audienceStaffIds: audienceIds,
      onBehalfOfStaffId,
      proposeForApproval: Boolean(onBehalfOfStaffId && proposeForApproval),
      externalGuests: externalGuests.filter((g) => g.name.trim().length > 0),
    };

    if (conflicts.length > 0) {
      confirmCalendarConflictSave({
        modal,
        conflicts,
        suggestedSlots,
        actionLabel: editingEvent ? 'Vẫn lưu lịch trùng' : 'Vẫn tạo lịch trùng',
        zIndex: Math.max(1300, zIndex + 50),
        onApplySlot: applySuggestedSlot,
        onConfirmProceed: () => performSave(payloadBase),
      });
      return;
    }
    await performSave(payloadBase);
  };

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      intent="form"
      zIndex={zIndex}
      destroyOnHidden
      title={
        <div className="flex items-center gap-2">
          <CalendarPlus size={18} className="text-amber-500" />
          <span>{editingEvent ? 'Chỉnh sửa lịch hẹn' : 'Tạo lịch hẹn mới'}</span>
        </div>
      }
      footer={
        <AdaptiveOverlayFooter className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold hover:border-neutral-400 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSubmit()}
            className={`h-9 px-4 rounded-xl disabled:opacity-60 text-xs font-extrabold cursor-pointer ${
              conflicts.length > 0
                ? 'bg-rose-500 hover:bg-rose-400 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-black'
            }`}
          >
            {saving
              ? 'Đang lưu...'
              : conflicts.length > 0
                ? editingEvent
                  ? `Vẫn lưu lịch trùng (${conflicts.length})`
                  : `Vẫn tạo lịch trùng (${conflicts.length})`
                : editingEvent
                  ? editingEvent.approvalStatus === 'REJECTED'
                    ? 'Sửa & Đề xuất lại'
                    : 'Lưu thay đổi'
                  : onBehalfOfStaffId && proposeForApproval
                    ? 'Gửi đề xuất duyệt'
                    : 'Tạo lịch & Thông báo'}
          </button>
        </AdaptiveOverlayFooter>
      }
    >
      <div className="space-y-4">
        {draft?.parsedConfidence && !editingEvent && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
            <Sparkles size={14} className="text-amber-500 shrink-0" />
            <span>
              Đã tự động điền thông tin từ tin nhắn Chat
              {draft.matchedLabels?.length ? ` (${draft.matchedLabels.join(', ')})` : ''}. Anh kiểm tra lại rồi bấm tạo
              nhé!
            </span>
          </div>
        )}

        {errorMsg && <Alert type="error" showIcon message={errorMsg} />}

        {/* Title */}
        <div>
          <Input
            size="large"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Thêm tiêu đề cuộc họp (vd: Họp CV Lông)"
            className="font-semibold"
          />
        </div>

        <CalendarEventDateTimeSection
          dateVal={dateVal}
          setDateVal={setDateVal}
          startTime={startTime}
          setStartTime={setStartTime}
          endTime={endTime}
          setEndTime={setEndTime}
          allDay={allDay}
          setAllDay={setAllDay}
          recurrenceFreq={recurrenceFreq}
          setRecurrenceFreq={setRecurrenceFreq}
          recurrenceUntil={recurrenceUntil}
          setRecurrenceUntil={setRecurrenceUntil}
        />

        <CalendarEventSecretaryAndGuestsSection
          myExecutives={myExecutives}
          isEditing={Boolean(editingEvent)}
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
          externalGuests={externalGuests}
          onChangeExternalGuests={setExternalGuests}
          onSuggestEnableEmailInvite={() => setSendEmailInvite(true)}
        />

        {/* Recurring Edit Scope */}
        {isRecurringEdit && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
            <div className="text-xs font-bold mb-1.5">Phạm vi áp dụng cho lịch lặp:</div>
            <Radio.Group
              value={editScope}
              onChange={(e) => setEditScope(e.target.value)}
              className="flex flex-wrap gap-3"
            >
              <Radio value="SINGLE">Chỉ buổi này ({occurrenceDate})</Radio>
              <Radio value="FUTURE">Từ buổi này trở đi</Radio>
              <Radio value="ALL">Tất cả chuỗi lịch</Radio>
            </Radio.Group>
          </div>
        )}

        <CalendarEventAttendeesSection
          hostIds={hostIds}
          setHostIds={setHostIds}
          invitedIds={invitedIds}
          setInvitedIds={setInvitedIds}
          audienceIds={audienceIds}
          setAudienceIds={setAudienceIds}
          staffDirectory={staffDirectory}
          linkedConversation={linkedConversation}
          uniqueRoles={uniqueRoles}
          checkingConflicts={checkingConflicts}
          conflicts={conflicts}
          attendeeAvailability={attendeeAvailability}
          suggestedSlots={suggestedSlots}
          requestedStartAt={currentStartIso}
          requestedEndAt={currentEndIso}
          allDay={allDay}
          onSelectSuggestedSlot={applySuggestedSlot}
          onAddWholeConversationAsAudience={handleAddWholeConversationAsAudience}
          onAddWholeConversationAsInvited={handleAddWholeConversationAsInvited}
        />

        <CalendarEventLocationFields
          locationType={locationType}
          setLocationType={setLocationType}
          locationLabel={locationLabel}
          setLocationLabel={setLocationLabel}
          meetingUrl={meetingUrl}
          setMeetingUrl={setMeetingUrl}
          conversationId={conversationId}
          setConversationId={setConversationId}
          conversations={conversations}
          savedLocations={savedLocations}
          onSaveLocation={onSaveLocation}
          onDeleteSavedLocation={onDeleteSavedLocation}
        />

        {/* Reminders & Category & Color */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <div className="text-xs font-semibold text-neutral-500 mb-1 flex items-center gap-1">
              <Bell size={12} />
              <span>Nhắc lịch tự động</span>
            </div>
            <Select
              mode="multiple"
              value={reminderMinutes}
              onChange={(vals: number[]) => setReminderMinutes(vals)}
              className="w-full"
              getPopupContainer={(n) => n.parentElement || document.body}
              options={CALENDAR_REMINDER_OPTIONS}
            />
          </div>

          <div>
            <div className="text-xs font-semibold text-neutral-500 mb-1">Phân loại & Màu sắc</div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Select
                  value={category}
                  onChange={(v) => setCategory(v)}
                  className="w-full"
                  getPopupContainer={(n) => n.parentElement || document.body}
                  options={(Object.keys(CALENDAR_CATEGORY_LABELS) as MosCalendarCategory[]).map((k) => ({
                    value: k,
                    label: CALENDAR_CATEGORY_LABELS[k],
                  }))}
                />
              </div>
              <div className="flex items-center gap-1">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={CALENDAR_COLOR_STYLES[c].label}
                    onClick={() => setColor(c)}
                    className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${CALENDAR_COLOR_STYLES[c].dotClass} ${
                      color === c ? 'ring-2 ring-offset-2 ring-amber-500 scale-110' : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Description */}
        <Input.TextArea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Nội dung chi tiết cuộc họp, tài liệu chuẩn bị..."
        />

        {/* Privacy & Email Options */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-neutral-200 dark:border-neutral-800">
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <Switch size="small" checked={isPrivate} onChange={setIsPrivate} />
            <Lock size={13} className="text-neutral-400" />
            <span>Giữ riêng tư (không đăng thẻ ra nhóm chung)</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <Switch size="small" checked={sendEmailInvite} onChange={setSendEmailInvite} />
            <Mail size={13} className="text-neutral-400" />
            <span>Gửi Email kèm file .ics</span>
          </label>
        </div>
      </div>
    </AdaptiveModal>
  );
};
