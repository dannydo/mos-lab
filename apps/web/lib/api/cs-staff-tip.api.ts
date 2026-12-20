import type { CsStaffTipDetailsResponse, CsStaffTipLeaderboardResponse } from '@mos-lab/shared';
import { swrApiGet } from './base';

export const csStaffTipApi = {
  getStaffTipLeaderboard: async (params?: {
    dateFrom?: string;
    dateTo?: string;
    storeId?: string;
  }): Promise<CsStaffTipLeaderboardResponse> => {
    return swrApiGet<CsStaffTipLeaderboardResponse>('/kpi/cs/tip/leaderboard', params, {
      ttlMs: 25_000,
      swrMs: 60_000,
    });
  },
  getStaffTipDetails: async (params?: {
    staffId?: string;
    dateFrom?: string;
    dateTo?: string;
    storeId?: string;
  }): Promise<CsStaffTipDetailsResponse> => {
    return swrApiGet<CsStaffTipDetailsResponse>('/kpi/cs/tip/details', params, {
      ttlMs: 20_000,
      swrMs: 45_000,
    });
  },
};
