import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { MosChatRealtimeEvent } from '@mos-lab/shared';
import { chatRealtimeHub } from './chat-realtime.hub.js';
import {
  appendBotMessageToChatConversation,
  appendBotThreadReplyToChatConversation,
  deduplicateBotMessages,
} from './chat-repository.service.js';
import { getMemoryChatVersion, loadChatState, resetChatStateCacheForTests } from './chat-state-store.js';

function createMockFastify(options?: {
  relationalMessages?: Array<Record<string, unknown>>;
  conversations?: Array<Record<string, unknown>>;
}) {
  const upsertedConversations: Array<Record<string, unknown>> = [];
  const upsertedMessages: Array<Record<string, unknown>> = [];
  const deletedMessageIds: string[] = [];
  const relationalMessages = [...(options?.relationalMessages || [])];
  const relationalConversations = [...(options?.conversations || [])];

  const fastify = {
    log: {
      info: () => {},
      warn: () => {},
      error: () => {},
    },
    prisma: {
      crm: {
        $executeRawUnsafe: async () => 0,
        crmConfig: {
          findUnique: async () => null,
          upsert: async () => ({}),
          update: async () => ({}),
        },
        crmChatConversation: {
          count: async () => relationalConversations.length,
          findMany: async () => relationalConversations,
          findUnique: async ({ where }: { where: { id: string } }) =>
            relationalConversations.find((c) => c.id === where.id) || null,
          upsert: async (args: {
            where: { id: string };
            create: Record<string, unknown>;
            update: Record<string, unknown>;
          }) => {
            upsertedConversations.push({ id: args.where.id, ...args.update });
            return args.create;
          },
        },
        crmChatMessage: {
          findMany: async (args?: { where?: { conversationId?: string; parentMessageId?: string } }) => {
            if (!args?.where) return relationalMessages;
            return relationalMessages.filter((m) => {
              if (args.where?.conversationId && m.conversationId !== args.where.conversationId) return false;
              if (args.where?.parentMessageId !== undefined && m.parentMessageId !== args.where.parentMessageId) {
                return false;
              }
              return true;
            });
          },
          findFirst: async (args?: {
            where?: { id?: string; conversationId?: string; parentMessageId?: string | null };
          }) => {
            return (
              relationalMessages.find((m) => {
                if (args?.where?.id && m.id !== args.where.id) return false;
                if (args?.where?.conversationId && m.conversationId !== args.where.conversationId) return false;
                if (args?.where?.parentMessageId !== undefined && m.parentMessageId !== args.where.parentMessageId) {
                  return false;
                }
                return true;
              }) || null
            );
          },
          upsert: async (args: {
            where: { id: string };
            create: Record<string, unknown>;
            update: Record<string, unknown>;
          }) => {
            upsertedMessages.push({ id: args.where.id, create: args.create, update: args.update });
            const existingIdx = relationalMessages.findIndex((m) => m.id === args.where.id);
            if (existingIdx >= 0) {
              relationalMessages[existingIdx] = { ...relationalMessages[existingIdx], ...args.update };
            } else {
              relationalMessages.push({ ...args.create });
            }
            return args.create;
          },
          deleteMany: async (args: { where?: { id?: { in?: string[] } } }) => {
            const ids = args?.where?.id?.in || [];
            deletedMessageIds.push(...ids);
            return { count: ids.length };
          },
        },
        crmChatTask: {
          findMany: async () => [],
        },
        crmChatUserPref: {
          findMany: async () => [],
        },
      },
    },
  } as unknown as FastifyInstance;

  return {
    fastify,
    upsertedConversations,
    upsertedMessages,
    deletedMessageIds,
  };
}

