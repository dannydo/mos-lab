import { FastifyInstance } from 'fastify';
import { requireAuth } from '../../../../middlewares/auth.js';
import { cachedOrCompute } from '../../../../plugins/cache.js';
import { createEmptyCvPaystubResponse, parseDateRange } from './cv-paystub.helpers.js';
import { fetchActiveCvStaffProfiles, fetchCvPaystubSources } from './cv-paystub.queries.js';
import { indexPaystubSources } from './cv-paystub.indexer.js';
import { buildCvPaystubResponse } from './cv-paystub.calculator.js';

export function registerCvPaystubMainRoutes(fastify: FastifyInstance) {
  // GET /api/kpi/cv-paystub
  fastify.get('/kpi/cv-paystub', { preHandler: [requireAuth] }, async (request, reply) => {
    const { dateFrom, dateTo, storeId, refresh } = request.query as {
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
      refresh?: string;
    };

    const { startPart, endPart } = parseDateRange(dateFrom, dateTo);
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
    const cacheTtlMs = endPart < todayStr ? 300_000 : 30_000;
    const swrMs = 120_000;
    const cacheKey = `kpi:cv-paystub:${startPart}:${endPart}:${storeId || 'ALL'}`;
    const bypassCache = refresh === 'true' || refresh === '1';

    const computePayload = async () => {
      const { activeCvIds, filteredStaffProfiles } = await fetchActiveCvStaffProfiles(fastify, storeId);

      if (activeCvIds.length === 0) {
        return createEmptyCvPaystubResponse(true);
      }

      if (filteredStaffProfiles.length === 0) {
        return createEmptyCvPaystubResponse(false);
      }

      const validStaffIds = filteredStaffProfiles.map((s) => Number(s.userId));
      const sources = await fetchCvPaystubSources(fastify, validStaffIds, startPart, endPart);
      const indexed = await indexPaystubSources(fastify, validStaffIds, startPart, endPart, sources);
      return buildCvPaystubResponse(filteredStaffProfiles, endPart, indexed);
    };

    try {
      if (bypassCache) {
        const response = await computePayload();
        fastify.cache?.set(cacheKey, response, cacheTtlMs, swrMs);
        return reply.send(response);
      }

      const response = await cachedOrCompute(fastify, cacheKey, cacheTtlMs, computePayload, { swrMs });
      return reply.send(response);
    } catch (err) {
      fastify.log.error(err as Error, 'Error fetching CV Paystub data');
      return reply
        .status(500)
        .send({ error: 'Internal Server Error', message: 'Không thể lấy dữ liệu CV Live Paystub.' });
    }
  });
}
