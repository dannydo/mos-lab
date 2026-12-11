import type { FastifyInstance } from 'fastify';
import type { SaveDailyReconciliationPayload } from '@mos-lab/shared';
import { requireAuth } from '../../middlewares/auth.js';
import {
  getDailyReconciliation,
  getReconciliationCalendar,
  saveDailyReconciliation,
} from './daily-reconciliation.service.js';

function getErrorMeta(err: unknown, fallbackMessage: string): { statusCode: number; message: string } {
  const e = err as { statusCode?: number; message?: string } | null;
  return {
    statusCode: e?.statusCode || 500,
    message: e?.message || fallbackMessage,
  };
}

export async function dailyReconciliationRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/daily-reconciliation/day',
    {
      preHandler: [requireAuth],
      schema: {
        tags: ['Daily Reconciliation'],
        summary: 'Get daily shop cash-in checksum summary & drill-down orders',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const query = request.query as { date?: string };
        const data = await getDailyReconciliation(fastify, query.date);
        return reply.send({ success: true, data });
      } catch (err: unknown) {
        fastify.log.error(err as Error, '[daily-reconciliation] GET /day error:');
        const { statusCode, message } = getErrorMeta(err, 'Không thể tải dữ liệu đối soát tiền vào.');
        return reply.status(statusCode).send({ success: false, message });
      }
    }
  );

  fastify.get(
    '/daily-reconciliation/calendar',
    {
      preHandler: [requireAuth],
      schema: {
        tags: ['Daily Reconciliation'],
        summary: 'Get multi-day status strip for daily cash-in reconciliations',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const query = request.query as { days?: string; endDate?: string };
        const days = query.days ? parseInt(query.days, 10) : 14;
        const data = await getReconciliationCalendar(fastify, {
          days: Number.isFinite(days) ? days : 14,
          endDate: query.endDate,
        });
        return reply.send({ success: true, data });
      } catch (err: unknown) {
        fastify.log.error(err as Error, '[daily-reconciliation] GET /calendar error:');
        const { statusCode, message } = getErrorMeta(err, 'Không thể tải lịch trạng thái đối soát.');
        return reply.status(statusCode).send({ success: false, message });
      }
    }
  );

  fastify.put(
    '/daily-reconciliation/day/:date',
    {
      preHandler: [requireAuth],
      schema: {
        tags: ['Daily Reconciliation'],
        summary: 'Save actual cash/mPOS/bank figures, statement pastes, checkmarks, and sign-off status',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const params = request.params as { date: string };
        if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
          return reply.status(400).send({
            success: false,
            message: 'Định dạng ngày phải là YYYY-MM-DD.',
          });
        }
        const user = request.user as { id: number; displayName?: string; username?: string };
        const body = (request.body || {}) as SaveDailyReconciliationPayload;
        const data = await saveDailyReconciliation(fastify, params.date, body, {
          id: user.id,
          displayName: user.displayName || user.username || 'Kế toán',
        });
        return reply.send({ success: true, data });
      } catch (err: unknown) {
        fastify.log.error(err as Error, '[daily-reconciliation] PUT /day/:date error:');
        const { statusCode, message } = getErrorMeta(err, 'Không thể lưu kết quả đối soát.');
        return reply.status(statusCode).send({ success: false, message });
      }
    }
  );
}
