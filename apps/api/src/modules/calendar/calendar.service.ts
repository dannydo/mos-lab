import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  type CheckMosCalendarConflictsRequest,
  type MosCalendarConflictItem,
  type MosCalendarEventDto,
  type MosCalendarListResponse,
  type MosCalendarTaskOverlayItem,
  type SafeAny,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';
import { canUserAccessConversation } from '../chat/chat-access.service.js';
import { loadStaffDirectoryCached } from '../chat/chat-staff-directory.service.js';
import { loadChatState } from '../chat/chat-state-store.js';
import {
  canUserViewCalendarEvent,
  expandEventsForRange,
  getVnTodayIsoWindow,
  mapPrismaCalendarEventToDto,
} from './calendar-helpers.service.js';
import {
  cancelCalendarEventForAdmin,
  createCalendarEventForAdmin,
  updateAttendeeRsvpForUser,
  updateCalendarEventForAdmin,
} from './calendar-mutations.service.js';

export {
  canUserViewCalendarEvent,
  cancelCalendarEventForAdmin,
  createCalendarEventForAdmin,
  expandEventsForRange,
  getVnTodayIsoWindow,
  mapPrismaCalendarEventToDto,
  updateAttendeeRsvpForUser,
  updateCalendarEventForAdmin,
};

export async function listCalendarEventsForUser(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  params: {
    fromIso: string;
    toIso: string;
    conversationId?: string | null;
    includeTasks?: boolean;
  }
): Promise<MosCalendarListResponse> {
  const isAdmin = isAdminOrSuperAdminRole(user.role);
  const staffId = Number(user.id);
  const fromDate = new Date(params.fromIso);
  const toDate = new Date(params.toIso);

  const whereClause: SafeAny = {
    AND: [
      params.conversationId ? { conversationId: params.conversationId } : {},
      isAdmin ? {} : { attendees: { some: { staffId } } },
      {
        OR: [
          {
            recurrenceFreq: 'NONE',
            startAt: { lte: toDate },
            endAt: { gte: fromDate },
          },
          {
            recurrenceFreq: { not: 'NONE' },
            startAt: { lte: toDate },
            OR: [{ recurrenceUntil: null }, { recurrenceUntil: { gte: fromDate } }],
          },
        ],
      },
    ],
  };

  const rows = await fastify.prisma.crm.crmCalendarEvent.findMany({
    where: whereClause,
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
    orderBy: { startAt: 'asc' },
  });

  const dtos = rows.map(mapPrismaCalendarEventToDto);
  const occurrences = expandEventsForRange(dtos, params.fromIso, params.toIso);

  let tasks: MosCalendarTaskOverlayItem[] = [];
  if (params.includeTasks) {
    const [{ conversations, tasks: rawTasks }, staffDirectory] = await Promise.all([
      loadChatState(fastify),
      loadStaffDirectoryCached(fastify),
    ]);
    const accessibleConvIds = new Set(
      conversations.filter((c) => canUserAccessConversation(c, user, staffDirectory)).map((c) => c.id)
    );
    const fromMs = fromDate.getTime();
    const toMs = toDate.getTime();

    tasks = (rawTasks || [])
      .filter((t) => {
        if (t.archived) return false;
        if (params.conversationId && t.conversationId !== params.conversationId) return false;
        if (!accessibleConvIds.has(t.conversationId)) return false;
        if (!isAdmin && Number(t.assigneeId) !== staffId) return false;
        const dueStr = t.deadline || t.dueAt || t.remindAt;
        if (!dueStr) return false;
        const dueMs = new Date(dueStr).getTime();
        return Number.isFinite(dueMs) && dueMs >= fromMs && dueMs <= toMs;
      })
      .map((t) => ({
        id: t.id,
        title: t.title,
        conversationId: t.conversationId,
        conversationName: t.conversationName,
        assigneeId: t.assigneeId ?? null,
        assigneeName: t.assigneeName,
        dueAt: (t.deadline || t.dueAt || t.remindAt) as string,
        priority: t.priority,
        done: Boolean(t.done),
      }));
  }

  return {
    success: true,
    occurrences,
    tasks,
    isAdminView: isAdmin,
  };
}

export async function getCalendarEventByIdForUser(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  eventId: string
): Promise<MosCalendarEventDto | null> {
  const row = await fastify.prisma.crm.crmCalendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });
  if (!row) return null;
  const dto = mapPrismaCalendarEventToDto(row);
  if (!canUserViewCalendarEvent(dto, user)) {
    throw Object.assign(new Error('Bạn không có quyền xem lịch hẹn này'), { statusCode: 403 });
  }
  return dto;
}

export async function checkCalendarConflicts(
  fastify: FastifyInstance,
  body: CheckMosCalendarConflictsRequest
): Promise<MosCalendarConflictItem[]> {
  const startAt = new Date(body.startAt);
  const endAt = new Date(body.endAt);
  const attendeeIds = Array.from(new Set((body.attendeeStaffIds || []).map(Number).filter((n) => n > 0)));
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || attendeeIds.length === 0) {
    return [];
  }

  const candidateRows = await fastify.prisma.crm.crmCalendarEvent.findMany({
    where: {
      status: 'CONFIRMED',
      id: body.excludeEventId ? { not: body.excludeEventId } : undefined,
      attendees: { some: { staffId: { in: attendeeIds }, rsvpStatus: { not: 'DECLINED' } } },
      OR: [
        {
          recurrenceFreq: 'NONE',
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
        {
          recurrenceFreq: { not: 'NONE' },
          startAt: { lt: endAt },
          OR: [{ recurrenceUntil: null }, { recurrenceUntil: { gte: startAt } }],
        },
      ],
    },
    include: { attendees: true },
  });

  const dtos = candidateRows.map(mapPrismaCalendarEventToDto);
  const dayStartIso = new Date(startAt.getTime() - 24 * 3600 * 1000).toISOString();
  const dayEndIso = new Date(endAt.getTime() + 24 * 3600 * 1000).toISOString();
  const occurrences = expandEventsForRange(dtos, dayStartIso, dayEndIso);

  const targetSet = new Set(attendeeIds);
  const startMs = startAt.getTime();
  const endMs = endAt.getTime();
  const conflicts: MosCalendarConflictItem[] = [];

  for (const occ of occurrences) {
    const occStartMs = new Date(occ.startAt).getTime();
    const occEndMs = new Date(occ.endAt).getTime();
    if (occStartMs >= endMs || occEndMs <= startMs) continue;

    for (const att of occ.attendees) {
      if (targetSet.has(att.staffId) && att.rsvpStatus !== 'DECLINED') {
        conflicts.push({
          staffId: att.staffId,
          staffName: att.staffName,
          conflictingEventId: occ.id,
          conflictingTitle: occ.title,
          startAt: occ.startAt,
          endAt: occ.endAt,
        });
      }
    }
  }

  return conflicts;
}
