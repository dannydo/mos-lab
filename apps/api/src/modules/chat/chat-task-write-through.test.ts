import assert from 'node:assert/strict';
import { describe, it, beforeEach } from 'node:test';
import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import { registerChatTaskCreateRoutes } from './routes/tasks-create.routes.js';
import { registerChatTaskManageRoutes } from './routes/tasks-manage.routes.js';
import { loadChatState, resetChatStateStoreForTests, saveConversations } from './chat-state-store.js';

function createMockApp(options?: { onMessageUpsert?: (id: string) => Promise<void> | void }) {
  const upsertedConvIds: string[] = [];
  const upsertedMsgIds: string[] = [];
  const upsertedTaskIds: string[] = [];

  const app = Fastify({ logger: false });
  app.register(fastifyJwt, { secret: 'test-secret-task-write-through' });

  app.decorate('prisma', {
    crm: {
      $executeRawUnsafe: async () => 0,
      crmStaff: {
        findMany: async () => [
          {
            id: 1,
            username: 'danny',
            displayName: 'Danny Do',
            role: 'super_admin',
            avatarUrl: null,
            phone: '0938633944',
            lastActiveAt: new Date(),
            legacyStaffId: null,
          },
        ],
        findUnique: async () => ({ id: 1, username: 'danny', displayName: 'Danny Do', role: 'super_admin' }),
        update: async () => ({}),
      },
      crmTeamMember: { findMany: async () => [] },
      crmChatConversation: {
        count: async () => 2,
        findMany: async () => [
          {
            id: 'space-acc',
            type: 'space',
            name: '[acc]--duyệt-chi',
            subtitle: 'Duyệt chi',
            roleTag: 'All',
            color: '#10b981',
            avatar: 'AC',
            participantStaffId: null,
            isSelf: false,
            memberIdsJson: [1],
            memberNicknamesJson: {},
            payloadJson: {},
            updatedAt: new Date('2026-12-09T08:00:00.000Z'),
          },
          {
            id: 'space-unrelated',
            type: 'space',
            name: 'general',
            subtitle: 'General',
            roleTag: 'All',
            color: '#3b82f6',
            avatar: 'GN',
            participantStaffId: null,
            isSelf: false,
            memberIdsJson: [1],
            memberNicknamesJson: {},
            payloadJson: {},
            updatedAt: new Date('2026-12-09T08:00:00.000Z'),
          },
        ],
        upsert: async ({ where }: { where: { id: string } }) => {
          upsertedConvIds.push(where.id);
          return {};
        },
      },
      crmChatMessage: {
        findMany: async () => [
          {
            id: 'msg-source-1',
            conversationId: 'space-acc',
            parentMessageId: null,
            senderId: '1',
            senderName: 'Danny Do',
            senderRole: 'Super Admin',
            text: '9/12/2026 Thanh toan tien mua bao rac',
            timeLabel: '16:00',
            pinned: false,
            isDeleted: false,
            createdAt: new Date('2026-12-09T09:00:00.000Z'),
            metadataJson: {},
          },
          {
            id: 'msg-unrelated-1',
            conversationId: 'space-unrelated',
            parentMessageId: null,
            senderId: '1',
            senderName: 'Danny Do',
            senderRole: 'Super Admin',
            text: 'Unrelated message',
            timeLabel: '15:00',
            pinned: false,
            isDeleted: false,
            createdAt: new Date('2026-12-09T08:00:00.000Z'),
            metadataJson: {},
          },
        ],
        upsert: async ({ where }: { where: { id: string } }) => {
          upsertedMsgIds.push(where.id);
          if (options?.onMessageUpsert) {
            await options.onMessageUpsert(where.id);
          }
          return {};
        },
        deleteMany: async () => ({ count: 0 }),
      },
      crmChatTask: {
        findMany: async () => [
          {
            id: 'task-existing-1',
            conversationId: 'space-acc',
            conversationName: '[acc]--duyệt-chi',
            sourceMessageId: 'msg-source-1',
            title: 'Thanh toan tien mua bao rac',
            assigneeId: '1',
            assigneeName: 'Danny Do',
            creatorName: 'Danny Do',
            priority: 'NORMAL',
            remindAt: new Date('2026-12-09T09:00:00.000Z'),
            dueAt: new Date('2026-12-09T10:30:00.000Z'),
            deadline: new Date('2026-12-09T10:30:00.000Z'),
            done: false,
            archived: false,
            missionId: null,
            createdAt: new Date('2026-12-09T09:00:00.000Z'),
            payloadJson: {
              id: 'task-existing-1',
              conversationId: 'space-acc',
              conversationName: '[acc]--duyệt-chi',
              sourceMessageId: 'msg-source-1',
              title: 'Thanh toan tien mua bao rac',
              assigneeId: 1,
              assigneeName: 'Danny Do',
              creatorName: 'Danny Do',
              priority: 'NORMAL',
              done: false,
              checklist: [],
              activityLog: [],
            },
          },
        ],
        upsert: async ({ where }: { where: { id: string } }) => {
          upsertedTaskIds.push(where.id);
          return {};
        },
        deleteMany: async () => ({ count: 0 }),
      },
      crmChatUserPref: { findMany: async () => [] },
      crmConfig: { findUnique: async () => null, upsert: async () => ({}) },
    },
    legacy: { $queryRawUnsafe: async () => [] },
  } as never);

  return { app, upsertedConvIds, upsertedMsgIds, upsertedTaskIds };
}

