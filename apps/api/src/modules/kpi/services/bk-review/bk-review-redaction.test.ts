import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import { runWinAgFirstPrompt } from './bk-review-ai.service.js';
import {
  redactStaffEntryForViewer,
  validateStaffGuessPayload,
  type RawStaffEntryRecord,
} from './bk-review-redaction.js';

function createSampleRawEntry(overrides: Partial<RawStaffEntryRecord> = {}): RawStaffEntryRecord {
  return {
    id: 1,
    snapshotId: 10,
    crmStaffId: 55,
    legacyStaffId: 52648,
    staffName: 'Thúy Kiều',
    avatarUrl: null,
    staffTag: 'LEADER',
    metricsJson: {
      crmStaffId: 55,
      legacyStaffId: 52648,
      staffName: 'Thúy Kiều',
      staffTag: 'LEADER',
      kpiDoneTarget: 200,
      doneActual: 10,
      donePct: 5,
      incomingCount: 53,
      missedRatePct: 20,
      projectedDone: 52,
      bookingsNeeded: 185,
      plannedWorkDays: 27,
      workDaysElapsed: 3,
      workDaysRemaining: 24,
      dailyCallTarget: 90,
      actualCalls: 403,
      requiredCallsSoFar: 270,
      callCompliancePct: 149.3,
      actualPickups: 91,
      pickupRatePct: 22.6,
      actualBookings: 12,
      bookingPerDayActual: 4,
      bookingPer100Pickup: 13,
      dailyBookingNeededWorkday: 7.71,
      dailyDoneNeededWorkday: 7.92,
      dailyHappyCallTarget: 10,
      actualHappyCalls: 18,
      requiredHappyCallsSoFar: 30,
      happyCallCompliancePct: 60,
      happyCallRateOfPickupPct: 19.8,
      statusBadges: { calls: 'GOOD', conversion: 'WARNING', happyCall: 'CRITICAL' },
    },
    aiAnalysisJson: {
      summary: 'Cần nâng tỷ lệ Pickup và Happy Call.',
      strengths: ['Call đạt 149,3% định mức'],
      improvements: ['Pickup/Call mới đạt 22,6%; Happy Call 60% định mức'],
      solutions: [
        {
          rank: 1,
          title: 'Nghe lại cuộc gọi bắt máy chưa chốt lịch',
          actionDetail: 'Review 10 cuộc gọi Pickup dài > 45s chưa tạo lịch.',
          whyMatters: 'Vì chỉ cần tăng chuyển đổi thêm 4 BK/100 Pickup sẽ kéo sát nhịp 7.71 lịch/ngày.',
          expectedImpact: '+20 Booking/tuần',
          metricLink: 'Booking / 100 Pickup',
        },
      ],
    },
    aiStatus: 'READY',
    aiSource: 'WIN_AG',
    coachingStatus: 'PENDING_GUESS',
    openedAt: new Date(),
    staffGuessSolutionsJson: null,
    staffGuessReasoning: null,
    staffGuessSubmittedAt: null,
    aiGuessComparisonJson: null,
    qaHistoryJson: [],
    committedActionsJson: null,
    committedAt: null,
    lastRemindedAt: null,
    ...overrides,
  };
}

test('redactStaffEntryForViewer locks AI solutions for staff before guessing while showing strengths & improvements', () => {
  const lockedEntry = redactStaffEntryForViewer(createSampleRawEntry(), {
    isAdmin: false,
    crmStaffId: 55,
  });
  assert.equal(lockedEntry.solutionLocked, true);
  assert.equal(lockedEntry.aiSolutions, null);
  assert.deepEqual(lockedEntry.strengths, ['Call đạt 149,3% định mức']);
  assert.deepEqual(lockedEntry.improvements, ['Pickup/Call mới đạt 22,6%; Happy Call 60% định mức']);

  const unlockedEntry = redactStaffEntryForViewer(
    createSampleRawEntry({ staffGuessSubmittedAt: new Date(), coachingStatus: 'UNLOCKED' }),
    { isAdmin: false, crmStaffId: 55 }
  );
  assert.equal(unlockedEntry.solutionLocked, false);
  assert.equal(unlockedEntry.aiSolutions?.length, 1);

  const adminView = redactStaffEntryForViewer(createSampleRawEntry(), {
    isAdmin: true,
    crmStaffId: 1,
  });
  assert.equal(adminView.solutionLocked, false);
  assert.equal(adminView.aiSolutions?.length, 1);
});

