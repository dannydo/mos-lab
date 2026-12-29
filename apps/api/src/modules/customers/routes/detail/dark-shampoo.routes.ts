import type { FastifyInstance } from 'fastify';
import { SHAMPOO_MINUTES, type ShampooBooking, type ShampooUpdate } from '@mos-lab/shared';
import { requireAuth, requireRole } from '../../../../middlewares/auth.js';
import { emptyCare, initialSteps, sessionChanges, shampooMetrics } from '../../services/dark-shampoo.service.js';

const preHandler = [requireAuth, requireRole('admin')];
const id = { type: 'integer', minimum: 1, maximum: 4294967295 };
const params = { type: 'object', properties: { customerId: id, sessionId: id } };
const name = { type: 'string', maxLength: 120, pattern: '\\S' };
const text = { type: 'string', maxLength: 2000 };
const photo = { type: 'string', maxLength: 400000 };
const money = { type: 'integer', minimum: 0, maximum: 2147483647 };
const booking = {
  type: 'object',
  additionalProperties: false,
  required: ['requestId', 'minutes', 'scheduledAt', 'branch', 'technician'],
  properties: {
    requestId: { type: 'string', format: 'uuid' },
    minutes: { type: 'integer', enum: SHAMPOO_MINUTES },
    scheduledAt: { type: 'string', format: 'date-time' },
    branch: name,
    technician: name,
  },
};
const update = {
  type: 'object',
  additionalProperties: false,
  required: ['version', 'action'],
  properties: {
    version: id,
    action: { enum: ['CHECK_IN', 'CANCEL', 'SAVE', 'NEXT', 'COMPLETE'] },
    care: {
      type: 'object',
      additionalProperties: false,
      required: Object.keys(emptyCare),
      properties: {
        scalp: text,
        hair: text,
        beforePhoto: photo,
        afterPhoto: photo,
        materials: text,
        revenue: money,
        materialCost: money,
        technicianCost: money,
        rating: { type: 'integer', nullable: true, minimum: 1, maximum: 5 },
        feedback: text,
        followUp: text,
      },
    },
  },
};

type CustomerParams = { customerId: number };
type SessionParams = CustomerParams & { sessionId: number };
const path = '/customers/:customerId/dark-shampoo';
const notFound = { message: 'Không tìm thấy ca gội đầu.' };
const conflict = { message: 'Ca đã thay đổi. Vui lòng mở lại để cập nhật.' };

export async function registerDarkShampooRoutes(fastify: FastifyInstance) {
  const { crm, legacy } = fastify.prisma;
  const sessions = crm.crmDarkShampooSession;
  fastify.get('/customers/dark-shampoo/metrics', { preHandler }, async () => shampooMetrics(crm));

  fastify.get('/customers/dark-shampoo/sessions', { preHandler }, async () => {
    const rows = await sessions.findMany({
      select: {
        id: true,
        customerId: true,
        scheduledAt: true,
        branch: true,
        technician: true,
        minutes: true,
        status: true,
        rating: true,
        revenue: true,
        followUp: true,
      },
      orderBy: [{ scheduledAt: 'desc' }, { id: 'desc' }],
    });
    if (!rows.length) return [];

    const customerIds = [...new Set(rows.map((row) => row.customerId))];
    const [profiles, contacts] = await Promise.all([
      legacy.user_profile.findMany({
        where: { user_id: { in: customerIds }, is_deleted: false },
        select: { user_id: true, full_name: true },
        orderBy: { id: 'asc' },
      }),
      legacy.user_contact.groupBy({
        by: ['user_id'],
        where: { user_id: { in: customerIds }, is_disabled: false },
        _max: { phone_number: true },
      }),
    ]);
    const names = new Map(profiles.map((profile) => [profile.user_id, profile.full_name]));
    const phones = new Map(contacts.map((contact) => [contact.user_id, contact._max.phone_number]));
    return rows.map(({ followUp, ...row }) => ({
      ...row,
      customerName: names.get(row.customerId)?.trim() || 'Khách #' + row.customerId,
      customerPhone: phones.get(row.customerId) ?? '',
      hasFollowUp: Boolean(followUp.trim()),
    }));
  });

  fastify.get<{ Params: CustomerParams }>(path, { preHandler, schema: { params } }, async (request) =>
    sessions.findMany({
      where: { customerId: request.params.customerId },
      select: { id: true, minutes: true, scheduledAt: true, status: true },
      orderBy: [{ scheduledAt: 'desc' }, { id: 'desc' }],
    })
  );

  fastify.get<{ Params: SessionParams }>(
    path + '/:sessionId',
    { preHandler, schema: { params } },
    async (request, reply) => {
      const { sessionId: id, customerId } = request.params;
      const row = await sessions.findUnique({ where: { id, customerId } });
      return row ?? reply.code(404).send(notFound);
    }
  );

  fastify.post<{ Params: CustomerParams; Body: ShampooBooking }>(
    path,
    { preHandler, schema: { params, body: booking } },
    async (request, reply) => {
      const { customerId } = request.params;
      const { requestId, minutes, branch, technician, scheduledAt } = request.body;
      const date = new Date(scheduledAt);
      if (!(date.getUTCFullYear() >= 1000 && date.getUTCFullYear() <= 9999)) {
        return reply.code(400).send({ message: 'Lịch hẹn không hợp lệ.' });
      }
      const customer = await legacy.user.findUnique({ where: { id: customerId }, select: { id: true } });
      if (!customer) return reply.code(404).send({ message: 'Không tìm thấy khách hàng.' });
      try {
        return await sessions.create({
          data: {
            customerId,
            requestId,
            minutes,
            branch: branch.trim(),
            technician: technician.trim(),
            scheduledAt: date,
            steps: initialSteps(minutes),
            ...emptyCare,
          },
        });
      } catch (error) {
        if ((error as { code?: string }).code !== 'P2002') throw error;
        const prior = await sessions.findUnique({ where: { requestId, customerId } });
        if (
          !prior ||
          prior.minutes !== minutes ||
          prior.scheduledAt.getTime() !== date.getTime() ||
          prior.technician !== technician.trim() ||
          prior.branch !== branch.trim()
        ) {
          return reply.code(409).send(conflict);
        }
        return prior;
      }
    }
  );

  fastify.patch<{ Params: SessionParams; Body: ShampooUpdate }>(
    path + '/:sessionId',
    { preHandler, schema: { params, body: update } },
    async (request, reply) => {
      const { sessionId: id, customerId } = request.params;
      const { version } = request.body;
      const session = await sessions.findUnique({ where: { id, customerId } });
      if (!session) return reply.code(404).send(notFound);
      if (session.version !== version) return reply.code(409).send(conflict);
      const changes = sessionChanges(session, request.body, new Date());
      if (typeof changes === 'string') return reply.code(400).send({ message: changes });
      try {
        return await sessions.update({
          where: { id, customerId, version },
          data: { ...changes, version: { increment: 1 } },
        });
      } catch (error) {
        if ((error as { code?: string }).code !== 'P2025') throw error;
        return reply.code(409).send(conflict);
      }
    }
  );
}
