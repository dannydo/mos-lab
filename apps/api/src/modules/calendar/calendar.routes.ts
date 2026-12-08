import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  buildCalendarIcsContent,
  isAdminOrSuperAdminRole,
  type CancelMosCalendarEventRequest,
  type CheckMosCalendarConflictsRequest,
  type CreateMosCalendarEventRequest,
  type ParseMosCalendarMessageRequest,
  type SafeAny,
  type SaveMosCalendarLocationRequest,
  type UpdateMosCalendarEventRequest,
  type UpdateMosCalendarRsvpRequest,
} from '@mos-lab/shared';
import { requireAuth, type JwtUserPayload } from '../../middlewares/auth.js';
import { loadStaffDirectoryCached } from '../chat/chat-staff-directory.service.js';
import { loadChatState } from '../chat/chat-state-store.js';
import { parseMessageWithOptionalAi } from './calendar-parser.service.js';
import {
  deleteSavedLocationForUser,
  listSavedLocationsForUser,
  upsertSavedLocationForUser,
} from './calendar-saved-locations.service.js';
import {
  cancelCalendarEventForAdmin,
  checkCalendarConflictsAndAvailability,
  createCalendarEventForAdmin,
  getCalendarEventByIdForUser,
  getVnTodayIsoWindow,
  listCalendarEventsForUser,
  updateAttendeeRsvpForUser,
  updateCalendarEventForAdmin,
} from './calendar.service.js';

function sendCalendarError(reply: FastifyReply, err: unknown, fallbackMsg: string) {
  const status = (err as { statusCode?: number })?.statusCode || 500;
  const message = err instanceof Error ? err.message : fallbackMsg;
  return reply.status(status).send({
    error: status === 403 ? 'Forbidden' : status === 404 ? 'Not Found' : status === 400 ? 'Bad Request' : 'Error',
    message,
  });
}

function assertAdmin(user: JwtUserPayload, reply: FastifyReply): boolean {
  if (!isAdminOrSuperAdminRole(user.role)) {
    reply.status(403).send({
      error: 'Forbidden',
      message: 'Chỉ Admin / Super Admin mới có quyền tạo hoặc chỉnh sửa lịch hẹn.',
    });
    return false;
  }
  return true;
}

