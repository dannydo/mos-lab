import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTouchpointSelects, extractTouchpointCounts } from './customer-stats-helpers.js';

test('buildTouchpointSelects handles dotted/hyphenated production LoCa keys without raw key SQL interpolation', () => {
  const prodTouchpoints = [
    { key: 'now', label: 'Chạm 24h', daysMin: 1, daysMax: 1 },
    { key: 'K.1-10', label: 'K.1-10', daysMin: 1, daysMax: 10 },
    { key: 'K.11-20', label: 'K.11-20', daysMin: 11, daysMax: 20 },
    { key: 'K.21-30', label: 'K.21-30', daysMin: 21, daysMax: 30 },
    { key: 'K.31-40', label: 'K.31-40', daysMin: 31, daysMax: 40 },
    { key: 'K.41-50', label: 'K.41-50', daysMin: 41, daysMax: 50 },
    { key: 'Cus', label: 'Cus.10', daysMin: 10, daysMax: 10 },
  ];

  const { sql, aliasEntries } = buildTouchpointSelects(prodTouchpoints, 'is_combo_live = 1 AND ');

  assert.equal(aliasEntries.length, prodTouchpoints.length);
  assert.doesNotMatch(sql, /\.1-10|K\.1-10|K\.11-20|K\.21-30|K\.31-40|K\.41-50/);
  assert.match(sql, /SUM\(CASE WHEN is_combo_live = 1 AND daysSinceLastVisit = 1 THEN 1 ELSE 0 END\) as `tp_0`/);
  assert.match(
    sql,
    /SUM\(CASE WHEN is_combo_live = 1 AND daysSinceLastVisit BETWEEN 1 AND 10 THEN 1 ELSE 0 END\) as `tp_1`/
  );
  assert.match(sql, /SUM\(CASE WHEN is_combo_live = 1 AND daysSinceLastVisit = 10 THEN 1 ELSE 0 END\) as `tp_6`/);

  const counts = extractTouchpointCounts(
    { tp_0: 12n, tp_1: '45', tp_2: 8, tp_3: 0, tp_4: null, tp_5: undefined, tp_6: 3 },
    aliasEntries
  );

  assert.deepEqual(counts, {
    now: 12,
    'K.1-10': 45,
    'K.11-20': 8,
    'K.21-30': 0,
    'K.31-40': 0,
    'K.41-50': 0,
    Cus: 3,
  });
});

test('buildTouchpointSelects isolates malicious/special characters from SQL and maps counts back safely', () => {
  const maliciousTouchpoints = [
    { key: 'bad`key; DROP TABLE user;--', daysMin: 5, daysMax: 9 },
    { key: 'Chạm đặc biệt 123', daysMin: 14, daysMax: 14 },
  ];

  const { sql, aliasEntries } = buildTouchpointSelects(maliciousTouchpoints);

  assert.doesNotMatch(sql, /DROP TABLE|bad`key|;|--|Chạm đặc biệt/);
  assert.match(sql, /as `tp_0`/);
  assert.match(sql, /as `tp_1`/);

  const counts = extractTouchpointCounts({ tp_0: 7, tp_1: 19 }, aliasEntries);
  assert.deepEqual(counts, {
    'bad`key; DROP TABLE user;--': 7,
    'Chạm đặc biệt 123': 19,
  });
});

test('buildTouchpointSelects normalizes bounds and skips invalid or empty touchpoint entries', () => {
  const { sql, aliasEntries } = buildTouchpointSelects([
    { key: '', daysMin: 1, daysMax: 5 },
    { key: '   ', daysMin: 2, daysMax: 3 },
    { key: 'bad_nan', daysMin: Number.NaN, daysMax: 10 },
    { key: 'bad_str', daysMin: 'abc', daysMax: 10 },
    { key: 'reversed', daysMin: 30, daysMax: 15 },
    { key: 'equal_bounds', daysMin: 7.9, daysMax: 7.1 },
  ]);

  assert.equal(aliasEntries.length, 2);
  assert.match(sql, /BETWEEN 15 AND 30 THEN 1 ELSE 0 END\) as `tp_0`/);
  assert.match(sql, /daysSinceLastVisit = 7 THEN 1 ELSE 0 END\) as `tp_1`/);
  assert.doesNotMatch(sql, /NaN|bad_nan|bad_str/);

  const empty = buildTouchpointSelects([]);
  assert.deepEqual(empty, { sql: '', aliasEntries: [] });
});
