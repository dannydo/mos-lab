import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import { registerChatConversationReadPinRoutes } from './routes/conversations-read-pin.routes.js';

describe('POST /api/chat/conversations O(1) write-through regression test', () => {
  it('uses touchedConversation O(1) upsert instead of full relational re-sync when creating a new 1-1 DM', async () => {
    const upsertedConversationIds: string[] = [];
    const upsertedMessageIds: string[] = [];

    const app = Fastify({ logger: false });
    await app.register(fastifyJwt, { secret: 'test-secret-for-chat-routes' });
    app.decorate('authenticate', async () => {});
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
            {
              id: 13,
              username: 'han.huynh@wingslashes.com',
              displayName: 'Bảo Hân',
              role: 'admin',
              avatarUrl: null,
              phone: '0702610128',
              lastActiveAt: new Date(),
              legacyStaffId: null,
            },
          ],
          findUnique: async () => null,
        },
        crmTeamMember: {
          findMany: async () => [],
        },
        crmChatConversation: {
          findMany: async () => [
            {
              id: 'space-general',
              type: 'space',
              name: 'chung',
              subtitle: 'Kênh chung',
              roleTag: 'All',
              color: '#10b981',
              avatar: 'CH',
              participantStaffId: null,
              isSelf: false,
              memberIdsJson: [],
              memberNicknamesJson: {},
              payloadJson: {},
              updatedAt: new Date('2026-12-01T00:00:00.000Z'),
              messages: [],
              participants: [],
            },
          ],
          upsert: async ({ where }: { where: { id: string } }) => {
            upsertedConversationIds.push(where.id);
            return {};
          },
          deleteMany: async () => ({ count: 0 }),
        },
        crmChatMessage: {
          upsert: async ({ where }: { where: { id: string } }) => {
            upsertedMessageIds.push(where.id);
            return {};
          },
        },
        crmChatTask: {
          findMany: async () => [],
        },
        crmChatUserPreference: {
          findMany: async () => [],
        },
        crmConfig: {
          findUnique: async () => null,
          upsert: async () => ({}),
        },
      },
      legacy: {
        $queryRawUnsafe: async () => [],
      },
    } as never);

    app.addHook('onRequest', async (request) => {
      (request as unknown as { user: { id: number; username: string; role: string } }).user = {
        id: 1,
        username: 'danny',
        role: 'super_admin',
      };
    });

    await registerChatConversationReadPinRoutes(app);

    const token = app.jwt.sign({
      id: 1,
      username: 'danny',
      displayName: 'Danny Do',
      role: 'super_admin',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/chat/conversations',
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        type: 'dm',
        name: 'Bảo Hân',
        participantStaffId: 13,
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.success, true);
    assert.equal(body.conversation?.id, 'dm-pair-1-13');
    assert.deepEqual(upsertedConversationIds, ['dm-pair-1-13']);
    assert.equal(upsertedMessageIds.length, 0);

    await app.close();
  });
});
