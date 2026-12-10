import type {
  SocialAiDraft,
  SocialCrawlSourceDto,
  SocialDraftAngle,
  SocialEngagementStatus,
  SocialIntentTier,
  SocialKnowledgeCategory,
  SocialKnowledgeItemDto,
  SocialMarketSegment,
  SocialPlatform,
  SocialQuestionDto,
  SocialQuestionStatus,
  SocialReplyLogDto,
  SocialSourceType,
  SocialWorkerNodeDto,
  SocialWorkerProfileHealth,
} from '@mos-lab/shared';

export function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const SOCIAL_QUESTION_INCLUDE = {
  source: { select: { id: true, name: true } },
  assignedStaff: { select: { id: true, displayName: true, email: true } },
  claimedByStaff: { select: { id: true, displayName: true, email: true } },
  repliedByStaff: { select: { id: true, displayName: true, email: true } },
  promotedLead: { select: { id: true, name: true, phone: true, status: true, revenueVnd: true } },
  replyLogs: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      staff: { select: { id: true, displayName: true } },
    },
  },
} as const;

export function toSocialSourceDto(row: {
  id: number;
  name: string;
  platform: string;
  sourceType: string;
  targetUrlOrQuery: string;
  keywordsJson: string | null;
  intervalMinutes: number;
  isActive: boolean;
  priority: number;
  browserProfileName: string | null;
  lastCrawledAt: Date | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { questions: number };
}): SocialCrawlSourceDto {
  return {
    id: row.id,
    name: row.name,
    platform: row.platform as SocialPlatform,
    sourceType: row.sourceType as SocialSourceType,
    targetUrlOrQuery: row.targetUrlOrQuery,
    keywords: parseJsonSafe<string[]>(row.keywordsJson, []),
    intervalMinutes: row.intervalMinutes,
    isActive: Boolean(row.isActive),
    priority: row.priority,
    browserProfileName: row.browserProfileName ?? null,
    lastCrawledAt: row.lastCrawledAt ? row.lastCrawledAt.toISOString() : null,
    lastError: row.lastError ?? null,
    questionCount: row._count?.questions,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toSocialReplyLogDto(row: {
  id: number;
  questionId: number;
  staffId: number;
  selectedAngle: string;
  replyContent: string;
  replyUrl: string | null;
  accountLabel: string | null;
  engagementStatus: string;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
  staff?: { id: number; displayName: string } | null;
}): SocialReplyLogDto {
  return {
    id: row.id,
    questionId: row.questionId,
    staffId: row.staffId,
    staffName: row.staff?.displayName || `Nhân viên #${row.staffId}`,
    selectedAngle: row.selectedAngle as SocialDraftAngle,
    replyContent: row.replyContent,
    replyUrl: row.replyUrl ?? null,
    accountLabel: row.accountLabel ?? null,
    engagementStatus: row.engagementStatus as SocialEngagementStatus,
    note: row.note ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toSocialQuestionDto(row: any): SocialQuestionDto {
  return {
    id: row.id,
    sourceId: row.sourceId ?? null,
    sourceName: row.source?.name ?? null,
    platform: row.platform as SocialPlatform,
    externalPostId: row.externalPostId,
    postUrl: row.postUrl,
    threadTitle: row.threadTitle ?? null,
    content: row.content,
    authorName: row.authorName ?? null,
    authorHandle: row.authorHandle ?? null,
    authorProfileUrl: row.authorProfileUrl ?? null,
    publishedAt: row.publishedAt ? new Date(row.publishedAt).toISOString() : null,
    language: row.language || 'vi',
    marketSegment: (row.marketSegment || 'DOMESTIC') as SocialMarketSegment,
    intentTier: (row.intentTier || 'WARM') as SocialIntentTier,
    intentScore: Number(row.intentScore || 0),
    intentReason: row.intentReason ?? null,
    aiSummary: row.aiSummary ?? null,
    aiDrafts: parseJsonSafe<SocialAiDraft[]>(row.aiDraftsJson, []),
    status: (row.status || 'NEW') as SocialQuestionStatus,
    assignedStaff: row.assignedStaff
      ? { id: row.assignedStaff.id, displayName: row.assignedStaff.displayName, email: row.assignedStaff.email ?? null }
      : null,
    claimedByStaff: row.claimedByStaff
      ? {
          id: row.claimedByStaff.id,
          displayName: row.claimedByStaff.displayName,
          email: row.claimedByStaff.email ?? null,
        }
      : null,
    claimedAt: row.claimedAt ? new Date(row.claimedAt).toISOString() : null,
    claimExpiresAt: row.claimExpiresAt ? new Date(row.claimExpiresAt).toISOString() : null,
    slaDueAt: row.slaDueAt ? new Date(row.slaDueAt).toISOString() : null,
    slaBreachedCount: Number(row.slaBreachedCount || 0),
    repliedAt: row.repliedAt ? new Date(row.repliedAt).toISOString() : null,
    repliedByStaff: row.repliedByStaff
      ? {
          id: row.repliedByStaff.id,
          displayName: row.repliedByStaff.displayName,
          email: row.repliedByStaff.email ?? null,
        }
      : null,
    engagedAt: row.engagedAt ? new Date(row.engagedAt).toISOString() : null,
    promotedLead: row.promotedLead
      ? {
          id: row.promotedLead.id,
          name: row.promotedLead.name,
          phone: row.promotedLead.phone ?? null,
          status: row.promotedLead.status,
          revenueVnd: Number(row.promotedLead.revenueVnd || 0),
        }
      : null,
    replyLogs: Array.isArray(row.replyLogs) ? row.replyLogs.map(toSocialReplyLogDto) : [],
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function toSocialKnowledgeDto(row: {
  id: number;
  title: string;
  category: string;
  keywords: string;
  expertAnswer: string;
  softCtaHint: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): SocialKnowledgeItemDto {
  return {
    id: row.id,
    title: row.title,
    category: row.category as SocialKnowledgeCategory,
    keywords: row.keywords,
    expertAnswer: row.expertAnswer,
    softCtaHint: row.softCtaHint ?? null,
    isActive: Boolean(row.isActive),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toSocialWorkerNodeDto(row: {
  id: number;
  workerKey: string;
  displayName: string;
  hostName: string | null;
  status: string;
  profilesJson: string | null;
  lastHeartbeatAt: Date | null;
  lastIngestAt: Date | null;
  totalIngestedCount: number;
  lastAlertMessage: string | null;
  updatedAt: Date;
}): SocialWorkerNodeDto {
  return {
    id: row.id,
    workerKey: row.workerKey,
    displayName: row.displayName,
    hostName: row.hostName ?? null,
    status: row.status,
    profiles: parseJsonSafe<SocialWorkerProfileHealth[]>(row.profilesJson, []),
    lastHeartbeatAt: row.lastHeartbeatAt ? row.lastHeartbeatAt.toISOString() : null,
    lastIngestAt: row.lastIngestAt ? row.lastIngestAt.toISOString() : null,
    totalIngestedCount: row.totalIngestedCount,
    lastAlertMessage: row.lastAlertMessage ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}
