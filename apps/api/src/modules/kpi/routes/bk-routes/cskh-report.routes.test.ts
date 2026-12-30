import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import { registerBkRoutes } from '../bk.routes.js';
import { BkLeaderboardService } from '../../services/bk-leaderboard.service.js';

const roster = [43554, 52454, 52902];
const period = { dateFrom: '2099-03-01', dateTo: '2099-03-31', storeId: 'ALL' };

test('CSKH uses the three approved creators across all tabs, even with a warm BK cache', async () => {
  const routes = new Map<string, { options: SafeAny; handler: SafeAny }>();
  const queries: string[] = [];
  const app = {
    cache: new Map(),
    get(path: string, options: SafeAny, handler: SafeAny) {
      routes.set(path, { options, handler });
    },
    post() {},
    put() {},
    patch() {},
    delete() {},
    log: { error() {}, warn() {} },
    prisma: {
      crm: {
        crmConfig: { findUnique: async () => null },
        crmTeam: { findMany: async () => [] },
        crmStaff: { findMany: async () => [] },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          queries.push(sql);
          if (!sql.includes('up.user_id as bookerId')) return [];
          const ids =
            sql
              .match(/up\.user_id IN \(([\d,]+)\)/)?.[1]
              .split(',')
              .map(Number) ?? [];
          // One member only has orders outside the Done window.
          return ids
            .filter((id) => !sql.includes('as incomingCount') || id !== roster[2])
            .map((bookerId) => ({ bookerId, displayName: 'Demo ' + bookerId }));
        },
      },
    },
  } as unknown as FastifyInstance;
  await registerBkRoutes(app);
  await BkLeaderboardService.getBookingLeaderboard(app, { ...period, targetStaffIds: [101] });

  const reply = {
    status(code: number) {
      assert.fail('Unexpected status ' + code);
    },
    send: (body: unknown) => body,
  };
  for (const tab of ['booking', 'done', 'tip']) {
    const path = '/kpi/cskh-report/' + tab;
    const leaderboard = routes.get(path + '/leaderboard');
    const details = routes.get(path + '/details');
    assert.ok(leaderboard && details);
    for (const route of [leaderboard, details]) {
      assert.equal(route.options.preHandler.length, 2);
      let status = 200;
      await route.options.preHandler[1](
        { user: { role: 'cs' } },
        {
          status(code: number) {
            status = code;
            return reply;
          },
        }
      );
      assert.equal(status, 403);
    }
    queries.length = 0;
    const result = await leaderboard.handler({ query: { ...period, targetStaffIds: [101] } }, reply);
    assert.deepEqual(
      result.leaderboard.map((row: { bookerId: number }) => row.bookerId),
      roster
    );
    if (tab === 'booking') assert.ok(queries.some((sql) => sql.includes("o.date_created >= '2099-03-01")));
    const readDetails = (bookerId: string) =>
      details.handler({ query: { ...period, bookerId }, user: { role: 'admin' } }, reply);
    queries.length = 0;
    await readDetails(String(roster[2]));
    assert.ok(
      queries.some((sql) => sql.includes('o.created_staff_id IN (' + roster[2] + ')')),
      tab
    );
    const outside = await readDetails('101');
    assert.deepEqual(outside.data, []);
    assert.equal(outside.total, 0);
  }
});
