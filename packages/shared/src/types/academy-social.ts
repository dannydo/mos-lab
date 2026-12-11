import { isAdminOrSuperAdminRole } from './auth.js';

export const SOCIAL_PLATFORMS = ['FACEBOOK', 'TIKTOK', 'THREADS', 'YOUTUBE', 'WEBSITE', 'BLOG'] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const SOCIAL_SOURCE_TYPES = [
  'FB_GROUP',
  'TIKTOK_KEYWORD',
  'THREADS_KEYWORD',
  'YOUTUBE_QUERY',
  'WEB_RSS',
  'WEB_SEARCH',
] as const;
export type SocialSourceType = (typeof SOCIAL_SOURCE_TYPES)[number];

export const SOCIAL_INTENT_TIERS = ['HOT', 'WARM', 'COLD', 'NOISE'] as const;
export type SocialIntentTier = (typeof SOCIAL_INTENT_TIERS)[number];

export const SOCIAL_MARKET_SEGMENTS = ['DOMESTIC', 'OVERSEAS_VIET'] as const;
export type SocialMarketSegment = (typeof SOCIAL_MARKET_SEGMENTS)[number];

export const SOCIAL_QUESTION_STATUSES = [
  'NEW',
  'ASSIGNED',
  'CLAIMED',
  'REPLIED',
  'ENGAGED',
  'PROMOTED',
  'DISMISSED',
] as const;
export type SocialQuestionStatus = (typeof SOCIAL_QUESTION_STATUSES)[number];

export const SOCIAL_DRAFT_ANGLES = ['EXPERT', 'SEEDING', 'SOFT_DM'] as const;
export type SocialDraftAngle = (typeof SOCIAL_DRAFT_ANGLES)[number];

export const SOCIAL_ENGAGEMENT_STATUSES = ['POSTED', 'AUTHOR_REPLIED', 'DM_STARTED', 'NO_RESPONSE'] as const;
export type SocialEngagementStatus = (typeof SOCIAL_ENGAGEMENT_STATUSES)[number];

export const SOCIAL_KNOWLEDGE_CATEGORIES = [
  'TECHNIQUE',
  'GLUE_RETENTION',
  'COURSE_INFO',
  'OVERSEAS_CAREER',
  'OBJECTION',
] as const;
export type SocialKnowledgeCategory = (typeof SOCIAL_KNOWLEDGE_CATEGORIES)[number];

export const SOCIAL_WORKER_PROFILE_STATUSES = ['HEALTHY', 'CHECKPOINT_PAUSED', 'EXPIRED', 'ERROR', 'IDLE'] as const;
export type SocialWorkerProfileStatus = (typeof SOCIAL_WORKER_PROFILE_STATUSES)[number];

export interface SocialAiDraft {
  angle: SocialDraftAngle;
  label: string;
  content: string;
  safetyNote: string;
}

