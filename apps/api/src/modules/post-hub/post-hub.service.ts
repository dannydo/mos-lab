import type {
  CreateSocialPostSubmissionDto,
  ImportSocialPostsDto,
  ImportSocialPostsResult,
  ReviewSocialPostDto,
  SocialPostApprovalRewardPreview,
  SocialPostLeaderboardPeriod,
  SocialPostLeaderboardQuery,
  SocialPostLeaderboardResponse,
  SocialPostListResponse,
  SocialPostPageQuery,
  SocialPostPlatform,
  SocialPostPosterDailyRewardQuery,
  SocialPostPosterDailyRewardResponse,
  SocialPostRewardConfig,
  SocialPostSubmission,
} from '@mos-lab/shared';
import type { CrmClient } from './post-hub-service/types.js';
import {
  getApprovalRewardPreview,
  getCampaignLeaderboard,
  getPosterDailyRewards,
  getRewardConfig,
  updateRewardConfig,
} from './post-hub-service/rewards.js';
import { importFromGoogleSheet, previewGoogleSheetImport } from './post-hub-service/sheet-import.js';
import { getSocialPostSourceContext } from './post-hub-service/source-url.js';
import { createNativeSubmission, listSubmissions, reviewSubmission } from './post-hub-service/submissions.js';

export {
  DEFAULT_SOCIAL_POST_REWARD_CONFIG,
  type CrmClient,
  type DailyRewardWithMember,
  type SocialPostRewardLedgerRow,
} from './post-hub-service/types.js';
export { parseSocialPostSheetDateTime, resolveSocialPostPeriodBounds } from './post-hub-service/date-period.js';
export {
  getSocialPostContentType,
  getSocialPostSourceContext,
  normalizeNativeSourceUrl,
} from './post-hub-service/source-url.js';
export {
  buildSocialPostDailyRewards,
  buildSocialPostLeaderboard,
  calculateSocialPostBananaPoints,
} from './post-hub-service/rewards.js';

export class PostHubService {
  static async getRewardConfig(prisma: CrmClient): Promise<SocialPostRewardConfig> {
    return getRewardConfig(prisma);
  }

  /**
   * Native campaign intake. The JWT mOS account is the only permitted author;
   * historical Sheet rows remain untouched and are never reused as intake.
   */
  static async createNativeSubmission(
    prisma: CrmClient,
    staffId: number,
    dto: CreateSocialPostSubmissionDto
  ): Promise<SocialPostSubmission> {
    return createNativeSubmission(prisma, staffId, dto);
  }

  static async updateRewardConfig(prisma: CrmClient, config: SocialPostRewardConfig): Promise<SocialPostRewardConfig> {
    return updateRewardConfig(prisma, config);
  }

  static async getApprovalRewardPreview(
    prisma: CrmClient,
    submissionId: number
  ): Promise<SocialPostApprovalRewardPreview> {
    return getApprovalRewardPreview(prisma, submissionId);
  }

  static async previewGoogleSheetImport(
    prisma: CrmClient,
    dto: ImportSocialPostsDto
  ): Promise<ImportSocialPostsResult> {
    return previewGoogleSheetImport(prisma, dto);
  }

  static async importFromGoogleSheet(prisma: CrmClient, dto: ImportSocialPostsDto): Promise<ImportSocialPostsResult> {
    return importFromGoogleSheet(prisma, dto);
  }

  static async getCampaignLeaderboard(
    prisma: CrmClient,
    query: SocialPostLeaderboardQuery = {}
  ): Promise<SocialPostLeaderboardResponse> {
    return getCampaignLeaderboard(prisma, query);
  }

  static async getPosterDailyRewards(
    prisma: CrmClient,
    staffId: number,
    query: SocialPostPosterDailyRewardQuery = {}
  ): Promise<SocialPostPosterDailyRewardResponse> {
    return getPosterDailyRewards(prisma, staffId, query);
  }

  static async list(prisma: CrmClient, query: SocialPostPageQuery): Promise<SocialPostListResponse> {
    return listSubmissions(prisma, query);
  }

  static async review(
    prisma: CrmClient,
    submissionId: number,
    reviewerStaffId: number,
    reviewerName: string,
    dto: ReviewSocialPostDto
  ): Promise<void> {
    return reviewSubmission(prisma, submissionId, reviewerStaffId, reviewerName, dto);
  }

