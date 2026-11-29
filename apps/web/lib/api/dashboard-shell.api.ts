import type { OnlineStaffPresenceItem } from '@mos-lab/shared';
import { dedupeApiGet, type ApiRequestOptions } from './base';

export interface DashboardShellSummaryResponse {
  workingCvCount: number;
  pendingAllocationCount: number;
  dailyCallsCount: number;
  onlineStaff: OnlineStaffPresenceItem[];
  deployedAt: string | null;
  commitSha: string | null;
}

export const dashboardShellApi = {
  dashboardShell: {
    getSummary: async (options?: ApiRequestOptions): Promise<DashboardShellSummaryResponse> => {
      return dedupeApiGet<DashboardShellSummaryResponse>('/dashboard/shell-summary', undefined, 5_000, options);
    },
  },
};
