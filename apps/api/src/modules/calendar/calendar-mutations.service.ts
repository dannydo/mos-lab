import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  type CancelMosCalendarEventRequest,
  type CreateMosCalendarEventRequest,
  type MosCalendarAttendeeDto,
  type MosCalendarEventDto,
  type MosCalendarRsvpStatus,
  type SafeAny,
  type UpdateMosCalendarEventRequest,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';
import { loadChatState } from '../chat/chat-state-store.js';
import { checkCalendarConflictsAndAvailability } from './calendar-availability.service.js';
import {
  broadcastCalendarRealtimeUpsert,
  notifyCalendarEventRecipients,
  postOrUpdateCalendarEventChatCard,
} from './calendar-notify.service.js';
import { bumpSavedLocationUsageIfMatched } from './calendar-saved-locations.service.js';
import {
  loadStaffAvatarMapSafe,
  mapPrismaCalendarEventToDto,
  parseReminderMinutes,
  resolveAttendeeCreateInputs,
  RSVP_LABELS,
} from './calendar-helpers.service.js';

function extractRoleIdsFromAttendees(attendees: MosCalendarAttendeeDto[]) {
  const hostStaffIds: number[] = [];
  const attendeeStaffIds: number[] = [];
  const audienceStaffIds: number[] = [];
  for (const att of attendees) {
    const role = att.attendeeRole || (att.isOrganizer ? 'HOST' : 'INVITED');
    if (role === 'HOST') hostStaffIds.push(att.staffId);
    else if (role === 'AUDIENCE') audienceStaffIds.push(att.staffId);
    else attendeeStaffIds.push(att.staffId);
  }
  return { hostStaffIds, attendeeStaffIds, audienceStaffIds };
}

async function resolveConflictedStaffIdsSafe(fastify: FastifyInstance, dto: MosCalendarEventDto): Promise<number[]> {
  if (dto.allDay) return [];
  try {
    const roles = extractRoleIdsFromAttendees(dto.attendees);
    if (roles.hostStaffIds.length === 0 && roles.attendeeStaffIds.length === 0) return [];
    const res = await checkCalendarConflictsAndAvailability(fastify, {
      startAt: dto.startAt,
      endAt: dto.endAt,
      allDay: dto.allDay,
      hostStaffIds: roles.hostStaffIds,
      attendeeStaffIds: roles.attendeeStaffIds,
      excludeEventId: dto.id,
    });
    return Array.from(new Set(res.conflicts.map((c) => c.staffId)));
  } catch {
    return [];
  }
}

function notifyWithConflictAlert(
  fastify: FastifyInstance,
  dto: MosCalendarEventDto,
  actorStaffId: number,
  actorName: string,
  action: 'CREATED' | 'UPDATED'
): void {
  void (async () => {
    const conflictedStaffIds = await resolveConflictedStaffIdsSafe(fastify, dto);
    await notifyCalendarEventRecipients(fastify, dto, {
      actorStaffId,
      actorName,
      action,
      conflictedStaffIds,
    });
  })().catch(() => {});
}

