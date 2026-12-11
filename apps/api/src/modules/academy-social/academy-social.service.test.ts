import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAccessAcademySocialRadar,
  isNonAdminAllowedDashboardPath,
  resolveMenuKeysForApiPath,
} from '@mos-lab/shared';
import {
  analyzeSocialQuestionWithAi,
  runDeterministicPreScore,
  sanitizeWingsCopy,
} from './academy-social-ai.service.js';
import {
  AcademySocialError,
  claimSocialQuestion,
  promoteQuestionToAcademyLead,
  selectRoundRobinAssignee,
} from './academy-social-queue.service.js';
import {
  discoverSocialCrawlSources,
  normalizeFacebookGroupUrl,
  normalizeThreadsProfileUrl,
  parseDuckDuckGoHtmlResults,
} from './academy-social-discovery.service.js';
import {
  claimPendingDiscoveryJob,
  clearPendingDiscoveryJobsForTest,
  completeDiscoveryJob,
  enqueueDiscoveryJob,
} from './academy-social-discovery-broker.js';
import { isValidWorkerToken } from './academy-social-worker.auth.js';

test('UI-010 Zero-Trust guards lock Social Radar web route & API endpoints to Admin by default', () => {
  assert.equal(
    isNonAdminAllowedDashboardPath('/dashboard/academy-leads/social-radar', { 'academy-customers': true }, 'telesales'),
    false
  );
  assert.equal(
    isNonAdminAllowedDashboardPath(
      '/dashboard/academy-leads/social-radar',
      { 'academy-lead-manager': true },
      'manager'
    ),
    false
  );
  assert.equal(isNonAdminAllowedDashboardPath('/dashboard/academy-leads/social-radar', {}, 'admin'), true);
  assert.equal(isNonAdminAllowedDashboardPath('/dashboard/academy-leads/social-radar', {}, 'super_admin'), true);

  assert.deepEqual(resolveMenuKeysForApiPath('/api/academy-social/questions'), ['__ADMIN_ONLY_DEFAULT__']);
  assert.deepEqual(resolveMenuKeysForApiPath('/api/academy-social/sources'), ['__ADMIN_ONLY_DEFAULT__']);
});

test('AI deterministic pre-scorer classifies Việt Kiều HOT intent, WARM technique, and NOISE spam', () => {
  const hotOverseas = runDeterministicPreScore({
    threadTitle: 'Sắp đi Mỹ định cư muốn tìm chỗ học nối mi cấp tốc',
    content: 'Mình còn 1 tháng nữa bay sang Mỹ, muốn hỏi học phí học nghề nối mi 1 kèm 1 ở đâu uy tín?',
  });
  assert.equal(hotOverseas.intentTier, 'HOT');
  assert.equal(hotOverseas.marketSegment, 'OVERSEAS_VIET');
  assert.ok(hotOverseas.intentScore >= 75);

  const warmTech = runDeterministicPreScore({
    content: 'Mọi người ơi sao keo nối mi của mình bị nhanh rụng và cay mắt quá ạ?',
  });
  assert.equal(warmTech.intentTier, 'WARM');
  assert.equal(warmTech.marketSegment, 'DOMESTIC');

  const noise = runDeterministicPreScore({
    content: 'Thanh lý giường nối mi và bán sỉ keo nối mi giá rẻ xả kho',
  });
  assert.equal(noise.intentTier, 'NOISE');
});

test('sanitizeWingsCopy replaces forbidden legacy terms with Wings Respectful Language', () => {
  const cleaned = sanitizeWingsCopy('Khóa học giúp thợ nối mi và thợ kỹ thuật nâng tay nghề như thợ lành nghề');
  assert.equal(/\bthợ\b/i.test(cleaned), false);
  assert.ok(cleaned.includes('Chuyên Viên Mi'));
  assert.ok(cleaned.includes('Nghệ Nhân Mi'));
});

test('selectRoundRobinAssignee rotates oldest lastAssignedAt and tie-breaks by openAssignedCount', () => {
  const picked = selectRoundRobinAssignee([
    { staffId: 10, lastAssignedAt: new Date('2026-12-10T01:00:00Z'), openAssignedCount: 1 },
    { staffId: 11, lastAssignedAt: new Date('2026-12-10T00:30:00Z'), openAssignedCount: 3 },
    { staffId: 12, lastAssignedAt: null, openAssignedCount: 2 },
  ]);
  assert.equal(picked, 12);

  const tieBreak = selectRoundRobinAssignee([
    { staffId: 10, lastAssignedAt: new Date('2026-12-10T01:00:00Z'), openAssignedCount: 3 },
    { staffId: 11, lastAssignedAt: new Date('2026-12-10T01:00:00Z'), openAssignedCount: 1 },
  ]);
  assert.equal(tieBreak, 11);
});

