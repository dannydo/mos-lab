'use client';

import React from 'react';
import { Clock, Lock, MapPin, PhoneCall, Repeat, Video } from 'lucide-react';
import { toVnDateParts, type MosCalendarOccurrenceDto, type MosChatStaffMember } from '@mos-lab/shared';
import { CalendarBlockAvatarStack } from './CalendarAttendeeAvatars';
import type { CalendarAnchorRect } from './calendar-types';
import { CALENDAR_COLOR_STYLES, formatVnEventTimeRange } from './calendar-ui-helpers';

export interface CalendarWeekEventBlockProps {
  occ: MosCalendarOccurrenceDto;
  topPx: number;
  effectiveHeightPx: number;
  leftPct: number;
  widthPct: number;
  colCount: number;
  isAdmin: boolean;
  canEdit?: boolean;
  isBeingResized: boolean;
  resizeTimeLabel?: string;
  staffDirectory?: MosChatStaffMember[];
  onDragStart: () => void;
  onDragEnd: () => void;
  onSelect: (rect: CalendarAnchorRect) => void;
  onStartResize: (origEndMins: number, clientY: number) => void;
}

export const CalendarWeekEventBlock: React.FC<CalendarWeekEventBlockProps> = ({
  occ,
  topPx,
  effectiveHeightPx,
  leftPct,
  widthPct,
  colCount,
  isAdmin,
  canEdit,
  isBeingResized,
  resizeTimeLabel,
  staffDirectory,
  onDragStart,
  onDragEnd,
  onSelect,
  onStartResize,
}) => {
  const cs = CALENDAR_COLOR_STYLES[occ.color] || CALENDAR_COLOR_STYLES.amber;
  const sParts = toVnDateParts(occ.startAt);
  const isWideBlock = colCount === 1 && effectiveHeightPx >= 46;
  const timeText = resizeTimeLabel || formatVnEventTimeRange(occ.startAt, occ.endAt, occ.allDay);
  const isMasked = Boolean(occ.isPrivateMaskedForDelegate);
  const isProposed = occ.status === 'PROPOSED';
  const allowEdit = (canEdit ?? isAdmin) && !isMasked;

  return (
    <div
      data-calendar-event-block="true"
      draggable={allowEdit && !occ.allDay && !isBeingResized}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={(e) => {
        e.stopPropagation();
        if (isMasked) return;
        onSelect(e.currentTarget.getBoundingClientRect());
      }}
      style={{
        top: `${topPx + 1}px`,
        height: `${effectiveHeightPx - 2}px`,
        left: `calc(${leftPct}% + 2px)`,
        width: `calc(${widthPct}% - 4px)`,
      }}
      className={`group absolute z-10 rounded-xl px-2.5 py-1.5 shadow-sm overflow-hidden transition-all duration-150 ${
        isMasked
          ? 'cursor-not-allowed bg-neutral-200/80 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300'
          : `cursor-pointer hover:shadow-md ${cs.blockClass} ${isProposed ? '!border-dashed !border-2 opacity-90' : ''}`
      }`}
    >
      {isWideBlock ? (
        <div
          className={`h-full flex justify-between gap-2 ${effectiveHeightPx >= 96 ? 'items-start pt-0.5' : 'items-center'}`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11.5px] font-bold leading-snug tracking-[-0.01em]">
              {isMasked && <Lock size={11} className="shrink-0 opacity-75" />}
              {isProposed && !isMasked && <Clock size={11} className="shrink-0 text-sky-600 dark:text-sky-300" />}
              <span className="truncate">{occ.title}</span>
              {(occ.recurrenceFreq !== 'NONE' || occ.locationType !== 'NONE') && (
                <span className="shrink-0 flex items-center gap-1 opacity-70">
                  {occ.recurrenceFreq !== 'NONE' && <Repeat size={11} />}
                  {occ.locationType === 'MOS_VOICE_CALL' && <PhoneCall size={11} />}
                  {occ.locationType === 'ONLINE_LINK' && <Video size={11} />}
                  {(occ.locationType === 'PHYSICAL_LOCATION' || occ.locationType === 'BRANCH') && <MapPin size={11} />}
                </span>
              )}
            </div>
            <div className="text-[10.5px] opacity-80 truncate tabular-nums mt-0.5">{timeText}</div>
          </div>
          {occ.attendees.length > 0 && (
            <CalendarBlockAvatarStack
              attendees={occ.attendees}
              staffDirectory={staffDirectory}
              sizePx={effectiveHeightPx >= 54 ? 26 : 22}
              maxInvited={4}
            />
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-1 text-[11px] font-bold leading-tight">
            <span className="flex items-center gap-1 min-w-0">
              {isMasked && <Lock size={10} className="shrink-0 opacity-75" />}
              {isProposed && !isMasked && <Clock size={10} className="shrink-0 text-sky-600 dark:text-sky-300" />}
              <span className="truncate">{occ.title}</span>
            </span>
            <span className="shrink-0 flex items-center gap-1 opacity-85">
              {effectiveHeightPx < 46 && occ.attendees.length > 0 && (
                <CalendarBlockAvatarStack
                  attendees={occ.attendees}
                  staffDirectory={staffDirectory}
                  sizePx={18}
                  maxInvited={2}
                />
              )}
              {occ.recurrenceFreq !== 'NONE' && <Repeat size={10} />}
              {occ.locationType === 'MOS_VOICE_CALL' && <PhoneCall size={10} />}
              {occ.locationType === 'ONLINE_LINK' && <Video size={10} />}
              {(occ.locationType === 'PHYSICAL_LOCATION' || occ.locationType === 'BRANCH') && <MapPin size={10} />}
            </span>
          </div>
          {effectiveHeightPx >= 34 && (
            <div className="text-[10px] opacity-80 truncate tabular-nums mt-0.5">{timeText}</div>
          )}
          {effectiveHeightPx >= 46 && occ.attendees.length > 0 && (
            <div className="mt-1">
              <CalendarBlockAvatarStack
                attendees={occ.attendees}
                staffDirectory={staffDirectory}
                sizePx={20}
                maxInvited={3}
              />
            </div>
          )}
        </>
      )}

      {allowEdit && (
        <div
          role="separator"
          aria-orientation="horizontal"
          title="Kéo cạnh dưới để đổi thời lượng"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            const endParts = toVnDateParts(occ.endAt);
            const origEndMins = endParts.ymd !== sParts.ymd ? 24 * 60 : endParts.hour * 60 + endParts.minute;
            onStartResize(origEndMins, e.clientY);
          }}
          className="opacity-0 group-hover:opacity-100 absolute bottom-0 left-0 right-0 h-2 bg-black/20 dark:bg-white/25 cursor-ns-resize transition-opacity"
        />
      )}
    </div>
  );
};
