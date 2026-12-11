import type { FastifyInstance } from 'fastify';
import {
  SOCIAL_PLATFORMS,
  type CreateSocialCrawlSourceRequest,
  type SocialCrawlSourceDto,
  type SocialKnowledgeItemDto,
  type SocialPlatform,
  type SocialRadarKpiSummaryDto,
  type SocialWorkerHeartbeatRequest,
  type SocialWorkerNodeDto,
  type UpdateSocialCrawlSourceRequest,
  type UpsertSocialKnowledgeItemRequest,
} from '@mos-lab/shared';
import { invalidateSocialKnowledgeCache, sanitizeWingsCopy } from './academy-social-ai.service.js';
import { toSocialKnowledgeDto, toSocialSourceDto, toSocialWorkerNodeDto } from './academy-social-mappers.js';
import { ingestSocialWorkerBatch } from './academy-social-ingest.service.js';
import { AcademySocialError } from './academy-social-queue.service.js';
import { academySocialRealtimeHub } from './academy-social-realtime.hub.js';

const STARTER_SOURCES: Array<{
  name: string;
  platform: SocialPlatform;
  sourceType: string;
  targetUrlOrQuery: string;
  keywords: string[];
  intervalMinutes: number;
  priority: number;
  browserProfileName: string | null;
}> = [
  {
    name: 'FB Group · Hội Chia Sẻ Nghề Nối Mi Việt Nam',
    platform: 'FACEBOOK',
    sourceType: 'FB_GROUP',
    targetUrlOrQuery: 'https://www.facebook.com/groups/hoinoimivietnam',
    keywords: ['học nối mi', 'tìm chỗ học', 'keo nối mi', 'độ bền', 'tách mi'],
    intervalMinutes: 20,
    priority: 90,
    browserProfileName: 'fb-main',
  },
  {
    name: 'TikTok · Tìm kiếm câu hỏi học nghề nối mi',
    platform: 'TIKTOK',
    sourceType: 'TIKTOK_KEYWORD',
    targetUrlOrQuery: 'học nghề nối mi ở đâu uy tín',
    keywords: ['học nối mi', 'học phí', 'đi nước ngoài', 'mi thiết kế'],
    intervalMinutes: 30,
    priority: 85,
    browserProfileName: 'tiktok-main',
  },
  {
    name: 'Threads · Thảo luận & hỏi đáp học nghề nối mi',
    platform: 'THREADS',
    sourceType: 'THREADS_KEYWORD',
    targetUrlOrQuery: 'học nối mi ở đâu uy tín',
    keywords: ['học nối mi', 'tìm chỗ học', 'keo nối mi', 'độ bền', 'đi nước ngoài'],
    intervalMinutes: 30,
    priority: 84,
    browserProfileName: 'threads-main',
  },
  {
    name: 'YouTube · Hỏi đáp kỹ thuật & học nghề nối mi',
    platform: 'YOUTUBE',
    sourceType: 'YOUTUBE_QUERY',
    targetUrlOrQuery: 'hướng dẫn nối mi cho người mới học nghề',
    keywords: ['học nối mi', 'keo', 'tách mi', 'bị cay mắt', 'học ở đâu'],
    intervalMinutes: 30,
    priority: 80,
    browserProfileName: null,
  },
  {
    name: 'Web/Forum · Cộng đồng Làm Đẹp & Việt Kiều',
    platform: 'WEBSITE',
    sourceType: 'WEB_SEARCH',
    targetUrlOrQuery: 'site:webtretho.com OR site:reddit.com "học nối mi"',
    keywords: ['học nối mi', 'việt kiều', 'định cư', 'mở tiệm'],
    intervalMinutes: 60,
    priority: 75,
    browserProfileName: null,
  },
  {
    name: 'Blog · Tin tức & Hỏi đáp ngành Mi (RSS)',
    platform: 'BLOG',
    sourceType: 'WEB_RSS',
    targetUrlOrQuery: 'https://news.google.com/rss/search?q=h%E1%BB%8Dc+n%E1%BB%91i+mi&hl=vi&gl=VN&ceid=VN:vi',
    keywords: ['nối mi', 'đào tạo nối mi', 'kỹ thuật nối mi'],
    intervalMinutes: 60,
    priority: 65,
    browserProfileName: null,
  },
];