export async function calendarRoutes(fastify: FastifyInstance) {
  // GET /api/calendar/events
  fastify.get('/calendar/events', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const query = (request.query || {}) as {
      from?: string;
      to?: string;
      conversationId?: string;
      includeTasks?: string;
      includeMissions?: string;
    };
    const fallbackWindow = getVnTodayIsoWindow(14);
    const fromIso = query.from || fallbackWindow.fromIso;
    const toIso = query.to || fallbackWindow.toIso;

    try {
      const result = await listCalendarEventsForUser(fastify, user, {
        fromIso,
        toIso,
        conversationId: query.conversationId || null,
        includeTasks: query.includeTasks === 'true' || query.includeTasks === '1',
        includeMissions: query.includeMissions === 'true' || query.includeMissions === '1',
      });
      return reply.send(result);
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể tải danh sách lịch hẹn');
    }
  });

  // GET /api/calendar/events/:id
  fastify.get('/calendar/events/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const { id } = request.params as { id: string };
    try {
      const event = await getCalendarEventByIdForUser(fastify, user, id);
      if (!event) {
        return reply.status(404).send({ error: 'Not Found', message: 'Không tìm thấy lịch hẹn' });
      }
      return reply.send({ success: true, event });
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể tải chi tiết lịch hẹn');
    }
  });

  // GET /api/calendar/events/:id/ics
  fastify.get('/calendar/events/:id/ics', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const { id } = request.params as { id: string };
    try {
      const event = await getCalendarEventByIdForUser(fastify, user, id);
      if (!event) {
        return reply.status(404).send({ error: 'Not Found', message: 'Không tìm thấy lịch hẹn' });
      }
      const ics = buildCalendarIcsContent(event, { method: 'PUBLISH' });
      return reply
        .header('Content-Type', 'text/calendar; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="mos-event-${event.id}.ics"`)
        .send(ics);
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể xuất file .ics');
    }
  });

  // POST /api/calendar/events (Admin only)
  fastify.post('/calendar/events', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!assertAdmin(user, reply)) return;
    const body = (request.body || {}) as CreateMosCalendarEventRequest;

    try {
      const event = await createCalendarEventForAdmin(fastify, user, body);
      return reply.status(201).send({
        success: true,
        event,
        message: 'Đã tạo lịch hẹn và gửi thông báo cho người tham gia.',
      });
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể tạo lịch hẹn');
    }
  });

  // PATCH /api/calendar/events/:id (Admin only)
  fastify.patch('/calendar/events/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!assertAdmin(user, reply)) return;
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as UpdateMosCalendarEventRequest;

    try {
      const event = await updateCalendarEventForAdmin(fastify, user, id, body);
      return reply.send({
        success: true,
        event,
        message: 'Đã cập nhật lịch hẹn.',
      });
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể cập nhật lịch hẹn');
    }
  });

  // DELETE /api/calendar/events/:id (Admin only)
  fastify.delete('/calendar/events/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!assertAdmin(user, reply)) return;
    const { id } = request.params as { id: string };
    const body = ((request.body as SafeAny) || request.query || {}) as CancelMosCalendarEventRequest;

    try {
      const event = await cancelCalendarEventForAdmin(fastify, user, id, body);
      return reply.send({
        success: true,
        event,
        message: 'Đã hủy lịch hẹn và thông báo đến người tham gia.',
      });
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể hủy lịch hẹn');
    }
  });

  // POST /api/calendar/events/:id/rsvp (Any invited attendee or Admin)
  fastify.post('/calendar/events/:id/rsvp', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as UpdateMosCalendarRsvpRequest;

    if (!['ACCEPTED', 'MAYBE', 'DECLINED', 'PENDING'].includes(String(body?.rsvpStatus || ''))) {
      return reply.status(400).send({ error: 'Bad Request', message: 'Trạng thái RSVP không hợp lệ' });
    }

    try {
      const event = await updateAttendeeRsvpForUser(fastify, user, id, body.rsvpStatus, body.rsvpNote);
      return reply.send({
        success: true,
        event,
        message: 'Đã cập nhật phản hồi tham gia.',
      });
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể cập nhật phản hồi RSVP');
    }
  });

  // POST /api/calendar/parse-message (Admin only)
  fastify.post('/calendar/parse-message', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!assertAdmin(user, reply)) return;
    const body = (request.body || {}) as ParseMosCalendarMessageRequest;

    try {
      const [{ conversations }, staffDirectory] = await Promise.all([
        loadChatState(fastify),
        loadStaffDirectoryCached(fastify),
      ]);
      const conv = body.conversationId ? conversations.find((c) => c.id === body.conversationId) : undefined;

      const parsed = await parseMessageWithOptionalAi({
        text: String(body.text || ''),
        referenceDateIso: body.referenceDateIso || new Date().toISOString(),
        senderStaffId: body.senderStaffId ?? null,
        senderName: body.senderName ?? null,
        conversationMemberIds: conv?.memberIds,
        memberNicknames: conv?.memberNicknames,
        staffDirectory,
      });

      return reply.send(parsed);
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể phân tích nội dung tin nhắn');
    }
  });

  // POST /api/calendar/conflicts (Admin only)
  fastify.post('/calendar/conflicts', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!assertAdmin(user, reply)) return;
    const body = (request.body || {}) as CheckMosCalendarConflictsRequest;

    try {
      const result = await checkCalendarConflictsAndAvailability(fastify, body, user);
      return reply.send({ success: true, ...result });
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể kiểm tra trùng lịch');
    }
  });

  // GET /api/calendar/locations (Admin only — saved/frequent physical locations)
  fastify.get('/calendar/locations', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!assertAdmin(user, reply)) return;
    try {
      const locations = await listSavedLocationsForUser(fastify, Number(user.id));
      return reply.send({ success: true, locations });
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể tải danh sách địa điểm thường đến');
    }
  });

  // POST /api/calendar/locations (Admin only — save or update frequent physical location)
  fastify.post('/calendar/locations', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!assertAdmin(user, reply)) return;
    const body = (request.body || {}) as SaveMosCalendarLocationRequest;
    try {
      const res = await upsertSavedLocationForUser(fastify, Number(user.id), body);
      return reply.status(201).send({ success: true, ...res });
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể lưu địa điểm thường đến');
    }
  });

  // DELETE /api/calendar/locations/:id (Admin only)
  fastify.delete('/calendar/locations/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!assertAdmin(user, reply)) return;
    const { id } = request.params as { id: string };
    try {
      const locations = await deleteSavedLocationForUser(fastify, Number(user.id), id);
      return reply.send({ success: true, locations });
    } catch (err) {
      return sendCalendarError(reply, err, 'Không thể xóa địa điểm đã lưu');
    }
  });
}