export async function createCalendarEventForAdmin(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  body: CreateMosCalendarEventRequest
): Promise<MosCalendarEventDto> {
  const creatorStaffId = Number(user.id);
  const creatorRow = await fastify.prisma.crm.crmStaff.findUnique({
    where: { id: creatorStaffId },
    select: { displayName: true, username: true },
  });
  const creatorName = creatorRow?.displayName || user.username || 'Admin';

  const startAt = new Date(body.startAt);
  const endAt = new Date(body.endAt);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt.getTime() <= startAt.getTime()) {
    throw Object.assign(new Error('Thời gian kết thúc phải sau thời gian bắt đầu'), { statusCode: 400 });
  }

  let conversationName = body.conversationName ?? null;
  if (body.conversationId && !conversationName) {
    const { conversations } = await loadChatState(fastify);
    conversationName = conversations.find((c) => c.id === body.conversationId)?.name ?? null;
  }

  const eventId = `cal-${crypto.randomUUID().slice(0, 10)}`;
  const attendeesInput = await resolveAttendeeCreateInputs(fastify, body.attendeeStaffIds || [], creatorStaffId, {
    hostStaffIds: body.hostStaffIds,
    audienceStaffIds: body.audienceStaffIds,
  });
  const reminderMinutes = parseReminderMinutes(body.reminderMinutes);

  const created = await fastify.prisma.crm.crmCalendarEvent.create({
    data: {
      id: eventId,
      title: String(body.title || '').trim() || 'Lịch hẹn mới',
      description: body.description?.trim() || null,
      startAt,
      endAt,
      allDay: Boolean(body.allDay),
      timezone: body.timezone || 'Asia/Ho_Chi_Minh',
      color: body.color || 'amber',
      category: body.category || 'MEETING',
      locationType: body.locationType || 'NONE',
      locationLabel: body.locationLabel?.trim() || null,
      meetingUrl: body.meetingUrl?.trim() || null,
      conversationId: body.conversationId || null,
      conversationName,
      sourceMessageId: body.sourceMessageId || null,
      isPrivate: Boolean(body.isPrivate),
      status: 'CONFIRMED',
      recurrenceFreq: body.recurrenceFreq || 'NONE',
      recurrenceInterval: Math.max(1, Math.floor(body.recurrenceInterval || 1)),
      recurrenceByDay: body.recurrenceByDay?.trim() || null,
      recurrenceUntil: body.recurrenceUntil ? new Date(body.recurrenceUntil) : null,
      reminderMinutesJson: reminderMinutes,
      sendEmailInvite: Boolean(body.sendEmailInvite),
      sequence: 0,
      creatorStaffId,
      creatorName,
      attendees: {
        create: attendeesInput,
      },
    },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });

  const avatarMap = await loadStaffAvatarMapSafe(fastify);
  const dto = mapPrismaCalendarEventToDto(created, avatarMap);
  const chatMsgId = await postOrUpdateCalendarEventChatCard(fastify, dto, 'CREATE');
  if (chatMsgId) dto.chatMessageId = chatMsgId;

  broadcastCalendarRealtimeUpsert(dto, creatorStaffId);
  notifyWithConflictAlert(fastify, dto, creatorStaffId, creatorName, 'CREATED');
  if (dto.locationType === 'PHYSICAL_LOCATION') {
    void bumpSavedLocationUsageIfMatched(fastify, creatorStaffId, dto.locationLabel, dto.meetingUrl).catch(() => {});
  }

  return dto;
}

