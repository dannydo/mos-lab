'use client';

import React from 'react';
import { Tooltip } from 'antd';
import { Crown, Eye, Feather, Users } from 'lucide-react';
import type {
  MosCalendarAttendeeDto,
  MosCalendarAttendeeRole,
  MosCalendarRsvpStatus,
  MosChatStaffMember,
} from '@mos-lab/shared';
import { MosChatAvatar } from '../mos-chat/MosChatAvatar';
import { StatusTag } from '../ui';
import {
  CALENDAR_ATTENDEE_ROLE_LABELS,
  CALENDAR_RSVP_LABELS,
  CALENDAR_RSVP_STATUS_TYPE,
  getCalendarAttendeeRole,
  partitionCalendarAttendees,
} from './calendar-ui-helpers';
import {
  CalendarAttendeeActionPopover,
  CalendarAttendeeInlineActions,
  type CalendarAttendeeActionHandlers,
} from './CalendarAttendeeActionPopover';

export { CALENDAR_ATTENDEE_ROLE_LABELS, getCalendarAttendeeRole, partitionCalendarAttendees };
export type { CalendarAttendeeActionHandlers };

const FEATHER_CHAR = '\u{1FAB6}';

export function renderTextWithVectorFeather(text: string): React.ReactNode {
  if (!text || !text.includes(FEATHER_CHAR)) return text;
  const parts = text.split(FEATHER_CHAR);
  return parts.map((segment, idx) => (
    <React.Fragment key={idx}>
      {segment}
      {idx < parts.length - 1 && (
        <Feather size={12} className="inline-block text-amber-500 -mt-0.5 mx-0.5 shrink-0" aria-label="Lông" />
      )}
    </React.Fragment>
  ));
}

const RSVP_DOT_CLASS: Record<MosCalendarRsvpStatus, string> = {
  ACCEPTED: 'bg-emerald-400',
  MAYBE: 'bg-amber-400',
  DECLINED: 'bg-rose-400',
  PENDING: 'bg-neutral-400',
};

const INVITED_RING_CLASS: Record<MosCalendarRsvpStatus, string> = {
  ACCEPTED: 'ring-[1.5px] ring-emerald-400',
  MAYBE: 'ring-[1.5px] ring-amber-400/85',
  DECLINED: 'ring-[1.5px] ring-rose-400/75 opacity-50 grayscale',
  PENDING: 'ring-[1.5px] ring-neutral-400/50 dark:ring-white/30',
};

const HOST_RING_CLASS = 'ring-2 ring-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.45)]';

function getAvatarRingClass(att: MosCalendarAttendeeDto): string {
  const role = getCalendarAttendeeRole(att);
  if (role === 'HOST') return HOST_RING_CLASS;
  return INVITED_RING_CLASS[att.rsvpStatus] || INVITED_RING_CLASS.PENDING;
}

