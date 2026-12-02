import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type {
  ClaimFmMapsReviewRequest,
  LogDarkCloudReviewRequest,
  MarkSpamExemptRequest,
  MatchOrganicReviewRequest,
  RedeemRainbowRequest,
  SaveFmMapsGbpOAuthConfigRequest,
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
  buildGbpOAuthStartUrl,
  claimFiveStarReview,
  disconnectGbpOAuth,
  getFmMapsOverview,
  getIosOrderMapsContext,
  handleGbpOAuthCallback,
  listGbpAccountsAndLocations,
  logDarkCloudReview,
  markSpamExempt,
  matchOrganicReview,
  redeemRainbow,
  saveFmMapsRoster,
  saveGbpOAuthConfig,
  saveStoreMapsConfig,
  searchClaimableOrders,
  submitDarkCloudResolution,
  togglePeriodLock,
  triggerSyncOrImport,
  verifyFmMapsReview,
} from './fm-maps.service.js';

function resolveApiOrigin(request: {
  protocol?: string;
  headers: Record<string, string | string[] | undefined>;
}): string {
  const fwdProto = String(request.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  const fwdHost = String(request.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  const host = fwdHost || String(request.headers.host || '').trim() || 'api.lab.masteros.app';
  const proto =
    fwdProto || request.protocol || (host.includes('localhost') || host.includes('127.0.0.1') ? 'http' : 'https');
  return `${proto}://${host}`;
}

function escapeHtmlText(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderGbpCallbackHtml(params: {
  ok: boolean;
  returnOrigin: string;
  email?: string | null;
  errorMessage?: string;
}): string {
  const fallbackUrl = `${params.returnOrigin}/dashboard/career-path?tab=fm&gbp=${params.ok ? 'connected' : 'error'}`;
  const payloadJson = JSON.stringify({
    type: 'MOS_GBP_OAUTH_RESULT',
    ok: params.ok,
    email: params.email || null,
    error: params.errorMessage || null,
  }).replace(/</g, '\\u003c');
  const originJson = JSON.stringify(params.returnOrigin).replace(/</g, '\\u003c');
  const fallbackJson = JSON.stringify(fallbackUrl).replace(/</g, '\\u003c');
  const heading = params.ok
    ? 'Đã kết nối Google Business Profile thành công'
    : 'Kết nối Google Business Profile thất bại';
  const detail = params.ok
    ? `Tài khoản: ${escapeHtmlText(params.email || 'Google Owner')}. Cửa sổ này sẽ tự đóng sau giây lát.`
    : escapeHtmlText(params.errorMessage || 'Không thể hoàn tất xác thực OAuth.');

  return `<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><title>${escapeHtmlText(heading)}</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;padding:28px;background:#0f172a;color:#f8fafc;">
  <div style="max-width:480px;margin:24px auto;padding:20px;border-radius:14px;background:#1e293b;border:1px solid #334155;">
    <h2 style="margin:0 0 8px;font-size:17px;">${escapeHtmlText(heading)}</h2>
    <p style="margin:0 0 14px;font-size:13px;color:#cbd5e1;line-height:1.5;">${detail}</p>
    <a href="${escapeHtmlText(fallbackUrl)}" style="color:#fbbf24;font-size:13px;">Quay lại mOS Career Path</a>
  </div>
  <script>
    (function () {
      var payload = ${payloadJson};
      var targetOrigin = ${originJson};
      var fallbackUrl = ${fallbackJson};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, targetOrigin);
          setTimeout(function () { window.close(); }, 600);
          return;
        }
      } catch (e) {}
      setTimeout(function () { window.location.replace(fallbackUrl); }, 900);
    })();
  </script>
</body>
</html>`;
}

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
        const data = await getFmMapsOverview(
          fastify,
          actorFromRequest(request as any),
          request.query || {},
          resolveApiOrigin(request as any)
        );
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

  fastify.put<{ Body: SaveFmMapsGbpOAuthConfigRequest }>(
    '/fm-maps/gbp/oauth/config',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await saveGbpOAuthConfig(
          fastify,
          actorFromRequest(request as any),
          request.body,
          resolveApiOrigin(request as any)
        );
        return reply.send({ success: true, message: 'Đã lưu Google OAuth Client cho Google Business Profile.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi lưu cấu hình Google OAuth Client');
      }
    }
  );

  fastify.post<{ Body: { returnOrigin?: string } }>(
    '/fm-maps/gbp/oauth/start',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const data = await buildGbpOAuthStartUrl(fastify, actorFromRequest(request as any), {
          returnOrigin: request.body?.returnOrigin,
          apiOrigin: resolveApiOrigin(request as any),
        });
        return reply.send({ success: true, data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi khởi tạo liên kết Google OAuth');
      }
    }
  );

  fastify.get<{ Querystring: { code?: string; state?: string; error?: string } }>(
    '/fm-maps/gbp/oauth/callback',
    async (request, reply) => {
      try {
        const result = await handleGbpOAuthCallback(fastify, request.query || {});
        return reply.type('text/html; charset=utf-8').send(renderGbpCallbackHtml(result));
      } catch (err) {
        fastify.log.error({ err }, 'Lỗi callback Google Business Profile OAuth');
        return reply
          .status(500)
          .type('text/html; charset=utf-8')
          .send(
            renderGbpCallbackHtml({
              ok: false,
              returnOrigin: 'https://lab.masteros.app',
              errorMessage: 'Lỗi máy chủ khi xử lý phản hồi Google OAuth.',
            })
          );
      }
    }
  );

  fastify.get('/fm-maps/gbp/locations', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const data = await listGbpAccountsAndLocations(fastify, actorFromRequest(request as any));
      return reply.send({ success: true, data });
    } catch (err) {
      return handleError(fastify, reply, err, 'Lỗi tải danh sách chi nhánh từ Google Business Profile');
    }
  });

  fastify.delete<{ Querystring: { clearCredentials?: string } }>(
    '/fm-maps/gbp/oauth',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const clearCredentials = request.query?.clearCredentials === 'true';
        const data = await disconnectGbpOAuth(
          fastify,
          actorFromRequest(request as any),
          { clearCredentials },
          resolveApiOrigin(request as any)
        );
        return reply.send({ success: true, message: 'Đã ngắt kết nối Google Business Profile OAuth.', data });
      } catch (err) {
        return handleError(fastify, reply, err, 'Lỗi ngắt kết nối Google Business Profile');
      }
    }
  );
};
