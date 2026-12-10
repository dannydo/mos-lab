import type { FastifyInstance } from 'fastify';
import {
  fromVnDateParts,
  isAdminOrSuperAdminRole,
  toVnDateParts,
  type CheckMosCalendarConflictsRequest,
  type CheckMosCalendarConflictsResponse,
  type MosCalendarAttendeeAvailability,
  type MosCalendarBusyBlock,
  type MosCalendarConflictItem,
  type MosCalendarOccurrenceDto,
  type MosCalendarSuggestedSlot,
  type SafeAny,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';
import { expandEventsForRange, mapPrismaCalendarEventToDto } from './calendar-helpers.service.js';
import { getActiveDelegationsForSecretary } from './calendar-permissions.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const FIFTEEN_MIN_MS = 15 * 60 * 1000;
const VN_DAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const PRIVATE_BUSY_LABEL = 'Bận (lịch riêng tư)';
const OTHER_BUSY_LABEL = 'Bận (đã có lịch khác)';

export function canViewerSeePrivateConflictTitle(
  occ: Pick<MosCalendarOccurrenceDto, 'isPrivate' | 'creatorStaffId' | 'onBehalfOfStaffId' | 'attendees'>,
  viewer?: Pick<JwtUserPayload, 'id' | 'role'> | null,
  delegationsByExecutiveId?: ReadonlyMap<number, SafeAny>
): boolean {
  if (!viewer) return true;
  const viewerId = Number(viewer.id);
  if (viewer.role === 'super_admin') return true;
  if (isAdminOrSuperAdminRole(viewer.role) && !occ.isPrivate) return true;
  if (occ.creatorStaffId === viewerId || occ.onBehalfOfStaffId === viewerId) return true;
  if (occ.attendees.some((att) => att.staffId === viewerId)) return true;
  if (delegationsByExecutiveId && delegationsByExecutiveId.size > 0) {
    const execId =
      occ.onBehalfOfStaffId && delegationsByExecutiveId.has(occ.onBehalfOfStaffId)
        ? occ.onBehalfOfStaffId
        : delegationsByExecutiveId.has(occ.creatorStaffId)
          ? occ.creatorStaffId
          : occ.attendees.find((att) => delegationsByExecutiveId.has(att.staffId))?.staffId;
    if (execId) {
      if (!occ.isPrivate) return true;
      if (delegationsByExecutiveId.get(execId)?.canViewPrivateDetails) return true;
    }
  }
  return false;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function mergeBusyIntervals(
  intervals: Array<{ startMs: number; endMs: number }>
): Array<{ startMs: number; endMs: number }> {
  const valid = intervals
    .filter((item) => Number.isFinite(item.startMs) && Number.isFinite(item.endMs) && item.endMs > item.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const merged: Array<{ startMs: number; endMs: number }> = [];
  for (const curr of valid) {
    const last = merged[merged.length - 1];
    if (!last || curr.startMs > last.endMs) {
      merged.push({ ...curr });
    } else if (curr.endMs > last.endMs) {
      last.endMs = curr.endMs;
    }
  }
  return merged;
}

function ceilToStep(ms: number, stepMs = FIFTEEN_MIN_MS): number {
  return Math.ceil(ms / stepMs) * stepMs;
}

function formatSuggestedSlotLabel(startIso: string, endIso: string, isSameDay: boolean): string {
  const s = toVnDateParts(startIso);
  const e = toVnDateParts(endIso);
  const hmRange = `${pad2(s.hour)}:${pad2(s.minute)}–${pad2(e.hour)}:${pad2(e.minute)}`;
  if (isSameDay) return hmRange;
  const dayPrefix = `${VN_DAY_LABELS[s.dayOfWeek]} ${pad2(s.day)}/${pad2(s.month)}`;
  return `${dayPrefix} · ${hmRange}`;
}

export interface ComputeSuggestedFreeSlotsInput {
  requestedStartAt: string;
  requestedEndAt: string;
  busyIntervals: Array<{ startAt: string; endAt: string }>;
  maxSlots?: number;
  searchDays?: number;
  workStartHour?: number;
  workEndHour?: number;
}

export function computeSuggestedFreeSlots(input: ComputeSuggestedFreeSlotsInput): MosCalendarSuggestedSlot[] {
  const reqStartMs = new Date(input.requestedStartAt).getTime();
  const reqEndMs = new Date(input.requestedEndAt).getTime();
  if (!Number.isFinite(reqStartMs) || !Number.isFinite(reqEndMs)) return [];

  const maxSlots = Math.max(1, input.maxSlots ?? 5);
  const searchDays = Math.max(0, input.searchDays ?? 3);
  const workStartHour = input.workStartHour ?? 8;
  const workEndHour = input.workEndHour ?? 21;

  const rawDuration = reqEndMs - reqStartMs;
  const durationMs = Math.max(
    FIFTEEN_MIN_MS,
    Math.min(12 * 3600 * 1000, rawDuration > 0 ? rawDuration : 60 * 60 * 1000)
  );
  const spacingStepMs = Math.max(30 * 60 * 1000, Math.min(durationMs, 60 * 60 * 1000));

  const mergedBusy = mergeBusyIntervals(
    input.busyIntervals.map((b) => ({
      startMs: new Date(b.startAt).getTime(),
      endMs: new Date(b.endAt).getTime(),
    }))
  );

  const reqParts = toVnDateParts(new Date(reqStartMs));
  const baseNoonMs = fromVnDateParts(reqParts.year, reqParts.month, reqParts.day, 12, 0, 0).getTime();

  const findFreeSlotsForDay = (dayOffset: number): MosCalendarSuggestedSlot[] => {
    const dayParts = toVnDateParts(new Date(baseNoonMs + dayOffset * DAY_MS));
    const windowStart = fromVnDateParts(dayParts.year, dayParts.month, dayParts.day, workStartHour, 0, 0).getTime();
    const defaultWindowEnd = fromVnDateParts(dayParts.year, dayParts.month, dayParts.day, workEndHour, 0, 0).getTime();
    const windowEnd = Math.max(defaultWindowEnd, windowStart + durationMs);
    const isSameDay = dayParts.ymd === reqParts.ymd;

    const slots: MosCalendarSuggestedSlot[] = [];
    let cursor = windowStart;
    while (cursor + durationMs <= windowEnd) {
      const candEnd = cursor + durationMs;
      const blocker = mergedBusy.find((b) => cursor < b.endMs && candEnd > b.startMs);
      if (blocker) {
        cursor = Math.max(cursor + FIFTEEN_MIN_MS, ceilToStep(blocker.endMs));
        continue;
      }

      const startIso = new Date(cursor).toISOString();
      const endIso = new Date(candEnd).toISOString();
      slots.push({
        startAt: startIso,
        endAt: endIso,
        label: formatSuggestedSlotLabel(startIso, endIso, isSameDay),
        isSameDay,
      });
      cursor += spacingStepMs;
    }
    return slots;
  };

  const dayZeroSlots = findFreeSlotsForDay(0);
  const afterRequested = dayZeroSlots.filter((s) => new Date(s.startAt).getTime() >= reqStartMs);
  const earlierSameDay = dayZeroSlots.filter((s) => new Date(s.startAt).getTime() < reqStartMs);

  const results: MosCalendarSuggestedSlot[] = [...afterRequested, ...earlierSameDay];
  for (let d = 1; d <= searchDays && results.length < maxSlots; d += 1) {
    results.push(...findFreeSlotsForDay(d));
  }

  return results.slice(0, maxSlots);
}

export async function checkCalendarConflictsAndAvailability(
  fastify: FastifyInstance,
  body: CheckMosCalendarConflictsRequest,
  viewer?: Pick<JwtUserPayload, 'id' | 'role'> | null
): Promise<Omit<CheckMosCalendarConflictsResponse, 'success'>> {
  const startAt = new Date(body.startAt);
  const endAt = new Date(body.endAt);
  const attendeeIds = Array.from(
    new Set(
      [...(body.hostStaffIds || []), ...(body.attendeeStaffIds || [])]
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0)
    )
  );

  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || attendeeIds.length === 0) {
    return { conflicts: [], attendeeAvailability: [], suggestedSlots: [] };
  }

  let staffNameById = new Map<number, string>();
  try {
    const staffFindMany = fastify.prisma?.crm?.crmStaff?.findMany;
    if (typeof staffFindMany === 'function') {
      const staffRows = await staffFindMany({
        where: { id: { in: attendeeIds } },
        select: { id: true, displayName: true },
      });
      staffNameById = new Map<number, string>(
        (staffRows || []).map((row: SafeAny) => [Number(row.id), String(row.displayName || 'Nhân sự')])
      );
    }
  } catch {
    staffNameById = new Map<number, string>();
  }

  if (body.allDay) {
    return {
      conflicts: [],
      attendeeAvailability: attendeeIds.map((staffId) => ({
        staffId,
        staffName: staffNameById.get(staffId) || `Nhân sự #${staffId}`,
        status: 'FREE',
        conflictingCount: 0,
        busyBlocks: [],
      })),
      suggestedSlots: [],
    };
  }

  const reqParts = toVnDateParts(startAt);
  const queryStart = new Date(fromVnDateParts(reqParts.year, reqParts.month, reqParts.day, 0, 0, 0).getTime() - DAY_MS);
  const queryEnd = new Date(
    fromVnDateParts(reqParts.year, reqParts.month, reqParts.day, 23, 59, 59).getTime() + 999 + 4 * DAY_MS
  );

  const candidateRows = await fastify.prisma.crm.crmCalendarEvent.findMany({
    where: {
      status: { in: ['CONFIRMED', 'PROPOSED'] },
      allDay: false,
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
          startAt: { lte: queryEnd },
          endAt: { gte: queryStart },
        },
        {
          recurrenceFreq: { not: 'NONE' },
          startAt: { lte: queryEnd },
          OR: [{ recurrenceUntil: null }, { recurrenceUntil: { gte: queryStart } }],
        },
      ],
    },
    include: { attendees: true },
  });

  const dtos = candidateRows.map((row: SafeAny) => mapPrismaCalendarEventToDto(row));
  const occurrences = expandEventsForRange(dtos, queryStart.toISOString(), queryEnd.toISOString());

  const targetSet = new Set(attendeeIds);
  const startMs = startAt.getTime();
  const endMs = endAt.getTime();
  const dayStartMs = fromVnDateParts(reqParts.year, reqParts.month, reqParts.day, 0, 0, 0).getTime();
  const dayEndMs = fromVnDateParts(reqParts.year, reqParts.month, reqParts.day, 23, 59, 59).getTime() + 999;

  const conflicts: MosCalendarConflictItem[] = [];
  const conflictSeen = new Set<string>();
  const busyByStaff = new Map<number, MosCalendarBusyBlock[]>();
  const allBusyIntervals: Array<{ startAt: string; endAt: string }> = [];

  for (const id of attendeeIds) {
    busyByStaff.set(id, []);
  }

  const viewerDelegations =
    viewer && !isAdminOrSuperAdminRole(viewer.role)
      ? await getActiveDelegationsForSecretary(fastify, Number(viewer.id)).catch(() => [])
      : [];
  const delegationsByExecId = new Map<number, SafeAny>(
    viewerDelegations.map((d: SafeAny) => [Number(d.executiveStaffId), d])
  );

  for (const occ of occurrences) {
    if (occ.allDay) continue;
    const occStartMs = new Date(occ.startAt).getTime();
    const occEndMs = new Date(occ.endAt).getTime();
    const canSeeTitle = canViewerSeePrivateConflictTitle(occ, viewer, delegationsByExecId);
    const displayTitle = canSeeTitle ? occ.title : occ.isPrivate ? PRIVATE_BUSY_LABEL : OTHER_BUSY_LABEL;
    const safeEventId = canSeeTitle ? occ.id : '';
    const isPrivateMasked = !canSeeTitle;
    const overlapsRequested = occStartMs < endMs && occEndMs > startMs;
    const overlapsRequestedDay = occStartMs < dayEndMs && occEndMs > dayStartMs;

    let anyTargetBusy = false;
    for (const att of occ.attendees) {
      if (att.attendeeRole === 'AUDIENCE' || att.rsvpStatus === 'DECLINED' || !targetSet.has(att.staffId)) {
        continue;
      }
      anyTargetBusy = true;
      if (!staffNameById.has(att.staffId) && att.staffName) {
        staffNameById.set(att.staffId, att.staffName);
      }

      if (overlapsRequested) {
        const key = `${att.staffId}:${occ.id}:${occ.startAt}`;
        if (!conflictSeen.has(key)) {
          conflictSeen.add(key);
          conflicts.push({
            staffId: att.staffId,
            staffName: att.staffName || staffNameById.get(att.staffId) || `Nhân sự #${att.staffId}`,
            conflictingEventId: safeEventId,
            conflictingTitle: displayTitle,
            startAt: occ.startAt,
            endAt: occ.endAt,
            isPrivateMasked,
          });
        }
      }

      if (overlapsRequestedDay) {
        const list = busyByStaff.get(att.staffId) || [];
        list.push({
          startAt: occ.startAt,
          endAt: occ.endAt,
          title: displayTitle,
          conflictingEventId: safeEventId,
          isPrivateMasked,
          isConflicting: overlapsRequested,
        });
        busyByStaff.set(att.staffId, list);
      }
    }

    if (anyTargetBusy) {
      allBusyIntervals.push({ startAt: occ.startAt, endAt: occ.endAt });
    }
  }

  const attendeeAvailability: MosCalendarAttendeeAvailability[] = attendeeIds.map((staffId) => {
    const blocks = (busyByStaff.get(staffId) || []).sort(
      (a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()
    );
    const staffConflicts = conflicts.filter((c) => c.staffId === staffId);
    return {
      staffId,
      staffName: staffNameById.get(staffId) || `Nhân sự #${staffId}`,
      status: staffConflicts.length > 0 ? 'BUSY' : 'FREE',
      conflictingCount: staffConflicts.length,
      busyBlocks: blocks,
    };
  });

  const suggestedSlots =
    conflicts.length > 0
      ? computeSuggestedFreeSlots({
          requestedStartAt: startAt.toISOString(),
          requestedEndAt: endAt.toISOString(),
          busyIntervals: allBusyIntervals,
        })
      : [];

  return {
    conflicts,
    attendeeAvailability,
    suggestedSlots,
  };
}
