'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { Alert, Checkbox, DatePicker, Input, Radio, Select, Switch, TimePicker } from 'antd';
import { Bell, CalendarPlus, Clock, Lock, Mail, MapPin, Repeat, Sparkles } from 'lucide-react';
import {
  fromVnDateParts,
  toVnDateParts,
  vietnameseSearchFilter,
  type CreateMosCalendarEventRequest,
  type MosCalendarCategory,
  type MosCalendarColor,
  type MosCalendarConflictItem,
  type MosCalendarEditScope,
  type MosCalendarEventDto,
  type MosCalendarLocationType,
  type MosCalendarRecurrenceFreq,
  type MosChatConversation,
  type MosChatStaffMember,
  type UpdateMosCalendarEventRequest,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import { AdaptiveModal, AdaptiveOverlayFooter } from '../ui';
import { CalendarEventAttendeesSection } from './CalendarEventAttendeesSection';
import { partitionCalendarAttendees } from './CalendarAttendeeAvatars';
import {
  CALENDAR_CATEGORY_LABELS,
  CALENDAR_COLOR_STYLES,
  CALENDAR_LOCATION_LABELS,
  CALENDAR_REMINDER_OPTIONS,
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
  onClose: () => void;
  onSaved: (event: MosCalendarEventDto) => void;
}

const COLORS: MosCalendarColor[] = ['amber', 'blue', 'emerald', 'violet', 'rose', 'slate'];

function isoToVnDayjs(iso?: string | null): Dayjs {
  if (!iso) return dayjs();
  const p = toVnDateParts(iso);
  return dayjs(
    `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
    'YYYY-MM-DD HH:mm'
  );
}

function combineVnDateAndTime(dateVal: Dayjs, timeVal: Dayjs): string {
  return fromVnDateParts(
    dateVal.year(),
    dateVal.month() + 1,
    dateVal.date(),
    timeVal.hour(),
    timeVal.minute(),
    0
  ).toISOString();
}

export const CalendarEventModal: React.FC<CalendarEventModalProps> = ({
  open,
  editingEvent,
  occurrenceDate,
  draft,
  staffDirectory,
  conversations = [],
  currentStaffId,
  onClose,
  onSaved,
}) => {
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

  const [conflicts, setConflicts] = useState<MosCalendarConflictItem[]>([]);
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
    } else {
      const s = draft?.startAt ? isoToVnDayjs(draft.startAt) : dayjs().add(1, 'hour').startOf('hour');
      const e = draft?.endAt ? isoToVnDayjs(draft.endAt) : s.add(1, 'hour');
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
    }
  }, [open, editingEvent, draft, currentStaffId]);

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

  // Debounced live conflict check (HOST + INVITED only — AUDIENCE excluded)
  useEffect(() => {
    const activeIds = Array.from(new Set([...hostIds, ...invitedIds]));
    if (!open || activeIds.length === 0) {
      setConflicts([]);
      return;
    }
    const startIso = allDay
      ? fromVnDateParts(dateVal.year(), dateVal.month() + 1, dateVal.date(), 0, 0, 0).toISOString()
      : combineVnDateAndTime(dateVal, startTime);
    const endIso = allDay
      ? fromVnDateParts(dateVal.year(), dateVal.month() + 1, dateVal.date(), 23, 59, 0).toISOString()
      : combineVnDateAndTime(dateVal, endTime);

    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) return;

    const timer = setTimeout(() => {
      apiClient.calendar
        .checkConflicts({
          startAt: startIso,
          endAt: endIso,
          hostStaffIds: hostIds,
          attendeeStaffIds: invitedIds,
          excludeEventId: editingEvent?.id || null,
        })
        .then((res) => setConflicts(res.conflicts || []))
        .catch(() => setConflicts([]));
    }, 350);

    return () => clearTimeout(timer);
  }, [open, hostIds, invitedIds, dateVal, startTime, endTime, allDay, editingEvent]);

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

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Vui lòng nhập tiêu đề lịch hẹn.');
      return;
    }

    const startAt = allDay
      ? fromVnDateParts(dateVal.year(), dateVal.month() + 1, dateVal.date(), 0, 0, 0).toISOString()
      : combineVnDateAndTime(dateVal, startTime);
    const endAt = allDay
      ? fromVnDateParts(dateVal.year(), dateVal.month() + 1, dateVal.date(), 23, 59, 0).toISOString()
      : combineVnDateAndTime(dateVal, endTime);

    if (new Date(endAt).getTime() <= new Date(startAt).getTime()) {
      setErrorMsg('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const payloadBase: CreateMosCalendarEventRequest = {
        title: cleanTitle,
        description: description.trim() || null,
        startAt,
        endAt,
        allDay,
        color,
        category,
        locationType,
        locationLabel:
          locationType === 'NONE'
            ? null
            : locationLabel.trim() || (locationType === 'MOS_VOICE_CALL' ? 'mOS Voice Call' : null),
        meetingUrl: locationType === 'ONLINE_LINK' ? meetingUrl.trim() || null : null,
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
      };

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

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      intent="form"
      zIndex={1050}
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
            className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-black text-xs font-extrabold cursor-pointer"
          >
            {saving ? 'Đang lưu...' : editingEvent ? 'Lưu thay đổi' : 'Tạo lịch & Thông báo'}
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

        {/* Date & Time Row */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 space-y-2.5 bg-neutral-50/60 dark:bg-neutral-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300">
              <Clock size={14} className="text-amber-500" />
              <span>Thời gian (GMT+7)</span>
            </span>
            <Checkbox checked={allDay} onChange={(e) => setAllDay(e.target.checked)}>
              <span className="text-xs">Cả ngày</span>
            </Checkbox>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <DatePicker
              value={dateVal}
              onChange={(d) => d && setDateVal(d)}
              format="DD/MM/YYYY"
              className="w-full"
              allowClear={false}
              getPopupContainer={(n) => n.parentElement || document.body}
            />
            {!allDay && (
              <>
                <TimePicker
                  value={startTime}
                  onChange={(t) => {
                    if (!t) return;
                    setStartTime(t);
                    if (t.isAfter(endTime) || t.isSame(endTime)) {
                      setEndTime(t.add(1, 'hour'));
                    }
                  }}
                  format="HH:mm"
                  minuteStep={5}
                  className="w-full"
                  allowClear={false}
                  getPopupContainer={(n) => n.parentElement || document.body}
                />
                <TimePicker
                  value={endTime}
                  onChange={(t) => t && setEndTime(t)}
                  format="HH:mm"
                  minuteStep={5}
                  className="w-full"
                  allowClear={false}
                  getPopupContainer={(n) => n.parentElement || document.body}
                />
              </>
            )}
          </div>

          {/* Recurrence */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <div className="flex items-center gap-2">
              <Repeat size={14} className="text-neutral-400 shrink-0" />
              <Select
                value={recurrenceFreq}
                onChange={(v) => setRecurrenceFreq(v)}
                className="w-full"
                getPopupContainer={(n) => n.parentElement || document.body}
                options={[
                  { value: 'NONE', label: 'Không lặp lại' },
                  { value: 'DAILY', label: 'Lặp hàng ngày' },
                  { value: 'WEEKLY', label: 'Lặp hàng tuần' },
                  { value: 'MONTHLY', label: 'Lặp hàng tháng' },
                ]}
              />
            </div>
            {recurrenceFreq !== 'NONE' && (
              <DatePicker
                value={recurrenceUntil}
                onChange={(d) => setRecurrenceUntil(d)}
                format="DD/MM/YYYY"
                placeholder="Lặp đến ngày (tuỳ chọn)"
                className="w-full"
                getPopupContainer={(n) => n.parentElement || document.body}
              />
            )}
          </div>
        </div>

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
          conflicts={conflicts}
          onAddWholeConversationAsAudience={handleAddWholeConversationAsAudience}
          onAddWholeConversationAsInvited={handleAddWholeConversationAsInvited}
        />

        {/* Location & Linked Chat Space */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <div className="text-xs font-semibold text-neutral-500 mb-1 flex items-center gap-1">
              <MapPin size={12} />
              <span>Hình thức / Địa điểm</span>
            </div>
            <Select
              value={locationType}
              onChange={(v) => setLocationType(v)}
              className="w-full"
              getPopupContainer={(n) => n.parentElement || document.body}
              options={(Object.keys(CALENDAR_LOCATION_LABELS) as MosCalendarLocationType[]).map((k) => ({
                value: k,
                label: CALENDAR_LOCATION_LABELS[k],
              }))}
            />
          </div>

          <div>
            <div className="text-xs font-semibold text-neutral-500 mb-1">Gắn phòng mOS Chat</div>
            <Select
              allowClear
              showSearch
              filterOption={vietnameseSearchFilter}
              value={conversationId || undefined}
              onChange={(val) => setConversationId(val || null)}
              placeholder="Chọn nhóm chat (tuỳ chọn)"
              className="w-full"
              getPopupContainer={(n) => n.parentElement || document.body}
              options={conversations.filter((c) => c.type === 'space').map((c) => ({ value: c.id, label: c.name }))}
            />
          </div>
        </div>

        {locationType !== 'NONE' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Input
              value={locationLabel}
              onChange={(e) => setLocationLabel(e.target.value)}
              placeholder={
                locationType === 'BRANCH'
                  ? 'Tên chi nhánh (vd: Đề Thám, Thảo Điền...)'
                  : 'Tên phòng họp / ghi chú địa điểm'
              }
            />
            {locationType === 'ONLINE_LINK' && (
              <Input
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/..."
              />
            )}
          </div>
        )}

        {/* Reminders & Category & Color */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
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
              <Select
                value={category}
                onChange={(v) => setCategory(v)}
                className="flex-1"
                getPopupContainer={(n) => n.parentElement || document.body}
                options={(Object.keys(CALENDAR_CATEGORY_LABELS) as MosCalendarCategory[]).map((k) => ({
                  value: k,
                  label: CALENDAR_CATEGORY_LABELS[k],
                }))}
              />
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
