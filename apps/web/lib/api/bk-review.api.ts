import type {
  BkReviewAdminRecipientOption,
  BkReviewAdminReviewActionDto,
  BkReviewAdminSummaryDto,
  BkReviewAutoScheduleConfig,
  BkReviewCreateSnapshotDto,
  BkReviewLiveResponse,
  BkReviewPeriodType,
  BkReviewPrevCommitmentCheck,
  BkReviewPublishSnapshotDto,
  BkReviewSnapshotDto,
  BkReviewSnapshotListItem,
  BkReviewStaffEntryDto,
  TelesaleTargetConfigDto,
} from '@mos-lab/shared';
import { api } from './base';

export const bkReviewApi = {
  bkReview: {
    getAdminSummary: async (options?: {
      isPolling?: boolean;
      signal?: AbortSignal;
    }): Promise<BkReviewAdminSummaryDto> => {
      const response = await api.get('/kpi/bk-review/admin-summary', {
        signal: options?.signal,
        isPolling: options?.isPolling,
      } as Record<string, unknown>);
      return response.data;
    },
    getAdminRecipients: async (): Promise<{ admins: BkReviewAdminRecipientOption[] }> => {
      const response = await api.get('/kpi/bk-review/admin-recipients');
      return response.data;
    },
    getLive: async (params: {
      periodType?: BkReviewPeriodType;
      date?: string;
      month?: string;
      teamCode?: string;
    }): Promise<BkReviewLiveResponse> => {
      const response = await api.get('/kpi/bk-review/live', { params });
      return response.data;
    },
    getConfig: async (
      month?: string
    ): Promise<{ config: TelesaleTargetConfigDto; autoSchedule: BkReviewAutoScheduleConfig }> => {
      const response = await api.get('/kpi/bk-review/config', { params: { month } });
      return response.data;
    },
    saveConfig: async (
      config: TelesaleTargetConfigDto
    ): Promise<{ success: boolean; config: TelesaleTargetConfigDto }> => {
      const response = await api.post('/kpi/bk-review/config', config);
      return response.data;
    },
    saveSchedule: async (
      schedule: Partial<BkReviewAutoScheduleConfig>
    ): Promise<{ success: boolean; autoSchedule: BkReviewAutoScheduleConfig }> => {
      const response = await api.post('/kpi/bk-review/schedule', schedule);
      return response.data;
    },
    listSnapshots: async (params?: {
      periodType?: BkReviewPeriodType;
      month?: string;
      limit?: number;
    }): Promise<{ snapshots: BkReviewSnapshotListItem[] }> => {
      const response = await api.get('/kpi/bk-review/snapshots', { params });
      return response.data;
    },
    createSnapshot: async (
      payload: BkReviewCreateSnapshotDto
    ): Promise<{ success: boolean; snapshot: BkReviewSnapshotDto }> => {
      const response = await api.post('/kpi/bk-review/snapshots', payload);
      return response.data;
    },
    getSnapshot: async (snapshotId: number): Promise<{ snapshot: BkReviewSnapshotDto }> => {
      const response = await api.get(`/kpi/bk-review/snapshots/${snapshotId}`);
      return response.data;
    },
    reanalyzeSnapshot: async (snapshotId: number): Promise<{ success: boolean; status: string }> => {
      const response = await api.post(`/kpi/bk-review/snapshots/${snapshotId}/reanalyze`);
      return response.data;
    },
    remindSnapshot: async (snapshotId: number, entryId?: number): Promise<{ success: boolean; sentCount: number }> => {
      const response = await api.post(`/kpi/bk-review/snapshots/${snapshotId}/remind`, { entryId });
      return response.data;
    },
    markEntryOpened: async (entryId: number): Promise<{ success: boolean; entry: BkReviewStaffEntryDto }> => {
      const response = await api.post(`/kpi/bk-review/entries/${entryId}/open`);
      return response.data;
    },
    submitGuess: async (
      entryId: number,
      payload: { solutions: string[]; reasoning: string }
    ): Promise<{ success: boolean; entry: BkReviewStaffEntryDto }> => {
      const response = await api.post(`/kpi/bk-review/entries/${entryId}/guess`, payload);
      return response.data;
    },
    askAi: async (entryId: number, question: string): Promise<{ success: boolean; entry: BkReviewStaffEntryDto }> => {
      const response = await api.post(`/kpi/bk-review/entries/${entryId}/ask-ai`, { question });
      return response.data;
    },
    commitPlan: async (
      entryId: number,
      committedActions: string[]
    ): Promise<{ success: boolean; entry: BkReviewStaffEntryDto }> => {
      const response = await api.post(`/kpi/bk-review/entries/${entryId}/commit`, { committedActions });
      return response.data;
    },
    publishSnapshot: async (
      snapshotId: number,
      payload: BkReviewPublishSnapshotDto
    ): Promise<{ success: boolean; snapshot: BkReviewSnapshotDto }> => {
      const response = await api.post(`/kpi/bk-review/snapshots/${snapshotId}/publish`, payload);
      return response.data;
    },
    updateDraftNotes: async (
      snapshotId: number,
      payload: { adminTeamNote?: string; staffNotes?: Record<string, string> }
    ): Promise<{ success: boolean; snapshot: BkReviewSnapshotDto }> => {
      const response = await api.patch(`/kpi/bk-review/snapshots/${snapshotId}/notes`, payload);
      return response.data;
    },
    adminReviewEntry: async (
      entryId: number,
      payload: BkReviewAdminReviewActionDto
    ): Promise<{ success: boolean; entry: BkReviewStaffEntryDto }> => {
      const response = await api.post(`/kpi/bk-review/entries/${entryId}/admin-review`, payload);
      return response.data;
    },
    updatePrevCommitmentCheck: async (
      entryId: number,
      items: BkReviewPrevCommitmentCheck['items']
    ): Promise<{ success: boolean; entry: BkReviewStaffEntryDto }> => {
      const response = await api.patch(`/kpi/bk-review/entries/${entryId}/prev-commitment`, { items });
      return response.data;
    },
  },
};
