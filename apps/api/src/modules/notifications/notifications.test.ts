import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import Fastify, { type FastifyInstance } from 'fastify';
import type {
  MosChatConversation,
  MosChatStaffMember,
  MosChatTaskItem,
  MosChatUserSidebarPrefs,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';
import { memoryCache } from '../../plugins/cache.js';
import { clearWebPushCacheForTests } from '../chat/chat-web-push.service.js';
import { isStaffMentionedInChatText } from '../chat/routes.js';
import notificationRoutes, { computeNotificationsFeed, invalidateNotificationsCache } from './routes.js';
import { collectInboxNotifications } from './service/notification-inbox.collector.js';
import { getNotificationsCacheKey } from './service/notification-state.js';

describe('mOS Notification Center Privacy & Personal Message Detection (MOS-BUG-141)', () => {
  const staffKhai: MosChatStaffMember = {
    id: 6,
    username: 'khai.nguyen@wingslashes.com',
    displayName: 'Nguyễn Quang Khải',
    role: 'admin',
    isOnline: true,
  };

  it('matches 1-char Space nicknames (@K), short given names (@Khải, @Quang Khải), unaccented names, and email handles without false positives', () => {
    const nicknames = { '6': 'K', '1': 'Danny' };

    assert.equal(
      isStaffMentionedInChatText('@K em dùng iPhone xem thế nào nhé.', staffKhai, { nicknames }).isPersonalMention,
      true,
      'Should match 1-char Space nickname @K'
    );
    assert.equal(
      isStaffMentionedInChatText('Nhờ @Khải kiểm tra giúp anh nhé', staffKhai, { nicknames }).isPersonalMention,
      true,
      'Should match given name @Khải'
    );
    assert.equal(
      isStaffMentionedInChatText('Tag @Quang Khai xem luồng này', staffKhai, { nicknames }).isPersonalMention,
      true,
      'Should match unaccented 2-word name @Quang Khai'
    );
    assert.equal(
      isStaffMentionedInChatText('Ping @khai.nguyen hỗ trợ', staffKhai, { nicknames }).isPersonalMention,
      true,
      'Should match email local handle @khai.nguyen'
    );
    assert.equal(
      isStaffMentionedInChatText('@Kiên và @Nguyễn Văn An kiểm tra nhé', staffKhai, { nicknames }).isPersonalMention,
      false,
      'Must NOT false-match @Kiên or common surname @Nguyễn'
    );
    assert.equal(
      isStaffMentionedInChatText('@Danny Do duyệt giúp em', staffKhai, { nicknames }).isPersonalMention,
      false,
      'Must NOT match when another member is mentioned'
    );
  });

  it('strictly isolates notifications to the recipient and includes unread DMs, @K mentions, and thread replies for the user', async () => {
    invalidateNotificationsCache();

    const userKhai: JwtUserPayload = {
      id: 6,
      username: 'khai.nguyen@wingslashes.com',
      displayName: 'Nguyễn Quang Khải',
      role: 'admin',
    };

    const conversations: MosChatConversation[] = [
      // 1. Other people's 1-1 DM (Tâm #4 & Trúc Nhi #13) -> MUST NEVER leak to Khải (#6)
      {
        id: 'dm-pair-4-13',
        type: 'dm',
        name: 'Tâm Nguyễn',
        color: '#3b82f6',
        avatar: 'TN',
        memberIds: [4, 13],
        memberCount: 2,
        unreadCount: 3,
        updatedAt: '2026-10-24T08:00:00.000Z',
        messages: [
          {
            id: 'msg-foreign-dm-1',
            conversationId: 'dm-pair-4-13',
            senderId: 4,
            senderName: 'Tâm Nguyễn',
            senderRole: 'Admin',
            senderAvatar: 'T',
            roleColor: '#3b82f6',
            text: 'Tin nhắn riêng giữa Tâm và Trúc Nhi',
            timeLabel: '15:00',
            createdAt: '2026-10-24T08:00:00.000Z',
            reactions: {},
            thread: [],
          },
        ],
      },
      // 2. Restricted Space where Khải (#6) is NOT a member -> MUST NEVER leak @All to Khải
      {
        id: 'space-ae4ed25e',
        type: 'space',
        name: '4-cô-gái-hăng-hái',
        color: '#ec4899',
        avatar: '4C',
        memberIds: [22, 18, 4, 70, 71],
        memberCount: 5,
        unreadCount: 1,
        updatedAt: '2026-10-24T08:05:00.000Z',
        messages: [
          {
            id: 'msg-restricted-space-1',
            conversationId: 'space-ae4ed25e',
            senderId: 4,
            senderName: 'Tâm Nguyễn',
            senderRole: 'Admin',
            senderAvatar: 'T',
            roleColor: '#3b82f6',
            text: '@All cập nhật tiến độ nhóm',
            timeLabel: '15:05',
            createdAt: '2026-10-24T08:05:00.000Z',
            reactions: {},
            thread: [],
          },
        ],
      },
      // 3. Khải's 1-1 DM with Danny (#1 & #6) where root messages were read, but Danny replied in a thread!
      {
        id: 'dm-pair-1-6',
        type: 'dm',
        name: 'Nguyễn Quang Khải',
        color: '#10b981',
        avatar: 'K',
        memberIds: [1, 6],
        memberCount: 2,
        unreadCount: 0,
        updatedAt: '2026-10-24T08:10:00.000Z',
        messages: [
          {
            id: 'msg-dm-1-6-root',
            conversationId: 'dm-pair-1-6',
            senderId: 6,
            senderName: 'Nguyễn Quang Khải',
            senderRole: 'Admin',
            senderAvatar: 'K',
            roleColor: '#10b981',
            text: 'Anh Danny ơi em gửi báo cáo ạ',
            timeLabel: '15:08',
            createdAt: '2026-10-24T08:08:00.000Z',
            reactions: {},
            thread: [
              {
                id: 'reply-dm-1-6-thread',
                senderId: 1,
                senderName: 'Danny Do',
                senderRole: 'Super Admin',
                senderAvatar: 'D',
                roleColor: '#3b82f6',
                text: 'Anh đã xem rồi nhé Khải ơi!',
                timeLabel: '15:10',
                createdAt: '2026-10-24T08:10:00.000Z',
              },
            ],
          },
        ],
      },
      // 4. Core Team Space where Khải (#6) IS a member with nickname 'K' and gets tagged '@K'
      {
        id: 'space-core-team',
        type: 'space',
        name: 'core-team',
        color: '#3b82f6',
        avatar: 'CT',
        memberIds: [1, 4, 6],
        memberNicknames: { '6': 'K' },
        memberCount: 3,
        unreadCount: 1,
        updatedAt: '2026-10-24T08:15:00.000Z',
        messages: [
          {
            id: 'msg-core-mention-k',
            conversationId: 'space-core-team',
            senderId: 1,
            senderName: 'Danny Do',
            senderRole: 'Super Admin',
            senderAvatar: 'D',
            roleColor: '#3b82f6',
            text: '@K em dùng iPhone xem thế nào nhé.',
            timeLabel: '15:15',
            createdAt: '2026-10-24T08:15:00.000Z',
            reactions: {},
            thread: [],
          },
        ],
      },
    ];

    const userPrefsByUserKey: Record<string, MosChatUserSidebarPrefs> = {
      staff_6: {
        pinnedIds: [],
        mutedIds: [],
        hiddenIds: [],
        manualUnreadIds: [],
        readMessageCountByConv: {
          'dm-pair-1-6': 1, // root message already read, but thread reply is unread!
          'space-core-team': 0,
        },
        readThreadReplyCountByMsg: {},
        collapsedSections: {},
        unreadOnlySections: {},
        sectionOrder: ['dm', 'spaces'],
        customSections: [],
        conversationOrder: {},
      },
    };

    const tasks: MosChatTaskItem[] = [
      {
        id: 'task-unassigned-other-dm',
        conversationId: 'dm-pair-4-13',
        conversationName: 'Tâm Nguyễn',
        title: 'Task không gán người phụ trách trong DM người khác',
        assigneeName: '',
        creatorName: 'Tâm Nguyễn',
        priority: 'HIGH',
        remindAt: '2026-10-24T09:00:00.000Z',
        done: false,
        createdAt: '2026-10-24T08:00:00.000Z',
      },
    ];

    const mockFastify = {
      log: { warn: () => {}, error: () => {} },
      prisma: {
        crm: {
          crmStaff: {
            findUnique: async () => ({
              id: 6,
              username: 'khai.nguyen@wingslashes.com',
              displayName: 'Nguyễn Quang Khải',
              email: 'khai.nguyen@wingslashes.com',
              role: 'admin',
              avatarUrl: null,
            }),
            findMany: async () => [
              {
                id: 1,
                username: 'danny',
                displayName: 'Danny Do',
                role: 'super_admin',
                avatarUrl: null,
                lastActiveAt: new Date(),
                legacyStaffId: 1,
              },
              {
                id: 4,
                username: 'tam.nguyen@wingslashes.com',
                displayName: 'Tâm Nguyễn',
                role: 'admin',
                avatarUrl: null,
                lastActiveAt: new Date(),
                legacyStaffId: 4,
              },
              {
                id: 6,
                username: 'khai.nguyen@wingslashes.com',
                displayName: 'Nguyễn Quang Khải',
                role: 'admin',
                avatarUrl: null,
                lastActiveAt: new Date(),
                legacyStaffId: 6,
              },
              {
                id: 13,
                username: 'nhi.truc@wingslashes.com',
                displayName: 'Trúc Nhi',
                role: 'telesales',
                avatarUrl: null,
                lastActiveAt: new Date(),
                legacyStaffId: 13,
              },
            ],
          },
          crmTeamMember: {
            findMany: async () => [],
          },
          crmBugReport: {
            findMany: async () => [],
          },
          crmBugReportNotification: {
            findMany: async () => [],
          },
          crmConfig: {
            findUnique: async ({ where }: { where: { key: string } }) => {
              if (where.key === 'mos_chat:conversations_v1') {
                return { key: where.key, value: JSON.stringify(conversations), updatedAt: new Date() };
              }
              if (where.key === 'mos_chat:user_prefs_v1') {
                return { key: where.key, value: JSON.stringify(userPrefsByUserKey), updatedAt: new Date() };
              }
              if (where.key === 'mos_chat:tasks_v1') {
                return { key: where.key, value: JSON.stringify(tasks), updatedAt: new Date() };
              }
              return null;
            },
            upsert: async () => ({}),
          },
        },
        legacy: {},
      },
    } as unknown as FastifyInstance;

    const feed = await computeNotificationsFeed(mockFastify, userKhai, 6, false);

    // Must NOT contain any notification from dm-pair-4-13 or space-ae4ed25e or unassigned task
    assert.equal(
      feed.items.some((i) => i.id.includes('dm-pair-4-13')),
      false,
      'Must never leak other users 1-1 DMs into Khải notifications'
    );
    assert.equal(
      feed.items.some((i) => i.id.includes('space-ae4ed25e')),
      false,
      'Must never leak restricted spaces where Khải is not a member'
    );
    assert.equal(
      feed.items.some((i) => i.id.includes('task-unassigned-other-dm')),
      false,
      'Must never leak unassigned tasks from other conversations'
    );

    // MUST contain the @K mention in space-core-team
    const mentionNotif = feed.items.find((i) => i.id === 'chat-mention-space-core-team-msg-core-mention-k');
    assert.ok(mentionNotif, 'Should generate notification when Khải is tagged via @K nickname in Core Team');
    assert.equal(mentionNotif?.action.payload.conversationId, 'space-core-team');
    assert.equal(mentionNotif?.action.payload.messageId, 'msg-core-mention-k');

    // MUST contain the unread thread reply in dm-pair-1-6
    const threadNotif = feed.items.find((i) => i.id === 'chat-thread-dm-pair-1-6-msg-dm-1-6-root-reply-dm-1-6-thread');
    assert.ok(threadNotif, 'Should generate notification when Danny replies to Khải in a thread');
    assert.equal(threadNotif?.action.payload.conversationId, 'dm-pair-1-6');
    assert.equal(threadNotif?.action.payload.messageId, 'reply-dm-1-6-thread');
  });

  it('distinguishes read vs unread notifications and retains completed/read items with readAt timestamp (MOS-FEAT-194)', async () => {
    invalidateNotificationsCache();

    const userDanny: JwtUserPayload = {
      id: 1,
      username: 'danny',
      displayName: 'Danny Do',
      role: 'super_admin',
    };

    const mockFastify = {
      log: { warn: () => {}, error: () => {} },
      prisma: {
        crm: {
          crmStaff: {
            findUnique: async () => ({
              id: 1,
              username: 'danny',
              displayName: 'Danny Do',
              email: 'danny@wingslashes.com',
              role: 'super_admin',
              avatarUrl: null,
            }),
            findMany: async () => [],
          },
          crmTeamMember: {
            findMany: async () => [],
          },
          crmBugReport: {
            findMany: async ({ where }: { where: Record<string, unknown> }) => {
              const statusIn = (where?.status as { in?: string[] } | undefined)?.in;
              if (statusIn?.includes('AWAITING_DANNY_COMMIT_REVIEW')) {
                return [
                  {
                    id: 194,
                    title: 'Bổ sung tính năng hiện thông báo đã đọc và thông báo mới',
                    status: 'AWAITING_DANNY_COMMIT_REVIEW',
                    reporter: { displayName: 'Danny Do' },
                    updatedAt: new Date('2026-11-04T05:00:00Z'),
                  },
                ];
              }
              if (statusIn?.includes('FIXED')) {
                return [
                  {
                    id: 192,
                    title: 'mOS FUND MASTER hoàn thiện nền tảng',
                    status: 'FIXED',
                    reporter: { displayName: 'Danny Do' },
                    updatedAt: new Date('2026-11-03T10:00:00Z'),
                  },
                ];
              }
              return [];
            },
          },
          crmBugReportNotification: {
            findMany: async () => [
              {
                id: 88,
                title: 'Bản sửa lỗi đã duyệt',
                message: 'Ticket #192 đã được triển khai',
                reportId: 192,
                actionUrl: '/dashboard/bug-reports?reportId=192',
                readAt: new Date('2026-11-03T12:00:00Z'),
                createdAt: new Date('2026-11-03T10:00:00Z'),
                report: { id: 192, title: 'mOS FUND MASTER hoàn thiện nền tảng', status: 'FIXED' },
              },
            ],
          },
          crmConfig: {
            findUnique: async () => null,
            upsert: async () => ({}),
          },
        },
        legacy: {},
      },
    } as unknown as FastifyInstance;

    const feed = await computeNotificationsFeed(mockFastify, userDanny, 1, true);

    const unreadItem = feed.items.find((i) => i.id === 'inbox-194-awaiting_danny_commit_review');
    assert.ok(unreadItem, 'Should find unread ticket 194');
    assert.equal(unreadItem?.readAt, null, 'Unread item must have readAt as null');

    const readCompletedItem = feed.items.find((i) => i.id === 'inbox-completed-192');
    assert.ok(readCompletedItem, 'Should retain completed ticket 192 in feed');
    assert.ok(readCompletedItem?.readAt, 'Completed item must have readAt set');

    const readNotif = feed.items.find((i) => i.id === 'inbox-notif-88');
    assert.ok(readNotif, 'Should retain already-read bug notification 88');
    assert.ok(readNotif?.readAt, 'Read notification must have readAt set');

    const unreadCount = feed.items.filter((i) => !i.readAt).length;
    const readCount = feed.items.filter((i) => Boolean(i.readAt)).length;
    assert.equal(feed.unreadCount, unreadCount, 'Unread count matches items without readAt');
    assert.ok(readCount >= 2, 'Retains read notifications in feed');
  });

  it('runs inbox notification queries in parallel and invalidates Redis/Memory L1+L2 feed key cleanly', async () => {
    let active = 0;
    let maxConcurrent = 0;
    const track = async <T>(val: T): Promise<T> => {
      active++;
      if (active > maxConcurrent) maxConcurrent = active;
      await new Promise((r) => setTimeout(r, 15));
      active--;
      return val;
    };

    const mockFastify = {
      log: { warn: () => {} },
      prisma: {
        crm: {
          crmBugReport: {
            findMany: async () => track([]),
          },
          crmBugReportNotification: {
            findMany: async () => track([]),
          },
        },
      },
    } as unknown as FastifyInstance;

    const items: Parameters<typeof collectInboxNotifications>[3] = [];
    const readIds = new Set<string>();
    await collectInboxNotifications(mockFastify, 4, true, items, readIds);
    assert.equal(maxConcurrent, 4, 'Expected all 4 inbox Prisma queries to execute concurrently');

    const key = getNotificationsCacheKey(4);
    memoryCache.set(key, { items: [], unreadCount: 0, urgentCount: 0, updatedAt: 'now' }, 30_000, 120_000);
    assert.ok(memoryCache.get(key), 'Cache key should be populated before invalidation');
    invalidateNotificationsCache(4);
    assert.equal(memoryCache.get(key), null, 'Cache key must be cleared after invalidateNotificationsCache');
  });

  it('registers and unregisters PWA push subscriptions via /notifications/push/config, /notifications/subscribe, and /notifications/unsubscribe (MOS-FEAT-287)', async () => {
    clearWebPushCacheForTests();
    const configStore = new Map<string, string>();
    const app = Fastify();
    app.decorate('prisma', {
      crm: {
        crmStaff: {
          findUnique: async () => ({ role: 'cc', isActive: true }),
        },
        crmConfig: {
          findUnique: async ({ where }: { where: { key: string } }) =>
            configStore.has(where.key) ? { key: where.key, value: configStore.get(where.key)! } : null,
          upsert: async ({ where, create, update }: { where: { key: string }; create: { value: string }; update: { value: string } }) => {
            const val = configStore.has(where.key) ? update.value : create.value;
            configStore.set(where.key, val);
            return { key: where.key, value: val };
          },
        },
      },
    } as unknown as typeof app.prisma);
    app.decorateRequest('jwtVerify', async function () {
      if (!this.headers['x-test-staff-id']) throw new Error('No test session');
      this.user = {
        id: Number(this.headers['x-test-staff-id']),
        username: 'cc.tester@wingslashes.com',
        displayName: 'CC Tester',
        role: 'cc',
      };
    });

    await app.register(notificationRoutes);

    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    const p256dh = ecdh.getPublicKey().toString('base64url');
    const auth = crypto.randomBytes(16).toString('base64url');
    const authHeaders = { 'x-test-staff-id': '88' };

    try {
      // Unauthenticated request rejected
      const unauthRes = await app.inject({ method: 'GET', url: '/notifications/push/config' });
      assert.equal(unauthRes.statusCode, 401);

      // Config returns VAPID key + initial count 0
      const cfgRes = await app.inject({ method: 'GET', url: '/notifications/push/config', headers: authHeaders });
      assert.equal(cfgRes.statusCode, 200);
      const cfgJson = cfgRes.json() as { success: boolean; vapidPublicKey: string; subscribedCount: number };
      assert.equal(cfgJson.success, true);
      assert.ok(cfgJson.vapidPublicKey.length > 20);
      assert.equal(cfgJson.subscribedCount, 0);

      // Missing keys rejected with 400
      const badRes = await app.inject({
        method: 'POST',
        url: '/notifications/subscribe',
        headers: authHeaders,
        payload: { endpoint: 'https://web.push.apple.com/empty' },
      });
      assert.equal(badRes.statusCode, 400);

      // Wrapped subscription payload succeeds
      const wrappedEndpoint = 'https://web.push.apple.com/apns-cc-1';
      const subRes1 = await app.inject({
        method: 'POST',
        url: '/notifications/subscribe',
        headers: authHeaders,
        payload: {
          subscription: {
            endpoint: wrappedEndpoint,
            expirationTime: null,
            keys: { p256dh, auth },
            userAgent: 'iPhone PWA',
          },
        },
      });
      assert.equal(subRes1.statusCode, 200);
      assert.equal((subRes1.json() as { subscribedCount: number }).subscribedCount, 1);

      // Flat PushSubscription.toJSON() payload also succeeds
      const flatEndpoint = 'https://fcm.googleapis.com/fcm/send/cc-2';
      const subRes2 = await app.inject({
        method: 'POST',
        url: '/notifications/subscribe',
        headers: authHeaders,
        payload: {
          endpoint: flatEndpoint,
          expirationTime: null,
          keys: { p256dh, auth },
        },
      });
      assert.equal(subRes2.statusCode, 200);
      assert.equal((subRes2.json() as { subscribedCount: number }).subscribedCount, 2);

      // Unsubscribe reduces count
      const unsubRes = await app.inject({
        method: 'POST',
        url: '/notifications/unsubscribe',
        headers: authHeaders,
        payload: { endpoint: wrappedEndpoint },
      });
      assert.equal(unsubRes.statusCode, 200);
      assert.equal((unsubRes.json() as { subscribedCount: number }).subscribedCount, 1);
    } finally {
      clearWebPushCacheForTests();
      await app.close();
    }
  });
});