  /**
   * Compact snapshot for MAI Global Agentic Workspace tools.
   */
  static async getAgentSummary(prisma: CrmClient): Promise<{
    pendingCount: number;
    approvedCount: number;
    needsReviewCount: number;
    topContributors: Array<{ staffId: number; staffName: string; bananaPoints: number; postCount: number }>;
  }> {
    const anchorDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    const [pendingCount, approvedCount, needsReviewCount, leaderboard] = await Promise.all([
      prisma.crmSocialPostSubmission.count({ where: { reviewStatus: 'PENDING' } }),
      prisma.crmSocialPostSubmission.count({ where: { reviewStatus: 'APPROVED' } }),
      prisma.crmSocialPostSubmission.count({ where: { reviewStatus: 'NEEDS_REVIEW' } }),
      getCampaignLeaderboard(prisma, { period: 'MONTH', anchorDate }),
    ]);
    return {
      pendingCount,
      approvedCount,
      needsReviewCount,
      topContributors: (leaderboard.data || []).slice(0, 5).map((e) => ({
        staffId: e.staffId,
        staffName: e.member,
        bananaPoints: e.bananaPoints ?? 0,
        postCount: e.submittedCount,
      })),
    };
  }

  /**
   * Raw structured Post Hub data for MAI AI context injection & operational analytics.
   */
  static async getAgentRawData(
    prisma: CrmClient,
    query: { period?: SocialPostLeaderboardPeriod; limit?: number } = {}
  ): Promise<{
    period: SocialPostLeaderboardPeriod;
    countsByStatus: { pending: number; approved: number; needsReview: number; rejected: number };
    countsByPlatform: { facebook: number; tiktok: number };
    topContributors: Array<{ staffId: number; staffName: string; bananaPoints: number; postCount: number }>;
    recentPendingQueue: Array<{
      id: number;
      authorName: string;
      platform: SocialPostPlatform;
      createdAt: string;
      reviewStatus: string;
    }>;
  }> {
    const period: SocialPostLeaderboardPeriod = query.period || 'MONTH';
    const anchorDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    const limit = Math.min(20, Math.max(1, Number(query.limit) || 10));

    const [pending, approved, needsReview, rejected, leaderboard, recentRows] = await Promise.all([
      prisma.crmSocialPostSubmission.count({ where: { reviewStatus: 'PENDING' } }),
      prisma.crmSocialPostSubmission.count({ where: { reviewStatus: 'APPROVED' } }),
      prisma.crmSocialPostSubmission.count({ where: { reviewStatus: 'NEEDS_REVIEW' } }),
      prisma.crmSocialPostSubmission.count({ where: { reviewStatus: 'REJECTED' } }),
      getCampaignLeaderboard(prisma, { period, anchorDate }),
      prisma.crmSocialPostSubmission.findMany({
        orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
        take: 100,
        select: {
          id: true,
          staffId: true,
          sourceAuthorName: true,
          channel: true,
          sourceUrl: true,
          postedAt: true,
          reviewStatus: true,
          staff: { select: { displayName: true } },
        },
      }),
    ]);

    let facebook = 0;
    let tiktok = 0;
    const recentPendingQueue: Array<{
      id: number;
      authorName: string;
      platform: SocialPostPlatform;
      createdAt: string;
      reviewStatus: string;
    }> = [];

    for (const row of recentRows) {
      const platform = getSocialPostSourceContext(row.channel, row.sourceUrl).platform;
      if (platform === 'FACEBOOK') facebook += 1;
      if (platform === 'TIKTOK') tiktok += 1;
      if ((row.reviewStatus === 'PENDING' || row.reviewStatus === 'NEEDS_REVIEW') && recentPendingQueue.length < limit) {
        recentPendingQueue.push({
          id: row.id,
          authorName: row.staff?.displayName || row.sourceAuthorName || `Staff #${row.staffId}`,
          platform,
          createdAt: row.postedAt instanceof Date ? row.postedAt.toISOString() : String(row.postedAt),
          reviewStatus: row.reviewStatus,
        });
      }
    }

    return {
      period,
      countsByStatus: { pending, approved, needsReview, rejected },
      countsByPlatform: { facebook, tiktok },
      topContributors: (leaderboard.data || []).slice(0, 5).map((e) => ({
        staffId: e.staffId,
        staffName: e.member,
        bananaPoints: e.bananaPoints ?? 0,
        postCount: e.submittedCount,
      })),
      recentPendingQueue,
    };
  }
}
