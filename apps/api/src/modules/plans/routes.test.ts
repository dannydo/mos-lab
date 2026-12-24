import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteTestApp } from '../../test/route-test-app.js';
import { planRoutes } from './routes.js';

test('rejects plans without a customer before accessing storage', async (t) => {
  const app = createRouteTestApp(t);
  app.register(planRoutes, { prefix: '/api' });
  const response = await app.inject({ method: 'POST', url: '/api/plans', payload: {} });
  assert.equal(response.statusCode, 400);
  assert.equal(response.json().message, 'legacyUserId is required');
});
