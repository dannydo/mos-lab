import type { FastifyInstance } from 'fastify';
import { isAdminOrSuperAdminRole } from '@mos-lab/shared';
import { requireAuth } from '../../../middlewares/auth.js';
import { fetchLocaCareReport } from '../services/loca-care-report.service.js';

export function registerLocaCareReportRoutes(fastify: FastifyInstance): void {
  fastify.get<{ Params: { customerId: string } }>(
    '/loca-care/customers/:customerId/report',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const actor = request.user as { role?: string };
      if (!isAdminOrSuperAdminRole(actor.role)) {
        return reply.status(403).send({ message: 'Bàn chăm sóc LoCa chỉ dành cho quản trị viên.' });
      }

      const rawId = request.params.customerId;
      const customerId = Number(rawId);
      if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(customerId)) {
        return reply.status(400).send({ message: 'Mã khách hàng không hợp lệ.' });
      }

      const report = await fetchLocaCareReport(fastify, customerId);
      if (!report) return reply.status(404).send({ message: 'Không tìm thấy khách hàng.' });
      return reply.header('Cache-Control', 'private, no-store').send(report);
    }
  );
}
