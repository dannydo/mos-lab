import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteTestApp } from '../../test/route-test-app.js';
import { pinnedLinksRoutes } from './pinned-links.routes.js';

test('returns only current user pins sorted by display order', async (t) => {
  const pins = [
    { id: 'last', sortOrder: 2 },
    { id: 'first', sortOrder: 1 },
  ];
  const app = createRouteTestApp(t, 'super_admin', {
    crmConfig: {
      findUnique: async ({ where }: { where: { key: string } }) =>
        where.key === 'pinned_links:user:42' ? { value: JSON.stringify(pins) } : null,
    },
  });
  app.register(pinnedLinksRoutes, { prefix: '/api' });
  const response = await app.inject('/api/user-preferences/pinned-links');
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { success: true, data: [pins[1], pins[0]] });
});