test('appendBotThreadReplyToChatConversation updates memoryChatCache, advances version, hydrates relational parent, and publishes SSE', async () => {
  resetChatStateCacheForTests();
  chatRealtimeHub.clearForTests();

  const publishedEvents: MosChatRealtimeEvent[] = [];
  const fakeSseReply = {
    raw: {
      writableEnded: false,
      destroyed: false,
      writeHead: () => {},
      write: (chunk: string) => {
        for (const line of chunk.split('\n')) {
          if (line.startsWith('data: ')) {
            const parsed = JSON.parse(line.slice(6).trim()) as MosChatRealtimeEvent;
            if (parsed.type !== 'HEARTBEAT') {
              publishedEvents.push(parsed);
            }
          }
        }
        return true;
      },
      on: () => {},
      end: () => {},
    },
  } as unknown as import('fastify').FastifyReply;

  chatRealtimeHub.registerSseClient(fakeSseReply, 35);

  const now = new Date('2026-12-09T01:15:00.000Z');
  const { fastify, upsertedMessages } = createMockFastify({
    conversations: [
      {
        id: 'space-ff2b500c',
        type: 'space',
        name: 'cv🪶',
        color: '#10b981',
        updatedAt: now,
        payloadJson: {},
      },
    ],
    relationalMessages: [
      {
        id: 'msg-cal-e7c2f2b4',
        conversationId: 'space-ff2b500c',
        parentMessageId: null,
        senderId: '1',
        senderName: 'Danny Do',
        senderRole: 'Super Admin',
        text: 'Lịch hẹn coaching CVL Hân Em Bé',
        timeLabel: '22:15',
        pinned: false,
        isDeleted: false,
        metadataJson: { createdAt: '2026-12-07T22:15:00.000Z' },
        createdAt: new Date('2026-12-07T22:15:00.000Z'),
      },
    ],
  });

  // Warm cache first, then evict msg-cal-e7c2f2b4 from the in-memory list to simulate >150/5000 retention eviction
  const initialState = await loadChatState(fastify);
  const initialVersion = getMemoryChatVersion() || 0;
  const cachedSpace = initialState.conversations.find((c) => c.id === 'space-ff2b500c');
  assert.ok(cachedSpace);
  cachedSpace.messages = [];

  const reply = await appendBotThreadReplyToChatConversation(fastify, 'space-ff2b500c', 'msg-cal-e7c2f2b4', {
    text: 'Phân tích tông màu và giá trị tiền cho @HânEmBé.<action type="APPLY_FILTER">{"activeTab":"ALL"}</action>',
    thinking: 'Reasoning step',
    recipientName: 'Danny Do',
  });

  assert.ok(reply, 'Expected reply to be created after hydrating parent from crmChatMessage');
  assert.match(reply.text, /^Chào @Danny Do, Phân tích tông màu/);
  assert.ok(!reply.text.includes('<action'), 'Action tags must be stripped from persisted reply text');

  const nextVersion = getMemoryChatVersion() || 0;
  assert.ok(nextVersion > initialVersion, 'memoryChatCache version must advance immediately');

  // Calling loadChatState immediately should include the new reply without waiting for TTL
  const reloadedState = await loadChatState(fastify);
  const reloadedMsg = reloadedState.conversations
    .find((c) => c.id === 'space-ff2b500c')
    ?.messages.find((m) => m.id === 'msg-cal-e7c2f2b4');
  assert.equal(reloadedMsg?.thread?.length, 1);
  assert.equal(reloadedMsg?.thread?.[0]?.id, reply.id);

  assert.ok(
    upsertedMessages.some((m) => m.id === reply.id),
    'Reply must be upserted to relational crmChatMessage'
  );
  assert.equal(publishedEvents.length, 1);
  assert.equal(publishedEvents[0].type, 'THREAD_REPLY_CREATED');
  assert.equal(publishedEvents[0].conversationId, 'space-ff2b500c');
  assert.equal((publishedEvents[0].payload as Record<string, unknown>).messageId, 'msg-cal-e7c2f2b4');

  chatRealtimeHub.clearForTests();
  resetChatStateCacheForTests();
});

test('appendBotMessageToChatConversation persists via state store, publishes MESSAGE_CREATED, and deduplicateBotMessages cleans duplicates', async () => {
  resetChatStateCacheForTests();
  chatRealtimeHub.clearForTests();

  const now = new Date('2026-12-09T01:20:00.000Z');
  const { fastify, deletedMessageIds } = createMockFastify({
    conversations: [
      {
        id: 'space-core',
        type: 'space',
        name: 'core-team',
        color: '#722ed1',
        updatedAt: now,
        payloadJson: {},
      },
    ],
    relationalMessages: [],
  });

  const msg = await appendBotMessageToChatConversation(fastify, 'space-core', {
    text: 'Báo cáo tổng hợp đã sẵn sàng.',
    recipientName: 'Danny Do',
  });
  assert.ok(msg);
  assert.match(msg.text, /^Chào @Danny Do, Báo cáo tổng hợp/);

  const events = chatRealtimeHub.getEventsSince('2020-01-01T00:00:00.000Z');
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'MESSAGE_CREATED');

  // Inject an adjacent duplicate bot message within 120s into cached state and deduplicate
  const state = await loadChatState(fastify);
  const conv = state.conversations.find((c) => c.id === 'space-core');
  assert.ok(conv);
  conv.messages.push({
    ...msg,
    id: 'msg-dup-123',
    reactions: { '🔥': 2 },
  });

  const dedupResult = await deduplicateBotMessages(fastify);
  assert.equal(dedupResult.removedCount, 1);
  assert.deepEqual(dedupResult.removedIds, ['msg-dup-123']);
  assert.deepEqual(deletedMessageIds, ['msg-dup-123']);

  chatRealtimeHub.clearForTests();
  resetChatStateCacheForTests();
});
