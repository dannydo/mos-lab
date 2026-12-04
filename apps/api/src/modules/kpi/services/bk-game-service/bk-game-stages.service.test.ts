import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { BkGameParticipant, BkGameStage } from '@mos-lab/shared';
import { fetchLiveScoresForWindow } from './bk-game-live-scores.js';
import { computeStageSummaryPure, shiftDateByCadence, validateThreePillars } from './bk-game-stages.service.js';

function makeParticipants(): BkGameParticipant[] {
  return [
    {
      id: 1,
      gameId: 100,
      staffId: 50670,
      staffName: 'Bích Phượng',
      betAmount: 0,
      score: 120,
      rewardAmount: 0,
      status: 'ACTIVE',
      optedIn: true,
      feePaid: true,
    },
    {
      id: 2,
      gameId: 100,
      staffId: 52648,
      staffName: 'Thuý Kiều',
      betAmount: 0,
      score: 105,
      rewardAmount: 0,
      status: 'ACTIVE',
      optedIn: true,
      feePaid: true,
    },
    {
      id: 3,
      gameId: 100,
      staffId: 52796,
      staffName: 'Quốc Khánh',
      betAmount: 0,
      score: 48,
      rewardAmount: 0,
      status: 'ACTIVE',
      optedIn: true,
      feePaid: true,
    },
  ];
}

function makeStages(): BkGameStage[] {
  return [
    {
      id: 11,
      gameId: 100,
      stageOrder: 1,
      name: 'Chặng 01 · Bờ Biển',
      themeKey: 'stage-1',
      targetScore: 50,
      rewardAmount: 100000,
      deadlineAt: '2026-12-06T23:59:59+07:00',
      penaltyType: 'FUN',
      penaltyDescription: 'Làm DJ',
      penaltyAmount: 0,
      penaltyCompleted: false,
      status: 'OPEN',
    },
    {
      id: 12,
      gameId: 100,
      stageOrder: 2,
      name: 'Chặng 02 · Học Viện',
      themeKey: 'stage-2',
      targetScore: 100,
      rewardAmount: 400000,
      deadlineAt: '2026-12-13T23:59:59+07:00',
      penaltyType: 'FUN',
      penaltyDescription: 'Làm BLV',
      penaltyAmount: 0,
      penaltyCompleted: false,
      status: 'OPEN',
    },
  ];
}

test('Independent stage unlock lets racer miss Stage 1 deadline and still earn full Stage 2 reward', () => {
  const participants = makeParticipants();
  const stages = makeStages();
  const now = new Date('2026-12-10T10:00:00+07:00'); // After C1 deadline (06/12), before C2 deadline (13/12)

  // At C1 deadline (06/12), Thuý Kiều only had 42 (< 50), so she misses C1 (100k).
  // By 10/12 ("now"), Thuý Kiều has 105 (>= 100), so she still earns full C2 (400k)!
  const scoresByCutoffKey = new Map<string, Map<number, number>>([
    [
      'deadline:11',
      new Map([
        [50670, 55],
        [52648, 42],
        [52796, 30],
      ]),
    ],
    [
      'now',
      new Map([
        [50670, 120],
        [52648, 105],
        [52796, 48],
      ]),
    ],
  ]);

  const summary = computeStageSummaryPure({
    stages,
    participants,
    scoresByCutoffKey,
    entryFee: 0,
    stageMode: 'PERSONAL_CUMULATIVE',
    progressionMode: 'INDEPENDENT',
    payoutMode: 'FULL_PER_ACHIEVER',
    now,
  });

  assert.equal(summary.totalMaxRewardPerPerson, 500000);
  assert.equal(summary.activeStageOrder, 2);

  const phuong = summary.participantSummaries.find((s) => s.staffId === 50670)!;
  const kieu = summary.participantSummaries.find((s) => s.staffId === 52648)!;
  const khanh = summary.participantSummaries.find((s) => s.staffId === 52796)!;

  assert.equal(phuong.stagesUnlocked, 2);
  assert.equal(phuong.totalEarnedReward, 500000);

  assert.equal(kieu.stagesUnlocked, 1);
  assert.equal(kieu.totalEarnedReward, 400000);

  assert.equal(khanh.stagesUnlocked, 0);
  assert.equal(khanh.totalEarnedReward, 0);
  assert.equal(khanh.isPenaltyRiskNow, true);
  assert.equal(phuong.isPenaltyRiskNow, false);
});

test('SEQUENTIAL_LOCK prevents unlocking Stage 2 when Stage 1 deadline was missed', () => {
  const participants = makeParticipants();
  const stages = makeStages();
  const now = new Date('2026-12-10T10:00:00+07:00');
  const scoresByCutoffKey = new Map<string, Map<number, number>>([
    [
      'deadline:11',
      new Map([
        [50670, 55],
        [52648, 42],
        [52796, 30],
      ]),
    ],
    [
      'now',
      new Map([
        [50670, 120],
        [52648, 105],
        [52796, 48],
      ]),
    ],
  ]);

  const summary = computeStageSummaryPure({
    stages,
    participants,
    scoresByCutoffKey,
    entryFee: 0,
    stageMode: 'PERSONAL_CUMULATIVE',
    progressionMode: 'SEQUENTIAL_LOCK',
    payoutMode: 'FULL_PER_ACHIEVER',
    now,
  });

  const kieu = summary.participantSummaries.find((s) => s.staffId === 52648)!;
  assert.equal(kieu.stagesUnlocked, 0);
  assert.equal(kieu.totalEarnedReward, 0);
});

