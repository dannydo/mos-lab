import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteTestApp } from '../../test/route-test-app.js';
import { tableConfigRoutes } from './routes.js';

test('loads individual and default column settings under distinct table keys', async (t) => {
  const configs: Record<string, string> = {
    'table_config:user:42:orders': '["amount"]',
    'table_config:default:orders': '["date"]',
  };
  const app = createRouteTestApp(t, 'super_admin', {
    crmConfig: { findUnique: async ({ where }: { where: { key: string } }) => ({ value: configs[where.key] }) },
  });
  app.register(tableConfigRoutes, { prefix: '/api' });
  const response = await app.inject('/api/table-config/orders');
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { userConfig: ['amount'], defaultConfig: ['date'] });
});