export async function updateCalendarEventForAdmin(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  eventId: string,
  body: UpdateMosCalendarEventRequest
): Promise<MosCalendarEventDto> {
  const existingRow = await fastify.prisma.crm.crmCalendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: true },
  });
  if (!existingRow) {
    throw Object.assign(new Error('Không tìm thấy lịch hẹn'), { statusCode: 404 });
  }

  const actorStaffId = Number(user.id);
  const actorRow = await fastify.prisma.crm.crmStaff.findUnique({
    where: { id: actorStaffId },
    select: { displayName: true, username: true },
  });
  const actorName = actorRow?.displayName || user.username || 'Admin';
  const existingDto = mapPrismaCalendarEventToDto(existingRow);

  const editScope = body.editScope || 'ALL';
  const isRecurringParent = existingDto.recurrenceFreq !== 'NONE' && !existingDto.recurrenceParentId;

  const existingRoles = extractRoleIdsFromAttendees(existingDto.attendees);
  const nextHostIds = Array.isArray(body.hostStaffIds) ? body.hostStaffIds : existingRoles.hostStaffIds;
  const nextInvitedIds = Array.isArray(body.attendeeStaffIds) ? body.attendeeStaffIds : existingRoles.attendeeStaffIds;
  const nextAudienceIds = Array.isArray(body.audienceStaffIds) ? body.audienceStaffIds : existingRoles.audienceStaffIds;

  if (isRecurringParent && editScope === 'SINGLE' && body.occurrenceDate) {
    const startAt = body.startAt ? new Date(body.startAt) : new Date(existingRow.startAt);
    const endAt = body.endAt ? new Date(body.endAt) : new Date(existingRow.endAt);
    const attendeesInput = await resolveAttendeeCreateInputs(fastify, nextInvitedIds, existingDto.creatorStaffId, {
      hostStaffIds: nextHostIds,
      audienceStaffIds: nextAudienceIds,
    });

    const existingException = await fastify.prisma.crm.crmCalendarEvent.findFirst({
      where: { recurrenceParentId: eventId, recurrenceExceptionDate: body.occurrenceDate },
    });

    const exceptionId = existingException?.id || `cal-${crypto.randomUUID().slice(0, 10)}`;
    if (existingException) {
      await fastify.prisma.crm.crmCalendarAttendee.deleteMany({ where: { eventId: exceptionId } });
    }

    const commonData = {
      title: body.title ?? existingRow.title,
      description: body.description !== undefined ? body.description : existingRow.description,
      startAt,
      endAt,
      allDay: body.allDay ?? existingRow.allDay,
      color: body.color ?? existingRow.color,
      category: body.category ?? existingRow.category,
      locationType: body.locationType ?? existingRow.locationType,
      locationLabel: body.locationLabel !== undefined ? body.locationLabel : existingRow.locationLabel,
      meetingUrl: body.meetingUrl !== undefined ? body.meetingUrl : existingRow.meetingUrl,
      reminderMinutesJson: body.reminderMinutes
        ? parseReminderMinutes(body.reminderMinutes)
        : existingDto.reminderMinutes,
      sendEmailInvite: body.sendEmailInvite ?? existingRow.sendEmailInvite,
    };

    const saved = existingException
      ? await fastify.prisma.crm.crmCalendarEvent.update({
          where: { id: exceptionId },
          data: { ...commonData, sequence: { increment: 1 }, attendees: { create: attendeesInput } },
          include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
        })
      : await fastify.prisma.crm.crmCalendarEvent.create({
          data: {
            id: exceptionId,
            ...commonData,
            timezone: existingRow.timezone,
            conversationId: existingRow.conversationId,
            conversationName: existingRow.conversationName,
            isPrivate: body.isPrivate ?? existingRow.isPrivate,
            status: 'CONFIRMED',
            recurrenceFreq: 'NONE',
            recurrenceParentId: eventId,
            recurrenceExceptionDate: body.occurrenceDate,
            sequence: 1,
            creatorStaffId: existingRow.creatorStaffId,
            creatorName: existingRow.creatorName,
            attendees: { create: attendeesInput },
          },
          include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
        });

    const avatarMap = await loadStaffAvatarMapSafe(fastify);
    const dto = mapPrismaCalendarEventToDto(saved, avatarMap);
    broadcastCalendarRealtimeUpsert(dto, actorStaffId);
    notifyWithConflictAlert(fastify, dto, actorStaffId, actorName, 'UPDATED');
    return dto;
  }

  if (isRecurringParent && editScope === 'FUTURE' && body.occurrenceDate) {
    const occParts = body.occurrenceDate.split('-').map(Number);
    const cutoff = new Date(Date.UTC(occParts[0], occParts[1] - 1, occParts[2], 0, 0, 0) - 7 * 3600 * 1000 - 1000);
    await fastify.prisma.crm.crmCalendarEvent.update({
      where: { id: eventId },
      data: { recurrenceUntil: cutoff },
    });

    return createCalendarEventForAdmin(fastify, user, {
      title: body.title ?? existingDto.title,
      description: body.description !== undefined ? body.description : existingDto.description,
      startAt: body.startAt ?? existingDto.startAt,
      endAt: body.endAt ?? existingDto.endAt,
      allDay: body.allDay ?? existingDto.allDay,
      color: body.color ?? existingDto.color,
      category: body.category ?? existingDto.category,
      locationType: body.locationType ?? existingDto.locationType,
      locationLabel: body.locationLabel !== undefined ? body.locationLabel : existingDto.locationLabel,
      meetingUrl: body.meetingUrl !== undefined ? body.meetingUrl : existingDto.meetingUrl,
      conversationId: body.conversationId !== undefined ? body.conversationId : existingDto.conversationId,
      conversationName: body.conversationName !== undefined ? body.conversationName : existingDto.conversationName,
      isPrivate: body.isPrivate ?? existingDto.isPrivate,
      recurrenceFreq: body.recurrenceFreq ?? existingDto.recurrenceFreq,
      recurrenceInterval: body.recurrenceInterval ?? existingDto.recurrenceInterval,
      recurrenceByDay: body.recurrenceByDay !== undefined ? body.recurrenceByDay : existingDto.recurrenceByDay,
      recurrenceUntil: body.recurrenceUntil !== undefined ? body.recurrenceUntil : existingDto.recurrenceUntil,
      reminderMinutes: body.reminderMinutes ?? existingDto.reminderMinutes,
      sendEmailInvite: body.sendEmailInvite ?? existingDto.sendEmailInvite,
      attendeeStaffIds: nextInvitedIds,
      hostStaffIds: nextHostIds,
      audienceStaffIds: nextAudienceIds,
    });
  }

  const nextStart = body.startAt ? new Date(body.startAt) : existingRow.startAt;
  const nextEnd = body.endAt ? new Date(body.endAt) : existingRow.endAt;
  if (nextEnd.getTime() <= nextStart.getTime()) {
    throw Object.assign(new Error('Thời gian kết thúc phải sau thời gian bắt đầu'), { statusCode: 400 });
  }

  if (
    Array.isArray(body.attendeeStaffIds) ||
    Array.isArray(body.hostStaffIds) ||
    Array.isArray(body.audienceStaffIds)
  ) {
    const existingByStaff = new Map<number, SafeAny>(existingRow.attendees.map((a: SafeAny) => [Number(a.staffId), a]));
    const attendeesInput = await resolveAttendeeCreateInputs(fastify, nextInvitedIds, existingRow.creatorStaffId, {
      hostStaffIds: nextHostIds,
      audienceStaffIds: nextAudienceIds,
    });
    await fastify.prisma.crm.crmCalendarAttendee.deleteMany({ where: { eventId } });
    await fastify.prisma.crm.crmCalendarAttendee.createMany({
      data: attendeesInput.map((att) => {
        const prev = existingByStaff.get(att.staffId);
        return {
          ...att,
          eventId,
          rsvpStatus: prev ? prev.rsvpStatus : att.rsvpStatus,
          rsvpNote: prev ? prev.rsvpNote : null,
          respondedAt: prev ? prev.respondedAt : att.respondedAt,
        };
      }),
    });
  }

  const updated = await fastify.prisma.crm.crmCalendarEvent.update({
    where: { id: eventId },
    data: {
      title: body.title !== undefined ? String(body.title).trim() || existingRow.title : existingRow.title,
      description: body.description !== undefined ? body.description : existingRow.description,
      startAt: nextStart,
      endAt: nextEnd,
      allDay: body.allDay !== undefined ? body.allDay : existingRow.allDay,
      color: body.color ?? existingRow.color,
      category: body.category ?? existingRow.category,
      locationType: body.locationType ?? existingRow.locationType,
      locationLabel: body.locationLabel !== undefined ? body.locationLabel : existingRow.locationLabel,
      meetingUrl: body.meetingUrl !== undefined ? body.meetingUrl : existingRow.meetingUrl,
      isPrivate: body.isPrivate !== undefined ? body.isPrivate : existingRow.isPrivate,
      recurrenceFreq: body.recurrenceFreq ?? existingRow.recurrenceFreq,
      recurrenceInterval: body.recurrenceInterval ?? existingRow.recurrenceInterval,
      recurrenceByDay: body.recurrenceByDay !== undefined ? body.recurrenceByDay : existingRow.recurrenceByDay,
      recurrenceUntil:
        body.recurrenceUntil !== undefined
          ? body.recurrenceUntil
            ? new Date(body.recurrenceUntil)
            : null
          : existingRow.recurrenceUntil,
      reminderMinutesJson: body.reminderMinutes
        ? parseReminderMinutes(body.reminderMinutes)
        : existingDto.reminderMinutes,
      sendEmailInvite: body.sendEmailInvite !== undefined ? body.sendEmailInvite : existingRow.sendEmailInvite,
      sequence: { increment: 1 },
    },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });

  const avatarMap = await loadStaffAvatarMapSafe(fastify);
  const dto = mapPrismaCalendarEventToDto(updated, avatarMap);
  await postOrUpdateCalendarEventChatCard(fastify, dto, 'UPDATE');
  broadcastCalendarRealtimeUpsert(dto, actorStaffId);
  notifyWithConflictAlert(fastify, dto, actorStaffId, actorName, 'UPDATED');
  if (dto.locationType === 'PHYSICAL_LOCATION') {
    void bumpSavedLocationUsageIfMatched(fastify, actorStaffId, dto.locationLabel, dto.meetingUrl).catch(() => {});
  }

  return dto;
}

