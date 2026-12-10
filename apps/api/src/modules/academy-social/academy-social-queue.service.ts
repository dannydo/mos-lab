import type { FastifyInstance } from 'fastify';
import {
  type PromoteSocialQuestionRequest,
  type SocialQuestionDto,
  type SocialSalesPresenceDto,
  type SubmitSocialReplyRequest,
  type UpdateSocialEngagementRequest,
} from '@mos-lab/shared';
import {
  buildAcademyLeadSearchText,
  normalizeAcademyPhone,
  parseAcademyIctDate,
} from '../academy-sales/sales/academy-sales-helpers.js';
import { analyzeSocialQuestionWithAi, sanitizeWingsCopy } from './academy-social-ai.service.js';
import { SOCIAL_QUESTION_INCLUDE, toSocialQuestionDto } from './academy-social-mappers.js';
import { academySocialRealtimeHub } from './academy-social-realtime.hub.js';

export const CLAIM_LOCK_TTL_MS = 15 * 60 * 1000;
export const HOT_SLA_TTL_MS = 15 * 60 * 1000;
export const PRESENCE_ACTIVE_WINDOW_MS = 3 * 60 * 1000;

export class AcademySocialError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400
  ) {
    super(message);
    this.name = 'AcademySocialError';
  }
}

export interface SocialActor {
  id: number;
  role: string;
  displayName?: string;
  email?: string;
}

/**
 * Pure Round-Robin selector for HOT questions among online sales staff.
 */
export function selectRoundRobinAssignee(
  candidates: Array<{ staffId: number; lastAssignedAt: Date | null; openAssignedCount: number }>
): number | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => {
    const aTime = a.lastAssignedAt ? a.lastAssignedAt.getTime() : 0;
    const bTime = b.lastAssignedAt ? b.lastAssignedAt.getTime() : 0;
    if (aTime !== bTime) return aTime - bTime;
    if (a.openAssignedCount !== b.openAssignedCount) return a.openAssignedCount - b.openAssignedCount;
    return a.staffId - b.staffId;
  });
  return sorted[0]?.staffId ?? null;
}

export async function getOnlineSalesPresence(
  fastify: FastifyInstance,
  now = new Date()
): Promise<SocialSalesPresenceDto[]> {
  const threshold = new Date(now.getTime() - PRESENCE_ACTIVE_WINDOW_MS);
  const rows = await fastify.prisma.crm.crmSocialSalesPresence.findMany({
    where: { isOnline: true, lastSeenAt: { gte: threshold } },
    include: { staff: { select: { id: true, displayName: true, role: true } } },
    orderBy: [{ lastAssignedAt: 'asc' }, { staffId: 'asc' }],
  });

  if (rows.length === 0) return [];
  const staffIds = rows.map((r) => r.staffId);
  const openCounts = await fastify.prisma.crm.crmSocialQuestion.groupBy({
    by: ['assignedStaffId'],
    where: {
      assignedStaffId: { in: staffIds },
      status: { in: ['ASSIGNED', 'CLAIMED'] },
    },
    _count: { id: true },
  });
  const countMap = new Map<number, number>(
    openCounts.filter((c) => c.assignedStaffId !== null).map((c) => [c.assignedStaffId as number, c._count.id])
  );

  return rows.map((row) => ({
    staffId: row.staffId,
    displayName: row.staff.displayName,
    role: row.staff.role,
    isOnline: Boolean(row.isOnline),
    acceptsHotAutoAssign: Boolean(row.acceptsHotAutoAssign),
    lastSeenAt: row.lastSeenAt.toISOString(),
    lastAssignedAt: row.lastAssignedAt ? row.lastAssignedAt.toISOString() : null,
    openAssignedCount: countMap.get(row.staffId) ?? 0,
  }));
}

