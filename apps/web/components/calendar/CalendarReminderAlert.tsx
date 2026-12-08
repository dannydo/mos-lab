'use client';

import React from 'react';
import { BellRing, Calendar, Clock, ExternalLink, MapPin, PhoneCall, X } from 'lucide-react';
import { Tooltip } from 'antd';
import { resolvePhysicalLocationMapUrl, type MosCalendarReminderAlertPayload } from '@mos-lab/shared';
import { renderTextWithVectorFeather } from './CalendarAttendeeAvatars';
import { formatVnEventTimeRange } from './calendar-ui-helpers';

export interface CalendarReminderAlertProps {
  alert: MosCalendarReminderAlertPayload | null;
  onDismiss: () => void;
  onSnooze10Min: (alert: MosCalendarReminderAlertPayload) => void;
  onOpenCalendar: (eventId: string) => void;
  onJoinVoiceCall?: (conversationId: string) => void;
}

export const CalendarReminderAlert: React.FC<CalendarReminderAlertProps> = ({
  alert,
  onDismiss,
  onSnooze10Min,
  onOpenCalendar,
  onJoinVoiceCall,
}) => {
  if (!alert) return null;

  const timeRange = formatVnEventTimeRange(alert.startAt, alert.endAt, false);
  const minutesLabel =
    alert.minutesBefore <= 0
      ? 'ĐẾN GIỜ HẸN'
      : alert.minutesBefore >= 60
        ? `CÒN ${Math.round(alert.minutesBefore / 60)} GIỜ`
        : `CÒN ${alert.minutesBefore} PHÚT`;

  const mapUrl =
    alert.locationType === 'PHYSICAL_LOCATION' || alert.locationType === 'BRANCH'
      ? resolvePhysicalLocationMapUrl(alert.locationLabel, alert.meetingUrl)
      : null;

  return (
    <div
      role="alert"
      className="fixed top-16 right-5 w-[356px] max-w-[calc(100vw-24px)] rounded-2xl p-3.5 shadow-2xl z-[1150] bg-white dark:bg-neutral-900 border-2 border-amber-500 text-neutral-900 dark:text-neutral-100"
    >
      <div className="flex items-center justify-between mb-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
          <BellRing size={14} className="animate-bounce" />
          <span>NHẮC LỊCH HẸN · {minutesLabel}</span>
        </span>
        <Tooltip title="Đóng">
          <button
            type="button"
            onClick={onDismiss}
            className="w-6 h-6 rounded-lg inline-flex items-center justify-center text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
          >
            <X size={14} />
          </button>
        </Tooltip>
      </div>

      <div className="text-[13.5px] font-bold mb-1 line-clamp-2">{alert.title}</div>
      <div className="text-[11.5px] text-neutral-500 dark:text-neutral-400 mb-3 tabular-nums flex flex-wrap items-center gap-x-2">
        <span>{timeRange}</span>
        {alert.locationLabel && <span>· {alert.locationLabel}</span>}
        {alert.conversationName && <span>· #{renderTextWithVectorFeather(alert.conversationName)}</span>}
      </div>

      <div className="flex items-center gap-1.5">
        {alert.locationType === 'MOS_VOICE_CALL' && alert.conversationId && onJoinVoiceCall ? (
          <button
            type="button"
            onClick={() => {
              onJoinVoiceCall(alert.conversationId as string);
              onDismiss();
            }}
            className="flex-1 h-8 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <PhoneCall size={14} />
            <span>Vào họp ngay</span>
          </button>
        ) : alert.locationType === 'PHYSICAL_LOCATION' && mapUrl ? (
          <a
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onDismiss}
            className="flex-1 h-8 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-[12px] inline-flex items-center justify-center gap-1.5"
          >
            <MapPin size={14} />
            <span>Mở Google Maps</span>
          </a>
        ) : alert.meetingUrl ? (
          <a
            href={alert.meetingUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onDismiss}
            className="flex-1 h-8 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-[12px] inline-flex items-center justify-center gap-1.5"
          >
            <ExternalLink size={14} />
            <span>Mở link họp</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenCalendar(alert.eventId);
              onDismiss();
            }}
            className="flex-1 h-8 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Calendar size={14} />
            <span>Xem lịch hẹn</span>
          </button>
        )}

        <Tooltip title="Nhắc lại sau 10 phút">
          <button
            type="button"
            onClick={() => onSnooze10Min(alert)}
            className="h-8 px-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-amber-500/60"
          >
            <Clock size={13} />
            <span>10p</span>
          </button>
        </Tooltip>

        <Tooltip title="Mở trên Lịch mOS">
          <button
            type="button"
            onClick={() => {
              onOpenCalendar(alert.eventId);
              onDismiss();
            }}
            className="w-8 h-8 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 inline-flex items-center justify-center cursor-pointer hover:border-amber-500/60"
          >
            <ExternalLink size={13} />
          </button>
        </Tooltip>
      </div>
    </div>
  );
};