const STARTER_KNOWLEDGE_ITEMS: Array<{
  title: string;
  category: string;
  keywords: string;
  expertAnswer: string;
  softCtaHint: string;
}> = [
  {
    title: 'Xử lý độ bền & độ ẩm phòng cho keo nối mi',
    category: 'GLUE_RETENTION',
    keywords: 'keo noi mi, nhanh rung, do ben, do am, cay mat, nhay keo',
    expertAnswer:
      'Độ bền mi phụ thuộc 70% vào xử lý chân mi sạch dầu và độ ẩm phòng (lý tưởng 45-55%, nhiệt độ 22-25°C). Khi chấm keo chỉ lấy 1 hạt sương mỏng, đặt sợi trong vòng 1-2 giây trước khi keo se mặt và không miết chân sợi.',
    softCtaHint:
      'Nếu bạn cần bảng thông số độ ẩm cho từng dòng keo và khí hậu lạnh, nhắn mình gửi bản PDF tóm tắt nhé.',
  },
  {
    title: 'Lộ trình học nối mi cho người sắp định cư nước ngoài',
    category: 'OVERSEAS_CAREER',
    keywords: 'viet kieu, dinh cu, di my, di uc, nuoc ngoai, bay gap, cap toc',
    expertAnswer:
      'Người sắp bay nước ngoài nên học theo giáo trình thực chiến 1 kèm 1, tập trung tách mi chuẩn 1-1 không dính chân, làm quen cả mi Classic tự nhiên lẫn mi Volume/Thiết kế để đáp ứng gu khách Tây và khách Á, đồng thời thực hành nhiều trên mẫu thật.',
    softCtaHint:
      'Mình có lịch học tinh gọn dành riêng cho học viên sắp bay nước ngoài, cần mình gửi khung chương trình tham khảo nhé.',
  },
  {
    title: 'Tiêu chí chọn học viện nối mi uy tín cho người mới',
    category: 'COURSE_INFO',
    keywords: 'hoc o dau, tim cho hoc, hoc phi, trung tam, uy tin, nguoi moi',
    expertAnswer:
      'Khi chọn nơi học nghề Chuyên Viên Mi, bạn nên ưu tiên 4 tiêu chí: tỷ lệ thực hành trên mẫu thật >= 70%, giảng viên kèm sát sửa từng tư thế cầm nhíp, không giấu kỹ thuật pha keo và có bảo hành tay nghề sau khóa.',
    softCtaHint:
      'Nếu bạn muốn đi xem lớp thực tế hoặc test năng khiếu cầm nhíp miễn phí trước khi quyết định, nhắn mình hỗ trợ nhé.',
  },
];

export async function listSocialSources(fastify: FastifyInstance): Promise<SocialCrawlSourceDto[]> {
  const rows = await fastify.prisma.crm.crmSocialCrawlSource.findMany({
    include: { _count: { select: { questions: true } } },
    orderBy: [{ isActive: 'desc' }, { priority: 'desc' }, { id: 'asc' }],
  });
  return rows.map(toSocialSourceDto);
}

export async function createSocialSource(
  fastify: FastifyInstance,
  staffId: number,
  input: CreateSocialCrawlSourceRequest
): Promise<SocialCrawlSourceDto> {
  const name = String(input.name || '').trim();
  const targetUrlOrQuery = String(input.targetUrlOrQuery || '').trim();
  if (!name || !targetUrlOrQuery) {
    throw new AcademySocialError('Tên nguồn và URL/Từ khóa quét không được để trống.');
  }

  const row = await fastify.prisma.crm.crmSocialCrawlSource.create({
    data: {
      name: name.slice(0, 150),
      platform: input.platform,
      sourceType: input.sourceType,
      targetUrlOrQuery,
      keywordsJson: JSON.stringify((input.keywords || []).map((k) => k.trim()).filter(Boolean)),
      intervalMinutes: Math.max(5, Math.min(1440, Number(input.intervalMinutes) || 30)),
      isActive: input.isActive ?? true,
      priority: Math.max(1, Math.min(100, Number(input.priority) || 50)),
      browserProfileName: input.browserProfileName?.trim() || null,
      createdByStaffId: staffId,
    },
    include: { _count: { select: { questions: true } } },
  });
  return toSocialSourceDto(row);
}