test('validateStaffGuessPayload rejects trivial spam and accepts meaningful solutions', () => {
  const spam = validateStaffGuessPayload(['ok'], 'duoc');
  assert.equal(spam.ok, false);

  const tooShort = validateStaffGuessPayload(['Gọi thêm'], 'Cố gắng');
  assert.equal(tooShort.ok, false);

  const valid = validateStaffGuessPayload(
    ['Kiểm tra khung giờ gọi để tăng tỷ lệ Pickup và chốt giờ hẹn cụ thể ngay trong cuộc gọi'],
    'Do tỷ lệ Pickup/Call mới đạt 22.6% và cần 7.71 lịch mỗi ngày công.'
  );
  assert.equal(valid.ok, true);
});

test('runWinAgFirstPrompt prioritizes Zorin AG and falls back to Gemini when Zorin AG fails/offline', async () => {
  const fastify = { log: { warn: () => {} } } as unknown as FastifyInstance;

  const winAgRes = await runWinAgFirstPrompt(fastify, {
    prompt: 'test',
    title: 'test',
    winAgRunner: async () => '{"ok":true}',
    geminiRunner: async () => '{"fallback":true}',
  });
  assert.equal(winAgRes?.source, 'WIN_AG');
  assert.equal(winAgRes?.text, '{"ok":true}');

  const geminiFallbackRes = await runWinAgFirstPrompt(fastify, {
    prompt: 'test',
    title: 'test',
    winAgRunner: async () => {
      throw new Error('Zorin AG offline');
    },
    geminiRunner: async () => '{"fallback":true}',
  });
  assert.equal(geminiFallbackRes?.source, 'GEMINI_FALLBACK');
  assert.equal(geminiFallbackRes?.text, '{"fallback":true}');

  const noneRes = await runWinAgFirstPrompt(fastify, {
    prompt: 'test',
    title: 'test',
    winAgRunner: async () => null,
    geminiRunner: async () => null,
  });
  assert.equal(noneRes, null);
});

test('redactStaffEntryForViewer protects peer coaching answers from LEADER while exposing progress & metrics', () => {
  const peerEntry = createSampleRawEntry({
    id: 2,
    crmStaffId: 77,
    legacyStaffId: 52677,
    staffName: 'Bảo Minh',
    staffGuessSubmittedAt: new Date(),
    staffGuessSolutionsJson: ['Gọi lại khách khung 10h'],
    coachingStatus: 'COMMITTED',
    adminReviewStatus: 'APPROVED',
    adminCheerSticker: '🔥 Xuất sắc',
    committedActionsJson: ['Gọi 15 Happy Call'],
    committedAt: new Date(),
  });

  const leaderPeerView = redactStaffEntryForViewer(peerEntry, {
    isAdmin: false,
    roleTier: 'LEADER',
    crmStaffId: 55,
    legacyStaffId: 52648,
  });

  assert.equal(leaderPeerView.solutionLocked, true);
  assert.equal(leaderPeerView.aiSolutions, null);
  assert.equal(leaderPeerView.staffGuessSolutions, null);
  assert.equal(leaderPeerView.committedActions, null);
  assert.equal(leaderPeerView.coachingStatus, 'COMMITTED');
  assert.equal(leaderPeerView.adminReviewStatus, 'APPROVED');
  assert.equal(leaderPeerView.adminCheerSticker, '🔥 Xuất sắc');

  const adminView = redactStaffEntryForViewer(peerEntry, {
    isAdmin: true,
    roleTier: 'ADMIN',
    crmStaffId: 1,
  });
  assert.equal(adminView.solutionLocked, false);
  assert.equal(adminView.aiSolutions?.length, 1);
  assert.deepEqual(adminView.committedActions, ['Gọi 15 Happy Call']);
});
