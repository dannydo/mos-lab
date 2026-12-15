process.env.NODE_ENV = 'test';

import assert from 'node:assert/strict';
import test from 'node:test';
import type { SafeAny } from '@mos-lab/shared';
import {
  buildBkReportContextText,
  runAutoDiagnosticBkTools,
  type BkLeaderboardDeps,
} from './bk-report-agent.service.js';
import { buildScreenContextText } from './screen-context.formatter.js';
import { generateAssistantFallback } from './ai.service.js';
import { PostHubService } from '../post-hub/post-hub.service.js';

function createKhaiScenarioDeps(): Partial<BkLeaderboardDeps> {
  return {
    getDoneLeaderboard: async (_fastify, opts) => {
      const isPrev = String(opts?.dateFrom || '').startsWith('2026-11');
      return {
        leaderboard: isPrev
          ? []
          : [
              {
                rank: 1,
                bookerId: 11,
                displayName: 'Bích Phượng',
                store: 'DT',
                doneCount: 63,
                singleDoneCount: 45,
                comboLiveDoneCount: 18,
                newCustomerDoneCount: 12,
                missedCount: 4,
                doneRatePercent: 94,
                missedRatePercent: 6,
                basicBonus: 0,
                promoBonus: 0,
                milestoneBonus: 0,
                penaltyBonus: 0,
                totalDoneBonus: 0,
              },
              {
                rank: 2,
                bookerId: 12,
                displayName: 'Quốc Khánh',
                store: 'EP',
                doneCount: 51,
                singleDoneCount: 40,
                comboLiveDoneCount: 11,
                newCustomerDoneCount: 10,
                missedCount: 5,
                doneRatePercent: 91,
                missedRatePercent: 9,
                basicBonus: 0,
                promoBonus: 0,
                milestoneBonus: 0,
                penaltyBonus: 0,
                totalDoneBonus: 0,
              },
              {
                rank: 3,
                bookerId: 13,
                displayName: 'Thuý Kiều',
                store: 'DT',
                doneCount: 26,
                singleDoneCount: 20,
                comboLiveDoneCount: 6,
                newCustomerDoneCount: 5,
                missedCount: 3,
                doneRatePercent: 89,
                missedRatePercent: 11,
                basicBonus: 0,
                promoBonus: 0,
                milestoneBonus: 0,
                penaltyBonus: 0,
                totalDoneBonus: 0,
              },
              {
                rank: 4,
                bookerId: 14,
                displayName: 'Ngọc Hân',
                store: 'EP',
                doneCount: 11,
                singleDoneCount: 9,
                comboLiveDoneCount: 2,
                newCustomerDoneCount: 3,
                missedCount: 2,
                doneRatePercent: 85,
                missedRatePercent: 15,
                basicBonus: 0,
                promoBonus: 0,
                milestoneBonus: 0,
                penaltyBonus: 0,
                totalDoneBonus: 0,
              },
              {
                rank: 5,
                bookerId: 15,
                displayName: 'Phương Lan',
                store: 'DT',
                doneCount: 2,
                singleDoneCount: 2,
                comboLiveDoneCount: 0,
                newCustomerDoneCount: 1,
                missedCount: 1,
                doneRatePercent: 66.7,
                missedRatePercent: 33.3,
                basicBonus: 0,
                promoBonus: 0,
                milestoneBonus: 0,
                penaltyBonus: 0,
                totalDoneBonus: 0,
              },
              {
                rank: 6,
                bookerId: 16,
                displayName: 'Đào Trần Vũ Vy',
                store: 'DT',
                doneCount: 0,
                singleDoneCount: 0,
                comboLiveDoneCount: 0,
                newCustomerDoneCount: 0,
                missedCount: 0,
                doneRatePercent: 0,
                missedRatePercent: 0,
                basicBonus: 0,
                promoBonus: 0,
                milestoneBonus: 0,
                penaltyBonus: 0,
                totalDoneBonus: 0,
              },
            ],
        summary: {
          totalDone: isPrev ? 124 : 153,
          avgDoneRate: 90.2,
          totalDoneBonus: 1_250_000,
          totalSingleDone: isPrev ? 95 : 116,
          totalComboLiveDone: isPrev ? 29 : 37,
          totalNewCustomerDone: isPrev ? 25 : 31,
          avgNewCustomerRate: 20.3,
          totalComboSold: isPrev ? 4 : 7,
          singleToComboRate: 6.0,
        },
      };
    },
    getRevenueLeaderboard: async (_fastify, opts) => {
      const isPrev = String(opts?.dateFrom || '').startsWith('2026-11');
      return {
        leaderboard: isPrev
          ? []
          : [
              {
                rank: 1,
                bookerId: 11,
                displayName: 'Bích Phượng',
                store: 'DT',
                completedOrdersCount: 63,
                singleRevenue: 30_000_000,
                comboRevenue: 14_310_000,
                totalRevenue: 44_310_000,
                commissionRate: 2,
                totalCommissionBonus: 886_200,
              },
              {
                rank: 2,
                bookerId: 12,
                displayName: 'Quốc Khánh',
                store: 'EP',
                completedOrdersCount: 51,
                singleRevenue: 20_830_000,
                comboRevenue: 10_000_000,
                totalRevenue: 30_830_000,
                commissionRate: 2,
                totalCommissionBonus: 616_600,
              },
              {
                rank: 3,
                bookerId: 13,
                displayName: 'Thuý Kiều',
                store: 'DT',
                completedOrdersCount: 26,
                singleRevenue: 8_720_000,
                comboRevenue: 0,
                totalRevenue: 8_720_000,
                commissionRate: 1,
                totalCommissionBonus: 87_200,
              },
              {
                rank: 4,
                bookerId: 14,
                displayName: 'Ngọc Hân',
                store: 'EP',
                completedOrdersCount: 11,
                singleRevenue: 6_150_000,
                comboRevenue: 4_000_000,
                totalRevenue: 10_150_000,
                commissionRate: 1,
                totalCommissionBonus: 101_500,
              },
              {
                rank: 5,
                bookerId: 15,
                displayName: 'Phương Lan',
                store: 'DT',
                completedOrdersCount: 2,
                singleRevenue: 520_000,
                comboRevenue: 0,
                totalRevenue: 520_000,
                commissionRate: 0,
                totalCommissionBonus: 0,
              },
              {
                rank: 6,
                bookerId: 16,
                displayName: 'Đào Trần Vũ Vy',
                store: 'DT',
                completedOrdersCount: 0,
                singleRevenue: 0,
                comboRevenue: 0,
                totalRevenue: 0,
                commissionRate: 0,
                totalCommissionBonus: 0,
              },
            ],
        summary: {
          completedOrdersCount: isPrev ? 124 : 153,
          totalRevenue: isPrev ? 73_000_000 : 94_530_000,
          totalCommissionBonus: isPrev ? 1_200_000 : 1_691_500,
        },
      };
    },
    getBookingLeaderboard: async (_fastify, opts) => {
      const isPrev = String(opts?.dateFrom || '').startsWith('2026-11');
      return {
        leaderboard: [],
        summary: {
          totalBookings: isPrev ? 190 : 240,
          doneBookings: isPrev ? 124 : 153,
          missedBookings: 18,
          conversionRate: 63.8,
          totalCalls: 1420,
          totalPickups: 690,
        },
      };
    },
  };
}

