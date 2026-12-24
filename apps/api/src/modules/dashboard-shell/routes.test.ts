import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteTestApp } from '../../test/route-test-app.js';
import { dashboardShellRoutes } from './routes.js';

test('CV shell keeps staff presence and operational counts private', async (t) => {
  const app = createRouteTestApp(t, 'technician');
  app.register(dashboardShellRoutes, { prefix: '/api' });
  const response = await app.inject('/api/dashboard/shell-summary');
  assert.equal(response.statusCode, 200);
  const summary = response.json();
  assert.deepEqual(summary.onlineStaff, []);
  assert.equal(summary.workingCvCount, 0);
  assert.equal(summary.pendingAllocationCount, 0);
  assert.equal(summary.dailyCallsCount, 0);
});