export async function updateSalesPresence(
  fastify: FastifyInstance,
  actor: SocialActor,
  input: { isOnline: boolean; acceptsHotAutoAssign?: boolean }
): Promise<SocialSalesPresenceDto> {
  const now = new Date();
  const row = await fastify.prisma.crm.crmSocialSalesPresence.upsert({
    where: { staffId: actor.id },
    create: {
      staffId: actor.id,
      isOnline: input.isOnline,
      acceptsHotAutoAssign: input.acceptsHotAutoAssign ?? true,
      lastSeenAt: now,
    },
    update: {
      isOnline: input.isOnline,
      ...(input.acceptsHotAutoAssign !== undefined ? { acceptsHotAutoAssign: input.acceptsHotAutoAssign } : {}),
      lastSeenAt: now,
    },
    include: { staff: { select: { id: true, displayName: true, role: true } } },
  });

  academySocialRealtimeHub.publish({
    type: 'PRESENCE_UPDATED',
    actorStaffId: actor.id,
    payload: { staffId: actor.id, isOnline: row.isOnline },
  });

  return {
    staffId: row.staffId,
    displayName: row.staff.displayName,
    role: row.staff.role,
    isOnline: Boolean(row.isOnline),
    acceptsHotAutoAssign: Boolean(row.acceptsHotAutoAssign),
    lastSeenAt: row.lastSeenAt.toISOString(),
    lastAssignedAt: row.lastAssignedAt ? row.lastAssignedAt.toISOString() : null,
    openAssignedCount: 0,
  };
}

/**
 * Releases expired 15-min atomic claims and rotates expired HOT SLA assignments.
 */
export async function reclaimExpiredSocialLocksAndSla(fastify: FastifyInstance, now = new Date()): Promise<number> {
  const crm = fastify.prisma.crm;
  let releasedCount = 0;

  const expiredClaims = await crm.crmSocialQuestion.findMany({
    where: {
      status: 'CLAIMED',
      claimExpiresAt: { lt: now },
    },
    select: { id: true, assignedStaffId: true },
    take: 50,
  });

  for (const item of expiredClaims) {
    const res = await crm.crmSocialQuestion.updateMany({
      where: { id: item.id, status: 'CLAIMED', claimExpiresAt: { lt: now } },
      data: {
        status: item.assignedStaffId ? 'ASSIGNED' : 'NEW',
        claimedByStaffId: null,
        claimedAt: null,
        claimExpiresAt: null,
      },
    });
    if (res.count > 0) {
      releasedCount += 1;
      academySocialRealtimeHub.publish({
        type: 'QUESTION_RELEASED',
        questionId: item.id,
        payload: { reason: 'CLAIM_EXPIRED' },
      });
    }
  }

  const overdueHot = await crm.crmSocialQuestion.findMany({
    where: {
      status: 'ASSIGNED',
      intentTier: 'HOT',
      slaDueAt: { lt: now },
    },
    select: { id: true, assignedStaffId: true },
    take: 30,
  });

  if (overdueHot.length > 0) {
    const online = await getOnlineSalesPresence(fastify, now);
    const eligible = online.filter((p) => p.acceptsHotAutoAssign);

    for (const item of overdueHot) {
      const nextCandidates = eligible.filter((c) => c.staffId !== item.assignedStaffId);
      const nextAssigneeId = selectRoundRobinAssignee(
        nextCandidates.map((c) => ({
          staffId: c.staffId,
          lastAssignedAt: c.lastAssignedAt ? new Date(c.lastAssignedAt) : null,
          openAssignedCount: c.openAssignedCount,
        }))
      );

      if (nextAssigneeId) {
        const nextSla = new Date(now.getTime() + HOT_SLA_TTL_MS);
        const updated = await crm.crmSocialQuestion.updateMany({
          where: { id: item.id, status: 'ASSIGNED', slaDueAt: { lt: now } },
          data: {
            assignedStaffId: nextAssigneeId,
            slaDueAt: nextSla,
            slaBreachedCount: { increment: 1 },
          },
        });
        if (updated.count > 0) {
          await crm.crmSocialSalesPresence.updateMany({
            where: { staffId: nextAssigneeId },
            data: { lastAssignedAt: now },
          });
          releasedCount += 1;
          academySocialRealtimeHub.publish({
            type: 'QUESTION_ASSIGNED',
            questionId: item.id,
            payload: { assignedStaffId: nextAssigneeId, reason: 'SLA_REASSIGNED' },
          });
        }
      } else {
        const updated = await crm.crmSocialQuestion.updateMany({
          where: { id: item.id, status: 'ASSIGNED', slaDueAt: { lt: now } },
          data: {
            status: 'NEW',
            assignedStaffId: null,
            slaDueAt: null,
            slaBreachedCount: { increment: 1 },
          },
        });
        if (updated.count > 0) {
          releasedCount += 1;
          academySocialRealtimeHub.publish({
            type: 'QUESTION_RELEASED',
            questionId: item.id,
            payload: { reason: 'SLA_RETURNED_TO_POOL' },
          });
        }
      }
    }
  }

  return releasedCount;
}

