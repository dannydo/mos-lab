'use client';

import React from 'react';
import {
  Calendar,
  Check,
  Clock,
  ExternalLink,
  HelpCircle,
  MapPin,
  PhoneCall,
  Repeat,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  buildGoogleCalendarAddUrl,
  resolvePhysicalLocationMapUrl,
  toVnDateParts,
  type MosCalendarAttendeeDto,
  type MosCalendarEventCardSummary,
  type MosCalendarEventDto,
  type MosCalendarRsvpStatus,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import { StatusTag } from '../ui';
import { CalendarGroupedAttendeesList, type CalendarAttendeeActionHandlers } from './CalendarAttendeeAvatars';
import {
  CALENDAR_COLOR_STYLES,
  CALENDAR_RSVP_LABELS,
  CALENDAR_RSVP_STATUS_TYPE,
  formatRecurrenceSummary,
  formatVnEventTimeRange,
  VN_WEEKDAY_SHORT,
} from './calendar-ui-helpers';

export interface CalendarEventCardProps {
  event: MosCalendarEventCardSummary | MosCalendarEventDto;
  currentStaffId?: number | null;
  currentUser?: CalendarAttendeeActionHandlers['currentUser'];
  staffDirectory?: MosChatStaffMember[];
  compact?: boolean;
  onOpenDetail?: (eventId: string) => void;
  onRsvp?: (eventId: string, status: MosCalendarRsvpStatus) => void | Promise<void>;
  onJoinVoiceCall?: (conversationId: string) => void;
  onDirectChatAttendee?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
  onDirectVoiceCallAttendee?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
}

export const CalendarEventCard: React.FC<CalendarEventCardProps> = ({
  event,
  currentStaffId,
  currentUser,
  staffDirectory,
  compact = false,
  onOpenDetail,
  onRsvp,
  onJoinVoiceCall,
  onDirectChatAttendee,
  onDirectVoiceCallAttendee,
}) => {
  const eventId = 'eventId' in event ? event.eventId : event.id;
  const startParts = toVnDateParts(event.startAt);
  const colorStyle = CALENDAR_COLOR_STYLES[event.color] || CALENDAR_COLOR_STYLES.amber;
  const isCancelled = event.status === 'CANCELLED';
  const myAttendee = currentStaffId
    ? event.attendees.find((a) => Number(a.staffId) === Number(currentStaffId))
    : undefined;
  const canRsvp = Boolean(myAttendee && !isCancelled && onRsvp);
  const recurrenceLabel = formatRecurrenceSummary(event.recurrenceFreq, event.recurrenceInterval, event.startAt);
  const googleCalUrl = buildGoogleCalendarAddUrl(event);

  const locationDisplay =
    event.locationType === 'MOS_VOICE_CALL'
      ? event.locationLabel || 'mOS Voice Call'
      : event.locationType === 'ONLINE_LINK'
        ? event.locationLabel || 'Họp Online'
        : event.locationType === 'PHYSICAL_LOCATION'
          ? event.locationLabel || 'Địa điểm trực tiếp'
          : event.locationLabel || null;
  const physicalMapUrl =
    event.locationType === 'PHYSICAL_LOCATION' || event.locationType === 'BRANCH'
      ? resolvePhysicalLocationMapUrl(event.locationLabel, event.meetingUrl)
      : null;

  return (
    <div
      onClick={() => onOpenDetail?.(eventId)}
      className={`group rounded-2xl border bg-white/95 dark:bg-neutral-900/90 border-neutral-200 dark:border-neutral-800 shadow-sm transition-all ${
        onOpenDetail ? 'cursor-pointer hover:border-amber-500/50 hover:shadow-md' : ''
      } ${compact ? 'p-2.5 max-w-[340px]' : 'p-3.5 max-w-[420px]'} ${isCancelled ? 'opacity-75' : ''}`}
    >
      <div className="flex items-start gap-3">
        {/* Google Calendar-style Date Square */}
        <div className={`shrink-0 w-12 rounded-xl border text-center overflow-hidden ${colorStyle.accentBorderClass}`}>
          <div className={`text-[10px] font-bold uppercase py-0.5 text-white ${colorStyle.dotClass}`}>
            {VN_WEEKDAY_SHORT[startParts.dayOfWeek]}
          </div>
          <div className="py-1 bg-neutral-50 dark:bg-neutral-950">
            <div className="text-base font-extrabold leading-none tabular-nums text-neutral-900 dark:text-neutral-100">
              {String(startParts.day).padStart(2, '0')}
            </div>
            <div className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400 tabular-nums mt-0.5">
              Th{startParts.month}
            </div>
          </div>
        </div>

        {/* Event Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {isCancelled && <StatusTag status="error" label="Đã hủy" />}
              {recurrenceLabel && !isCancelled && (
                <span
                  title={recurrenceLabel}
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-600 dark:text-amber-400"
                >
                  <Repeat size={11} />
                </span>
              )}
              <h4
                className={`m-0 text-[13.5px] font-bold truncate text-neutral-900 dark:text-neutral-100 ${
                  isCancelled ? 'line-through text-neutral-400' : ''
                }`}
              >
                {event.title}
              </h4>
            </div>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-600 dark:text-neutral-400 tabular-nums">
            <span className="inline-flex items-center gap-1 font-medium text-neutral-800 dark:text-neutral-200">
              <Clock size={12} className="text-amber-500 shrink-0" />
              {formatVnEventTimeRange(event.startAt, event.endAt, event.allDay)}
            </span>

            {locationDisplay && (
              <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                {event.locationType === 'MOS_VOICE_CALL' ? (
                  <PhoneCall size={12} className="text-emerald-500 shrink-0" />
                ) : event.locationType === 'ONLINE_LINK' ? (
                  <Video size={12} className="text-sky-500 shrink-0" />
                ) : (
                  <MapPin size={12} className="text-rose-500 shrink-0" />
                )}
                <span className="truncate">{locationDisplay}</span>
              </span>
            )}
          </div>

          {/* Attendees & RSVP Summary */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              <Users size={12} className="shrink-0" />
              <span>
                {event.rsvpSummary.accepted}/{event.rsvpSummary.total} tham gia
              </span>
              {event.rsvpSummary.maybe > 0 && <span>· {event.rsvpSummary.maybe} có thể</span>}
            </div>
            {myAttendee && (
              <StatusTag
                status={CALENDAR_RSVP_STATUS_TYPE[myAttendee.rsvpStatus]}
                label={CALENDAR_RSVP_LABELS[myAttendee.rsvpStatus]}
              />
            )}
          </div>

          {event.attendees.length > 0 && (
            <div className="mt-2 pt-2 border-t border-neutral-100/80 dark:border-neutral-800/80">
              <CalendarGroupedAttendeesList
                attendees={event.attendees}
                staffDirectory={staffDirectory}
                variant="card"
                maxPerGroup={compact ? 3 : 5}
                actionHandlers={
                  onDirectChatAttendee || onDirectVoiceCallAttendee
                    ? {
                        currentStaffId,
                        currentUser,
                        onDirectChat: onDirectChatAttendee,
                        onDirectVoiceCall: onDirectVoiceCallAttendee,
                      }
                    : undefined
                }
              />
            </div>
          )}
        </div>
      </div>

      {/* Inline RSVP + Actions Row */}
      <div
        className="mt-2.5 pt-2 border-t border-neutral-100 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        {canRsvp ? (
          <div className="flex items-center gap-1">
            {(
              [
                { status: 'ACCEPTED' as const, label: 'Tham gia', icon: Check },
                { status: 'MAYBE' as const, label: 'Có thể', icon: HelpCircle },
                { status: 'DECLINED' as const, label: 'Từ chối', icon: X },
              ] as const
            ).map((btn) => {
              const Icon = btn.icon;
              const active = myAttendee?.rsvpStatus === btn.status;
              return (
                <button
                  key={btn.status}
                  type="button"
                  onClick={() => void onRsvp?.(eventId, btn.status)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                    active
                      ? btn.status === 'ACCEPTED'
                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/50'
                        : btn.status === 'MAYBE'
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/50'
                          : 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/50'
                      : 'bg-neutral-100/70 dark:bg-neutral-800/70 text-neutral-600 dark:text-neutral-300 border-transparent hover:border-neutral-300 dark:hover:border-neutral-700'
                  }`}
                >
                  <Icon size={11} />
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-[11px] text-neutral-400">
            {event.isPrivate ? 'Lịch riêng tư' : `Tạo bởi ${event.creatorName}`}
          </span>
        )}

        <div className="flex items-center gap-1.5">
          {event.locationType === 'MOS_VOICE_CALL' && event.conversationId && onJoinVoiceCall && !isCancelled && (
            <button
              type="button"
              onClick={() => onJoinVoiceCall(event.conversationId as string)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
            >
              <PhoneCall size={11} />
              <span>Vào họp</span>
            </button>
          )}
          {physicalMapUrl && !isCancelled && (
            <a
              href={physicalMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25 transition-colors"
            >
              <MapPin size={11} />
              <span>Maps</span>
            </a>
          )}
          <a
            href={googleCalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
          >
            <Calendar size={11} />
            <span>Google Cal</span>
            <ExternalLink size={10} />
          </a>
        </div>
      </div>
    </div>
  );
};