export async function updateSocialSource(
  fastify: FastifyInstance,
  id: number,
  input: UpdateSocialCrawlSourceRequest
): Promise<SocialCrawlSourceDto> {
  const row = await fastify.prisma.crm.crmSocialCrawlSource.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: String(input.name).trim().slice(0, 150) } : {}),
      ...(input.platform !== undefined ? { platform: input.platform } : {}),
      ...(input.sourceType !== undefined ? { sourceType: input.sourceType } : {}),
      ...(input.targetUrlOrQuery !== undefined ? { targetUrlOrQuery: String(input.targetUrlOrQuery).trim() } : {}),
      ...(input.keywords !== undefined
        ? { keywordsJson: JSON.stringify(input.keywords.map((k) => k.trim()).filter(Boolean)) }
        : {}),
      ...(input.intervalMinutes !== undefined
        ? { intervalMinutes: Math.max(5, Math.min(1440, Number(input.intervalMinutes) || 30)) }
        : {}),
      ...(input.isActive !== undefined ? { isActive: Boolean(input.isActive) } : {}),
      ...(input.priority !== undefined ? { priority: Math.max(1, Math.min(100, Number(input.priority) || 50)) } : {}),
      ...(input.browserProfileName !== undefined
        ? { browserProfileName: input.browserProfileName?.trim() || null }
        : {}),
    },
    include: { _count: { select: { questions: true } } },
  });
  return toSocialSourceDto(row);
}

export async function deleteSocialSource(fastify: FastifyInstance, id: number): Promise<void> {
  await fastify.prisma.crm.crmSocialCrawlSource.delete({ where: { id } });
}

export async function listSocialKnowledgeItems(fastify: FastifyInstance): Promise<SocialKnowledgeItemDto[]> {
  const rows = await fastify.prisma.crm.crmSocialKnowledgeItem.findMany({
    orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
  });
  return rows.map(toSocialKnowledgeDto);
}

export async function upsertSocialKnowledgeItem(
  fastify: FastifyInstance,
  staffId: number,
  input: UpsertSocialKnowledgeItemRequest,
  id?: number
): Promise<SocialKnowledgeItemDto> {
  const title = sanitizeWingsCopy(String(input.title || '').trim()).slice(0, 200);
  const expertAnswer = sanitizeWingsCopy(String(input.expertAnswer || '').trim());
  if (!title || !expertAnswer) {
    throw new AcademySocialError('Tiêu đề và nội dung giải đáp chuyên môn không được để trống.');
  }

  const payload = {
    title,
    category: input.category,
    keywords: String(input.keywords || '')
      .trim()
      .slice(0, 500),
    expertAnswer,
    softCtaHint: input.softCtaHint ? sanitizeWingsCopy(input.softCtaHint.trim()) : null,
    isActive: input.isActive ?? true,
    updatedByStaffId: staffId,
  };

  const row = id
    ? await fastify.prisma.crm.crmSocialKnowledgeItem.update({ where: { id }, data: payload })
    : await fastify.prisma.crm.crmSocialKnowledgeItem.create({ data: payload });

  invalidateSocialKnowledgeCache();
  return toSocialKnowledgeDto(row);
}

export async function deleteSocialKnowledgeItem(fastify: FastifyInstance, id: number): Promise<void> {
  await fastify.prisma.crm.crmSocialKnowledgeItem.delete({ where: { id } });
  invalidateSocialKnowledgeCache();
}