/**
 * Atomic Claim/Lock (15-min TTL): guarantees two concurrent sales reps cannot claim the same question.
 */
export async function claimSocialQuestion(
  fastify: FastifyInstance,
  actor: SocialActor,
  questionId: number
): Promise<SocialQuestionDto> {
  const crm = fastify.prisma.crm;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CLAIM_LOCK_TTL_MS);

  const updatedCount = await crm.$transaction(async (tx) => {
    const res = await tx.crmSocialQuestion.updateMany({
      where: {
        id: questionId,
        status: { in: ['NEW', 'ASSIGNED', 'CLAIMED'] },
        OR: [{ claimedByStaffId: null }, { claimExpiresAt: { lt: now } }, { claimedByStaffId: actor.id }],
      },
      data: {
        status: 'CLAIMED',
        claimedByStaffId: actor.id,
        claimedAt: now,
        claimExpiresAt: expiresAt,
      },
    });
    return res.count;
  });

  if (updatedCount === 0) {
    const current = await crm.crmSocialQuestion.findUnique({
      where: { id: questionId },
      include: { claimedByStaff: { select: { displayName: true } } },
    });
    if (!current) throw new AcademySocialError('Không tìm thấy câu hỏi Social.', 404);
    if (current.claimedByStaff && current.claimedByStaffId !== actor.id) {
      throw new AcademySocialError(
        `Câu hỏi này đang được ${current.claimedByStaff.displayName} xử lý. Vui lòng chọn bài khác.`,
        409
      );
    }
    throw new AcademySocialError(`Câu hỏi đang ở trạng thái ${current.status}, không thể nhận khóa.`, 409);
  }

  const fresh = await crm.crmSocialQuestion.findUniqueOrThrow({
    where: { id: questionId },
    include: SOCIAL_QUESTION_INCLUDE,
  });

  academySocialRealtimeHub.publish({
    type: 'QUESTION_CLAIMED',
    questionId,
    actorStaffId: actor.id,
    payload: { claimedByStaffId: actor.id, claimedByName: actor.displayName || `NV #${actor.id}` },
  });

  return toSocialQuestionDto(fresh);
}

export async function releaseSocialQuestion(
  fastify: FastifyInstance,
  actor: SocialActor,
  questionId: number
): Promise<SocialQuestionDto> {
  const crm = fastify.prisma.crm;
  const current = await crm.crmSocialQuestion.findUnique({
    where: { id: questionId },
    select: { id: true, status: true, claimedByStaffId: true, assignedStaffId: true },
  });
  if (!current) throw new AcademySocialError('Không tìm thấy câu hỏi Social.', 404);
  if (current.status !== 'CLAIMED') {
    throw new AcademySocialError('Câu hỏi hiện không ở trạng thái đang khóa.');
  }

  const nextStatus = current.assignedStaffId && current.assignedStaffId !== actor.id ? 'ASSIGNED' : 'NEW';
  await crm.crmSocialQuestion.update({
    where: { id: questionId },
    data: {
      status: nextStatus,
      claimedByStaffId: null,
      claimedAt: null,
      claimExpiresAt: null,
      ...(current.assignedStaffId === actor.id ? { assignedStaffId: null, slaDueAt: null } : {}),
    },
  });

  const fresh = await crm.crmSocialQuestion.findUniqueOrThrow({
    where: { id: questionId },
    include: SOCIAL_QUESTION_INCLUDE,
  });

  academySocialRealtimeHub.publish({
    type: 'QUESTION_RELEASED',
    questionId,
    actorStaffId: actor.id,
    payload: { reason: 'MANUAL_RELEASE' },
  });

  return toSocialQuestionDto(fresh);
}

export async function regenerateSocialDrafts(fastify: FastifyInstance, questionId: number): Promise<SocialQuestionDto> {
  const crm = fastify.prisma.crm;
  const existing = await crm.crmSocialQuestion.findUnique({ where: { id: questionId } });
  if (!existing) throw new AcademySocialError('Không tìm thấy câu hỏi Social.', 404);

  const ai = await analyzeSocialQuestionWithAi(fastify, {
    platform: existing.platform as 'FACEBOOK',
    threadTitle: existing.threadTitle,
    content: existing.content,
    authorName: existing.authorName,
    forceDrafts: true,
  });

  const updated = await crm.crmSocialQuestion.update({
    where: { id: questionId },
    data: {
      intentTier: ai.intentTier,
      intentScore: ai.intentScore,
      marketSegment: ai.marketSegment,
      intentReason: ai.intentReason,
      aiSummary: ai.aiSummary,
      aiDraftsJson: JSON.stringify(ai.aiDrafts),
    },
    include: SOCIAL_QUESTION_INCLUDE,
  });

  return toSocialQuestionDto(updated);
}

