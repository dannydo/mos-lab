import type {
  CcCampaignTemplateDto,
  CreateCcCampaignTemplateDto,
  CreateMarketingCampaignAssetDto,
  CreateMarketingCampaignBudgetItemDto,
  CreateMarketingCampaignTaskDto,
  CreateMarketingPartnerDto,
  CreateMarketingPartnerLogDto,
  MarketingAssetApprovalStatus,
  MarketingCampaignAssetDto,
  MarketingCampaignBudgetItemDto,
  MarketingCampaignTaskDto,
  MarketingHubAiToolExecuteRequest,
  MarketingHubAiToolExecuteResponse,
  MarketingHubOverviewResponse,
  MarketingPartnerDto,
  MarketingPartnerLogDto,
  UpdateMarketingCampaignAssetDto,
  UpdateMarketingCampaignTaskDto,
  UpdateMarketingPartnerDto,
} from '@mos-lab/shared';
import api from '../api';
import { dedupeApiGet, invalidateApiGetCache } from './base';

const HUB_CACHE_PREFIXES = ['/marketing-hub', '/cc/campaigns'];

export const marketingHubApi = {
  marketingHub: {
    getOverview: async (): Promise<MarketingHubOverviewResponse> => {
      return dedupeApiGet<MarketingHubOverviewResponse>('/marketing-hub/overview', undefined, 3_000);
    },

    listTemplates: async (): Promise<{ templates: CcCampaignTemplateDto[] }> => {
      return dedupeApiGet<{ templates: CcCampaignTemplateDto[] }>('/marketing-hub/templates', undefined, 5_000);
    },

    createTemplate: async (
      payload: CreateCcCampaignTemplateDto
    ): Promise<{ success: boolean; template: CcCampaignTemplateDto }> => {
      const res = await api.post('/marketing-hub/templates', payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    listPartners: async (params?: {
      stage?: string;
      search?: string;
    }): Promise<{ partners: MarketingPartnerDto[] }> => {
      return dedupeApiGet<{ partners: MarketingPartnerDto[] }>('/marketing-hub/partners', params, 3_000);
    },

    createPartner: async (
      payload: CreateMarketingPartnerDto
    ): Promise<{ success: boolean; partner: MarketingPartnerDto; message?: string }> => {
      const res = await api.post('/marketing-hub/partners', payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    updatePartner: async (
      id: number,
      payload: UpdateMarketingPartnerDto
    ): Promise<{ success: boolean; partner: MarketingPartnerDto }> => {
      const res = await api.put(`/marketing-hub/partners/${id}`, payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    deletePartner: async (id: number): Promise<{ success: boolean }> => {
      const res = await api.delete(`/marketing-hub/partners/${id}`);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    listPartnerLogs: async (partnerId: number): Promise<{ logs: MarketingPartnerLogDto[] }> => {
      return dedupeApiGet<{ logs: MarketingPartnerLogDto[] }>(
        `/marketing-hub/partners/${partnerId}/logs`,
        undefined,
        2_000
      );
    },

    createPartnerLog: async (
      partnerId: number,
      payload: CreateMarketingPartnerLogDto
    ): Promise<{ success: boolean; log: MarketingPartnerLogDto }> => {
      const res = await api.post(`/marketing-hub/partners/${partnerId}/logs`, payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    listTasks: async (params?: {
      campaignId?: number;
      status?: string;
    }): Promise<{ tasks: MarketingCampaignTaskDto[] }> => {
      return dedupeApiGet<{ tasks: MarketingCampaignTaskDto[] }>('/marketing-hub/tasks', params, 2_000);
    },

    createTask: async (
      payload: CreateMarketingCampaignTaskDto
    ): Promise<{ success: boolean; task: MarketingCampaignTaskDto }> => {
      const res = await api.post('/marketing-hub/tasks', payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    updateTask: async (
      taskId: number,
      payload: UpdateMarketingCampaignTaskDto
    ): Promise<{ success: boolean; task: MarketingCampaignTaskDto }> => {
      const res = await api.patch(`/marketing-hub/tasks/${taskId}`, payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    deleteTask: async (taskId: number): Promise<{ success: boolean }> => {
      const res = await api.delete(`/marketing-hub/tasks/${taskId}`);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    listAssets: async (params?: {
      campaignId?: number;
      partnerId?: number;
    }): Promise<{ assets: MarketingCampaignAssetDto[] }> => {
      return dedupeApiGet<{ assets: MarketingCampaignAssetDto[] }>('/marketing-hub/assets', params, 2_000);
    },

    createAsset: async (
      payload: CreateMarketingCampaignAssetDto
    ): Promise<{ success: boolean; asset: MarketingCampaignAssetDto }> => {
      const res = await api.post('/marketing-hub/assets', payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    uploadAsset: async (formData: FormData): Promise<{ success: boolean; asset: MarketingCampaignAssetDto }> => {
      const res = await api.post('/marketing-hub/assets/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60_000,
      });
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    updateAsset: async (
      assetId: number,
      payload: UpdateMarketingCampaignAssetDto
    ): Promise<{ success: boolean; asset: MarketingCampaignAssetDto }> => {
      const res = await api.patch(`/marketing-hub/assets/${assetId}`, payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    updateAssetApproval: async (
      assetId: number,
      approvalStatus: MarketingAssetApprovalStatus
    ): Promise<{ success: boolean; asset: MarketingCampaignAssetDto }> => {
      const res = await api.patch(`/marketing-hub/assets/${assetId}`, { approvalStatus });
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    fetchAssetBlob: async (assetUrl: string): Promise<Blob> => {
      const res = await api.get<Blob>(assetUrl, { responseType: 'blob' });
      return res.data;
    },

    deleteAsset: async (assetId: number): Promise<{ success: boolean }> => {
      const res = await api.delete(`/marketing-hub/assets/${assetId}`);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    listBudgetItems: async (params?: {
      campaignId?: number;
    }): Promise<{ budgetItems: MarketingCampaignBudgetItemDto[] }> => {
      return dedupeApiGet<{ budgetItems: MarketingCampaignBudgetItemDto[] }>('/marketing-hub/budget', params, 2_000);
    },

    createBudgetItem: async (
      payload: CreateMarketingCampaignBudgetItemDto
    ): Promise<{ success: boolean; item: MarketingCampaignBudgetItemDto }> => {
      const res = await api.post('/marketing-hub/budget', payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    deleteBudgetItem: async (itemId: number): Promise<{ success: boolean }> => {
      const res = await api.delete(`/marketing-hub/budget/${itemId}`);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },

    executeAiTool: async (payload: MarketingHubAiToolExecuteRequest): Promise<MarketingHubAiToolExecuteResponse> => {
      const res = await api.post<MarketingHubAiToolExecuteResponse>('/marketing-hub/ai-tools/execute', payload);
      invalidateApiGetCache(HUB_CACHE_PREFIXES);
      return res.data;
    },
  },
};
