import type { FastifyInstance } from 'fastify';
import {
  computeCalendarRsvpSummary,
  expandCalendarOccurrences,
  isAdminOrSuperAdminRole,
  toVnDateParts,
  type MosCalendarApprovalStatus,
  type MosCalendarAttendeeDto,
  type MosCalendarAttendeeRole,
  type MosCalendarCategory,
  type MosCalendarColor,
  type MosCalendarEventDto,
  type MosCalendarEventStatus,
  type MosCalendarLocationType,
  type MosCalendarOccurrenceDto,
  type MosCalendarRecurrenceFreq,
  type MosCalendarRsvpStatus,
  type SafeAny,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';
import { loadStaffDirectoryCached } from '../chat/chat-staff-directory.service.js';
import { normalizeExternalGuests } from './calendar-permissions.service.js';

export const ATTENDEE_ROLE_ORDER: Record<MosCalendarAttendeeRole, number> = {
  HOST: 0,
  INVITED: 1,
  AUDIENCE: 2,
};

export function normalizeCalendarAttendeeRole(rawRole?: unknown, isOrganizer?: boolean): MosCalendarAttendeeRole {
  if (isOrganizer) return 'HOST';
  if (rawRole === 'HOST') return 'HOST';
  if (rawRole === 'AUDIENCE') return 'AUDIENCE';
  return 'INVITED';
}

export async function loadStaffAvatarMapSafe(fastify: FastifyInstance): Promise<Map<number, string | null>> {
  try {
    const staffDirectory = await loadStaffDirectoryCached(fastify);
    return new Map<number, string | null>(staffDirectory.map((s) => [Number(s.id), s.avatarUrl || null]));
  } catch {
    return new Map<number, string | null>();
  }
}

export const RSVP_LABELS: Record<MosCalendarRsvpStatus, string> = {
  ACCEPTED: 'Tham gia',
  MAYBE: 'Có thể',
  DECLINED: 'Từ chối',
  PENDING: 'Chờ phản hồi',
};

export function parseReminderMinutes(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [30, 10];
  const valid = raw
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 10080)
    .map((n) => Math.floor(n));
  return valid.length > 0 ? Array.from(new Set(valid)).sort((a, b) => b - a) : [30, 10];
}