test('buildBkReportContextText injects live 12/2026 metrics, AOV, Top-2 concentration, and coaching alert', async () => {
  const deps = createKhaiScenarioDeps();
  const fastifyStub = { prisma: { legacy: {} } } as SafeAny;
  const ctxText = await buildBkReportContextText(
    fastifyStub,
    {
      pathname: '/dashboard/bk',
      module: 'bk-report',
      moduleLabel: 'Báo cáo BK',
      activeTab: 'revenue',
      periodLabel: 'Tháng 12/2026',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
      comparisonMode: 'month',
      userName: 'Nguyễn Quang Khải',
    },
    'Đánh giá và báo cáo tình hình đặt lịch của đội Booking nhé.',
    deps
  );

  assert.ok(ctxText.includes('<LIVE_BK_REPORT_CONTEXT'));
  assert.ok(ctxText.includes('Tổng Done: 153'));
  assert.ok(ctxText.includes('+23.4%'));
  assert.ok(ctxText.includes('94.53M'));
  assert.ok(ctxText.includes('+29.5%'));
  assert.ok(ctxText.includes('Doanh thu tăng nhanh hơn sản lượng Done'));
  assert.ok(ctxText.includes('Bích Phượng'));
  assert.ok(ctxText.includes('Quốc Khánh'));
  assert.ok(ctxText.includes('Ngọc Hân'));
  assert.ok(ctxText.includes('Đào Trần Vũ Vy'));
  assert.ok(ctxText.includes('Top 2 (Bích Phượng & Quốc Khánh)'));

  const tools = await runAutoDiagnosticBkTools({
    fastify: fastifyStub,
    context: {
      pathname: '/dashboard/bk',
      module: 'bk-report',
      periodLabel: 'Tháng 12/2026',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
    },
    message: 'Đánh giá và báo cáo tình hình đặt lịch của đội Booking nhé.',
    depsOverride: deps,
  });

  assert.equal(tools.length, 1);
  assert.equal(tools[0].toolName, 'BK_REPORT_SNAPSHOT');
  assert.ok(tools[0].summary.includes('153 Done'));
  assert.ok(tools[0].summary.includes('94.53M'));
});