export async function cancelCalendarEventForAdmin(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  eventId: string,
  body: CancelMosCalendarEventRequest = {}
): Promise<MosCalendarEventDto> {
  const existingRow = await fastify.prisma.crm.crmCalendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });
  if (!existingRow) {
    throw Object.assign(new Error('Không tìm thấy lịch hẹn'), { statusCode: 404 });
  }

  const actorStaffId = Number(user.id);
  const actorRow = await fastify.prisma.crm.crmStaff.findUnique({
    where: { id: actorStaffId },
    select: { displayName: true, username: true },
  });
  const actorName = actorRow?.displayName || user.username || 'Admin';

  if (existingRow.recurrenceFreq !== 'NONE' && body.editScope === 'SINGLE' && body.occurrenceDate) {
    const cancelRoles = extractRoleIdsFromAttendees(mapPrismaCalendarEventToDto(existingRow).attendees);
    const attendeesInput = await resolveAttendeeCreateInputs(
      fastify,
      cancelRoles.attendeeStaffIds,
      existingRow.creatorStaffId,
      {
        hostStaffIds: cancelRoles.hostStaffIds,
        audienceStaffIds: cancelRoles.audienceStaffIds,
      }
    );
    const cancelledRow = await fastify.prisma.crm.crmCalendarEvent.create({
      data: {
        id: `cal-${crypto.randomUUID().slice(0, 10)}`,
        title: existingRow.title,
        startAt: existingRow.startAt,
        endAt: existingRow.endAt,
        allDay: existingRow.allDay,
        timezone: existingRow.timezone,
        color: existingRow.color,
        category: existingRow.category,
        locationType: existingRow.locationType,
        locationLabel: existingRow.locationLabel,
        conversationId: existingRow.conversationId,
        conversationName: existingRow.conversationName,
        isPrivate: existingRow.isPrivate,
        status: 'CANCELLED',
        recurrenceFreq: 'NONE',
        recurrenceParentId: eventId,
        recurrenceExceptionDate: body.occurrenceDate,
        creatorStaffId: existingRow.creatorStaffId,
        creatorName: existingRow.creatorName,
        sequence: existingRow.sequence + 1,
        attendees: { create: attendeesInput },
      },
      include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
    });
    const avatarMap = await loadStaffAvatarMapSafe(fastify);
    const dto = mapPrismaCalendarEventToDto(cancelledRow, avatarMap);
    broadcastCalendarRealtimeUpsert(dto, actorStaffId);
    void notifyCalendarEventRecipients(fastify, dto, { actorStaffId, actorName, action: 'CANCELLED' });
    return dto;
  }

  const cancelled = await fastify.prisma.crm.crmCalendarEvent.update({
    where: { id: eventId },
    data: { status: 'CANCELLED', sequence: { increment: 1 } },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });

  const avatarMap = await loadStaffAvatarMapSafe(fastify);
  const dto = mapPrismaCalendarEventToDto(cancelled, avatarMap);
  await postOrUpdateCalendarEventChatCard(fastify, dto, 'CANCEL');
  broadcastCalendarRealtimeUpsert(dto, actorStaffId);
  void notifyCalendarEventRecipients(fastify, dto, { actorStaffId, actorName, action: 'CANCELLED' });

  return dto;
}