function renderAttendeeHoverCard(
  att: MosCalendarAttendeeDto,
  staffDirectory?: MosChatStaffMember[],
  hint?: string
): React.ReactNode {
  const role = getCalendarAttendeeRole(att);
  const roleLabel = CALENDAR_ATTENDEE_ROLE_LABELS[role];
  const rsvpLabel = CALENDAR_RSVP_LABELS[att.rsvpStatus] || 'Chờ phản hồi';
  const ringClass = getAvatarRingClass(att);

  const roleBadgeClass =
    role === 'HOST'
      ? 'bg-amber-400/20 text-amber-300 border-amber-400/35'
      : role === 'AUDIENCE'
        ? 'bg-white/10 text-neutral-300 border-white/15'
        : 'bg-sky-400/20 text-sky-300 border-sky-400/35';

  return (
    <div className="flex items-start gap-2.5 p-1 min-w-[185px] max-w-[250px]">
      <div className={`inline-flex items-center justify-center leading-none rounded-full shrink-0 mt-0.5 ${ringClass}`}>
        <MosChatAvatar
          src={att.staffAvatar}
          name={att.staffName}
          staffId={att.staffId}
          staffDirectory={staffDirectory}
          size={32}
        />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-xs font-extrabold text-white leading-tight truncate">{att.staffName}</div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${roleBadgeClass}`}
          >
            {role === 'HOST' && <Crown size={9} />}
            {role === 'AUDIENCE' && <Eye size={9} />}
            <span>{roleLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-neutral-200">
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${RSVP_DOT_CLASS[att.rsvpStatus] || RSVP_DOT_CLASS.PENDING}`}
            />
            <span>{rsvpLabel}</span>
          </span>
        </div>
        {att.rsvpNote && <div className="text-[10.5px] text-neutral-300 italic truncate">“{att.rsvpNote}”</div>}
        {hint && <div className="text-[10px] text-amber-300/90 font-medium">{hint}</div>}
      </div>
    </div>
  );
}

function renderAudienceHoverCard(
  audience: MosCalendarAttendeeDto[],
  staffDirectory?: MosChatStaffMember[]
): React.ReactNode {
  const shown = audience.slice(0, 8);
  const rest = audience.length - shown.length;
  return (
    <div className="p-1 min-w-[180px] max-w-[240px] space-y-1.5">
      <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-neutral-300">
        <Eye size={11} />
        <span>Khán giả ({audience.length})</span>
      </div>
      <div className="space-y-1">
        {shown.map((att) => (
          <div key={att.staffId} className="flex items-center gap-2 text-xs text-white">
            <MosChatAvatar
              src={att.staffAvatar}
              name={att.staffName}
              staffId={att.staffId}
              staffDirectory={staffDirectory}
              size={20}
            />
            <span className="truncate font-semibold flex-1">{att.staffName}</span>
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${RSVP_DOT_CLASS[att.rsvpStatus] || RSVP_DOT_CLASS.PENDING}`}
              title={CALENDAR_RSVP_LABELS[att.rsvpStatus]}
            />
          </div>
        ))}
        {rest > 0 && <div className="text-[10.5px] font-semibold text-neutral-400 pl-7">+{rest} người nữa</div>}
      </div>
    </div>
  );
}

export interface CalendarBlockAvatarStackProps {
  attendees: MosCalendarAttendeeDto[];
  staffDirectory?: MosChatStaffMember[];
  sizePx?: number;
  maxInvited?: number;
}

