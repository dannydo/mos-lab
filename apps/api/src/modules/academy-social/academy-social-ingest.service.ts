import type { FastifyInstance } from 'fastify';
import { Prisma } from '../../generated/crm-client/index.js';
import {
  type ListSocialQuestionsParams,
  type ListSocialQuestionsResponse,
  type SocialWorkerIngestRequest,
  type SocialWorkerIngestResponse,
  removeVietnameseTones,
} from '@mos-lab/shared';
import { analyzeSocialQuestionWithAi } from './academy-social-ai.service.js';
import { SOCIAL_QUESTION_INCLUDE, toSocialQuestionDto } from './academy-social-mappers.js';
import {
  getOnlineSalesPresence,
  HOT_SLA_TTL_MS,
  reclaimExpiredSocialLocksAndSla,
  selectRoundRobinAssignee,
  type SocialActor,
} from './academy-social-queue.service.js';
import { academySocialRealtimeHub } from './academy-social-realtime.hub.js';

function buildQuestionSearchText(input: {
  platform: string;
  threadTitle?: string | null;
  content: string;
  authorName?: string | null;
  authorHandle?: string | null;
}): string {
  return removeVietnameseTones(
    [input.platform, input.threadTitle, input.content, input.authorName, input.authorHandle].filter(Boolean).join(' ')
  ).slice(0, 1000);
}

export async function ingestSocialWorkerBatch(
  fastify: FastifyInstance,
  input: SocialWorkerIngestRequest
): Promise<SocialWorkerIngestResponse> {
  const crm = fastify.prisma.crm;
  const now = new Date();
  const items = Array.isArray(input.items) ? input.items.slice(0, 50) : [];

  let created = 0;
  let duplicatesSkipped = 0;
  let noiseFiltered = 0;
  let hotAutoAssigned = 0;

  const onlinePresence = await getOnlineSalesPresence(fastify, now);
  const autoAssignPool = onlinePresence
    .filter((p) => p.acceptsHotAutoAssign)
    .map((p) => ({
      staffId: p.staffId,
      lastAssignedAt: p.lastAssignedAt ? new Date(p.lastAssignedAt) : null,
      openAssignedCount: p.openAssignedCount,
    }));

  const touchedSourceIds = new Set<number>();

  for (const rawItem of items) {
    const externalPostId = String(rawItem.externalPostId || '')
      .trim()
      .slice(0, 191);
    const content = String(rawItem.content || '').trim();
    const postUrl = String(rawItem.postUrl || '').trim();
    if (!externalPostId || !content || !postUrl) continue;

    const existing = await crm.crmSocialQuestion.findUnique({
      where: {
        platform_externalPostId: {
          platform: rawItem.platform,
          externalPostId,
        },
      },
      select: { id: true },
    });
    if (existing) {
      duplicatesSkipped += 1;
      continue;
    }

    const ai = await analyzeSocialQuestionWithAi(fastify, {
      platform: rawItem.platform,
      threadTitle: rawItem.threadTitle,
      content,
      authorName: rawItem.authorName,
    });

    if (ai.intentTier === 'NOISE') {
      noiseFiltered += 1;
      continue;
    }

    let assignedStaffId: number | null = null;
    let status = 'NEW';
    let slaDueAt: Date | null = null;

    if (ai.intentTier === 'HOT' && autoAssignPool.length > 0) {
      const picked = selectRoundRobinAssignee(autoAssignPool);
      if (picked) {
        assignedStaffId = picked;
        status = 'ASSIGNED';
        slaDueAt = new Date(now.getTime() + HOT_SLA_TTL_MS);
        hotAutoAssigned += 1;
        const poolEntry = autoAssignPool.find((p) => p.staffId === picked);
        if (poolEntry) {
          poolEntry.lastAssignedAt = now;
          poolEntry.openAssignedCount += 1;
        }
        await crm.crmSocialSalesPresence.updateMany({
          where: { staffId: picked },
          data: { lastAssignedAt: now },
        });
      }
    }

    const publishedAt = rawItem.publishedAt ? new Date(rawItem.publishedAt) : null;
    const createdRow = await crm.crmSocialQuestion.create({
      data: {
        sourceId: rawItem.sourceId ?? null,
        platform: rawItem.platform,
        externalPostId,
        postUrl,
        threadTitle: rawItem.threadTitle?.slice(0, 300) ?? null,
        content,
        authorName: rawItem.authorName?.slice(0, 150) ?? null,
        authorHandle: rawItem.authorHandle?.slice(0, 150) ?? null,
        authorProfileUrl: rawItem.authorProfileUrl ?? null,
        publishedAt: publishedAt && Number.isFinite(publishedAt.getTime()) ? publishedAt : null,
        language: rawItem.language || 'vi',
        marketSegment: ai.marketSegment,
        intentTier: ai.intentTier,
        intentScore: ai.intentScore,
        intentReason: ai.intentReason,
        aiSummary: ai.aiSummary,
        aiDraftsJson: JSON.stringify(ai.aiDrafts),
        status,
        assignedStaffId,
        slaDueAt,
        searchText: buildQuestionSearchText({
          platform: rawItem.platform,
          threadTitle: rawItem.threadTitle,
          content,
          authorName: rawItem.authorName,
          authorHandle: rawItem.authorHandle,
        }),
      },
      select: { id: true, intentTier: true, platform: true, assignedStaffId: true },
    });

    if (rawItem.sourceId) touchedSourceIds.add(rawItem.sourceId);
    created += 1;

    academySocialRealtimeHub.publish({
      type: 'QUESTION_INGESTED',
      questionId: createdRow.id,
      payload: {
        platform: createdRow.platform,
        intentTier: createdRow.intentTier,
        assignedStaffId: createdRow.assignedStaffId,
      },
    });
  }

  if (touchedSourceIds.size > 0) {
    await crm.crmSocialCrawlSource.updateMany({
      where: { id: { in: [...touchedSourceIds] } },
      data: { lastCrawledAt: now, lastError: null },
    });
  }

  if (created > 0) {
    await crm.crmSocialWorkerNode.upsert({
      where: { workerKey: input.workerKey },
      create: {
        workerKey: input.workerKey,
        displayName: input.workerKey,
        status: 'ONLINE',
        lastIngestAt: now,
        totalIngestedCount: created,
      },
      update: {
        lastIngestAt: now,
        totalIngestedCount: { increment: created },
      },
    });
  }

  return {
    received: items.length,
    created,
    duplicatesSkipped,
    noiseFiltered,
    hotAutoAssigned,
  };
}