test('SPLIT_POOL divides stage reward equally among achievers and exemptPenaltyIfTargetReached spares qualified racers', () => {
  const participants = makeParticipants().slice(0, 2); // scores 120 and 105
  const stages = makeStages();
  const now = new Date('2026-12-05T10:00:00+07:00');
  const scoresByCutoffKey = new Map<string, Map<number, number>>([
    [
      'now',
      new Map([
        [50670, 120],
        [52648, 105],
      ]),
    ],
  ]);

  const summary = computeStageSummaryPure({
    stages,
    participants,
    scoresByCutoffKey,
    entryRules: {
      summary: 'Đạt mốc miễn phạt',
      exemptPenaltyIfTargetReached: true,
    },
    entryFee: 0,
    stageMode: 'PERSONAL_CUMULATIVE',
    progressionMode: 'INDEPENDENT',
    payoutMode: 'SPLIT_POOL',
    now,
  });

  // Both racers cleared C1 (100k/2 = 50k) and C2 (400k/2 = 200k) -> 250k each, and nobody is flagged for penalty!
  const kieu = summary.participantSummaries.find((s) => s.staffId === 52648)!;
  assert.equal(kieu.totalEarnedReward, 250000);
  assert.equal(kieu.isPenaltyRiskNow, false);
});

test('validateThreePillars enforces Điều Kiện Tham Gia, Thưởng, and Hình Phạt when enforceThreePillars=true', () => {
  assert.throws(
    () =>
      validateThreePillars({
        title: 'Game Thiếu Điều Kiện',
        gameType: 'INDIVIDUAL',
        metricType: 'DONE',
        startDate: '2026-12-01T00:00:00Z',
        endDate: '2026-12-02T00:00:00Z',
        rewardPool: 100000,
        penaltyDescription: 'Mua trà sữa',
        enforceThreePillars: true,
      }),
    /Điều Kiện Tham Gia/
  );

  assert.throws(
    () =>
      validateThreePillars({
        title: 'Game Thiếu Hình Phạt',
        gameType: 'INDIVIDUAL',
        metricType: 'DONE',
        startDate: '2026-12-01T00:00:00Z',
        endDate: '2026-12-02T00:00:00Z',
        rewardPool: 100000,
        entryRulesConfig: { summary: 'Cả đội tham gia' },
        enforceThreePillars: true,
      }),
    /Hình Phạt/
  );

  assert.doesNotThrow(() =>
    validateThreePillars({
      title: 'Game Chuẩn 3 Trụ Cột',
      gameType: 'INDIVIDUAL',
      metricType: 'DONE',
      startDate: '2026-12-01T00:00:00Z',
      endDate: '2026-12-02T00:00:00Z',
      rewardPool: 100000,
      penaltyDescription: 'Làm DJ cuối ca',
      entryRulesConfig: { summary: 'Miễn phí, đạt 15 Done ăn thưởng' },
      enforceThreePillars: true,
    })
  );
});

test('shiftDateByCadence shifts DAILY (+1d), WEEKLY (+7d), and MONTHLY (+1m with end-of-month clamping)', () => {
  const daily = shiftDateByCadence(new Date('2026-12-04T00:00:00Z'), 'DAILY', 86_400_000);
  assert.equal(daily.toISOString(), '2026-12-05T00:00:00.000Z');

  const weekly = shiftDateByCadence(new Date('2026-12-07T00:00:00Z'), 'WEEKLY', 7 * 86_400_000);
  assert.equal(weekly.toISOString(), '2026-12-14T00:00:00.000Z');

  const monthly = shiftDateByCadence(new Date('2026-01-31T00:00:00Z'), 'MONTHLY', 30 * 86_400_000);
  assert.equal(monthly.toISOString(), '2026-02-28T00:00:00.000Z');
});

test('fetchLiveScoresForWindow DONE metric aligns with done-leaderboard SSOT (report_order + CheckOut/total_price)', async () => {
  let capturedSql = '';
  const fakeFastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          capturedSql = sql;
          return [{ staffId: 50670, metricCount: 18 }];
        },
      },
    },
  } as unknown as FastifyInstance;

  const map = await fetchLiveScoresForWindow(
    fakeFastify,
    'DONE',
    new Date('2026-12-01T00:00:00+07:00'),
    new Date('2026-12-06T23:59:59+07:00'),
    [50670],
    ''
  );

  assert.equal(map.get(50670), 18);
  assert.equal(capturedSql.includes('LEFT JOIN report_order ro ON ro.order_id = o.id'), true);
  assert.equal(capturedSql.includes("o.order_state IN ('Completed', 'CheckOut')"), true);
  assert.equal(capturedSql.includes('ro.actual_booking_date_start IS NOT NULL'), true);
  assert.equal(capturedSql.includes('o.total_price > 0'), true);
});
