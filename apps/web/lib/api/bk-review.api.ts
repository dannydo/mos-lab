import type {
  BkReviewAutoScheduleConfig,
  BkReviewCreateSnapshotDto,
  BkReviewLiveResponse,
  BkReviewPeriodType,
  BkReviewSnapshotDto,
  BkReviewSnapshotListItem,
  BkReviewStaffEntryDto,
  TelesaleTargetConfigDto,
} from '@mos-lab/shared';
import { api } from './base';

export const bkReviewApi = {
  bkReview: {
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
  },
};