export function mapPrismaCalendarEventToDto(
  row: SafeAny,
  avatarByStaffId?: Map<number, string | null> | number
): MosCalendarEventDto {
  const avatarMap = avatarByStaffId instanceof Map ? avatarByStaffId : undefined;
  const attendees: MosCalendarAttendeeDto[] = Array.isArray(row.attendees)
    ? row.attendees
        .map((att: SafeAny) => {
          const staffId = Number(att.staffId);
          const attendeeRole = normalizeCalendarAttendeeRole(att.attendeeRole, att.isOrganizer);
          const resolvedAvatar = att.staffAvatar || avatarMap?.get(staffId) || null;
          return {
            staffId,
            staffName: String(att.staffName || 'Nhân sự'),
            staffRole: String(att.staffRole || 'staff'),
            staffAvatar: resolvedAvatar,
            staffEmail: att.staffEmail ?? null,
            rsvpStatus: (att.rsvpStatus || 'PENDING') as MosCalendarRsvpStatus,
            rsvpNote: att.rsvpNote ?? null,
            respondedAt: att.respondedAt ? new Date(att.respondedAt).toISOString() : null,
            isOrganizer: attendeeRole === 'HOST',
            attendeeRole,
          };
        })
        .sort(
          (a: MosCalendarAttendeeDto, b: MosCalendarAttendeeDto) =>
            ATTENDEE_ROLE_ORDER[a.attendeeRole || 'INVITED'] - ATTENDEE_ROLE_ORDER[b.attendeeRole || 'INVITED']
        )
    : [];

  return {
    id: String(row.id),
    title: String(row.title),
    description: row.description ?? null,
    startAt: new Date(row.startAt).toISOString(),
    endAt: new Date(row.endAt).toISOString(),
    allDay: Boolean(row.allDay),
    timezone: String(row.timezone || 'Asia/Ho_Chi_Minh'),
    color: (row.color || 'amber') as MosCalendarColor,
    category: (row.category || 'MEETING') as MosCalendarCategory,
    locationType: (row.locationType || 'NONE') as MosCalendarLocationType,
    locationLabel: row.locationLabel ?? null,
    meetingUrl: row.meetingUrl ?? null,
    conversationId: row.conversationId ?? null,
    conversationName: row.conversationName ?? null,
    sourceMessageId: row.sourceMessageId ?? null,
    chatMessageId: row.chatMessageId ?? null,
    isPrivate: Boolean(row.isPrivate),
    status: (row.status || 'CONFIRMED') as MosCalendarEventStatus,
    recurrenceFreq: (row.recurrenceFreq || 'NONE') as MosCalendarRecurrenceFreq,
    recurrenceInterval: Number(row.recurrenceInterval || 1),
    recurrenceByDay: row.recurrenceByDay ?? null,
    recurrenceUntil: row.recurrenceUntil ? new Date(row.recurrenceUntil).toISOString() : null,
    recurrenceParentId: row.recurrenceParentId ?? null,
    recurrenceExceptionDate: row.recurrenceExceptionDate ?? null,
    reminderMinutes: parseReminderMinutes(row.reminderMinutesJson),
    sendEmailInvite: Boolean(row.sendEmailInvite),
    sequence: Number(row.sequence || 0),
    creatorStaffId: Number(row.creatorStaffId),
    creatorName: String(row.creatorName || 'Admin'),
    onBehalfOfStaffId: row.onBehalfOfStaffId ? Number(row.onBehalfOfStaffId) : null,
    onBehalfOfName: row.onBehalfOfName ?? null,
    approvalStatus: (row.approvalStatus || 'NONE') as MosCalendarApprovalStatus,
    approvalNote: row.approvalNote ?? null,
    approvedAt: row.approvedAt ? new Date(row.approvedAt).toISOString() : null,
    secretaryDmConvId: row.secretaryDmConvId ?? null,
    secretaryDmMsgId: row.secretaryDmMsgId ?? null,
    externalGuests: normalizeExternalGuests(row.externalGuestsJson),
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    attendees,
    rsvpSummary: computeCalendarRsvpSummary(attendees),
  };
}

export function canUserViewCalendarEvent(
  event: MosCalendarEventDto,
  user: JwtUserPayload,
  options?: {
    accessibleConvIds?: ReadonlySet<string>;
    delegatedExecutiveIds?: ReadonlySet<number>;
    delegationsByExecutiveId?: ReadonlyMap<number, SafeAny>;
  }
): boolean {
  if (isAdminOrSuperAdminRole(user.role)) return true;
  const staffId = Number(user.id);
  if (event.creatorStaffId === staffId) return true;
  if (event.onBehalfOfStaffId === staffId) return true;
  if (event.attendees.some((att) => att.staffId === staffId)) {
    // Do not expose PROPOSED events to regular attendees until Executive approves
    if (event.status === 'PROPOSED' && !options?.delegatedExecutiveIds?.has(event.onBehalfOfStaffId || -1)) {
      return false;
    }
    return true;
  }
  if (
    !event.isPrivate &&
    event.status !== 'PROPOSED' &&
    event.conversationId &&
    options?.accessibleConvIds?.has(event.conversationId)
  ) {
    return true;
  }
  if (options?.delegatedExecutiveIds && options.delegatedExecutiveIds.size > 0) {
    const execId =
      event.onBehalfOfStaffId && options.delegatedExecutiveIds.has(event.onBehalfOfStaffId)
        ? event.onBehalfOfStaffId
        : options.delegatedExecutiveIds.has(event.creatorStaffId)
          ? event.creatorStaffId
          : event.attendees.find((a) => options.delegatedExecutiveIds!.has(a.staffId))?.staffId;
    if (execId) {
      if (!event.isPrivate) return true;
      const del = options.delegationsByExecutiveId?.get(execId);
      if (del?.canViewPrivateDetails) return true;
    }
  }
  return false;
}