export async function updateAttendeeRsvpForUser(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  eventId: string,
  rsvpStatus: MosCalendarRsvpStatus,
  rsvpNote?: string | null
): Promise<MosCalendarEventDto> {
  const staffId = Number(user.id);
  const existingRow = await fastify.prisma.crm.crmCalendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: true },
  });
  if (!existingRow) {
    throw Object.assign(new Error('Không tìm thấy lịch hẹn'), { statusCode: 404 });
  }

  const isInvited = existingRow.attendees.some((a: SafeAny) => Number(a.staffId) === staffId);
  if (!isInvited && !isAdminOrSuperAdminRole(user.role)) {
    throw Object.assign(new Error('Bạn không có trong danh sách tham gia lịch hẹn này'), { statusCode: 403 });
  }

  if (isInvited) {
    await fastify.prisma.crm.crmCalendarAttendee.update({
      where: { eventId_staffId: { eventId, staffId } },
      data: {
        rsvpStatus,
        rsvpNote: rsvpNote !== undefined ? rsvpNote : null,
        respondedAt: new Date(),
      },
    });
  } else {
    const staffRow = await fastify.prisma.crm.crmStaff.findUnique({
      where: { id: staffId },
      select: { displayName: true, username: true, role: true, avatarUrl: true, email: true },
    });
    await fastify.prisma.crm.crmCalendarAttendee.create({
      data: {
        eventId,
        staffId,
        staffName: staffRow?.displayName || user.username || `Staff #${staffId}`,
        staffRole: staffRow?.role || user.role || 'staff',
        staffAvatar: staffRow?.avatarUrl ?? null,
        staffEmail: staffRow?.email ?? null,
        rsvpStatus,
        rsvpNote: rsvpNote ?? null,
        respondedAt: new Date(),
        isOrganizer: false,
        attendeeRole: 'INVITED',
      },
    });
  }

  const refreshed = await fastify.prisma.crm.crmCalendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });
  const avatarMap = await loadStaffAvatarMapSafe(fastify);
  const dto = mapPrismaCalendarEventToDto(refreshed, avatarMap);
  await postOrUpdateCalendarEventChatCard(fastify, dto, 'RSVP');
  broadcastCalendarRealtimeUpsert(dto, staffId);

  const actor = dto.attendees.find((a) => a.staffId === staffId);
  const hostIds = dto.attendees.filter((a) => a.attendeeRole === 'HOST' || a.isOrganizer).map((a) => a.staffId);
  void notifyCalendarEventRecipients(fastify, dto, {
    actorStaffId: staffId,
    actorName: actor?.staffName || user.username || 'Thành viên',
    action: 'RSVP_CHANGED',
    targetStaffIds: hostIds.length > 0 ? hostIds : [dto.creatorStaffId],
    rsvpStatusLabel: RSVP_LABELS[rsvpStatus] || rsvpStatus,
  });

  return dto;
}