export async function listWorkerNodes(fastify: FastifyInstance): Promise<SocialWorkerNodeDto[]> {
  const rows = await fastify.prisma.crm.crmSocialWorkerNode.findMany({
    orderBy: [{ lastHeartbeatAt: 'desc' }, { id: 'asc' }],
  });
  return rows.map(toSocialWorkerNodeDto);
}

export async function recordWorkerHeartbeat(
  fastify: FastifyInstance,
  input: SocialWorkerHeartbeatRequest
): Promise<SocialWorkerNodeDto> {
  const now = new Date();
  const flaggedProfile = input.profiles.find(
    (p) => p.status === 'CHECKPOINT_PAUSED' || p.status === 'EXPIRED' || p.status === 'ERROR'
  );
  const computedStatus = flaggedProfile ? 'ALERT' : input.status || 'ONLINE';
  const alertMessage =
    input.alertMessage ||
    (flaggedProfile
      ? `Profile ${flaggedProfile.profileName} (${flaggedProfile.platform}) gặp trạng thái ${flaggedProfile.status}: ${flaggedProfile.message || 'Cần kiểm tra đăng nhập trên Win AG.'}`
      : null);

  const row = await fastify.prisma.crm.crmSocialWorkerNode.upsert({
    where: { workerKey: input.workerKey },
    create: {
      workerKey: input.workerKey,
      displayName: input.displayName || input.workerKey,
      hostName: input.hostName || null,
      status: computedStatus,
      profilesJson: JSON.stringify(input.profiles || []),
      lastHeartbeatAt: now,
      lastAlertMessage: alertMessage,
    },
    update: {
      ...(input.displayName ? { displayName: input.displayName } : {}),
      ...(input.hostName ? { hostName: input.hostName } : {}),
      status: computedStatus,
      profilesJson: JSON.stringify(input.profiles || []),
      lastHeartbeatAt: now,
      lastAlertMessage: alertMessage,
    },
  });

  if (flaggedProfile) {
    academySocialRealtimeHub.publish({
      type: 'WORKER_ALERT',
      payload: {
        workerKey: row.workerKey,
        profileName: flaggedProfile.profileName,
        platform: flaggedProfile.platform,
        status: flaggedProfile.status,
        alertMessage,
      },
    });
  }

  return toSocialWorkerNodeDto(row);
}