test('claimSocialQuestion rejects concurrent 2nd sales rep with 409 Conflict', async () => {
  const mockFastify = {
    prisma: {
      crm: {
        $transaction: async (fn: (tx: unknown) => Promise<number>) =>
          fn({
            crmSocialQuestion: {
              updateMany: async () => ({ count: 0 }),
            },
          }),
        crmSocialQuestion: {
          findUnique: async () => ({
            id: 99,
            status: 'CLAIMED',
            claimedByStaffId: 5,
            claimedByStaff: { displayName: 'Sale Minh Anh' },
          }),
        },
      },
    },
  };

  await assert.rejects(
    () => claimSocialQuestion(mockFastify as never, { id: 7, role: 'admin', displayName: 'Sale Lan' }, 99),
    (err: unknown) => err instanceof AcademySocialError && err.statusCode === 409
  );
});

test('promoteQuestionToAcademyLead is idempotent when already promoted', async () => {
  let txCalled = false;
  const mockQuestion = {
    id: 50,
    sourceId: 1,
    source: { id: 1, name: 'FB Group' },
    platform: 'FACEBOOK',
    externalPostId: 'fb-123',
    postUrl: 'https://facebook.com/groups/1/posts/123',
    threadTitle: 'Hỏi học nối mi',
    content: 'Muốn học nối mi',
    authorName: 'Thảo',
    authorHandle: null,
    authorProfileUrl: null,
    publishedAt: null,
    language: 'vi',
    marketSegment: 'DOMESTIC',
    intentTier: 'HOT',
    intentScore: 88,
    intentReason: null,
    aiSummary: null,
    aiDraftsJson: '[]',
    status: 'PROMOTED',
    assignedStaff: null,
    claimedByStaff: null,
    claimedAt: null,
    claimExpiresAt: null,
    slaDueAt: null,
    slaBreachedCount: 0,
    repliedAt: null,
    repliedByStaff: null,
    engagedAt: null,
    promotedLeadId: 777,
    promotedLead: { id: 777, name: 'Thảo', phone: '0901234567', status: 'NEW', revenueVnd: 0 },
    replyLogs: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockFastify = {
    prisma: {
      crm: {
        $transaction: async () => {
          txCalled = true;
        },
        crmSocialQuestion: {
          findUnique: async () => mockQuestion,
        },
      },
    },
  };

  const result = await promoteQuestionToAcademyLead(mockFastify as never, { id: 1, role: 'admin' }, 50, {
    name: 'Thảo',
  });

  assert.equal(txCalled, false);
  assert.equal(result.promotedLead?.id, 777);
});

test('isValidWorkerToken uses constant-time comparison and rejects invalid/missing tokens', () => {
  assert.equal(isValidWorkerToken('secret-123', 'secret-123'), true);
  assert.equal(isValidWorkerToken('secret-124', 'secret-123'), false);
  assert.equal(isValidWorkerToken(undefined, 'secret-123'), false);
  assert.equal(isValidWorkerToken('secret-123', null), false);
});

test('parseDuckDuckGoHtmlResults decodes uddg links and extracts titles and snippets', () => {
  const sampleHtml = `
    <div class="result">
      <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.facebook.com%2Fgroups%2Fhoinoimivn%2Fposts%2F123">Hội Nối Mi Việt Nam | Facebook</a>
      <a class="result__snippet">Cộng đồng hỏi đáp kỹ thuật nối mi và tìm chỗ học nghề uy tín.</a>
    </div>
  `;
  const hits = parseDuckDuckGoHtmlResults(sampleHtml);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].url, 'https://www.facebook.com/groups/hoinoimivn/posts/123');
  assert.equal(hits[0].title, 'Hội Nối Mi Việt Nam | Facebook');
  assert.ok(hits[0].snippet.includes('kỹ thuật nối mi'));
});

test('normalizeFacebookGroupUrl canonicalizes group URLs and rejects invalid paths', () => {
  assert.equal(
    normalizeFacebookGroupUrl('https://www.facebook.com/groups/hoinoimivn/posts/123456/?ref=share'),
    'https://www.facebook.com/groups/hoinoimivn'
  );
  assert.equal(normalizeFacebookGroupUrl('https://www.facebook.com/groups/feed/'), null);
  assert.equal(normalizeFacebookGroupUrl('https://www.youtube.com/watch?v=123'), null);
});

