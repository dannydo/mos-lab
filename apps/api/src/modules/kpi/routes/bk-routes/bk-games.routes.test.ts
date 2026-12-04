import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import { registerBkGameRoutes } from './bk-games.routes.js';

function createMockReply() {
  return {
    statusCode: 200,
    body: null as SafeAny,
    headers: new Map<string, string>(),
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    header(k: string, v: string) {
      this.headers.set(k, v);
      return this;
    },
    send(payload: SafeAny) {
      this.body = payload;
      return this;
    },
  };
}

function createRoutesHarness() {
  const routes = new Map<string, (req: SafeAny, reply: SafeAny) => Promise<SafeAny>>();
  const mockFastify = {
    get: (path: string, _opts: SafeAny, handler: (req: SafeAny, reply: SafeAny) => Promise<SafeAny>) => {
      routes.set(`GET ${path}`, handler);
    },
    post: (path: string, _opts: SafeAny, handler: (req: SafeAny, reply: SafeAny) => Promise<SafeAny>) => {
      routes.set(`POST ${path}`, handler);
    },
    patch: (path: string, _opts: SafeAny, handler: (req: SafeAny, reply: SafeAny) => Promise<SafeAny>) => {
      routes.set(`PATCH ${path}`, handler);
    },
    delete: (path: string, _opts: SafeAny, handler: (req: SafeAny, reply: SafeAny) => Promise<SafeAny>) => {
      routes.set(`DELETE ${path}`, handler);
    },
    log: { error: () => {}, warn: () => {} },
    prisma: {
      crm: {
        crmStaff: {
          findUnique: async ({ where }: { where: { id: number } }) => ({
            id: where.id,
            legacyStaffId: 50670,
          }),
        },
        crmBkGame: {
          findMany: async () => [],
        },
        crmBkGameParticipant: {
          findUnique: async ({ where }: SafeAny) => ({
            id: 99,
            gameId: where.gameId_staffId.gameId,
            staffId: where.gameId_staffId.staffId,
            cheersCount: 4,
          }),
          update: async ({ data }: SafeAny) => ({
            staffId: 50670,
            cheersCount: data?.cheersCount?.increment ? 5 : 4,
            optedIn: Boolean(data?.optedIn),
          }),
        },
      },
    },
  } as unknown as FastifyInstance;

  registerBkGameRoutes(mockFastify);
  return routes;
}

test('BK Game mutation routes enforce Admin/Super Admin role (403 for non-admin)', async () => {
  const routes = createRoutesHarness();
  const nonAdminReq = {
    user: { id: 12, username: 'bichphuong', displayName: 'Bích Phượng', role: 'telesales' },
    params: { id: '1', stageId: '10', participantId: '5' },
    body: { title: 'Blocked', penaltyCompleted: true, feePaid: true },
  };

  const adminOnlyKeys = [
    'POST /kpi/bk/games',
    'PATCH /kpi/bk/games/:id',
    'POST /kpi/bk/games/:id/finalize',
    'DELETE /kpi/bk/games/:id',
    'POST /kpi/bk/games/:id/clone',
    'PATCH /kpi/bk/games/:id/stages/:stageId/penalty',
    'PATCH /kpi/bk/games/:id/participants/:participantId/fee',
  ];

  for (const key of adminOnlyKeys) {
    const handler = routes.get(key);
    assert.ok(handler, `Missing route handler for ${key}`);
    const reply = createMockReply();
    await handler(nonAdminReq, reply);
    assert.equal(reply.statusCode, 403, `${key} should return 403 for non-admin`);
  }
});

test('Authenticated non-admin BK user can GET games, self opt-in, and cheer racers', async () => {
  const routes = createRoutesHarness();
  const bkUser = { id: 12, username: 'bichphuong', displayName: 'Bích Phượng', role: 'telesales' };

  const getReply = createMockReply();
  await routes.get('GET /kpi/bk/games')!({ user: bkUser, query: {} }, getReply);
  assert.equal(getReply.statusCode, 200);

  const optInReply = createMockReply();
  await routes.get('POST /kpi/bk/games/:id/opt-in')!({ user: bkUser, params: { id: '7' } }, optInReply);
  assert.equal(optInReply.statusCode, 200);
  assert.equal(optInReply.body.staffId, 50670);
  assert.equal(optInReply.body.optedIn, true);

  const cheerReply = createMockReply();
  await routes.get('POST /kpi/bk/games/:id/cheer')!(
    { user: bkUser, params: { id: '7' }, body: { staffId: 50670, emoji: 'heart' } },
    cheerReply
  );
  assert.equal(cheerReply.statusCode, 200);
  assert.equal(cheerReply.body.cheersCount, 5);
});
