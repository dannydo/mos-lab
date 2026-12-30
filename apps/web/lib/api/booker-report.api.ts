import {
  BOOKER_REPORT_PATHS,
  type BookerReport,
  type BkBookingDetailsParams,
  type BkBookingLeaderboardParams,
  type BkBookingLeaderboardResponse,
  type BkBookingResponse,
  type BkDoneDetailsParams,
  type BkDoneLeaderboardResponse,
  type BkDoneResponse,
  type BkTipLeaderboardResponse,
  type BkTipResponse,
} from '@mos-lab/shared';
import { swrApiGet } from './base';

export function createBookerReportApi(report: BookerReport) {
  const prefix = BOOKER_REPORT_PATHS[report];
  return {
    getBookingLeaderboard: async (params?: BkBookingLeaderboardParams): Promise<BkBookingLeaderboardResponse> => {
      return swrApiGet<BkBookingLeaderboardResponse>(
        `${prefix}/booking/leaderboard`,
        params as Record<string, unknown>,
        {
          ttlMs: 25_000,
          swrMs: 60_000,
        }
      );
    },
    getBookingDetails: async (params?: BkBookingDetailsParams): Promise<BkBookingResponse> => {
      return swrApiGet<BkBookingResponse>(`${prefix}/booking/details`, params as Record<string, unknown>, {
        ttlMs: 20_000,
        swrMs: 45_000,
      });
    },
    getDoneLeaderboard: async (params?: Record<string, unknown>): Promise<BkDoneLeaderboardResponse> => {
      return swrApiGet<BkDoneLeaderboardResponse>(`${prefix}/done/leaderboard`, params, {
        ttlMs: 25_000,
        swrMs: 60_000,
      });
    },
    getDoneDetails: async (params?: BkDoneDetailsParams): Promise<BkDoneResponse> => {
      return swrApiGet<BkDoneResponse>(`${prefix}/done/details`, params as Record<string, unknown>, {
        ttlMs: 20_000,
        swrMs: 45_000,
      });
    },
    getTipLeaderboard: async (params?: Record<string, unknown>): Promise<BkTipLeaderboardResponse> => {
      return swrApiGet<BkTipLeaderboardResponse>(`${prefix}/tip/leaderboard`, params, {
        ttlMs: 25_000,
        swrMs: 60_000,
      });
    },
    getTipDetails: async (params?: Record<string, unknown>): Promise<BkTipResponse> => {
      return swrApiGet<BkTipResponse>(`${prefix}/tip/details`, params, { ttlMs: 20_000, swrMs: 45_000 });
    },
  };
}
