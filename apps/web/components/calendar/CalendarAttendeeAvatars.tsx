'use client';

import React from 'react';
import { Crown, Eye, Users } from 'lucide-react';
import type {
  MosCalendarAttendeeDto,
  MosCalendarAttendeeRole,
  MosCalendarRsvpStatus,
  MosChatStaffMember,
} from '@mos-lab/shared';
import { MosChatAvatar } from '../mos-chat/MosChatAvatar';
import { StatusTag } from '../ui';
import { CALENDAR_RSVP_LABELS, CALENDAR_RSVP_STATUS_TYPE } from './calendar-ui-helpers';

export const CALENDAR_ATTENDEE_ROLE_LABELS: Record<MosCalendarAttendeeRole, string> = {
  HOST: 'Host',
  INVITED: 'Người được mời',
  AUDIENCE: 'Khán giả',
};

export function getCalendarAttendeeRole(att: MosCalendarAttendeeDto): MosCalendarAttendeeRole {
  if (att.attendeeRole === 'HOST' || att.isOrganizer) return 'HOST';
  if (att.attendeeRole === 'AUDIENCE') return 'AUDIENCE';
  return 'INVITED';
}

export function partitionCalendarAttendees(attendees: MosCalendarAttendeeDto[]): {
  hosts: MosCalendarAttendeeDto[];
  invited: MosCalendarAttendeeDto[];
  audience: MosCalendarAttendeeDto[];
} {
  const hosts: MosCalendarAttendeeDto[] = [];
  const invited: MosCalendarAttendeeDto[] = [];
  const audience: MosCalendarAttendeeDto[] = [];

  for (const att of attendees) {
    const role = getCalendarAttendeeRole(att);
    if (role === 'HOST') hosts.push(att);
    else if (role === 'AUDIENCE') audience.push(att);
    else invited.push(att);
  }

  return { hosts, invited, audience };
}

const RSVP_DOT_CLASS: Record<MosCalendarRsvpStatus, string> = {
  ACCEPTED: 'bg-emerald-500',
  MAYBE: 'bg-amber-400',
  DECLINED: 'bg-rose-500',
  PENDING: 'bg-neutral-400',
};

function buildAttendeeTooltip(att: MosCalendarAttendeeDto): string {
  const roleLabel = CALENDAR_ATTENDEE_ROLE_LABELS[getCalendarAttendeeRole(att)];
  const rsvpLabel = CALENDAR_RSVP_LABELS[att.rsvpStatus] || 'Chờ phản hồi';
  return `${att.staffName} · ${roleLabel} · ${rsvpLabel}`;
}

export interface CalendarBlockAvatarStackProps {
  attendees: MosCalendarAttendeeDto[];
  staffDirectory?: MosChatStaffMember[];
  compact?: boolean;
  maxInvited?: number;
}

