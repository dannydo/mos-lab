import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { bugReportRoutes } from './routes.js';
import { InboxImplementationService } from './inbox-implementation.service.js';

test('worker readiness, independent persistent switches and gated provisioning', async (t) => {
  const app = Fastify();
  const prior = process.env.MOS_IDE_TASK_BRIDGE_TOKEN;
  const token = 'local-mission-control-test-only-12345678';
  process.env.MOS_IDE_TASK_BRIDGE_TOKEN = token;
  t.after(async () => {
    await app.close();
    if (prior === undefined) delete process.env.MOS_IDE_TASK_BRIDGE_TOKEN;
    else process.env.MOS_IDE_TASK_BRIDGE_TOKEN = prior;
  });
  const db = new Map<string, string>();
  const crmConfig = {
    findMany: async () => Array.from(db, ([key, value]) => ({ key, value })),
    upsert: async ({ create, update }: { create: { key: string; value: string }; update: { value?: string } }) => {
      db.set(create.key, db.has(create.key) ? (update.value ?? db.get(create.key)!) : create.value);
    },
  };
  app.decorate('prisma', {
    crm: { crmStaff: { update: async () => ({}) }, crmConfig },
  } as unknown as typeof app.prisma);
  app.decorateRequest('jwtVerify', async function () {
    if (!this.headers['x-test-name']) throw new Error('no session');
    this.user = { id: 1, username: String(this.headers['x-test-name']), displayName: 'Test', role: 'super_admin' };
  });
  const claim = t.mock.method(InboxImplementationService, 'claimAgTaskProvisioning', async () => null);
  await app.register(bugReportRoutes);
  const headers = { authorization: 'Bearer ' + token, 'x-ag-provisioner-id': 'danny-mac-codex' };
  const url = '/bug-reports/mission-workers';
  const change = (name: string, enabled: unknown) =>
    app.inject({ method: 'PATCH', url: url + '/CODEX_MAC', headers: { 'x-test-name': name }, payload: { enabled } });
  const sync = () =>
    app.inject({
      method: 'POST',
      url: '/ide-task-bridge/mission-workers/sync',
      headers,
      payload: {
        machine: 'MAC',
        workers: [
          { id: 'AG_MAC', enabled: true, ready: false },
          { id: 'CODEX_MAC', enabled: true, ready: true },
        ],
      },
    });
  const poll = () => app.inject({ method: 'GET', url: '/ag-task-bridge/provisioning/next', headers });
  assert.equal((await app.inject({ method: 'GET', url })).statusCode, 401);
  assert.equal((await change('other', true)).statusCode, 403);
  assert.equal((await change('danhdo@gmail.com', 'false')).statusCode, 400);
  assert.equal((await sync()).statusCode, 200);
  assert.equal((await poll()).statusCode, 200);
  assert.equal(claim.mock.callCount(), 1);
  assert.equal(claim.mock.calls[0].arguments[2], false);
  db.set('MISSION_READY_CODEX_ZORIN', '1' + new Date().toISOString());
  db.set('MISSION_SWITCH_CODEX_ZORIN', 'off');
  assert.equal((await change('danhdo@gmail.com', false)).statusCode, 200);
  const rows = (await sync()).json().data;
  assert.equal(rows[0].enabled, false);
  assert.equal(rows[1].ready, false);
  await poll();
  assert.equal(claim.mock.callCount(), 1);
  assert.equal((await change('danhdo@gmail.com', true)).json().data.length, 4);
  db.set('MISSION_READY_CODEX_MAC', '1' + new Date(Date.now() - 60000).toISOString());
  await poll();
  assert.equal(claim.mock.callCount(), 1);
  await sync();
  await poll();
  assert.equal(claim.mock.callCount(), 2);
  assert.equal(claim.mock.calls[1].arguments[2], false);
  db.set('MISSION_SWITCH_CODEX_ZORIN', 'on');
  await poll();
  assert.equal(claim.mock.calls[2].arguments[2], true);
});
