import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isAdminOrSuperAdminRole, locaCardKinds, locaCareUses, type LocaCareDecision } from '@mos-lab/shared';
import { requireAuth } from '../../../middlewares/auth.js';
import { fetchLocaCareReport, fetchLocaCareReports } from '../services/loca-care-report.service.js';

const count = { type: 'integer', minimum: 0, maximum: 999 };
const decisionsSchema = {
  type: 'array',
  maxItems: 400,
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['walletId', 'bookingId'],
    properties: {
      walletId: { type: 'integer', minimum: 1 },
      bookingId: { type: 'integer', minimum: 1 },
      use: { enum: Object.keys(locaCareUses) },
      from: { enum: ['OLD', 'NEW'] },
      months: { type: 'integer', minimum: 1, maximum: 240 },
      giftNormal: count,
      giftRefill: count,
      reserveDays: { type: 'integer', minimum: 0, maximum: 3650 },
      card: { enum: locaCardKinds },
      issued: count,
      closing: {
        type: 'object',
        additionalProperties: false,
        required: ['normal', 'refill', 'expiresOn'],
        properties: {
          normal: count,
          refill: count,
          expiresOn: { type: 'string', format: 'date' },
        },
      },
    },
  },
};

type ReportRequest = { Params: { customerId: string }; Body: LocaCareDecision[] };

export function registerLocaCareReportRoutes(fastify: FastifyInstance): void {
  fastify.post<{ Body: number[] }>(
    '/loca-care/statuses',
    {
      preHandler: [requireAuth],
      schema: {
        body: {
          type: 'array',
          minItems: 1,
          maxItems: 32,
          uniqueItems: true,
          items: { type: 'integer', minimum: 1, maximum: 4294967295 },
        },
      },
    },
    async (request, reply) => {
      if (!isAdminOrSuperAdminRole(request.user?.role))
        return reply.code(403).send({ message: 'Chỉ dành cho quản trị viên.' });
      const reports = await fetchLocaCareReports(fastify, request.body);
      return reply.header('Cache-Control', 'private, no-store').send(reports.map((report) => report.status));
    }
  );

  async function sendReport(request: FastifyRequest<ReportRequest>, reply: FastifyReply) {
    const actor = request.user as { role?: string };
    if (!isAdminOrSuperAdminRole(actor.role)) {
      return reply.status(403).send({ message: 'Bàn chăm sóc LoCa chỉ dành cho quản trị viên.' });
    }

    const rawId = request.params.customerId;
    const customerId = Number(rawId);
    if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(customerId)) {
      return reply.status(400).send({ message: 'Mã khách hàng không hợp lệ.' });
    }

    const report = await fetchLocaCareReport(fastify, customerId, request.method === 'POST' ? request.body : []);
    if (!report) return reply.status(404).send({ message: 'Không tìm thấy khách hàng.' });
    return reply.header('Cache-Control', 'private, no-store').send(report);
  }

  fastify.get<ReportRequest>('/loca-care/customers/:customerId/report', { preHandler: [requireAuth] }, sendReport);
  // POST previews a reconciliation against fresh source data without writing to Wings.
  fastify.post<ReportRequest>(
    '/loca-care/customers/:customerId/report',
    { preHandler: [requireAuth], schema: { body: decisionsSchema } },
    sendReport
  );
}