export async function listSocialQuestions(
  fastify: FastifyInstance,
  actor: SocialActor,
  params: ListSocialQuestionsParams
): Promise<ListSocialQuestionsResponse> {
  await reclaimExpiredSocialLocksAndSla(fastify);

  const crm = fastify.prisma.crm;
  const page = Math.max(1, Math.floor(Number(params.page) || 1));
  const limit = Math.min(50, Math.max(10, Math.floor(Number(params.limit) || 25)));

  const clauses: Prisma.CrmSocialQuestionWhereInput[] = [];
  if (params.platform && params.platform !== 'ALL') clauses.push({ platform: params.platform });
  if (params.intentTier && params.intentTier !== 'ALL') clauses.push({ intentTier: params.intentTier });
  if (params.marketSegment && params.marketSegment !== 'ALL') clauses.push({ marketSegment: params.marketSegment });

  const statusFilter = params.status || 'OPEN';
  if (statusFilter === 'OPEN') {
    clauses.push({ status: { in: ['NEW', 'ASSIGNED', 'CLAIMED'] } });
  } else if (statusFilter === 'MINE') {
    clauses.push({
      OR: [
        { claimedByStaffId: actor.id, status: 'CLAIMED' },
        { assignedStaffId: actor.id, status: { in: ['ASSIGNED', 'CLAIMED'] } },
      ],
    });
  } else if (statusFilter !== 'ALL') {
    clauses.push({ status: statusFilter });
  }

  const search = String(params.search || '').trim();
  if (search) {
    const normalized = removeVietnameseTones(search);
    clauses.push({
      OR: [{ searchText: { contains: normalized } }, { content: { contains: search } }],
    });
  }

  const where: Prisma.CrmSocialQuestionWhereInput = clauses.length > 0 ? { AND: clauses } : {};
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [rows, total, totalOpen, hotOpen, warmOpen, myActiveCount, repliedToday, promotedTotal, onlineSales] =
    await Promise.all([
      crm.crmSocialQuestion.findMany({
        where,
        include: SOCIAL_QUESTION_INCLUDE,
        orderBy: [{ intentScore: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      crm.crmSocialQuestion.count({ where }),
      crm.crmSocialQuestion.count({ where: { status: { in: ['NEW', 'ASSIGNED', 'CLAIMED'] } } }),
      crm.crmSocialQuestion.count({ where: { status: { in: ['NEW', 'ASSIGNED', 'CLAIMED'] }, intentTier: 'HOT' } }),
      crm.crmSocialQuestion.count({ where: { status: { in: ['NEW', 'ASSIGNED', 'CLAIMED'] }, intentTier: 'WARM' } }),
      crm.crmSocialQuestion.count({
        where: {
          OR: [
            { claimedByStaffId: actor.id, status: 'CLAIMED' },
            { assignedStaffId: actor.id, status: 'ASSIGNED' },
          ],
        },
      }),
      crm.crmSocialQuestion.count({ where: { repliedAt: { gte: todayStart } } }),
      crm.crmSocialQuestion.count({ where: { status: 'PROMOTED' } }),
      getOnlineSalesPresence(fastify),
    ]);

  return {
    items: rows.map(toSocialQuestionDto),
    total,
    page,
    limit,
    counts: { totalOpen, hotOpen, warmOpen, myActiveCount, repliedToday, promotedTotal },
    onlineSales,
  };
}
