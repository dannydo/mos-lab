/* eslint-disable @typescript-eslint/no-explicit-any -- Fastify query forwarding uses typed service parsing. */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Cskh24hQueryParams, Cskh24hVisitsQueryParams } from '@mos-lab/shared';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { cskh24hService } from './cskh-24h.service.js';

export async function cskh24hRoutes(fastify: FastifyInstance) {
  const adminOnly = [requireAuth, requireRole(['admin'])];

  fastify.get('/cskh-24h/report', { preHandler: adminOnly }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const data = await cskh24hService.getReport(fastify, (request.query || {}) as Cskh24hQueryParams);
      return reply.send({ success: true, data });
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({ success: false, message: error.message || 'Lỗi tải báo cáo CSKH 24h' });
    }
  });

  fastify.get('/cskh-24h/visits', { preHandler: adminOnly }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const result = await cskh24hService.listVisits(fastify, (request.query || {}) as Cskh24hVisitsQueryParams);
      return reply.send({ success: true, ...result });
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({ success: false, message: error.message || 'Lỗi tải danh sách lượt CSKH 24h' });
    }
  });

  fastify.get('/cskh-24h/export', { preHandler: adminOnly }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const csv = await cskh24hService.exportVisitsCsv(fastify, (request.query || {}) as Cskh24hVisitsQueryParams);
      const filename = `bao-cao-cskh-24h-${new Date().toISOString().slice(0, 10)}.csv`;
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .send(csv);
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({ success: false, message: error.message || 'Lỗi xuất CSV báo cáo CSKH 24h' });
    }
  });
}
