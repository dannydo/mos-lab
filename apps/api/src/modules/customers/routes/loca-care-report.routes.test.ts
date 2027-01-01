import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { isNonAdminAllowedDashboardPath, resolveMenuKeysForApiPath, type SafeAny } from '@mos-lab/shared';
import { registerLocaCareReportRoutes } from './loca-care-report.routes.js';

test('LoCa workbench and report stay admin-only even when the regular LoCa menu is enabled', async () => {
  assert.deepEqual(resolveMenuKeysForApiPath('/api/loca-care/customers/11/report'), ['__ADMIN_ONLY_DEFAULT__']);
  assert.equal(isNonAdminAllowedDashboardPath('/dashboard/loca/ban-cham-soc', { loca: true }, 'manager'), false);
  const app = Fastify();
  let profileRead = 0;
  app.decorateRequest('user', null as SafeAny);
  app.addHook('onRequest', async (request) => {
    const role = request.headers['x-test-role'];
    (request as SafeAny).jwtVerify = async () => {
      if (!role) throw new Error('No test token');
      (request as SafeAny).user = { id: 17, role, username: 'qa-review' };
    };
  });
  app.decorate('prisma', {
    legacy: {
      $queryRawUnsafe: async (sql: string, id: number) => {
        assert.equal(id, 11);
        if (sql.includes('FROM user_profile')) {
          profileRead++;
          return [{ id, name: 'Khách kiểm thử' }];
        }
        return [];
      },
    },
    crm: {},
  } as SafeAny);
  registerLocaCareReportRoutes(app);
  const url = '/loca-care/customers/11/report';
  try {
    assert.equal((await app.inject({ url })).statusCode, 401);
    assert.equal((await app.inject({ url, headers: { 'x-test-role': 'manager' } })).statusCode, 403);
    assert.equal(
      (await app.inject({ url: '/loca-care/customers/11x/report', headers: { 'x-test-role': 'admin' } })).statusCode,
      400
    );
    assert.equal(profileRead, 0);
    const batch = { method: 'POST' as const, url: '/loca-care/statuses', payload: [11] };
    assert.equal((await app.inject({ ...batch, headers: { 'x-test-role': 'manager' } })).statusCode, 403);
    assert.equal(
      (await app.inject({ ...batch, payload: [11, 11], headers: { 'x-test-role': 'admin' } })).statusCode,
      400
    );
    assert.equal(profileRead, 0);
    const response = await app.inject({ url, headers: { 'x-test-role': 'admin' } });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.json().customer.name, 'Khách kiểm thử');
    assert.equal(profileRead, 1);
    const preview = { method: 'POST' as const, url, payload: [{ walletId: 1, bookingId: 2, use: 'PROMO' }] };
    assert.equal((await app.inject({ ...preview, headers: { 'x-test-role': 'manager' } })).statusCode, 403);
    const invalid = await app.inject({
      ...preview,
      headers: { 'x-test-role': 'admin' },
      payload: [{ walletId: 1, bookingId: 2, closing: { normal: 3, refill: 0, expiresOn: '2026-02-31' } }],
    });
    assert.equal(invalid.statusCode, 400);
    assert.equal(profileRead, 1);
    const previewResponse = await app.inject({ ...preview, headers: { 'x-test-role': 'admin' } });
    assert.equal(previewResponse.statusCode, 200);
    const statuses = await app.inject({ ...batch, headers: { 'x-test-role': 'admin' } });
    assert.equal(statuses.statusCode, 200);
    assert.deepEqual(statuses.json(), [response.json().status]);
    assert.equal(statuses.json()[0].matched, false);
    assert.equal(previewResponse.headers['cache-control'], 'private, no-store');
  } finally {
    await app.close();
  }
});