export async function getSocialRadarKpiSummary(fastify: FastifyInstance): Promise<SocialRadarKpiSummaryDto> {
  const crm = fastify.prisma.crm;
  const [questions, replyLogs] = await Promise.all([
    crm.crmSocialQuestion.findMany({
      select: {
        id: true,
        platform: true,
        intentTier: true,
        status: true,
        repliedByStaffId: true,
        slaBreachedCount: true,
        promotedLead: { select: { id: true, status: true, revenueVnd: true } },
      },
    }),
    crm.crmSocialReplyLog.findMany({
      select: {
        staffId: true,
        engagementStatus: true,
        staff: { select: { id: true, displayName: true } },
        question: {
          select: {
            slaBreachedCount: true,
            promotedLead: { select: { status: true, revenueVnd: true } },
          },
        },
      },
    }),
  ]);

  const platformMap = new Map(
    SOCIAL_PLATFORMS.map((p) => [
      p,
      { platform: p, crawledCount: 0, hotCount: 0, repliedCount: 0, promotedCount: 0, revenueVnd: 0 },
    ])
  );

  let hotAndWarmTotal = 0;
  let repliedTotal = 0;
  let engagedTotal = 0;
  let promotedTotal = 0;
  let wonLeadCount = 0;
  let totalRevenueVnd = 0;

  for (const q of questions) {
    const pRow = platformMap.get(q.platform as SocialPlatform);
    if (pRow) pRow.crawledCount += 1;
    if (q.intentTier === 'HOT' || q.intentTier === 'WARM') hotAndWarmTotal += 1;
    if (q.intentTier === 'HOT' && pRow) pRow.hotCount += 1;
    if (['REPLIED', 'ENGAGED', 'PROMOTED'].includes(q.status)) {
      repliedTotal += 1;
      if (pRow) pRow.repliedCount += 1;
    }
    if (q.status === 'ENGAGED' || q.status === 'PROMOTED') engagedTotal += 1;
    if (q.status === 'PROMOTED' && q.promotedLead) {
      promotedTotal += 1;
      if (pRow) pRow.promotedCount += 1;
      const rev = Number(q.promotedLead.revenueVnd || 0);
      totalRevenueVnd += rev;
      if (pRow) pRow.revenueVnd += rev;
      if (q.promotedLead.status === 'WON') wonLeadCount += 1;
    }
  }

  const staffMap = new Map<
    number,
    {
      staffId: number;
      staffName: string;
      repliedCount: number;
      engagedCount: number;
      promotedCount: number;
      wonCount: number;
      revenueVnd: number;
      slaHitCount: number;
    }
  >();

  for (const log of replyLogs) {
    const entry = staffMap.get(log.staffId) ?? {
      staffId: log.staffId,
      staffName: log.staff?.displayName || `NV #${log.staffId}`,
      repliedCount: 0,
      engagedCount: 0,
      promotedCount: 0,
      wonCount: 0,
      revenueVnd: 0,
      slaHitCount: 0,
    };
    entry.repliedCount += 1;
    if ((log.question?.slaBreachedCount || 0) === 0) entry.slaHitCount += 1;
    if (log.engagementStatus === 'AUTHOR_REPLIED' || log.engagementStatus === 'DM_STARTED') entry.engagedCount += 1;
    if (log.question?.promotedLead) {
      entry.promotedCount += 1;
      entry.revenueVnd += Number(log.question.promotedLead.revenueVnd || 0);
      if (log.question.promotedLead.status === 'WON') entry.wonCount += 1;
    }
    staffMap.set(log.staffId, entry);
  }

  return {
    crawledTotal: questions.length,
    hotAndWarmTotal,
    repliedTotal,
    engagedTotal,
    promotedTotal,
    wonLeadCount,
    totalRevenueVnd,
    platformBreakdown: [...platformMap.values()],
    salesLeaderboard: [...staffMap.values()]
      .map((s) => ({
        staffId: s.staffId,
        staffName: s.staffName,
        repliedCount: s.repliedCount,
        engagedCount: s.engagedCount,
        promotedCount: s.promotedCount,
        wonCount: s.wonCount,
        revenueVnd: s.revenueVnd,
        slaHitRatePct: s.repliedCount > 0 ? Math.round((s.slaHitCount / s.repliedCount) * 100) : 100,
      }))
      .sort((a, b) => b.promotedCount - a.promotedCount || b.repliedCount - a.repliedCount),
  };
}

