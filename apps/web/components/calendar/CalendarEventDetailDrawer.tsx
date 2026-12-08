'use client';

import React, { useState } from 'react';
import { Input, Popconfirm, Radio } from 'antd';
import {
  Bell,
  Calendar,
  Check,
  Download,
  ExternalLink,
  HelpCircle,
  MapPin,
  MessageSquare,
  Pencil,
  PhoneCall,
  Repeat,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  buildGoogleCalendarAddUrl,
  resolvePhysicalLocationMapUrl,
  type MosCalendarAttendeeDto,
  type MosCalendarEditScope,
  type MosCalendarEventDto,
  type MosCalendarRsvpStatus,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import { AdaptiveDrawer, StatusTag } from '../ui';
import {
  CalendarGroupedAttendeesList,
  renderTextWithVectorFeather,
  type CalendarAttendeeActionHandlers,
} from './CalendarAttendeeAvatars';
import {
  CALENDAR_CATEGORY_LABELS,
  CALENDAR_COLOR_STYLES,
  CALENDAR_RSVP_LABELS,
  CALENDAR_RSVP_STATUS_TYPE,
  formatRecurrenceSummary,
  formatVnEventDateHeading,
  formatVnEventTimeRange,
} from './calendar-ui-helpers';

export interface CalendarEventDetailDrawerProps {
  open: boolean;
  event: MosCalendarEventDto | null;
  occurrenceDate?: string | null;
  currentStaffId?: number | null;
  currentUser?: CalendarAttendeeActionHandlers['currentUser'];
  isAdmin: boolean;
  staffDirectory?: MosChatStaffMember[];
  onClose: () => void;
  onRsvp: (eventId: string, status: MosCalendarRsvpStatus, note?: string | null) => Promise<void> | void;
  onEdit: (event: MosCalendarEventDto, occurrenceDate?: string | null) => void;
  onCancelEvent: (eventId: string, scope: MosCalendarEditScope, occurrenceDate?: string | null) => Promise<void>;
  onJumpToChat?: (conversationId: string, messageId?: string | null) => void;
  onJoinVoiceCall?: (conversationId: string) => void;
  onDirectChatAttendee?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
  onDirectVoiceCallAttendee?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
}

export const CalendarEventDetailDrawer: React.FC<CalendarEventDetailDrawerProps> = ({
  open,
  event,
  occurrenceDate,
  currentStaffId,
  currentUser,
  isAdmin,
  staffDirectory,
  onClose,
  onRsvp,
  onEdit,
  onCancelEvent,
  onJumpToChat,
  onJoinVoiceCall,
  onDirectChatAttendee,
  onDirectVoiceCallAttendee,
}) => {
  const [rsvpNote, setRsvpNote] = useState('');
  const [submittingRsvp, setSubmittingRsvp] = useState(false);
  const [cancelScope, setCancelScope] = useState<MosCalendarEditScope>('ALL');

  if (!event) {
    return <AdaptiveDrawer open={open} onClose={onClose} title="Chi tiết lịch hẹn" intent="form" zIndex={1050} />;
  }

  const colorStyle = CALENDAR_COLOR_STYLES[event.color] || CALENDAR_COLOR_STYLES.amber;
  const isCancelled = event.status === 'CANCELLED';
  const isRecurring = event.recurrenceFreq !== 'NONE' && !event.recurrenceParentId;
  const recurrenceText = formatRecurrenceSummary(event.recurrenceFreq, event.recurrenceInterval, event.startAt);
  const myAttendee = currentStaffId
    ? event.attendees.find((a) => Number(a.staffId) === Number(currentStaffId))
    : undefined;
  const googleUrl = buildGoogleCalendarAddUrl(event);
  const icsUrl = apiClient.calendar.getIcsDownloadUrl(event.id);

  const handleRsvpClick = async (status: MosCalendarRsvpStatus) => {
    setSubmittingRsvp(true);
    try {
      await onRsvp(event.id, status, rsvpNote.trim() || undefined);
    } finally {
      setSubmittingRsvp(false);
    }
  };

  return (
    <AdaptiveDrawer
      open={open}
      onClose={onClose}
      intent="form"
      zIndex={1050}
      title={
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-3 h-3 rounded-full shrink-0 ${colorStyle.dotClass}`} />
          <span className="truncate font-bold">{event.title}</span>
        </div>
      }
      extra={
        isAdmin && !isCancelled ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEdit(event, occurrenceDate)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-neutral-200 dark:border-neutral-700 hover:border-amber-500 cursor-pointer"
            >
              <Pencil size={13} />
              <span>Sửa</span>
            </button>
            <Popconfirm
              title="Hủy lịch hẹn này?"
              description={
                isRecurring ? (
                  <div className="pt-1">
                    <div className="text-xs mb-1.5">Chọn phạm vi hủy lịch lặp:</div>
                    <Radio.Group
                      value={cancelScope}
                      onChange={(e) => setCancelScope(e.target.value)}
                      className="flex flex-col gap-1"
                    >
                      <Radio value="SINGLE">Chỉ buổi ngày {occurrenceDate || 'này'}</Radio>
                      <Radio value="ALL">Toàn bộ chuỗi lịch lặp</Radio>
                    </Radio.Group>
                  </div>
                ) : (
                  'Hệ thống sẽ gửi thông báo hủy đến toàn bộ người được mời.'
                )
              }
              okText="Xác nhận hủy"
              cancelText="Giữ lại"
              okButtonProps={{ danger: true }}
              onConfirm={() => onCancelEvent(event.id, isRecurring ? cancelScope : 'ALL', occurrenceDate)}
            >
              <button
                type="button"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Hủy lịch</span>
              </button>
            </Popconfirm>
          </div>
        ) : null
      }
    >
      <div className="space-y-5">
        {/* Status & Category Tags */}
        <div className="flex flex-wrap items-center gap-2">
          {isCancelled ? (
            <StatusTag status="error" label="Đã hủy lịch" />
          ) : (
            <StatusTag status="processing" label={CALENDAR_CATEGORY_LABELS[event.category] || 'Lịch hẹn'} />
          )}
          {event.isPrivate && <StatusTag status="warning" label="Riêng tư" />}
          {recurrenceText && <StatusTag status="gold" icon={<Repeat size={11} />} label={recurrenceText} />}
        </div>

        {/* Date & Time Block */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3.5 space-y-2 bg-neutral-50/70 dark:bg-neutral-900/60">
          <div className="flex items-center gap-2 text-sm font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
            <Calendar size={16} className="text-amber-500 shrink-0" />
            <span>{formatVnEventDateHeading(event.startAt)}</span>
          </div>
          <div className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 pl-6 tabular-nums">
            {formatVnEventTimeRange(event.startAt, event.endAt, event.allDay)} (GMT+7)
          </div>

          {event.locationType !== 'NONE' &&
            (() => {
              const mapUrl =
                event.locationType === 'PHYSICAL_LOCATION' || event.locationType === 'BRANCH'
                  ? resolvePhysicalLocationMapUrl(event.locationLabel, event.meetingUrl)
                  : null;
              return (
                <div className="pt-2 border-t border-neutral-200/70 dark:border-neutral-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 min-w-0">
                    {event.locationType === 'MOS_VOICE_CALL' ? (
                      <PhoneCall size={15} className="text-emerald-500 shrink-0" />
                    ) : event.locationType === 'ONLINE_LINK' ? (
                      <Video size={15} className="text-sky-500 shrink-0" />
                    ) : (
                      <MapPin size={15} className="text-rose-500 shrink-0" />
                    )}
                    <span className="truncate font-medium">
                      {event.locationLabel ||
                        (event.locationType === 'PHYSICAL_LOCATION'
                          ? 'Địa điểm trực tiếp'
                          : event.meetingUrl || 'Phòng họp')}
                    </span>
                  </div>

                  {event.locationType === 'MOS_VOICE_CALL' &&
                    event.conversationId &&
                    onJoinVoiceCall &&
                    !isCancelled && (
                      <button
                        type="button"
                        onClick={() => onJoinVoiceCall(event.conversationId as string)}
                        className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-500 text-black text-xs font-bold hover:bg-emerald-400 cursor-pointer"
                      >
                        Vào Voice Call
                      </button>
                    )}
                  {event.locationType === 'ONLINE_LINK' && event.meetingUrl && !isCancelled && (
                    <a
                      href={event.meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 text-white text-xs font-bold hover:bg-sky-400"
                    >
                      <span>Mở Meet</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                  {mapUrl && !isCancelled && (
                    <a
                      href={mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500 text-white text-xs font-bold hover:bg-rose-400"
                    >
                      <span>Mở Google Maps</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              );
            })()}

          {event.reminderMinutes?.length > 0 && (
            <div className="pt-1 flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
              <Bell size={14} className="shrink-0" />
              <span>
                Nhắc trước:{' '}
                {event.reminderMinutes
                  .map((m) => (m >= 1440 ? `${m / 1440} ngày` : m >= 60 ? `${m / 60} giờ` : `${m} phút`))
                  .join(', ')}
              </span>
            </div>
          )}
        </div>

        {/* Description */}
        {event.description && (
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3.5">
            <div className="text-xs font-bold uppercase tracking-wide text-neutral-400 mb-1.5">Nội dung / Ghi chú</div>
            <div className="text-sm whitespace-pre-wrap text-neutral-800 dark:text-neutral-200">
              {event.description}
            </div>
          </div>
        )}

        {/* My RSVP Controls */}
        {myAttendee && !isCancelled && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                Xác nhận tham gia của bạn:
              </span>
              <StatusTag
                status={CALENDAR_RSVP_STATUS_TYPE[myAttendee.rsvpStatus]}
                label={CALENDAR_RSVP_LABELS[myAttendee.rsvpStatus]}
              />
            </div>
            <Input
              size="small"
              value={rsvpNote}
              onChange={(e) => setRsvpNote(e.target.value)}
              placeholder="Ghi chú nhanh (không bắt buộc, vd: Xin phép vào trễ 5p)..."
            />
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={submittingRsvp}
                onClick={() => handleRsvpClick('ACCEPTED')}
                className={`h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 border cursor-pointer ${
                  myAttendee.rsvpStatus === 'ACCEPTED'
                    ? 'bg-emerald-500 text-black border-emerald-500'
                    : 'border-neutral-200 dark:border-neutral-700 hover:border-emerald-500'
                }`}
              >
                <Check size={13} />
                <span>Tham gia</span>
              </button>
              <button
                type="button"
                disabled={submittingRsvp}
                onClick={() => handleRsvpClick('MAYBE')}
                className={`h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 border cursor-pointer ${
                  myAttendee.rsvpStatus === 'MAYBE'
                    ? 'bg-amber-500 text-black border-amber-500'
                    : 'border-neutral-200 dark:border-neutral-700 hover:border-amber-500'
                }`}
              >
                <HelpCircle size={13} />
                <span>Có thể</span>
              </button>
              <button
                type="button"
                disabled={submittingRsvp}
                onClick={() => handleRsvpClick('DECLINED')}
                className={`h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 border cursor-pointer ${
                  myAttendee.rsvpStatus === 'DECLINED'
                    ? 'bg-rose-500 text-white border-rose-500'
                    : 'border-neutral-200 dark:border-neutral-700 hover:border-rose-500'
                }`}
              >
                <X size={13} />
                <span>Từ chối</span>
              </button>
            </div>
          </div>
        )}

        {/* Attendees List */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              <Users size={14} />
              <span>Người tham gia ({event.attendees.length})</span>
            </span>
            <span className="text-xs text-neutral-500 tabular-nums">
              {event.rsvpSummary.accepted} đồng ý · {event.rsvpSummary.maybe} có thể · {event.rsvpSummary.declined} từ
              chối
            </span>
          </div>
          <div className="max-h-[320px] overflow-y-auto pr-1">
            <CalendarGroupedAttendeesList
              attendees={event.attendees}
              staffDirectory={staffDirectory}
              variant="drawer"
              actionHandlers={{
                currentStaffId,
                currentUser,
                onDirectChat: onDirectChatAttendee,
                onDirectVoiceCall: onDirectVoiceCallAttendee,
              }}
            />
          </div>
        </div>

        {/* External Exports & Chat Origin */}
        <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center gap-2">
          <a
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-amber-500 text-black hover:bg-amber-400"
          >
            <Calendar size={14} />
            <span>Thêm vào Google Calendar</span>
            <ExternalLink size={12} />
          </a>

          <a
            href={icsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-neutral-200 dark:border-neutral-700 hover:border-amber-500"
          >
            <Download size={14} />
            <span>Tải file .ics</span>
          </a>

          {event.conversationId && onJumpToChat && (
            <button
              type="button"
              onClick={() => onJumpToChat(event.conversationId as string, event.sourceMessageId)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-neutral-200 dark:border-neutral-700 hover:border-sky-500 cursor-pointer"
            >
              <MessageSquare size={14} />
              <span>
                {event.sourceMessageId ? (
                  'Xem tin nhắn gốc'
                ) : (
                  <>Mở #{renderTextWithVectorFeather(event.conversationName || 'Chat')}</>
                )}
              </span>
            </button>
          )}
        </div>
      </div>
    </AdaptiveDrawer>
  );
};
