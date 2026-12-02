import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type {
  ClaimFmMapsReviewRequest,
  LogDarkCloudReviewRequest,
  MarkSpamExemptRequest,
  MatchOrganicReviewRequest,
  RedeemRainbowRequest,
  SaveFmMapsRosterRequest,
  SaveFmMapsStoreConfigRequest,
  SubmitDarkCloudResolutionRequest,
  SyncFmMapsExternalReviewsRequest,
  ToggleFmMapsPeriodLockRequest,
  VerifyFmMapsReviewRequest,
} from '@mos-lab/shared';
import { requireAuth } from '../../middlewares/auth.js';
import {
  FmMapsError,
  claimFiveStarReview,
  getFmMapsOverview,
  getIosOrderMapsContext,
  logDarkCloudReview,
  markSpamExempt,
  matchOrganicReview,
  redeemRainbow,
  saveFmMapsRoster,
  saveStoreMapsConfig,
  searchClaimableOrders,
  submitDarkCloudResolution,
  togglePeriodLock,
  triggerSyncOrImport,
  verifyFmMapsReview,
} from './fm-maps.service.js';

function actorFromRequest(request: { user?: { id: number; displayName?: string; username?: string; role?: string } }) {
  return {
    id: Number(request.user?.id || 0),
    name: request.user?.displayName || request.user?.username || `Staff #${request.user?.id || 0}`,
    role: String(request.user?.role || ''),
  };
}

function handleError(fastify: FastifyInstance, reply: any, err: unknown, fallback: string) {
  if (err instanceof FmMapsError) {
    return reply.status(err.statusCode).send({ success: false, message: err.message });
  }
  const statusCode = Number((err as { statusCode?: number })?.statusCode || 0);
  if (statusCode >= 400 && statusCode < 500) {
    return reply.status(statusCode).send({ success: false, message: (err as Error).message });
  }
  fastify.log.error({ err }, fallback);
  return reply.status(500).send({ success: false, message: fallback });
}

export const fmMapsRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.get<{ Querystring: { branch?: string; monthKey?: string } }>(
    '/fm-maps/overview',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await getFmMapsOverview(fastify, actorFromRequest(request as any), request.query || {});
        return reply.send({ success: true, data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi tải dữ liệu Module Google Maps FM');
      }
    }
  );

  fastify.get<{ Params: { orderId: string } }>(
    '/fm-maps/ios-context/:orderId',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await getIosOrderMapsContext(
          fastify,
          actorFromRequest(request as any),
          Number(request.params.orderId)
        );
        return reply.send({ success: true, data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi tải ngữ cảnh Google Maps của đơn hàng');
      }
    }
  );

  fastify.get<{ Querystring: { branch?: string; query?: string } }>(
    '/fm-maps/orders/search',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await searchClaimableOrders(fastify, actorFromRequest(request as any), request.query || {});
        return reply.send({ success: true, data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi tìm kiếm đơn hàng Google Maps');
      }
    }
  );

  fastify.put<{ Body: SaveFmMapsStoreConfigRequest }>(
    '/fm-maps/store-config',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await saveStoreMapsConfig(fastify, actorFromRequest(request as any), request.body);
        return reply.send({ success: true, message: 'Đã lưu cấu hình Google Maps chi nhánh.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi lưu cấu hình Google Maps chi nhánh');
      }
    }
  );

  fastify.put<{ Body: SaveFmMapsRosterRequest }>(
    '/fm-maps/roster',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await saveFmMapsRoster(fastify, actorFromRequest(request as any), request.body);
        return reply.send({ success: true, message: 'Đã cập nhật nhóm CV cho các FM.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi cập nhật FM Roster');
      }
    }
  );

  fastify.post<{ Body: ClaimFmMapsReviewRequest }>(
    '/fm-maps/reviews/claim',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await claimFiveStarReview(fastify, actorFromRequest(request as any), request.body);
        return reply.send({ success: true, message: 'Đã ghi nhận Review 5★ gắn đơn hàng.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi ghi nhận Review 5★');
      }
    }
  );

  fastify.post<{ Body: LogDarkCloudReviewRequest }>(
    '/fm-maps/reviews/dark-cloud',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await logDarkCloudReview(fastify, actorFromRequest(request as any), request.body);
        return reply.send({ success: true, message: 'Đã ghi nhận Mây Đen (1–3★) và bật đồng hồ SLA.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi ghi nhận Mây Đen');
      }
    }
  );

  fastify.post<{ Params: { id: string }; Body: MatchOrganicReviewRequest }>(
    '/fm-maps/reviews/:id/match-order',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await matchOrganicReview(
          fastify,
          actorFromRequest(request as any),
          Number(request.params.id),
          request.body
        );
        return reply.send({ success: true, message: 'Đã ghép đơn hàng thành công cho review organic.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi ghép đơn hàng');
      }
    }
  );

  fastify.post<{ Params: { id: string }; Body: SubmitDarkCloudResolutionRequest }>(
    '/fm-maps/reviews/:id/resolve',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await submitDarkCloudResolution(
          fastify,
          actorFromRequest(request as any),
          Number(request.params.id),
          request.body
        );
        return reply.send({ success: true, message: 'Đã nộp minh chứng xử lý & tạm dừng đồng hồ SLA.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi nộp minh chứng xử lý Mây Đen');
      }
    }
  );

  fastify.post<{ Params: { id: string }; Body: VerifyFmMapsReviewRequest }>(
    '/fm-maps/reviews/:id/verify',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await verifyFmMapsReview(
          fastify,
          actorFromRequest(request as any),
          Number(request.params.id),
          request.body
        );
        return reply.send({ success: true, message: 'Đã cập nhật trạng thái đối soát.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi duyệt đối soát review');
      }
    }
  );

  fastify.post<{ Params: { id: string }; Body: RedeemRainbowRequest }>(
    '/fm-maps/reviews/:id/rainbow',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await redeemRainbow(
          fastify,
          actorFromRequest(request as any),
          Number(request.params.id),
          request.body || {}
        );
        return reply.send({ success: true, message: 'Đã xác nhận Cầu Vồng (khách sửa lên 5★).', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi xác nhận Cầu Vồng');
      }
    }
  );

  fastify.post<{ Params: { id: string }; Body: MarkSpamExemptRequest }>(
    '/fm-maps/reviews/:id/spam-exempt',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await markSpamExempt(
          fastify,
          actorFromRequest(request as any),
          Number(request.params.id),
          request.body
        );
        return reply.send({ success: true, message: 'Đã miễn trừ Spam / Đối thủ.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi miễn trừ Spam');
      }
    }
  );

  fastify.post<{ Body: SyncFmMapsExternalReviewsRequest }>(
    '/fm-maps/sync',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await triggerSyncOrImport(fastify, actorFromRequest(request as any), request.body);
        return reply.send({ success: true, data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi đồng bộ Google Business Profile');
      }
    }
  );

  fastify.post<{ Body: ToggleFmMapsPeriodLockRequest }>(
    '/fm-maps/period-lock',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await togglePeriodLock(fastify, actorFromRequest(request as any), request.body);
        return reply.send({
          success: true,
          message:
            data.status === 'LOCKED' ? `Đã khóa sổ tháng ${data.monthKey}.` : `Đã mở khóa tháng ${data.monthKey}.`,
          data,
        });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi khóa / mở sổ kỳ Google Maps');
      }
    }
  );
};