test('normalizeThreadsProfileUrl canonicalizes threads.com/net profile & post URLs and rejects invalid paths', () => {
  assert.equal(
    normalizeThreadsProfileUrl('https://www.threads.com/@wings.lashes/?hl=vi'),
    'https://www.threads.com/@wings.lashes'
  );
  assert.equal(
    normalizeThreadsProfileUrl('https://www.threads.net/@linh.lashdiary/post/C9abc123?xmt=AQF'),
    'https://www.threads.com/@linh.lashdiary'
  );
  assert.equal(normalizeThreadsProfileUrl('https://www.threads.com/login'), null);
  assert.equal(normalizeThreadsProfileUrl('https://www.instagram.com/@wings.lashes'), null);
});

test('discoverSocialCrawlSources marks already-added targets and returns valid candidates even if live fetch fails', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('<html></html>', { status: 200 })) as typeof fetch;

  try {
    const mockFastify = {
      prisma: {
        crm: {
          crmSocialCrawlSource: {
            findMany: async () => [
              { platform: 'TIKTOK', targetUrlOrQuery: 'học nối mi' },
              { platform: 'THREADS', targetUrlOrQuery: 'học nối mi' },
            ],
          },
        },
      },
    };

    const res = await discoverSocialCrawlSources(mockFastify as never, {
      keywords: ['học nối mi'],
      platforms: ['TIKTOK', 'THREADS', 'YOUTUBE', 'WEBSITE', 'BLOG'],
      marketSegment: 'DOMESTIC',
    });

    assert.ok(res.candidates.length >= 5);
    const tiktokCandidate = res.candidates.find((c) => c.platform === 'TIKTOK' && c.targetUrlOrQuery === 'học nối mi');
    assert.equal(tiktokCandidate?.alreadyAdded, true);
    const threadsCandidate = res.candidates.find(
      (c) => c.platform === 'THREADS' && c.targetUrlOrQuery === 'học nối mi'
    );
    assert.equal(threadsCandidate?.sourceType, 'THREADS_KEYWORD');
    assert.equal(threadsCandidate?.browserProfileName, 'threads-main');
    assert.equal(threadsCandidate?.alreadyAdded, true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('discovery broker queues a job for Win AG worker and resolves when result arrives', async () => {
  clearPendingDiscoveryJobsForTest();
  const { jobId, promise } = enqueueDiscoveryJob(
    {
      keywords: ['học nối mi'],
      platforms: ['FACEBOOK'],
      marketSegment: 'DOMESTIC',
      limitPerPlatform: 5,
    },
    5_000
  );

  const claimed = claimPendingDiscoveryJob();
  assert.ok(claimed);
  assert.equal(claimed.jobId, jobId);

  const ok = completeDiscoveryJob(jobId, {
    workerKey: 'win-ag-primary',
    candidates: [
      {
        candidateKey: 'fb-1',
        name: 'FB Group · Hội Học Nối Mi',
        platform: 'FACEBOOK',
        sourceType: 'FB_GROUP',
        targetUrlOrQuery: 'https://www.facebook.com/groups/1393224022073618',
        suggestedKeywords: ['học nối mi'],
        intervalMinutes: 25,
        priority: 90,
        browserProfileName: 'fb-main',
        snippet: 'Live FB Group',
        relevanceScore: 95,
        discoveryOrigin: 'LIVE_SEARCH',
      },
    ],
    warnings: [],
  });

  assert.equal(ok, true);
  const result = await promise;
  assert.equal(result?.candidates.length, 1);
  assert.equal(result?.candidates[0].targetUrlOrQuery, 'https://www.facebook.com/groups/1393224022073618');
});

test('canAccessAcademySocialRadar & route guard grant Vy Dao (manager) full access while keeping Zero-Trust for other managers', () => {
  assert.equal(canAccessAcademySocialRadar({ role: 'manager', username: 'vy.dao@wingslashes.com', email: null }), true);
  assert.equal(canAccessAcademySocialRadar({ role: 'manager', username: 'VY.DAO@WINGSLASHES.COM', email: null }), true);
  assert.equal(
    canAccessAcademySocialRadar({ role: 'manager', username: 'other.manager@wingslashes.com', email: null }),
    false
  );
  assert.equal(canAccessAcademySocialRadar({ role: 'admin', username: 'any', email: null }), true);

  assert.equal(
    isNonAdminAllowedDashboardPath('/dashboard/academy-leads/social-radar', {}, 'manager', ['ACADEMY'], false, {
      username: 'vy.dao@wingslashes.com',
      email: null,
    }),
    true
  );
  assert.equal(
    isNonAdminAllowedDashboardPath('/dashboard/academy-leads/social-radar', {}, 'manager', ['ACADEMY'], false, {
      username: 'other.manager@wingslashes.com',
      email: null,
    }),
    false
  );
});

test('analyzeSocialQuestionWithAi uses Win AG primary first and skips Gemini when Win AG succeeds', async () => {
  let geminiCalled = false;
  const legacyTerm = `${'th'}\u1ee3 mi`;
  const fakeFastify = { prisma: {}, log: { warn: () => {} } } as never;

  const result = await analyzeSocialQuestionWithAi(fakeFastify, {
    platform: 'FACEBOOK',
    threadTitle: 'Tìm chỗ học nối mi đi Mỹ',
    content: 'Mình sắp sang Mỹ muốn học nối mi cấp tốc thì học ở đâu uy tín ạ?',
    winAgRunner: async () =>
      `<thinking>Phân tích intent học nghề Việt kiều</thinking>\n\`\`\`json\n${JSON.stringify({
        intentTier: 'HOT',
        intentScore: 96,
        marketSegment: 'OVERSEAS_VIET',
        intentReason: 'Chuẩn bị sang Mỹ và hỏi địa chỉ học mi cấp tốc',
        aiSummary: `Học viên muốn trở thành ${legacyTerm} chuyên nghiệp trước khi bay`,
        drafts: [
          {
            angle: 'EXPERT',
            label: 'Chuyên gia chia sẻ',
            content: `Muốn làm ${legacyTerm} ở Mỹ thì nên học kỹ thuật tách sợi và xử lý keo theo độ ẩm.`,
            safetyNote: 'Chia sẻ chuyên môn thuần túy',
          },
          {
            angle: 'SEEDING',
            label: 'Seeding đồng cảm',
            content: 'Mình từng học khóa cấp tốc trước khi bay, thực hành mẫu thật rất chắc tay.',
            safetyNote: 'Trải nghiệm tự nhiên',
          },
        ],
      })}\n\`\`\``,
    geminiRunner: async () => {
      geminiCalled = true;
      return null;
    },
  });

  assert.equal(geminiCalled, false);
  assert.equal(result.aiSource, 'WIN_AG');
  assert.equal(result.intentTier, 'HOT');
  assert.equal(result.intentScore, 96);
  assert.equal(result.marketSegment, 'OVERSEAS_VIET');
  assert.ok(!result.aiSummary.toLowerCase().includes(legacyTerm));
  assert.ok(result.aiSummary.includes('Chuyên Viên Mi'));
  assert.ok(result.aiDrafts.some((d) => d.content.includes('Chuyên Viên Mi')));
});

test('analyzeSocialQuestionWithAi falls back to Gemini 2.5 Flash when Win AG fails or returns invalid JSON', async () => {
  const fakeFastify = { prisma: {}, log: { warn: () => {} } } as never;

  const result = await analyzeSocialQuestionWithAi(fakeFastify, {
    platform: 'TIKTOK',
    content: 'Keo nối mi nào bền cho người mới học ạ?',
    winAgRunner: async () => {
      throw new Error('Win AG bridge offline');
    },
    geminiRunner: async () =>
      JSON.stringify({
        intentTier: 'WARM',
        intentScore: 72,
        marketSegment: 'DOMESTIC',
        intentReason: 'Đang gặp vấn đề chọn keo nối mi',
        aiSummary: 'Cần tư vấn độ ẩm và tốc độ khô của keo',
        drafts: [
          { angle: 'EXPERT', label: 'Chuyên gia', content: 'Bạn kiểm tra độ ẩm phòng 45-55% nhé.', safetyNote: 'OK' },
          { angle: 'SOFT_DM', label: 'Kéo Inbox', content: 'Nhắn mình gửi bảng so sánh keo nhé.', safetyNote: 'OK' },
        ],
      }),
  });

  assert.equal(result.aiSource, 'GEMINI_FALLBACK');
  assert.equal(result.intentTier, 'WARM');
  assert.equal(result.intentScore, 72);
  assert.equal(result.aiDrafts.length, 2);
});

test('analyzeSocialQuestionWithAi falls back to deterministic KB when both Win AG and Gemini fail', async () => {
  const fakeFastify = { prisma: {}, log: { warn: () => {} } } as never;

  const result = await analyzeSocialQuestionWithAi(fakeFastify, {
    platform: 'YOUTUBE',
    content: 'Mình muốn hỏi khóa học nối mi hết bao nhiêu tiền?',
    winAgRunner: async () => 'not valid json',
    geminiRunner: async () => {
      throw new Error('Gemini 503');
    },
  });

  assert.equal(result.aiSource, 'DETERMINISTIC');
  assert.equal(result.intentTier, 'HOT');
  assert.equal(result.aiDrafts.length, 3);
});