export async function submitSocialReply(
  fastify: FastifyInstance,
  actor: SocialActor,
  questionId: number,
  input: SubmitSocialReplyRequest
): Promise<SocialQuestionDto> {
  const crm = fastify.prisma.crm;
  const replyContent = sanitizeWingsCopy(String(input.replyContent || '').trim());
  if (!replyContent) throw new AcademySocialError('Vui lòng nhập nội dung câu trả lời.');

  const existing = await crm.crmSocialQuestion.findUnique({
    where: { id: questionId },
    select: { id: true, status: true, claimedByStaffId: true, claimExpiresAt: true },
  });
  if (!existing) throw new AcademySocialError('Không tìm thấy câu hỏi Social.', 404);

  const now = new Date();
  if (
    existing.status === 'CLAIMED' &&
    existing.claimedByStaffId &&
    existing.claimedByStaffId !== actor.id &&
    existing.claimExpiresAt &&
    existing.claimExpiresAt > now
  ) {
    throw new AcademySocialError('Câu hỏi đang được nhân viên khác khóa xử lý.', 409);
  }

  await crm.$transaction(async (tx) => {
    await tx.crmSocialReplyLog.create({
      data: {
        questionId,
        staffId: actor.id,
        selectedAngle: input.selectedAngle || 'EXPERT',
        replyContent,
        replyUrl: input.replyUrl?.trim() || null,
        accountLabel: input.accountLabel?.trim() || null,
        engagementStatus: 'POSTED',
        note: input.note?.trim() || null,
      },
    });
    await tx.crmSocialQuestion.update({
      where: { id: questionId },
      data: {
        status: 'REPLIED',
        repliedAt: now,
        repliedByStaffId: actor.id,
        claimedByStaffId: null,
        claimedAt: null,
        claimExpiresAt: null,
      },
    });
  });

  const fresh = await crm.crmSocialQuestion.findUniqueOrThrow({
    where: { id: questionId },
    include: SOCIAL_QUESTION_INCLUDE,
  });

  academySocialRealtimeHub.publish({
    type: 'QUESTION_REPLIED',
    questionId,
    actorStaffId: actor.id,
    payload: { repliedByStaffId: actor.id },
  });

  return toSocialQuestionDto(fresh);
}

export async function updateSocialEngagement(
  fastify: FastifyInstance,
  actor: SocialActor,
  questionId: number,
  input: UpdateSocialEngagementRequest
): Promise<SocialQuestionDto> {
  const crm = fastify.prisma.crm;
  const now = new Date();
  const isEngaged = input.engagementStatus === 'AUTHOR_REPLIED' || input.engagementStatus === 'DM_STARTED';

  const latestLog = await crm.crmSocialReplyLog.findFirst({
    where: { questionId },
    orderBy: { createdAt: 'desc' },
  });
  if (!latestLog) throw new AcademySocialError('Câu hỏi chưa có lịch sử trả lời để cập nhật tương tác.');

  await crm.$transaction(async (tx) => {
    await tx.crmSocialReplyLog.update({
      where: { id: latestLog.id },
      data: {
        engagementStatus: input.engagementStatus,
        ...(input.note !== undefined ? { note: input.note?.trim() || null } : {}),
      },
    });
    if (isEngaged) {
      await tx.crmSocialQuestion.updateMany({
        where: { id: questionId, status: { in: ['REPLIED', 'ENGAGED'] } },
        data: { status: 'ENGAGED', engagedAt: now },
      });
    }
  });

  const fresh = await crm.crmSocialQuestion.findUniqueOrThrow({
    where: { id: questionId },
    include: SOCIAL_QUESTION_INCLUDE,
  });

  academySocialRealtimeHub.publish({
    type: 'QUESTION_ENGAGED',
    questionId,
    actorStaffId: actor.id,
    payload: { engagementStatus: input.engagementStatus },
  });

  return toSocialQuestionDto(fresh);
}

