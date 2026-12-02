import { api, ApiRequestOptions } from './base';
import type {
  ClaimFmMapsReviewRequest,
  FmBranchCode,
  FmMapsClaimableOrderItem,
  FmMapsGbpLocationCandidate,
  FmMapsGbpOAuthStatus,
  FmMapsIosOrderContext,
  FmMapsOverviewResponse,
  FmMapsPeriodLock,
  FmMapsReviewRecord,
  FmMapsRosterGroup,
  FmMapsStoreConfig,
  LogDarkCloudReviewRequest,
  MarkSpamExemptRequest,
  MatchOrganicReviewRequest,
  RedeemRainbowRequest,
  SaveFmMapsGbpOAuthConfigRequest,
  SaveFmMapsRosterRequest,
  SaveFmMapsStoreConfigRequest,
  SubmitDarkCloudResolutionRequest,
  SyncFmMapsExternalReviewsRequest,
  ToggleFmMapsPeriodLockRequest,
  VerifyFmMapsReviewRequest,
} from '@mos-lab/shared';

export const fmMapsApi = {
  fmMaps: {
    async getOverview(
      params: { branch: FmBranchCode; monthKey?: string },
      options?: ApiRequestOptions
    ): Promise<FmMapsOverviewResponse> {
      const res = await api.get<{ success: boolean; data: FmMapsOverviewResponse }>('/fm-maps/overview', {
        params,
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data.data;
    },

    async getIosOrderContext(orderId: number, options?: ApiRequestOptions): Promise<FmMapsIosOrderContext> {
      const res = await api.get<{ success: boolean; data: FmMapsIosOrderContext }>(`/fm-maps/ios-context/${orderId}`, {
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data.data;
    },

    async searchOrders(params: { branch: FmBranchCode; query?: string }): Promise<FmMapsClaimableOrderItem[]> {
      const res = await api.get<{ success: boolean; data: FmMapsClaimableOrderItem[] }>('/fm-maps/orders/search', {
        params,
      });
      return res.data.data;
    },

    async saveStoreConfig(payload: SaveFmMapsStoreConfigRequest): Promise<FmMapsStoreConfig> {
      const res = await api.put<{ success: boolean; data: FmMapsStoreConfig }>('/fm-maps/store-config', payload);
      return res.data.data;
    },

    async saveRoster(payload: SaveFmMapsRosterRequest): Promise<FmMapsRosterGroup[]> {
      const res = await api.put<{ success: boolean; data: FmMapsRosterGroup[] }>('/fm-maps/roster', payload);
      return res.data.data;
    },

    async claimReview(payload: ClaimFmMapsReviewRequest): Promise<FmMapsReviewRecord> {
      const res = await api.post<{ success: boolean; data: FmMapsReviewRecord }>('/fm-maps/reviews/claim', payload);
      return res.data.data;
    },

    async logDarkCloud(payload: LogDarkCloudReviewRequest): Promise<FmMapsReviewRecord> {
      const res = await api.post<{ success: boolean; data: FmMapsReviewRecord }>(
        '/fm-maps/reviews/dark-cloud',
        payload
      );
      return res.data.data;
    },

    async matchOrganicOrder(reviewId: number, payload: MatchOrganicReviewRequest): Promise<FmMapsReviewRecord> {
      const res = await api.post<{ success: boolean; data: FmMapsReviewRecord }>(
        `/fm-maps/reviews/${reviewId}/match-order`,
        payload
      );
      return res.data.data;
    },

    async submitResolution(reviewId: number, payload: SubmitDarkCloudResolutionRequest): Promise<FmMapsReviewRecord> {
      const res = await api.post<{ success: boolean; data: FmMapsReviewRecord }>(
        `/fm-maps/reviews/${reviewId}/resolve`,
        payload
      );
      return res.data.data;
    },

    async verifyReview(reviewId: number, payload: VerifyFmMapsReviewRequest): Promise<FmMapsReviewRecord> {
      const res = await api.post<{ success: boolean; data: FmMapsReviewRecord }>(
        `/fm-maps/${'reviews'}/${reviewId}/verify`,
        payload
      );
      return res.data.data;
    },

    async redeemRainbow(reviewId: number, payload: RedeemRainbowRequest = {}): Promise<FmMapsReviewRecord> {
      const res = await api.post<{ success: boolean; data: FmMapsReviewRecord }>(
        `/fm-maps/reviews/${reviewId}/rainbow`,
        payload
      );
      return res.data.data;
    },

    async markSpamExempt(reviewId: number, payload: MarkSpamExemptRequest): Promise<FmMapsReviewRecord> {
      const res = await api.post<{ success: boolean; data: FmMapsReviewRecord }>(
        `/fm-maps/reviews/${reviewId}/spam-exempt`,
        payload
      );
      return res.data.data;
    },

    async syncReviews(payload: SyncFmMapsExternalReviewsRequest): Promise<{
      configured: boolean;
      message: string;
      createdCount: number;
      matchedClaimsCount: number;
      rainbowConvertedCount: number;
      skippedCount: number;
    }> {
      const res = await api.post('/fm-maps/sync', payload);
      return res.data.data;
    },

    async togglePeriodLock(payload: ToggleFmMapsPeriodLockRequest): Promise<FmMapsPeriodLock> {
      const res = await api.post<{ success: boolean; data: FmMapsPeriodLock }>('/fm-maps/period-lock', payload);
      return res.data.data;
    },

    async saveGbpOAuthConfig(payload: SaveFmMapsGbpOAuthConfigRequest): Promise<FmMapsGbpOAuthStatus> {
      const res = await api.put<{ success: boolean; data: FmMapsGbpOAuthStatus }>('/fm-maps/gbp/oauth/config', payload);
      return res.data.data;
    },

    async startGbpOAuth(returnOrigin: string): Promise<{ authUrl: string; redirectUri: string }> {
      const res = await api.post<{ success: boolean; data: { authUrl: string; redirectUri: string } }>(
        '/fm-maps/gbp/oauth/start',
        { returnOrigin }
      );
      return res.data.data;
    },

    async listGbpLocations(): Promise<FmMapsGbpLocationCandidate[]> {
      const res = await api.get<{ success: boolean; data: FmMapsGbpLocationCandidate[] }>('/fm-maps/gbp/locations');
      return res.data.data;
    },

    async disconnectGbpOAuth(clearCredentials = false): Promise<FmMapsGbpOAuthStatus> {
      const res = await api.delete<{ success: boolean; data: FmMapsGbpOAuthStatus }>('/fm-maps/gbp/oauth', {
        params: clearCredentials ? { clearCredentials: 'true' } : undefined,
      });
      return res.data.data;
    },
  },
};