test('generateAssistantFallback builds rich BK executive report with tables & actions (never claims missing data)', async () => {
  const deps = createKhaiScenarioDeps();
  const fastifyStub = { prisma: { legacy: {} } } as SafeAny;
  const ctx = {
    pathname: '/dashboard/bk',
    module: 'bk-report',
    moduleLabel: 'Báo cáo BK',
    activeTab: 'revenue',
    periodLabel: 'Tháng 12/2026',
    dateFrom: '2026-12-01',
    dateTo: '2026-12-31',
    userName: 'Nguyễn Quang Khải',
  };
  const liveBkReportText = await buildBkReportContextText(
    fastifyStub,
    ctx,
    'Đánh giá và báo cáo tình hình đặt lịch của đội Booking nhé.',
    deps
  );

  const response = generateAssistantFallback(
    'Đánh giá và báo cáo tình hình đặt lịch của đội Booking nhé.',
    ctx,
    '',
    '',
    liveBkReportText,
    ''
  );

  assert.ok(!response.content.includes('chưa có dữ liệu Booking live'));
  assert.ok(response.content.includes('153'));
  assert.ok(response.content.includes('94.53M'));
  assert.ok(response.content.includes('| Nhân sự | Done | Doanh thu Net |'));
  assert.ok(response.content.includes('Bích Phượng'));
  assert.ok(response.content.includes('Ngọc Hân'));
  assert.ok(response.content.includes('Đào Trần Vũ Vy'));
  assert.ok(response.content.includes('Nguồn dữ liệu'));
  assert.ok(response.suggestedActions?.some((a) => a.type === 'BK_NAVIGATE_TAB'));
});

test('buildScreenContextText formats workspaceSnapshot and screenSnapshot within size bounds', () => {
  const text = buildScreenContextText({
    pathname: '/dashboard/post-hub',
    module: 'post-hub',
    moduleLabel: 'Chiến Thần Post Hub',
    activeTab: 'submissions',
    periodLabel: 'Tháng 12/2026',
    workspaceSnapshot: { pendingCount: 12, approvedCount: 45 },
    screenSnapshot: {
      capturedAt: '2026-12-15T06:00:00.000Z',
      title: 'Chiến Thần Post Hub',
      kpis: [{ label: 'Chờ duyệt', value: '12 bài', delta: '+4 hôm nay' }],
      tables: [{ title: 'Top đóng góp', headers: ['Nhân sự', 'Banana'], rows: [['Khải', '120']] }],
    },
  });

  assert.ok(text.includes('<LIVE_SCREEN_CONTEXT'));
  assert.ok(text.includes('pendingCount: 12'));
  assert.ok(text.includes('| Nhân sự | Banana |'));
  assert.ok(text.includes('| Khải | 120 |'));
  assert.ok(text.length <= 4_600);
});

test('PostHubService.getAgentRawData aggregates status counts, platform split, and pending queue', async () => {
  const mockCrm: SafeAny = {
    crmSocialPostSubmission: {
      count: async ({ where }: SafeAny) => {
        if (where.reviewStatus === 'PENDING') return 5;
        if (where.reviewStatus === 'APPROVED') return 20;
        if (where.reviewStatus === 'NEEDS_REVIEW') return 2;
        if (where.reviewStatus === 'REJECTED') return 1;
        return 0;
      },
      findMany: async () => [
        {
          id: 91,
          staffId: 6,
          sourceAuthorName: 'Khải',
          channel: 'Facebook Group',
          sourceUrl: 'https://facebook.com/groups/1/posts/1',
          postedAt: new Date('2026-12-15T05:00:00Z'),
          reviewStatus: 'PENDING',
          staff: { displayName: 'Nguyễn Quang Khải', avatarUrl: null },
        },
        {
          id: 90,
          staffId: 8,
          sourceAuthorName: 'Lan',
          channel: 'TikTok Video',
          sourceUrl: 'https://www.tiktok.com/@wings/video/1',
          postedAt: new Date('2026-12-15T04:00:00Z'),
          reviewStatus: 'APPROVED',
          staff: { displayName: 'Phương Lan', avatarUrl: null },
        },
      ],
    },
    crmConfig: {
      findUnique: async () => null,
    },
  };

  const raw = await PostHubService.getAgentRawData(mockCrm, { period: 'MONTH', limit: 5 });
  assert.deepEqual(raw.countsByStatus, { pending: 5, approved: 20, needsReview: 2, rejected: 1 });
  assert.equal(raw.countsByPlatform.facebook, 1);
  assert.equal(raw.countsByPlatform.tiktok, 1);
  assert.equal(raw.recentPendingQueue.length, 1);
  assert.equal(raw.recentPendingQueue[0].id, 91);
  assert.equal(raw.recentPendingQueue[0].platform, 'FACEBOOK');
});