export async function promoteQuestionToAcademyLead(
  fastify: FastifyInstance,
  actor: SocialActor,
  questionId: number,
  input: PromoteSocialQuestionRequest
): Promise<SocialQuestionDto> {
  const crm = fastify.prisma.crm;
  const question = await crm.crmSocialQuestion.findUnique({
    where: { id: questionId },
    include: SOCIAL_QUESTION_INCLUDE,
  });
  if (!question) throw new AcademySocialError('Không tìm thấy câu hỏi Social.', 404);
  if (question.promotedLeadId) {
    return toSocialQuestionDto(question);
  }

  const leadName = String(input.name || question.authorName || `Khách Social #${question.id}`)
    .trim()
    .slice(0, 150);
  if (!leadName) throw new AcademySocialError('Tên học viên tiềm năng không được để trống.');
  const phoneNormalized = normalizeAcademyPhone(input.phone);
  const flightDate = parseAcademyIctDate(input.flightDate);
  const now = new Date();

  await crm.$transaction(async (tx) => {
    const existingSource = await tx.crmAcademyLeadSource.findUnique({
      where: { code: 'social_radar' },
      select: { id: true },
    });
    const socialSource =
      existingSource ??
      (await tx.crmAcademyLeadSource.create({
        data: {
          code: 'social_radar',
          name: 'Social Radar (Diễn đàn)',
          tone: 'purple',
          sortOrder: 7,
          isActive: true,
        },
        select: { id: true },
      }));

    const sourceLabel = `Social Radar · ${question.platform}`;
    const goalText = input.goal?.trim() || question.aiSummary || question.content.slice(0, 300);
    const noteText =
      input.note?.trim() ||
      `Nguồn câu hỏi ${question.platform}: ${question.postUrl}\nNội dung gốc: ${question.content.slice(0, 500)}`;

    const lead = await tx.crmAcademyLead.create({
      data: {
        externalKey: `social-radar-q-${question.id}`,
        sourceSystem: 'SOCIAL_RADAR',
        source: sourceLabel,
        sourceId: socialSource.id,
        sourceDetail: question.postUrl.slice(0, 255),
        name: leadName,
        phone: input.phone?.trim() || null,
        phoneNormalized,
        course: input.course?.trim() || null,
        goal: goalText,
        flightDate,
        note: noteText,
        isHot: question.intentTier === 'HOT',
        hotMarkedAt: question.intentTier === 'HOT' ? now : null,
        status: 'NEW',
        ownerStaffId: actor.id,
        createdByStaffId: actor.id,
        sourceCreatedAt: question.publishedAt ?? question.createdAt,
        searchText: buildAcademyLeadSearchText({
          name: leadName,
          phone: input.phone,
          source: sourceLabel,
          sourceDetail: question.postUrl,
          course: input.course,
          goal: goalText,
          note: noteText,
        }),
      },
    });

    await tx.crmAcademyLeadActivity.create({
      data: {
        leadId: lead.id,
        activityType: 'IMPORT',
        content: `Chuyển đổi từ Social Radar (${question.platform} · ${question.intentTier} ${question.intentScore}đ): ${question.postUrl}`,
        actorStaffId: actor.id,
        occurredAt: now,
      },
    });

    await tx.crmSocialQuestion.update({
      where: { id: question.id },
      data: {
        status: 'PROMOTED',
        promotedLeadId: lead.id,
        claimedByStaffId: null,
        claimedAt: null,
        claimExpiresAt: null,
      },
    });
  });

  const fresh = await crm.crmSocialQuestion.findUniqueOrThrow({
    where: { id: questionId },
    include: SOCIAL_QUESTION_INCLUDE,
  });

  academySocialRealtimeHub.publish({
    type: 'QUESTION_PROMOTED',
    questionId,
    actorStaffId: actor.id,
    payload: { promotedLeadId: fresh.promotedLeadId },
  });

  return toSocialQuestionDto(fresh);
}

export async function dismissSocialQuestion(
  fastify: FastifyInstance,
  actor: SocialActor,
  questionId: number
): Promise<SocialQuestionDto> {
  const crm = fastify.prisma.crm;
  const updated = await crm.crmSocialQuestion.update({
    where: { id: questionId },
    data: {
      status: 'DISMISSED',
      claimedByStaffId: null,
      claimedAt: null,
      claimExpiresAt: null,
    },
    include: SOCIAL_QUESTION_INCLUDE,
  });

  academySocialRealtimeHub.publish({
    type: 'QUESTION_DISMISSED',
    questionId,
    actorStaffId: actor.id,
    payload: {},
  });

  return toSocialQuestionDto(updated);
}