export const CalendarBlockAvatarStack: React.FC<CalendarBlockAvatarStackProps> = ({
  attendees,
  staffDirectory,
  sizePx = 26,
  maxInvited = 4,
}) => {
  if (!attendees || attendees.length === 0) return null;

  const { hosts, invited, audience } = partitionCalendarAttendees(attendees);
  const maxHosts = 2;
  const visibleHosts = hosts.slice(0, maxHosts);
  const visibleInvited = invited.slice(0, maxInvited);
  const overflowInvited = Math.max(0, hosts.length - maxHosts) + Math.max(0, invited.length - maxInvited);
  const isCompact = sizePx < 22;

  return (
    <div
      data-testid="calendar-block-avatar-stack"
      className="flex items-center gap-1.5 shrink-0 overflow-visible py-0.5 px-0.5 select-none"
    >
      {visibleHosts.length > 0 && (
        <div className="flex items-center -space-x-1.5 shrink-0">
          {visibleHosts.map((att) => (
            <Tooltip
              key={`host-${att.staffId}`}
              title={renderAttendeeHoverCard(att, staffDirectory)}
              mouseEnterDelay={0.12}
              styles={{ body: { padding: '6px 8px', borderRadius: '12px' } }}
            >
              <div
                aria-label={`${att.staffName} (${CALENDAR_ATTENDEE_ROLE_LABELS.HOST})`}
                className={`relative inline-flex shrink-0 rounded-full ${HOST_RING_CLASS} transition-transform duration-150 hover:scale-110 hover:z-20`}
              >
                <MosChatAvatar
                  src={att.staffAvatar}
                  name={att.staffName}
                  staffId={att.staffId}
                  staffDirectory={staffDirectory}
                  size={sizePx}
                />
              </div>
            </Tooltip>
          ))}
        </div>
      )}

      {visibleHosts.length > 0 && (visibleInvited.length > 0 || overflowInvited > 0) && (
        <span aria-hidden="true" className="h-3.5 w-px bg-current opacity-20 shrink-0" />
      )}

      {(visibleInvited.length > 0 || overflowInvited > 0) && (
        <div className="flex items-center -space-x-1.5 shrink-0">
          {visibleInvited.map((att) => (
            <Tooltip
              key={`inv-${att.staffId}`}
              title={renderAttendeeHoverCard(att, staffDirectory)}
              mouseEnterDelay={0.12}
              styles={{ body: { padding: '6px 8px', borderRadius: '12px' } }}
            >
              <div
                aria-label={`${att.staffName} (${CALENDAR_RSVP_LABELS[att.rsvpStatus]})`}
                className={`relative inline-flex shrink-0 rounded-full ${
                  INVITED_RING_CLASS[att.rsvpStatus] || INVITED_RING_CLASS.PENDING
                } transition-transform duration-150 hover:scale-110 hover:z-20`}
              >
                <MosChatAvatar
                  src={att.staffAvatar}
                  name={att.staffName}
                  staffId={att.staffId}
                  staffDirectory={staffDirectory}
                  size={sizePx}
                />
              </div>
            </Tooltip>
          ))}
          {overflowInvited > 0 && (
            <Tooltip
              title={invited
                .slice(maxInvited)
                .map((a) => `${a.staffName} · ${CALENDAR_RSVP_LABELS[a.rsvpStatus]}`)
                .join(' · ')}
              mouseEnterDelay={0.12}
            >
              <span
                style={{ height: `${sizePx}px`, minWidth: `${sizePx}px` }}
                className="relative z-10 inline-flex items-center justify-center px-1.5 rounded-full bg-black/20 dark:bg-white/15 backdrop-blur-sm border border-black/10 dark:border-white/15 text-[10px] font-extrabold tabular-nums"
              >
                +{overflowInvited}
              </span>
            </Tooltip>
          )}
        </div>
      )}

      {audience.length > 0 && (
        <Tooltip
          title={renderAudienceHoverCard(audience, staffDirectory)}
          mouseEnterDelay={0.12}
          styles={{ body: { padding: '6px 8px', borderRadius: '12px' } }}
        >
          <span
            aria-label={`Khán giả: ${audience.length}`}
            className={`inline-flex items-center gap-1 rounded-full bg-black/10 dark:bg-white/10 backdrop-blur-sm border border-black/10 dark:border-white/15 font-bold tabular-nums shrink-0 transition-colors hover:bg-black/20 dark:hover:bg-white/20 ${
              isCompact ? 'px-1.5 h-[18px] text-[9.5px]' : 'px-2 h-[22px] text-[10.5px]'
            }`}
          >
            <Eye size={isCompact ? 9.5 : 11} className="shrink-0 opacity-85" />
            <span>{audience.length}</span>
          </span>
        </Tooltip>
      )}
    </div>
  );
};

export interface CalendarGroupedAttendeesListProps {
  attendees: MosCalendarAttendeeDto[];
  staffDirectory?: MosChatStaffMember[];
  variant?: 'popover' | 'drawer' | 'card';
  maxPerGroup?: number;
  actionHandlers?: CalendarAttendeeActionHandlers;
}