export interface SocialCrawlSourceDto {
  id: number;
  name: string;
  platform: SocialPlatform;
  sourceType: SocialSourceType;
  targetUrlOrQuery: string;
  keywords: string[];
  intervalMinutes: number;
  isActive: boolean;
  priority: number;
  browserProfileName: string | null;
  lastCrawledAt: string | null;
  lastError: string | null;
  questionCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSocialCrawlSourceRequest {
  name: string;
  platform: SocialPlatform;
  sourceType: SocialSourceType;
  targetUrlOrQuery: string;
  keywords?: string[];
  intervalMinutes?: number;
  isActive?: boolean;
  priority?: number;
  browserProfileName?: string | null;
}

export type UpdateSocialCrawlSourceRequest = Partial<CreateSocialCrawlSourceRequest>;

export interface SocialReplyLogDto {
  id: number;
  questionId: number;
  staffId: number;
  staffName: string;
  selectedAngle: SocialDraftAngle;
  replyContent: string;
  replyUrl: string | null;
  accountLabel: string | null;
  engagementStatus: SocialEngagementStatus;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SocialStaffBrief {
  id: number;
  displayName: string;
  email: string | null;
}

export interface SocialPromotedLeadBrief {
  id: number;
  name: string;
  phone: string | null;
  status: string;
  revenueVnd: number;
}

export interface SocialQuestionDto {
  id: number;
  sourceId: number | null;
  sourceName: string | null;
  platform: SocialPlatform;
  externalPostId: string;
  postUrl: string;
  threadTitle: string | null;
  content: string;
  authorName: string | null;
  authorHandle: string | null;
  authorProfileUrl: string | null;
  publishedAt: string | null;
  language: string;
  marketSegment: SocialMarketSegment;
  intentTier: SocialIntentTier;
  intentScore: number;
  intentReason: string | null;
  aiSummary: string | null;
  aiDrafts: SocialAiDraft[];
  status: SocialQuestionStatus;
  assignedStaff: SocialStaffBrief | null;
  claimedByStaff: SocialStaffBrief | null;
  claimedAt: string | null;
  claimExpiresAt: string | null;
  slaDueAt: string | null;
  slaBreachedCount: number;
  repliedAt: string | null;
  repliedByStaff: SocialStaffBrief | null;
  engagedAt: string | null;
  promotedLead: SocialPromotedLeadBrief | null;
  replyLogs: SocialReplyLogDto[];
  createdAt: string;
  updatedAt: string;
}

export interface ListSocialQuestionsParams {
  platform?: SocialPlatform | 'ALL';
  intentTier?: SocialIntentTier | 'ALL';
  status?: SocialQuestionStatus | 'OPEN' | 'MINE' | 'ALL';
  marketSegment?: SocialMarketSegment | 'ALL';
  search?: string;
  page?: number;
  limit?: number;
}

export interface SocialQueueSummaryCounts {
  totalOpen: number;
  hotOpen: number;
  warmOpen: number;
  myActiveCount: number;
  repliedToday: number;
  promotedTotal: number;
}

export interface SocialSalesPresenceDto {
  staffId: number;
  displayName: string;
  role: string;
  isOnline: boolean;
  acceptsHotAutoAssign: boolean;
  lastSeenAt: string;
  lastAssignedAt: string | null;
  openAssignedCount: number;
}

export interface ListSocialQuestionsResponse {
  items: SocialQuestionDto[];
  total: number;
  page: number;
  limit: number;
  counts: SocialQueueSummaryCounts;
  onlineSales: SocialSalesPresenceDto[];
}

export interface SubmitSocialReplyRequest {
  selectedAngle: SocialDraftAngle;
  replyContent: string;
  replyUrl?: string | null;
  accountLabel?: string | null;
  note?: string | null;
}

export interface UpdateSocialEngagementRequest {
  engagementStatus: SocialEngagementStatus;
  note?: string | null;
}

export interface PromoteSocialQuestionRequest {
  name: string;
  phone?: string | null;
  course?: string | null;
  goal?: string | null;
  flightDate?: string | null;
  note?: string | null;
}

export interface SocialKnowledgeItemDto {
  id: number;
  title: string;
  category: SocialKnowledgeCategory;
  keywords: string;
  expertAnswer: string;
  softCtaHint: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertSocialKnowledgeItemRequest {
  title: string;
  category: SocialKnowledgeCategory;
  keywords?: string;
  expertAnswer: string;
  softCtaHint?: string | null;
  isActive?: boolean;
}

export interface SocialWorkerProfileHealth {
  profileName: string;
  platform: SocialPlatform;
  status: SocialWorkerProfileStatus;
  message?: string | null;
  lastSuccessAt?: string | null;
}

export interface SocialWorkerNodeDto {
  id: number;
  workerKey: string;
  displayName: string;
  hostName: string | null;
  status: string;
  profiles: SocialWorkerProfileHealth[];
  lastHeartbeatAt: string | null;
  lastIngestAt: string | null;
  totalIngestedCount: number;
  lastAlertMessage: string | null;
  updatedAt: string;
}

export interface SocialWorkerHeartbeatRequest {
  workerKey: string;
  displayName?: string;
  hostName?: string;
  status?: string;
  profiles: SocialWorkerProfileHealth[];
  alertMessage?: string | null;
}

export interface SocialWorkerIngestItem {
  sourceId?: number | null;
  platform: SocialPlatform;
  externalPostId: string;
  postUrl: string;
  threadTitle?: string | null;
  content: string;
  authorName?: string | null;
  authorHandle?: string | null;
  authorProfileUrl?: string | null;
  publishedAt?: string | null;
  language?: string;
}

export interface SocialWorkerIngestRequest {
  workerKey: string;
  items: SocialWorkerIngestItem[];
}

export interface SocialWorkerIngestResponse {
  received: number;
  created: number;
  duplicatesSkipped: number;
  noiseFiltered: number;
  hotAutoAssigned: number;
}

export interface SocialWorkerConfigResponse {
  sources: SocialCrawlSourceDto[];
  serverTime: string;
}

export interface SocialSalesLeaderboardRow {
  staffId: number;
  staffName: string;
  repliedCount: number;
  engagedCount: number;
  promotedCount: number;
  wonCount: number;
  revenueVnd: number;
  slaHitRatePct: number;
}

export interface SocialPlatformBreakdownRow {
  platform: SocialPlatform;
  crawledCount: number;
  hotCount: number;
  repliedCount: number;
  promotedCount: number;
  revenueVnd: number;
}

export interface SocialRadarKpiSummaryDto {
  crawledTotal: number;
  hotAndWarmTotal: number;
  repliedTotal: number;
  engagedTotal: number;
  promotedTotal: number;
  wonLeadCount: number;
  totalRevenueVnd: number;
  platformBreakdown: SocialPlatformBreakdownRow[];
  salesLeaderboard: SocialSalesLeaderboardRow[];
}

export type SocialRadarRealtimeEventType =
  | 'HEARTBEAT'
  | 'QUESTION_INGESTED'
  | 'QUESTION_CLAIMED'
  | 'QUESTION_RELEASED'
  | 'QUESTION_ASSIGNED'
  | 'QUESTION_REPLIED'
  | 'QUESTION_ENGAGED'
  | 'QUESTION_PROMOTED'
  | 'QUESTION_DISMISSED'
  | 'WORKER_ALERT'
  | 'PRESENCE_UPDATED';

export interface SocialRadarRealtimeEvent {
  id: string;
  type: SocialRadarRealtimeEventType;
  timestamp: string;
  questionId?: number | null;
  actorStaffId?: number | null;
  payload: Record<string, unknown>;
}

export type SocialSourceDiscoveryOrigin = 'LIVE_SEARCH' | 'YOUTUBE_API' | 'RSS_FEED' | 'SMART_QUERY';

export interface DiscoverSocialSourcesRequest {
  keywords: string[];
  platforms?: SocialPlatform[];
  marketSegment?: 'ALL' | 'DOMESTIC' | 'OVERSEAS_VIET';
  limitPerPlatform?: number;
}

export interface DiscoveredSocialSourceCandidate {
  candidateKey: string;
  name: string;
  platform: SocialPlatform;
  sourceType: SocialSourceType;
  targetUrlOrQuery: string;
  suggestedKeywords: string[];
  intervalMinutes: number;
  priority: number;
  browserProfileName: string | null;
  snippet: string | null;
  relevanceScore: number;
  discoveryOrigin: SocialSourceDiscoveryOrigin;
  alreadyAdded: boolean;
}

export interface DiscoverSocialSourcesResponse {
  querySummary: string;
  candidates: DiscoveredSocialSourceCandidate[];
  warnings: string[];
}

export interface BulkCreateSocialSourcesRequest {
  items: CreateSocialCrawlSourceRequest[];
}

export interface BulkCreateSocialSourcesResponse {
  created: SocialCrawlSourceDto[];
  skippedDuplicates: number;
}

export interface SocialWorkerDiscoveryJobDto {
  jobId: string;
  keywords: string[];
  platforms: SocialPlatform[];
  marketSegment: 'ALL' | 'DOMESTIC' | 'OVERSEAS_VIET';
  limitPerPlatform: number;
  createdAt: string;
}

export type SocialWorkerDiscoveryCandidate = Omit<DiscoveredSocialSourceCandidate, 'alreadyAdded'>;

export interface SocialWorkerDiscoveryResultRequest {
  workerKey: string;
  candidates: SocialWorkerDiscoveryCandidate[];
  warnings: string[];
}

export const ACADEMY_SOCIAL_RADAR_EXPLICIT_USERNAMES = ['vy.dao@wingslashes.com'] as const;

const ACADEMY_SOCIAL_RADAR_EXPLICIT_USERNAME_SET = new Set<string>(
  ACADEMY_SOCIAL_RADAR_EXPLICIT_USERNAMES.map((username) => username.toLowerCase())
);

export function canAccessAcademySocialRadar(
  actor?: { role?: string | null; username?: string | null; email?: string | null } | null
): boolean {
  if (!actor) return false;
  if (isAdminOrSuperAdminRole(actor.role)) return true;

  const normalizedUsername = actor.username?.trim().toLowerCase();
  if (normalizedUsername && ACADEMY_SOCIAL_RADAR_EXPLICIT_USERNAME_SET.has(normalizedUsername)) {
    return true;
  }

  const normalizedEmail = actor.email?.trim().toLowerCase();
  if (normalizedEmail && ACADEMY_SOCIAL_RADAR_EXPLICIT_USERNAME_SET.has(normalizedEmail)) {
    return true;
  }

  return false;
}
