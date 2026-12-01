import assert from 'node:assert/strict';
import test from 'node:test';
import { hasActiveComboFilter, resolveComboBalanceFilter } from './customer-combo-filter.service.js';

function createMockFastify(rows: Array<{ user_id: number }>) {
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const fastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string, ...params: unknown[]) => {
          queries.push({ sql, params });
          return rows;
        },
      },
    },
  };
  return { fastify: fastify as never, queries };
}

test('hasActiveComboFilter returns false when empty or default ALL_OWNED without scope', () => {
  assert.equal(hasActiveComboFilter({}), false);
  assert.equal(hasActiveComboFilter({ comboStatus: 'ALL_OWNED' }), false);
  assert.equal(hasActiveComboFilter({ comboServiceIds: '31,127' }), true);
  assert.equal(hasActiveComboFilter({ comboPriceIds: '884' }), true);
  assert.equal(hasActiveComboFilter({ comboRemainingMax: '2' }), true);
  assert.equal(hasActiveComboFilter({ comboStatus: 'LIVE' }), true);
});

test('explicit Under Mink combo filter does not exclude LashesUnder', async () => {
  const { fastify, queries } = createMockFastify([{ user_id: 10 }, { user_id: 20 }]);

  const res = await resolveComboBalanceFilter(
    fastify,
    { comboServiceIds: '31,127', comboStatus: 'LIVE', comboRemainingMin: '1', comboExpiringDaysMax: '30' },
    [20, 30],
    null
  );

  assert.equal(res.isEmpty, false);
  assert.deepEqual(res.allowedUserIds, [20]);
  assert.equal(queries.length, 1);
  assert.match(queries[0].sql, /usb\.service_id IN \(31,127\)/);
  assert.doesNotMatch(queries[0].sql, /LashesUnder/);
  assert.match(queries[0].sql, /DATE_ADD\(NOW\(\), INTERVAL \? DAY\)/);
  assert.match(queries[0].sql, /HAVING SUM\(usb\.normal_count \+ usb\.retain_count\) >= \?/);
  assert.deepEqual(queries[0].params, [30, 1]);
});

test('EXPIRED status queries zero live balances in selected combo scope', async () => {
  const { fastify, queries } = createMockFastify([{ user_id: 55 }]);

  const res = await resolveComboBalanceFilter(
    fastify,
    { comboPriceIds: '536,537', comboStatus: 'EXPIRED' },
    null,
    null
  );

  assert.equal(res.isEmpty, false);
  assert.deepEqual(res.allowedUserIds, [55]);
  assert.match(queries[0].sql, /usb\.service_price_id IN \(536,537\)/);
  assert.match(queries[0].sql, /HAVING SUM\(/);
});

test('NOT_OWNED status adds matching owners to excludedUserIds and subtracts from allowedUserIds', async () => {
  const { fastify } = createMockFastify([{ user_id: 10 }, { user_id: 40 }]);

  const res = await resolveComboBalanceFilter(
    fastify,
    { comboServiceIds: '31,127', comboStatus: 'NOT_OWNED' },
    [10, 20, 30],
    [5]
  );

  assert.equal(res.isEmpty, false);
  assert.deepEqual(res.allowedUserIds, [20, 30]);
  assert.deepEqual(res.excludedUserIds, [5, 10, 40]);
});

test('remaining turns promote default ALL_OWNED to LIVE automatically', async () => {
  const { fastify, queries } = createMockFastify([{ user_id: 99 }]);

  const res = await resolveComboBalanceFilter(
    fastify,
    { comboStatus: 'ALL_OWNED', comboRemainingMax: '1' },
    null,
    null
  );

  assert.equal(res.isEmpty, false);
  assert.deepEqual(res.allowedUserIds, [99]);
  assert.match(queries[0].sql, /service_group != 'LashesUnder'/);
  assert.match(queries[0].sql, /SUM\(usb\.normal_count \+ usb\.retain_count\) <= \?/);
  assert.deepEqual(queries[0].params, [1]);
});