export async function seedStarterSocialRadarData(fastify: FastifyInstance, staffId: number) {
  const crm = fastify.prisma.crm;

  const existingSources = await crm.crmSocialCrawlSource.count();
  if (existingSources === 0) {
    for (const src of STARTER_SOURCES) {
      await createSocialSource(fastify, staffId, {
        name: src.name,
        platform: src.platform,
        sourceType: src.sourceType as CreateSocialCrawlSourceRequest['sourceType'],
        targetUrlOrQuery: src.targetUrlOrQuery,
        keywords: src.keywords,
        intervalMinutes: src.intervalMinutes,
        priority: src.priority,
        browserProfileName: src.browserProfileName,
      });
    }
  }

  const existingKb = await crm.crmSocialKnowledgeItem.count();
  if (existingKb === 0) {
    for (const item of STARTER_KNOWLEDGE_ITEMS) {
      await upsertSocialKnowledgeItem(fastify, staffId, {
        title: item.title,
        category: item.category as UpsertSocialKnowledgeItemRequest['category'],
        keywords: item.keywords,
        expertAnswer: item.expertAnswer,
        softCtaHint: item.softCtaHint,
        isActive: true,
      });
    }
  }

  const sampleBatch = await ingestSocialWorkerBatch(fastify, {
    workerKey: 'win-ag-demo-seed',
    items: [
      {
        platform: 'FACEBOOK',
        externalPostId: 'demo-fb-overseas-001',
        postUrl: 'https://www.facebook.com/groups/hoinoimivietnam/posts/100001',
        threadTitle: 'Sắp sang Mỹ diện bảo lãnh, muốn học nối mi cấp tốc ở đâu ổn ạ?',
        content:
          'Mọi người cho em hỏi em còn 6 tuần nữa bay sang Texas, muốn tìm chỗ học nghề nối mi 1 kèm 1 thực hành trên mẫu thật để qua đó làm luôn. Học phí khoảng bao nhiêu và có dạy cách canh keo theo thời tiết bên Mỹ không ạ?',
        authorName: 'Ngọc Thảo Nguyễn',
        authorHandle: 'thao.nguyen.usa',
        publishedAt: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
      },
      {
        platform: 'TIKTOK',
        externalPostId: 'demo-tt-tech-002',
        postUrl: 'https://www.tiktok.com/@lashdaily.vn/video/740000002',
        threadTitle: 'Bình luận hỏi về keo nối mi bị nhanh rụng',
        content:
          'Chị ơi sao em nối mi cho khách được 4 ngày đã rụng lả tả dù em chấm keo kỹ lắm rồi ạ? Có phải do độ ẩm phòng không chị?',
        authorName: 'Minh Anh Lash',
        authorHandle: '@minhanh.lash',
        publishedAt: new Date(Date.now() - 28 * 60 * 1000).toISOString(),
      },
      {
        platform: 'YOUTUBE',
        externalPostId: 'demo-yt-learn-003',
        postUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&lc=demo003',
        threadTitle: 'Comment video Hướng dẫn tách mi cho người mới',
        content:
          'Cô ơi người chưa biết gì về ngành làm đẹp, tay hơi run thì học khóa nối mi cơ bản mất bao lâu mới ra nghề được ạ?',
        authorName: 'Hồng Hạnh Trần',
        publishedAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
      },
      {
        platform: 'WEBSITE',
        externalPostId: 'demo-web-forum-004',
        postUrl: 'https://www.webtretho.com/f/hoc-nghe-noi-mi-co-de-xin-viec-khong',
        threadTitle: 'Xin review chỗ dạy nối mi uy tín cho người chuyển nghề',
        content:
          'Mình đang làm văn phòng muốn chuyển sang học nối mi để chủ động thời gian, mọi người gợi ý giúp mình học viện nào dạy kỹ không giấu nghề với.',
        authorName: 'Lan Phương 96',
        publishedAt: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
      },
      {
        platform: 'BLOG',
        externalPostId: 'demo-blog-retention-005',
        postUrl: 'https://beautynotes.vn/cach-giu-mi-ben-lau#comment-55',
        threadTitle: 'Bình luận bài viết Chăm sóc mi nối tại nhà',
        content: 'Bạn ơi mình mới tập tạo fan volume mà chân fan hay bị tòe, có mẹo nào giữ keo không bị bết không ạ?',
        authorName: 'Thuỳ Linh',
        publishedAt: new Date(Date.now() - 120 * 60 * 1000).toISOString(),
      },
      {
        platform: 'THREADS',
        externalPostId: 'demo-th-learn-006',
        postUrl: 'https://www.threads.com/@linh.lashdiary/post/demo006',
        threadTitle: 'Thảo luận tìm chỗ học nghề Chuyên Viên Mi cho người mới',
        content:
          'Mọi người ơi mình muốn chuyển sang học nối mi bài bản, nên chọn khóa học có thực hành trên mẫu thật bao nhiêu buổi thì đủ tự tin làm khách ạ?',
        authorName: 'Linh Lash Diary',
        authorHandle: '@linh.lashdiary',
        publishedAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
      },
    ],
  });

  return { seeded: true, ...sampleBatch };
}
