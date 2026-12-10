import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import type { MosChatConversation, SafeAny } from '@mos-lab/shared';
import { registerAgTaskBridgeRoutes } from './ag-task-bridge.routes.js';
import { invalidateStaffDirectoryCache } from '../../chat/chat-staff-directory.service.js';
import {
  CHAT_CONVERSATIONS_CONFIG_KEY,
  CHAT_TASKS_CONFIG_KEY,
  CHAT_USER_PREFS_CONFIG_KEY,
} from '../../chat/chat-state-defaults.js';
import { loadChatState, resetChatStateStoreForTests } from '../../chat/chat-state-store.js';

const TINY_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('POST /ag-task-bridge/chat/notify enforces bridge token and super_admin sender, reuses dm-4, and stores PNG attachments', async () => {
  const prevToken = process.env.MOS_AG_TASK_BRIDGE_TOKEN;
  const prevMediaDir = process.env.MOS_CHAT_MEDIA_DIR;
  const tempMediaDir = await mkdtemp(join(tmpdir(), 'mos-chat-bridge-test-'));

  process.env.MOS_AG_TASK_BRIDGE_TOKEN = 'test-bridge-token-at-least-32-characters-long';
  process.env.MOS_CHAT_MEDIA_DIR = tempMediaDir;
  resetChatStateStoreForTests();
  invalidateStaffDirectoryCache();

  const staffRows: Record<number, SafeAny> = {
    1: {
      id: 1,
      username: 'danhdo@gmail.com',
      displayName: 'Danny Do',
      role: 'super_admin',
      isActive: true,
      avatarUrl: null,
    },
    4: {
      id: 4,
      username: 'tam.nguyen@wingslashes.com',
      displayName: 'Tâm Nguyễn',
      role: 'admin',
      isActive: true,
      avatarUrl: null,
    },
    50: {
      id: 50,
      username: 'telesales_demo',
      displayName: 'Ngọc Hân',
      role: 'telesales',
      isActive: true,
      avatarUrl: null,
    },
  };

  const dm4Seed: MosChatConversation = {
    id: 'dm-4',
    type: 'dm',
    name: 'Tâm Nguyễn',
    subtitle: 'Quản trị viên',
    roleTag: 'Admin',
    color: '#ef4444',
    avatar: 'TN',
    participantStaffId: 4,
    memberIds: [],
    memberCount: 2,
    unreadCount: 0,
    updatedAt: '2026-12-09T10:00:00.000Z',
    messages: [],
  };

  const configStore = new Map<string, string>([
    [CHAT_CONVERSATIONS_CONFIG_KEY, JSON.stringify([dm4Seed])],
    [CHAT_TASKS_CONFIG_KEY, JSON.stringify([])],
    [CHAT_USER_PREFS_CONFIG_KEY, JSON.stringify({})],
  ]);

  const app = Fastify();
  app.decorate('prisma', {
    crm: {
      crmStaff: {
        findUnique: async ({ where }: { where: { id: number } }) => staffRows[where.id] || null,
        findFirst: async ({ where }: { where: { role?: string } }) =>
          Object.values(staffRows).find((s) => s.role === where.role) || null,
        findMany: async () => Object.values(staffRows),
      },
      crmTeamMember: {
        findMany: async () => [],
      },
      crmConfig: {
        findUnique: async ({ where }: { where: { key: string } }) => {
          const val = configStore.get(where.key);
          return val !== undefined ? { key: where.key, value: val } : null;
        },
        upsert: async ({ where, create, update }: { where: { key: string }; create: SafeAny; update: SafeAny }) => {
          const next = configStore.has(where.key) ? update.value : create.value;
          configStore.set(where.key, next);
          return { key: where.key, value: next };
        },
      },
      crmChatConversation: {
        count: async () => 0,
      },
    },
  } as SafeAny);

  registerAgTaskBridgeRoutes(app);

  try {
    // 1. Missing/invalid bridge token -> 401
    const unauthRes = await app.inject({
      method: 'POST',
      url: '/ag-task-bridge/chat/notify',
      payload: { targetStaffId: 4, senderStaffId: 1, text: 'hello' },
    });
    assert.equal(unauthRes.statusCode, 401);

    // 2. Non-super_admin sender -> 403
    const forbiddenSenderRes = await app.inject({
      method: 'POST',
      url: '/ag-task-bridge/chat/notify',
      headers: { authorization: `Bearer ${process.env.MOS_AG_TASK_BRIDGE_TOKEN}` },
      payload: { targetStaffId: 4, senderStaffId: 50, text: 'hello' },
    });
    assert.equal(forbiddenSenderRes.statusCode, 403);

    // 3. Valid super_admin sender -> 200, reuses dm-4, attaches PNG
    const okRes = await app.inject({
      method: 'POST',
      url: '/ag-task-bridge/chat/notify',
      headers: { authorization: `Bearer ${process.env.MOS_AG_TASK_BRIDGE_TOKEN}` },
      payload: {
        targetStaffId: 4,
        senderStaffId: 1,
        text: 'Chào Tâm, tính năng mới đã sẵn sàng!',
        attachments: [
          {
            fileName: '1-quick-search.png',
            mimeType: 'image/png',
            dataBase64: TINY_PNG_BASE64,
          },
        ],
      },
    });
    assert.equal(okRes.statusCode, 200);
    const body = JSON.parse(okRes.body);
    assert.equal(body.ok, true);
    assert.equal(body.conversationId, 'dm-4');
    assert.equal(body.attachmentCount, 1);
    assert.match(body.attachmentUrls[0], /^\/api\/chat\/media\/.*\.png$/);

    const state = await loadChatState(app as SafeAny);
    const dm4 = state.conversations.find((c) => c.id === 'dm-4');
    assert.ok(dm4);
    assert.equal(dm4.messages.length, 1);
    assert.equal(dm4.messages[0].senderId, 1);
    assert.equal(dm4.messages[0].senderName, 'Danny Do');
    assert.equal(dm4.messages[0].attachments?.length, 1);
  } finally {
    await app.close();
    resetChatStateStoreForTests();
    invalidateStaffDirectoryCache();
    await rm(tempMediaDir, { recursive: true, force: true });
    if (prevToken === undefined) delete process.env.MOS_AG_TASK_BRIDGE_TOKEN;
    else process.env.MOS_AG_TASK_BRIDGE_TOKEN = prevToken;
    if (prevMediaDir === undefined) delete process.env.MOS_CHAT_MEDIA_DIR;
    else process.env.MOS_CHAT_MEDIA_DIR = prevMediaDir;
  }
});
