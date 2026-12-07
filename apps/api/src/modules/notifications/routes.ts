import type { FastifyInstance } from 'fastify';
import {
  isCanonicalSuperAdminIdentity,
  type MarkNotificationReadRequest,
  type MosChatPushSubscriptionPayload,
  type SafeAny,
  type SubscribeMosChatPushRequest,
  type UnsubscribeMosChatPushRequest,
} from '@mos-lab/shared';
import { requireAuth, type JwtUserPayload } from '../../middlewares/auth.js';
import { cachedOrCompute } from '../../plugins/cache.js';
import {
  getOrCreateVapidKeys,
  getStaffPushSubscriptionCount,
  normalizePushSubscriptionPayload,
  registerStaffPushSubscription,
  sendWebPushToStaffIds,
  unregisterStaffPushSubscription,
} from '../chat/chat-web-push.service.js';
import { computeNotificationsFeed } from './service/notification-feed.service.js';
import {
  getNotificationsCacheKey,
  invalidateNotificationsCache,
  loadUserReadState,
  saveUserReadState,
} from './service/notification-state.js';

export { computeNotificationsFeed, invalidateNotificationsCache };

export default async function notificationRoutes(fastify: FastifyInstance) {
  fastify.get('/notifications/push/config', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const user = request.user as JwtUserPayload;
      const staffId = String(user?.id ?? '0');
      const [vapid, subscribedCount] = await Promise.all([
        getOrCreateVapidKeys(fastify),
        getStaffPushSubscriptionCount(fastify, staffId),
      ]);
      return reply.send({
        success: true,
        vapidPublicKey: vapid.publicKey,
        subscribedCount,
      });
    } catch (err: SafeAny) {
      fastify.log.error({ err }, 'GET /notifications/push/config error');
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Không thể tải cấu hình thông báo PWA.',
      });
    }
  });

  fastify.post<{ Body: SubscribeMosChatPushRequest | MosChatPushSubscriptionPayload }>(
    '/notifications/subscribe',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const user = request.user as JwtUserPayload;
        const staffId = String(user?.id ?? '0');
        const sub = normalizePushSubscriptionPayload(request.body);
        if (!sub) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Thiếu thông tin đăng ký Web Push (endpoint, keys.p256dh, keys.auth).',
          });
        }

        const subscribedCount = await registerStaffPushSubscription(fastify, staffId, sub);
        return reply.send({
          success: true,
          subscribedCount,
        });
      } catch (err: SafeAny) {
        fastify.log.error({ err }, 'POST /notifications/subscribe error');
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Không thể lưu đăng ký thông báo PWA.',
        });
      }
    }
  );

  fastify.post<{ Body: UnsubscribeMosChatPushRequest }>(
    '/notifications/unsubscribe',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const user = request.user as JwtUserPayload;
        const staffId = String(user?.id ?? '0');
        const endpoint = String(request.body?.endpoint || '').trim();
        if (!endpoint) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Thiếu endpoint cần hủy đăng ký.',
          });
        }
        const subscribedCount = await unregisterStaffPushSubscription(fastify, staffId, endpoint);
        return reply.send({
          success: true,
          subscribedCount,
        });
      } catch (err: SafeAny) {
        fastify.log.error({ err }, 'POST /notifications/unsubscribe error');
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Không thể hủy đăng ký thông báo PWA.',
        });
      }
    }
  );

  fastify.post<{ Body?: { title?: string; body?: string; url?: string } }>(
    '/notifications/push/test',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const user = request.user as JwtUserPayload;
        const staffId = String(user?.id ?? '0');
        const targetUrl =
          typeof request.body?.url === 'string' && request.body.url.startsWith('/')
            ? request.body.url
            : '/dashboard/cc';
        const result = await sendWebPushToStaffIds(fastify, [staffId], {
          title: request.body?.title || '🔔 Thông báo PWA mOS Lab',
          body: request.body?.body || 'Thông báo đẩy trên thiết bị này đã sẵn sàng hoạt động!',
          icon: '/apple-touch-icon.png',
          badge: '/icon-192.png',
          tag: `mos-pwa-test-${Date.now()}`,
          renotify: true,
          requireInteraction: false,
          vibrate: [200, 100, 200],
          data: {
            type: 'PWA_NOTIFICATION_TEST',
            url: targetUrl,
          },
        });
        return reply.send({
          success: true,
          sent: result.sent,
          failed: result.failed,
        });
      } catch (err: SafeAny) {
        fastify.log.error({ err }, 'POST /notifications/push/test error');
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Không thể gửi thông báo thử nghiệm.',
        });
      }
    }
  );
  fastify.get('/notifications', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const staffId = Number(user.id);
    const isDanny = isCanonicalSuperAdminIdentity(user);

    const data = await cachedOrCompute(
      fastify,
      getNotificationsCacheKey(staffId),
      30_000,
      () => computeNotificationsFeed(fastify, user, staffId, isDanny),
      { swrMs: 120_000 }
    );
    return reply.send(data);
  });

  fastify.post('/notifications/read', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const staffId = Number(user.id);
    const body = (request.body || {}) as MarkNotificationReadRequest;

    const readState = await loadUserReadState(fastify, staffId);
    const readIdsSet = new Set(readState.readIds);

    if (body.unread && body.notificationId) {
      readIdsSet.delete(body.notificationId);
      readState.readIds = Array.from(readIdsSet);

      if (body.notificationId.startsWith('inbox-notif-')) {
        const notifIdNum = parseInt(body.notificationId.replace('inbox-notif-', ''), 10);
        if (Number.isFinite(notifIdNum) && notifIdNum > 0) {
          try {
            await fastify.prisma.crm.crmBugReportNotification.updateMany({
              where: { id: notifIdNum, recipientStaffId: staffId },
              data: { readAt: null },
            });
          } catch (err) {
            fastify.log.warn({ err }, 'Mark single bug notification unread error');
          }
        }
      }
      await saveUserReadState(fastify, staffId, readState);
      invalidateNotificationsCache(staffId);
      return reply.send({ success: true, message: 'Đã đánh dấu thông báo là chưa đọc.' });
    }

    if (body.all) {
      readState.lastMarkedAllAt = new Date().toISOString();
      // Also mark all crmBugReportNotification for this staff as read
      try {
        await fastify.prisma.crm.crmBugReportNotification.updateMany({
          where: {
            recipientStaffId: staffId,
            readAt: null,
          },
          data: {
            readAt: new Date(),
          },
        });
      } catch (err) {
        fastify.log.warn({ err }, 'Mark all crmBugReportNotification read error');
      }
    } else if (body.notificationId) {
      readIdsSet.add(body.notificationId);
      readState.readIds = Array.from(readIdsSet);

      if (body.notificationId.startsWith('inbox-notif-')) {
        const notifIdNum = parseInt(body.notificationId.replace('inbox-notif-', ''), 10);
        if (Number.isFinite(notifIdNum) && notifIdNum > 0) {
          try {
            await fastify.prisma.crm.crmBugReportNotification.updateMany({
              where: { id: notifIdNum, recipientStaffId: staffId },
              data: { readAt: new Date() },
            });
          } catch (err) {
            fastify.log.warn({ err }, 'Mark single bug notification read error');
          }
        }
      }
    }

    await saveUserReadState(fastify, staffId, readState);
    invalidateNotificationsCache(staffId);

    return reply.send({ success: true, message: 'Đã cập nhật trạng thái thông báo.' });
  });
}
