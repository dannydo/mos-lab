import type { FastifyInstance } from 'fastify';
import {
  computeCalendarRsvpSummary,
  expandCalendarOccurrences,
  isAdminOrSuperAdminRole,
  toVnDateParts,
  type MosCalendarAttendeeDto,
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

export function mapPrismaCalendarEventToDto(row: SafeAny): MosCalendarEventDto {
  const attendees: MosCalendarAttendeeDto[] = Array.isArray(row.attendees)
    ? row.attendees.map((att: SafeAny) => ({
        staffId: Number(att.staffId),
        staffName: String(att.staffName || 'Nhân sự'),
        staffRole: String(att.staffRole || 'staff'),
        staffAvatar: att.staffAvatar ?? null,
        staffEmail: att.staffEmail ?? null,
        rsvpStatus: (att.rsvpStatus || 'PENDING') as MosCalendarRsvpStatus,
        rsvpNote: att.rsvpNote ?? null,
        respondedAt: att.respondedAt ? new Date(att.respondedAt).toISOString() : null,
        isOrganizer: Boolean(att.isOrganizer),
      }))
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
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    attendees,
    rsvpSummary: computeCalendarRsvpSummary(attendees),
  };
}

export function canUserViewCalendarEvent(event: MosCalendarEventDto, user: JwtUserPayload): boolean {
  if (isAdminOrSuperAdminRole(user.role)) return true;
  const staffId = Number(user.id);
  if (event.creatorStaffId === staffId) return true;
  return event.attendees.some((att) => att.staffId === staffId);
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
  creatorStaffId: number
) {
  const uniqueIds = Array.from(
    new Set([creatorStaffId, ...(attendeeStaffIds || [])].map(Number).filter((id) => Number.isFinite(id) && id > 0))
  );

  const staffRows = await fastify.prisma.crm.crmStaff.findMany({
    where: { id: { in: uniqueIds } },
    select: {
      id: true,
      displayName: true,
      username: true,
      role: true,
      avatarUrl: true,
      email: true,
    },
  });

  const rowById = new Map<number, (typeof staffRows)[number]>(staffRows.map((r) => [r.id, r]));
  return uniqueIds.map((staffId) => {
    const row = rowById.get(staffId);
    const isOrganizer = staffId === creatorStaffId;
    return {
      staffId,
      staffName: row?.displayName || row?.username || `Staff #${staffId}`,
      staffRole: row?.role || 'staff',
      staffAvatar: row?.avatarUrl ?? null,
      staffEmail: row?.email ?? null,
      rsvpStatus: isOrganizer ? 'ACCEPTED' : 'PENDING',
      respondedAt: isOrganizer ? new Date() : null,
      isOrganizer,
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
