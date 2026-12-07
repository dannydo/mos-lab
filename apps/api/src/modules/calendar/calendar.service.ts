import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  isCvRole,
  toVnDateParts,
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
  loadStaffAvatarMapSafe,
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

const PRIORITY_RANK: Record<string, number> = {
  URGENT: 0,
  HIGH: 1,
  NORMAL: 2,
};

export function hasSpecificVnTime(iso: string): boolean {
  const parts = toVnDateParts(iso);
  return (parts.hour !== 0 || parts.minute !== 0) && !(parts.hour === 23 && parts.minute === 59);
}

export async function listCalendarEventsForUser(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  params: {
    fromIso: string;
    toIso: string;
    conversationId?: string | null;
    includeTasks?: boolean;
    includeMissions?: boolean;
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

  const [rows, avatarMap] = await Promise.all([
    fastify.prisma.crm.crmCalendarEvent.findMany({
      where: whereClause,
      include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
      orderBy: { startAt: 'asc' },
    }),
    loadStaffAvatarMapSafe(fastify),
  ]);

  const dtos = rows.map((row: SafeAny) => mapPrismaCalendarEventToDto(row, avatarMap));
  const occurrences = expandEventsForRange(dtos, params.fromIso, params.toIso);

  let tasks: MosCalendarTaskOverlayItem[] = [];
  let unscheduledTasks: MosCalendarTaskOverlayItem[] = [];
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

    const eligibleTasks = (rawTasks || []).filter((t) => {
      if (t.archived) return false;
      if (params.conversationId && t.conversationId !== params.conversationId) return false;
      if (!accessibleConvIds.has(t.conversationId)) return false;
      if (!isAdmin && Number(t.assigneeId) !== staffId) return false;
      return true;
    });

    const datedTasks: MosCalendarTaskOverlayItem[] = [];
    const openWithoutDue: Array<{ item: MosCalendarTaskOverlayItem; updatedAtMs: number }> = [];

    for (const t of eligibleTasks) {
      const dueStr = t.deadline || t.dueAt || t.remindAt || null;
      const baseItem: MosCalendarTaskOverlayItem = {
        id: t.id,
        title: t.title,
        source: 'CHAT_TASK',
        conversationId: t.conversationId,
        conversationName: t.conversationName,
        sourceMessageId: t.sourceMessageId ?? null,
        missionId: t.missionId ?? null,
        assigneeId: t.assigneeId ?? null,
        assigneeName: t.assigneeName,
        dueAt: dueStr,
        hasSpecificTime: dueStr ? hasSpecificVnTime(dueStr) : false,
        priority: t.priority,
        done: Boolean(t.done),
      };

      if (dueStr) {
        const dueMs = new Date(dueStr).getTime();
        if (Number.isFinite(dueMs) && dueMs >= fromMs && dueMs <= toMs) {
          datedTasks.push(baseItem);
        }
      } else if (!t.done) {
        const updatedMs = new Date(t.updatedAt || t.createdAt || 0).getTime();
        openWithoutDue.push({ item: baseItem, updatedAtMs: Number.isFinite(updatedMs) ? updatedMs : 0 });
      }
    }

    tasks = datedTasks;
    unscheduledTasks = openWithoutDue
      .sort((a, b) => {
        const rankDiff = (PRIORITY_RANK[a.item.priority] ?? 3) - (PRIORITY_RANK[b.item.priority] ?? 3);
        return rankDiff !== 0 ? rankDiff : b.updatedAtMs - a.updatedAtMs;
      })
      .slice(0, 50)
      .map((entry) => entry.item);
  }

  if (params.includeMissions && !isCvRole(user.role)) {
    const missionRows = await fastify.prisma.crm.crmBugReport.findMany({
      where: {
        ...(isAdmin ? {} : { reporterStaffId: staffId }),
        status: { notIn: ['CLOSED', 'REJECTED', 'DUPLICATE'] },
        OR: [
          { startedAt: { gte: fromDate, lte: toDate } },
          { startedAt: null, createdAt: { gte: fromDate, lte: toDate } },
        ],
      },
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        reporterStaffId: true,
        startedAt: true,
        createdAt: true,
        reporter: { select: { displayName: true } },
      },
      orderBy: [{ prioritySort: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });

    for (const r of missionRows) {
      const targetDate = r.startedAt || r.createdAt;
      tasks.push({
        id: `mission-${r.id}`,
        title: `[#${r.id}] ${r.title}`,
        source: 'MOS_MISSION',
        conversationId: '',
        conversationName: 'mOS Mission',
        missionId: r.id,
        missionStatus: r.status,
        assigneeId: r.reporterStaffId,
        assigneeName: r.reporter?.displayName || 'mOS Mission',
        dueAt: targetDate.toISOString(),
        hasSpecificTime: false,
        priority: r.priority || 'P2',
        done: r.status === 'RESOLVED' || r.status === 'CLOSED',
      });
    }
  }

  return {
    success: true,
    occurrences,
    tasks,
    unscheduledTasks,
    isAdminView: isAdmin,
  };
}

export async function getCalendarEventByIdForUser(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  eventId: string
): Promise<MosCalendarEventDto | null> {
  const [row, avatarMap] = await Promise.all([
    fastify.prisma.crm.crmCalendarEvent.findUnique({
      where: { id: eventId },
      include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
    }),
    loadStaffAvatarMapSafe(fastify),
  ]);
  if (!row) return null;
  const dto = mapPrismaCalendarEventToDto(row, avatarMap);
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
  const attendeeIds = Array.from(
    new Set([...(body.hostStaffIds || []), ...(body.attendeeStaffIds || [])].map(Number).filter((n) => n > 0))
  );
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || attendeeIds.length === 0) {
    return [];
  }

  const candidateRows = await fastify.prisma.crm.crmCalendarEvent.findMany({
    where: {
      status: 'CONFIRMED',
      id: body.excludeEventId ? { not: body.excludeEventId } : undefined,
      attendees: {
        some: {
          staffId: { in: attendeeIds },
          rsvpStatus: { not: 'DECLINED' },
          attendeeRole: { not: 'AUDIENCE' },
        },
      },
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

  const dtos = candidateRows.map((row: SafeAny) => mapPrismaCalendarEventToDto(row));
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
      if (att.attendeeRole !== 'AUDIENCE' && targetSet.has(att.staffId) && att.rsvpStatus !== 'DECLINED') {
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