export const CalendarGroupedAttendeesList: React.FC<CalendarGroupedAttendeesListProps> = ({
  attendees,
  staffDirectory,
  variant = 'popover',
  maxPerGroup = 6,
  actionHandlers,
}) => {
  const { hosts, invited, audience } = partitionCalendarAttendees(attendees);

  const groups: Array<{
    key: MosCalendarAttendeeRole;
    title: string;
    items: MosCalendarAttendeeDto[];
    Icon: React.ComponentType<{ size?: number; className?: string }>;
    iconClass: string;
  }> = [
    { key: 'HOST', title: 'Host', items: hosts, Icon: Crown, iconClass: 'text-amber-500' },
    { key: 'INVITED', title: 'Người được mời', items: invited, Icon: Users, iconClass: 'text-sky-500' },
    { key: 'AUDIENCE', title: 'Khán giả', items: audience, Icon: Eye, iconClass: 'text-neutral-400' },
  ];

  const nonEmptyGroups = groups.filter((g) => g.items.length > 0);
  if (nonEmptyGroups.length === 0) return null;

  return (
    <div className={variant === 'drawer' ? 'space-y-3' : 'space-y-2'}>
      {nonEmptyGroups.map(({ key, title, items, Icon, iconClass }) => {
        const isHostGroup = key === 'HOST';
        const shown = variant === 'drawer' ? items : items.slice(0, maxPerGroup);
        const remaining = items.length - shown.length;

        return (
          <div key={key} className="space-y-1">
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              <Icon size={11} className={`${iconClass} shrink-0`} />
              <span>
                {title} ({items.length})
              </span>
            </div>

            {variant === 'drawer' ? (
              <div className="space-y-1.5">
                {shown.map((att) => (
                  <div
                    key={att.staffId}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-900"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        className={`relative inline-flex items-center justify-center leading-none shrink-0 rounded-full ${getAvatarRingClass(att)}`}
                      >
                        <MosChatAvatar
                          src={att.staffAvatar}
                          name={att.staffName}
                          staffId={att.staffId}
                          staffDirectory={staffDirectory}
                          size={28}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate text-neutral-900 dark:text-neutral-100">
                          {att.staffName}
                        </div>
                        {att.rsvpNote && (
                          <div className="text-[11px] text-neutral-500 truncate mt-0.5">“{att.rsvpNote}”</div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {actionHandlers && (
                        <CalendarAttendeeInlineActions att={att} staffDirectory={staffDirectory} {...actionHandlers} />
                      )}
                      <StatusTag
                        status={CALENDAR_RSVP_STATUS_TYPE[att.rsvpStatus]}
                        label={CALENDAR_RSVP_LABELS[att.rsvpStatus]}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {shown.map((att) => {
                  const isSelf =
                    actionHandlers?.currentStaffId != null &&
                    Number(actionHandlers.currentStaffId) === Number(att.staffId);
                  const canAct = Boolean(actionHandlers && !isSelf);
                  const pill = (
                    <Tooltip
                      title={renderAttendeeHoverCard(
                        att,
                        staffDirectory,
                        canAct ? 'Bấm để Chat · mOS Voice · OmiCall' : undefined
                      )}
                      mouseEnterDelay={0.18}
                      styles={{ body: { padding: '6px 8px', borderRadius: '12px' } }}
                    >
                      <button
                        type="button"
                        data-testid={`calendar-attendee-pill-${att.staffId}`}
                        className={`inline-flex items-center gap-1.5 pl-0.5 pr-2 py-0.5 rounded-full text-[11px] font-medium border transition-all ${
                          canAct ? 'cursor-pointer hover:border-amber-500/70 hover:shadow-sm' : 'cursor-default'
                        } ${
                          att.rsvpStatus === 'ACCEPTED'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : att.rsvpStatus === 'DECLINED'
                              ? 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 line-through opacity-70'
                              : isHostGroup
                                ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                                : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-neutral-300'
                        }`}
                      >
                        <MosChatAvatar
                          src={att.staffAvatar}
                          name={att.staffName}
                          staffId={att.staffId}
                          staffDirectory={staffDirectory}
                          size={19}
                          className={`rounded-full ${getAvatarRingClass(att)}`}
                        />
                        <span className="truncate max-w-[120px]">{att.staffName}</span>
                      </button>
                    </Tooltip>
                  );

                  return canAct && actionHandlers ? (
                    <CalendarAttendeeActionPopover
                      key={att.staffId}
                      att={att}
                      staffDirectory={staffDirectory}
                      {...actionHandlers}
                    >
                      {pill}
                    </CalendarAttendeeActionPopover>
                  ) : (
                    <React.Fragment key={att.staffId}>{pill}</React.Fragment>
                  );
                })}
                {remaining > 0 && (
                  <Tooltip
                    title={items
                      .slice(maxPerGroup)
                      .map((a) => `${a.staffName} · ${CALENDAR_RSVP_LABELS[a.rsvpStatus]}`)
                      .join(' · ')}
                  >
                    <span className="px-1.5 py-0.5 text-[10.5px] font-bold text-neutral-500 dark:text-neutral-400 tabular-nums">
                      +{remaining}
                    </span>
                  </Tooltip>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
