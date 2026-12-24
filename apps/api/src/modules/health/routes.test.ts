import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteTestApp } from '../../test/route-test-app.js';
import { healthRoutes } from './routes.js';

test('release marker reports deployed version without database access', async (t) => {
  const app = createRouteTestApp(t);
  app.register(healthRoutes, { prefix: '/api' });
  const response = await app.inject('/api/release');
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), {
    deployedAt: process.env.DEPLOYED_AT || null,
    commitSha: process.env.DEPLOY_COMMIT || null,
  });
});