export function buildExceptionLookup(events: MosCalendarEventDto[]): Map<string, MosCalendarEventDto> {
  const map = new Map<string, MosCalendarEventDto>();
  for (const ev of events) {
    if (ev.recurrenceParentId && ev.recurrenceExceptionDate) {
      map.set(`${ev.recurrenceParentId}:${ev.recurrenceExceptionDate}`, ev);
    }
  }
  return map;
}

export function expandEventsForRange(
  events: MosCalendarEventDto[],
  fromIso: string,
  toIso: string
): MosCalendarOccurrenceDto[] {
  const exceptions = buildExceptionLookup(events);
  const allOccurrences: MosCalendarOccurrenceDto[] = [];

  for (const ev of events) {
    if (ev.recurrenceParentId && ev.recurrenceExceptionDate) {
      const parentPresent = events.some((p) => p.id === ev.recurrenceParentId);
      if (parentPresent) continue;
    }
    allOccurrences.push(...expandCalendarOccurrences(ev, fromIso, toIso, exceptions));
  }

  allOccurrences.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  return allOccurrences;
}

export async function resolveAttendeeCreateInputs(
  fastify: FastifyInstance,
  attendeeStaffIds: number[],
  creatorStaffId: number,
  options?: {
    hostStaffIds?: number[];
    audienceStaffIds?: number[];
  }
) {
  const toPositiveIds = (ids?: number[]) =>
    Array.from(new Set((ids || []).map(Number).filter((id) => Number.isFinite(id) && id > 0)));

  const explicitHosts = toPositiveIds(options?.hostStaffIds);
  const hostIds = explicitHosts.length > 0 ? explicitHosts : creatorStaffId > 0 ? [creatorStaffId] : [];
  const hostSet = new Set(hostIds);
  const invitedIds = toPositiveIds(attendeeStaffIds).filter((id) => !hostSet.has(id));
  const invitedSet = new Set(invitedIds);
  const audienceIds = toPositiveIds(options?.audienceStaffIds).filter((id) => !hostSet.has(id) && !invitedSet.has(id));

  const orderedEntries: Array<{ staffId: number; attendeeRole: MosCalendarAttendeeRole }> = [
    ...hostIds.map((staffId) => ({ staffId, attendeeRole: 'HOST' as const })),
    ...invitedIds.map((staffId) => ({ staffId, attendeeRole: 'INVITED' as const })),
    ...audienceIds.map((staffId) => ({ staffId, attendeeRole: 'AUDIENCE' as const })),
  ];
  const uniqueIds = orderedEntries.map((entry) => entry.staffId);

  const [staffRows, directoryAvatarById] = await Promise.all([
    uniqueIds.length > 0
      ? fastify.prisma.crm.crmStaff.findMany({
          where: { id: { in: uniqueIds } },
          select: {
            id: true,
            displayName: true,
            username: true,
            role: true,
            avatarUrl: true,
            email: true,
          },
        })
      : Promise.resolve([]),
    loadStaffAvatarMapSafe(fastify),
  ]);

  const rowById = new Map<number, (typeof staffRows)[number]>(staffRows.map((r) => [r.id, r]));
  return orderedEntries.map(({ staffId, attendeeRole }) => {
    const row = rowById.get(staffId);
    const isOrganizer = attendeeRole === 'HOST';
    const isCreator = staffId === creatorStaffId;
    return {
      staffId,
      staffName: row?.displayName || row?.username || `Staff #${staffId}`,
      staffRole: row?.role || 'staff',
      staffAvatar: row?.avatarUrl ?? directoryAvatarById.get(staffId) ?? null,
      staffEmail: row?.email ?? null,
      rsvpStatus: isCreator ? 'ACCEPTED' : 'PENDING',
      respondedAt: isCreator ? new Date() : null,
      isOrganizer,
      attendeeRole,
    };
  });
}

export function getVnTodayIsoWindow(daysAhead = 7): { fromIso: string; toIso: string } {
  const nowParts = toVnDateParts(new Date());
  const startMs = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day, 0, 0, 0) - 7 * 3600 * 1000;
  return {
    fromIso: new Date(startMs).toISOString(),
    toIso: new Date(startMs + daysAhead * 24 * 3600 * 1000).toISOString(),
  };
}
