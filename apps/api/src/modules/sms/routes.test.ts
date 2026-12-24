import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteTestApp } from '../../test/route-test-app.js';
import { smsRoutes } from './routes.js';

test('SMS templates fall back to system defaults for malformed config and prefer valid overrides', async (t) => {
  let value = '{';
  const app = createRouteTestApp(t, 'super_admin', { crmConfig: { findUnique: async () => ({ value }) } });
  app.register(smsRoutes, { prefix: '/api' });
  const defaults = await app.inject('/api/sms/templates');
  assert.equal(defaults.statusCode, 200);
  assert.ok(defaults.json().some((item: { id: string }) => item.id === 'tpl_aftercare'));
  const templates = [{ id: 'custom', title: 'Reminder', content: 'Reminder', category: 'REMINDER', isSystem: false }];
  value = JSON.stringify(templates);
  assert.deepEqual((await app.inject('/api/sms/templates')).json(), templates);
});