describe('Chat Task O(1) write-through, non-blocking writeChain, and idempotency', () => {
  beforeEach(() => {
    resetChatStateStoreForTests();
  });

  it('POST /chat/tasks uses O(1) targeted upserts and does not sync unrelated conversations/messages', async () => {
    const { app, upsertedConvIds, upsertedMsgIds, upsertedTaskIds } = createMockApp();
    await registerChatTaskCreateRoutes(app);
    await registerChatTaskManageRoutes(app);
    await app.ready();

    const token = app.jwt.sign({ id: 1, username: 'danny', displayName: 'Danny Do', role: 'super_admin' });

    const res = await app.inject({
      method: 'POST',
      url: '/chat/tasks',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        conversationId: 'space-acc',
        title: 'Mua giấy in bill',
        priority: 'HIGH',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.success, true);
    assert.ok(upsertedTaskIds.includes(body.task.id));
    assert.ok(upsertedConvIds.includes('space-acc'));
    assert.ok(!upsertedConvIds.includes('space-unrelated'), 'must not upsert unrelated conversations');
    assert.ok(!upsertedMsgIds.includes('msg-unrelated-1'), 'must not upsert unrelated messages');
  });

  it('PATCH /chat/tasks/:taskId completes quickly without blocking behind a slow background bulk sync and deduplicates repeated done=true calls', async () => {
    const { app, upsertedTaskIds } = createMockApp({
      onMessageUpsert: async (id) => {
        if (id === 'msg-unrelated-1') {
          await new Promise((r) => setTimeout(r, 400));
        }
      },
    });
    await registerChatTaskManageRoutes(app);
    await app.ready();

    const token = app.jwt.sign({ id: 1, username: 'danny', displayName: 'Danny Do', role: 'super_admin' });
    const state = await loadChatState(app);
    // Start a slow background bulk sync first
    void saveConversations(app, state.conversations, { bulkBackground: true });

    const t0 = Date.now();
    const res1 = await app.inject({
      method: 'PATCH',
      url: '/chat/tasks/task-existing-1',
      headers: { authorization: `Bearer ${token}` },
      payload: { done: true },
    });
    const elapsedMs = Date.now() - t0;

    assert.equal(res1.statusCode, 200);
    assert.ok(elapsedMs < 200, `PATCH /chat/tasks took ${elapsedMs}ms — blocked by bulk sync`);
    assert.equal(res1.json().task.done, true);
    assert.ok(upsertedTaskIds.includes('task-existing-1'));

    // Second identical PATCH { done: true } must remain idempotent (no duplicate COMPLETE_TASK log)
    const res2 = await app.inject({
      method: 'PATCH',
      url: '/chat/tasks/task-existing-1',
      headers: { authorization: `Bearer ${token}` },
      payload: { done: true },
    });
    assert.equal(res2.statusCode, 200);
    const completeLogs = (res2.json().task.activityLog || []).filter(
      (a: { action: string }) => a.action === 'COMPLETE_TASK'
    );
    assert.equal(completeLogs.length, 1, 'duplicate done=true requests must not append duplicate COMPLETE_TASK logs');
  });
});