export const CalendarBlockAvatarStack: React.FC<CalendarBlockAvatarStackProps> = ({
  attendees,
  staffDirectory,
  compact = false,
  maxInvited = 4,
}) => {
  if (!attendees || attendees.length === 0) return null;

  const { hosts, invited, audience } = partitionCalendarAttendees(attendees);
  const avatarPx = compact ? 16 : 20;
  const maxHosts = 2;
  const visibleHosts = hosts.slice(0, maxHosts);
  const visibleInvited = invited.slice(0, maxInvited);
  const overflowInvited = Math.max(0, hosts.length - maxHosts) + Math.max(0, invited.length - maxInvited);

  return (
    <div
      data-testid="calendar-block-avatar-stack"
      className="flex items-center gap-1.5 min-w-0 overflow-hidden select-none"
    >
      {/* Hosts: Gold ring + tiny Crown badge */}
      {visibleHosts.length > 0 && (
        <div className="flex items-center -space-x-1 shrink-0">
          {visibleHosts.map((att) => (
            <div
              key={`host-${att.staffId}`}
              title={buildAttendeeTooltip(att)}
              className="relative inline-flex shrink-0 rounded-full ring-[1.5px] ring-amber-400 bg-neutral-900/20"
            >
              <MosChatAvatar
                src={att.staffAvatar}
                name={att.staffName}
                staffId={att.staffId}
                staffDirectory={staffDirectory}
                size={avatarPx}
              />
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-amber-400 text-black flex items-center justify-center shadow ring-1 ring-white dark:ring-[#131926]"
              >
                <Crown size={7} strokeWidth={2.8} />
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Invited: Overlapping avatars + RSVP status dots */}
      {(visibleInvited.length > 0 || overflowInvited > 0) && (
        <div className="flex items-center -space-x-1.5 shrink-0">
          {visibleInvited.map((att) => (
            <div
              key={`inv-${att.staffId}`}
              title={buildAttendeeTooltip(att)}
              className="relative inline-flex shrink-0 rounded-full ring-1 ring-white/80 dark:ring-[#0e131f]"
            >
              <MosChatAvatar
                src={att.staffAvatar}
                name={att.staffName}
                staffId={att.staffId}
                staffDirectory={staffDirectory}
                size={avatarPx}
              />
              <span
                aria-hidden="true"
                className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-1 ring-white dark:ring-[#0e131f] ${
                  RSVP_DOT_CLASS[att.rsvpStatus] || RSVP_DOT_CLASS.PENDING
                }`}
              />
            </div>
          ))}
          {overflowInvited > 0 && (
            <span
              title={invited
                .slice(maxInvited)
                .map((a) => buildAttendeeTooltip(a))
                .join('\n')}
              className="ml-1 inline-flex items-center justify-center px-1.5 h-[16px] rounded-full bg-black/15 dark:bg-white/15 text-[9px] font-extrabold tabular-nums"
            >
              +{overflowInvited}
            </span>
          )}
        </div>
      )}

      {/* Audience: Subtle Eye + count (and tiny avatars on non-compact blocks) */}
      {audience.length > 0 && (
        <span
          title={`Khán giả (${audience.length}): ${audience.map((a) => a.staffName).join(', ')}`}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/10 dark:bg-white/10 text-[9.5px] font-bold tabular-nums shrink-0"
        >
          <Eye size={10} className="shrink-0 opacity-85" />
          {!compact && audience.length <= 2 && (
            <span className="flex items-center -space-x-1">
              {audience.slice(0, 2).map((att) => (
                <MosChatAvatar
                  key={`aud-${att.staffId}`}
                  src={att.staffAvatar}
                  name={att.staffName}
                  staffId={att.staffId}
                  staffDirectory={staffDirectory}
                  size={13}
                  className="ring-1 ring-white/60 dark:ring-[#0e131f] rounded-full"
                />
              ))}
            </span>
          )}
          <span>{audience.length}</span>
        </span>
      )}
    </div>
  );
};

export interface CalendarGroupedAttendeesListProps {
  attendees: MosCalendarAttendeeDto[];
  staffDirectory?: MosChatStaffMember[];
  variant?: 'popover' | 'drawer' | 'card';
  maxPerGroup?: number;
}

export const CalendarGroupedAttendeesList: React.FC<CalendarGroupedAttendeesListProps> = ({
  attendees,
  staffDirectory,
  variant = 'popover',
  maxPerGroup = 6,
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
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`relative shrink-0 rounded-full ${isHostGroup ? 'ring-2 ring-amber-400' : ''}`}>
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
                    <StatusTag
                      status={CALENDAR_RSVP_STATUS_TYPE[att.rsvpStatus]}
                      label={CALENDAR_RSVP_LABELS[att.rsvpStatus]}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1">
                {shown.map((att) => (
                  <span
                    key={att.staffId}
                    title={buildAttendeeTooltip(att)}
                    className={`inline-flex items-center gap-1.5 pl-0.5 pr-2 py-0.5 rounded-full text-[10.5px] font-medium border ${
                      att.rsvpStatus === 'ACCEPTED'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : att.rsvpStatus === 'DECLINED'
                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 line-through'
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
                      size={18}
                      className={isHostGroup ? 'ring-1 ring-amber-400 rounded-full' : ''}
                    />
                    <span className="truncate max-w-[120px]">{att.staffName}</span>
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        RSVP_DOT_CLASS[att.rsvpStatus] || RSVP_DOT_CLASS.PENDING
                      }`}
                    />
                  </span>
                ))}
                {remaining > 0 && (
                  <span
                    title={items
                      .slice(maxPerGroup)
                      .map((a) => a.staffName)
                      .join(', ')}
                    className="px-1.5 py-0.5 text-[10.5px] font-bold text-neutral-500 dark:text-neutral-400 tabular-nums"
                  >
                    +{remaining}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
