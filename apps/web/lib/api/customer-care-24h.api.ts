import type {
  CompleteFollowUpDto,
  CreateCareIssueDto,
  CreateFollowUpDto,
  CustomerCare24hAuditLogItem,
  CustomerCare24hAutomationScanResult,
  CustomerCare24hDashboardQuery,
  CustomerCare24hDashboardResponse,
  CustomerCare24hFollowUpListResponse,
  CustomerCare24hHistoryItem,
  CustomerCare24hHistoryTimelineResponse,
  CustomerCare24hIssueItem,
  CustomerCare24hIssueListResponse,
  CustomerCare24hSettings,
  CustomerCare24hSettingsResponse,
  CustomerCare24hStaffOption,
  CustomerCare24hStoreOption,
  CustomerCare24hWorkstationContext,
  SubmitCareWorkstationDto,
  TransitionCareIssueDto,
} from '@mos-lab/shared';
import api from '../api';
import { dedupeApiGet } from './base';

export const customerCare24hApi = {
  customerCare24h: {
    getMeta: async (): Promise<{ stores: CustomerCare24hStoreOption[]; staffs: CustomerCare24hStaffOption[] }> => {
      const res = await dedupeApiGet<{
        success: boolean;
        data: { stores: CustomerCare24hStoreOption[]; staffs: CustomerCare24hStaffOption[] };
      }>('/customer-care-24h/meta', undefined, 15_000);
      return res.data;
    },

    getDashboard: async (params?: CustomerCare24hDashboardQuery): Promise<CustomerCare24hDashboardResponse> => {
      const res = await dedupeApiGet<{ success: boolean; data: CustomerCare24hDashboardResponse }>(
        '/customer-care-24h/dashboard',
        params as Record<string, unknown> | undefined,
        5_000
      );
      return res.data;
    },

    triggerAutomationScan: async (): Promise<CustomerCare24hAutomationScanResult> => {
      const res = await api.post<{ success: boolean; data: CustomerCare24hAutomationScanResult }>(
        '/customer-care-24h/automation/scan',
        {}
      );
      return res.data.data;
    },

    getCurrentWorkstation: async (storeId?: number | 'ALL'): Promise<CustomerCare24hWorkstationContext> => {
      const res = await api.get<{ success: boolean; data: CustomerCare24hWorkstationContext }>(
        '/customer-care-24h/workstation/current',
        { params: storeId && storeId !== 'ALL' ? { storeId } : undefined }
      );
      return res.data.data;
    },

    claimNextCustomer: async (storeId?: number | 'ALL'): Promise<CustomerCare24hWorkstationContext> => {
      const res = await api.post<{ success: boolean; data: CustomerCare24hWorkstationContext }>(
        '/customer-care-24h/workstation/next',
        { storeId: storeId && storeId !== 'ALL' ? storeId : undefined }
      );
      return res.data.data;
    },

    releaseLock: async (taskId: number, reason?: string): Promise<void> => {
      await api.post(`/customer-care-24h/workstation/${taskId}/release`, { reason });
    },

    submitCareResult: async (
      taskId: number,
      dto: SubmitCareWorkstationDto
    ): Promise<{ followUpId: number | null; issueId: number | null; issueCode: string | null }> => {
      const res = await api.post<{
        success: boolean;
        data: { followUpId: number | null; issueId: number | null; issueCode: string | null };
      }>(`/customer-care-24h/workstation/${taskId}/submit`, dto);
      return res.data.data;
    },

    listFollowUps: async (params?: Record<string, unknown>): Promise<CustomerCare24hFollowUpListResponse> => {
      const res = await api.get<{ success: boolean } & CustomerCare24hFollowUpListResponse>(
        '/customer-care-24h/follow-ups',
        { params }
      );
      return {
        data: res.data.data,
        total: res.data.total,
        summary: res.data.summary,
      };
    },

    createFollowUp: async (dto: CreateFollowUpDto) => {
      const res = await api.post('/customer-care-24h/follow-ups', dto);
      return res.data.data;
    },

    completeFollowUp: async (id: number, dto: CompleteFollowUpDto) => {
      const res = await api.post(`/customer-care-24h/follow-ups/${id}/complete`, dto);
      return res.data.data;
    },

    cancelFollowUp: async (id: number, reason?: string) => {
      const res = await api.post(`/customer-care-24h/follow-ups/${id}/cancel`, { reason });
      return res.data.data;
    },

    listIssues: async (params?: Record<string, unknown>): Promise<CustomerCare24hIssueListResponse> => {
      const res = await api.get<{ success: boolean } & CustomerCare24hIssueListResponse>('/customer-care-24h/issues', {
        params,
      });
      return {
        data: res.data.data,
        total: res.data.total,
        stageCounts: res.data.stageCounts,
      };
    },

    getIssueDetail: async (
      id: number
    ): Promise<{
      issue: CustomerCare24hIssueItem;
      careTask: unknown;
      audits: CustomerCare24hAuditLogItem[];
    }> => {
      const res = await api.get(`/customer-care-24h/issues/${id}`);
      return res.data.data;
    },

    createIssue: async (dto: CreateCareIssueDto): Promise<CustomerCare24hIssueItem> => {
      const res = await api.post<{ success: boolean; data: CustomerCare24hIssueItem }>(
        '/customer-care-24h/issues',
        dto
      );
      return res.data.data;
    },

    transitionIssueStage: async (id: number, dto: TransitionCareIssueDto): Promise<CustomerCare24hIssueItem> => {
      const res = await api.patch<{ success: boolean; data: CustomerCare24hIssueItem }>(
        `/customer-care-24h/issues/${id}/stage`,
        dto
      );
      return res.data.data;
    },

    listHistory: async (
      params?: Record<string, unknown>
    ): Promise<{ data: CustomerCare24hHistoryItem[]; total: number }> => {
      const res = await api.get<{ success: boolean; data: CustomerCare24hHistoryItem[]; total: number }>(
        '/customer-care-24h/history',
        { params }
      );
      return { data: res.data.data, total: res.data.total };
    },

    getHistoryTimeline: async (taskId: number): Promise<CustomerCare24hHistoryTimelineResponse> => {
      const res = await api.get<{ success: boolean; data: CustomerCare24hHistoryTimelineResponse }>(
        `/customer-care-24h/history/${taskId}/timeline`
      );
      return res.data.data;
    },

    listAuditLogs: async (
      params?: Record<string, unknown>
    ): Promise<{ data: CustomerCare24hAuditLogItem[]; total: number }> => {
      const res = await api.get<{ success: boolean; data: CustomerCare24hAuditLogItem[]; total: number }>(
        '/customer-care-24h/audit-logs',
        { params }
      );
      return { data: res.data.data, total: res.data.total };
    },

    getSettings: async (): Promise<CustomerCare24hSettingsResponse> => {
      const res = await api.get<{ success: boolean; data: CustomerCare24hSettingsResponse }>(
        '/customer-care-24h/settings'
      );
      return res.data.data;
    },

    updateSettings: async (settings: Partial<CustomerCare24hSettings>): Promise<CustomerCare24hSettingsResponse> => {
      const res = await api.put<{ success: boolean; data: CustomerCare24hSettingsResponse }>(
        '/customer-care-24h/settings',
        settings
      );
      return res.data.data;
    },
  },
};
