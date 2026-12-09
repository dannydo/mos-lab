import type {
  CcCampaignDto,
  CcCampaignLogDto,
  CcCampaignReportResponse,
  CcCampaignStatus,
  CcPartnerEmailStatus,
  CreateCcCampaignDto,
  CreateCcCampaignLogDto,
  MarketingCampaignDetailDto,
  MarketingCampaignHealth,
  MarketingCampaignLifecycleStage,
  UpdateCcCampaignDto,
} from '@mos-lab/shared';
import api from '../api';
import { dedupeApiGet, invalidateApiGetCache } from './base';

const CC_CAMPAIGN_CACHE_PREFIXES = ['/cc/campaigns', '/cc/campaigns/report', '/marketing-hub'];

export const ccCampaignsApi = {
  ccCampaigns: {
    list: async (params?: {
      type?: string;
      status?: string;
      lifecycleStage?: string;
      healthStatus?: string;
      partnerId?: number;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
    }): Promise<{ campaigns: CcCampaignDto[] }> => {
      return dedupeApiGet<{ campaigns: CcCampaignDto[] }>('/cc/campaigns', params, 3_000);
    },

    getDetail: async (id: number): Promise<{ detail: MarketingCampaignDetailDto }> => {
      return dedupeApiGet<{ detail: MarketingCampaignDetailDto }>(`/cc/campaigns/${id}/detail`, undefined, 2_000);
    },

    clone: async (id: number): Promise<{ success: boolean; campaign: CcCampaignDto; message?: string }> => {
      const res = await api.post(`/cc/campaigns/${id}/clone`);
      invalidateApiGetCache(CC_CAMPAIGN_CACHE_PREFIXES);
      return res.data;
    },

    transitionLifecycle: async (
      id: number,
      payload: {
        lifecycleStage?: MarketingCampaignLifecycleStage;
        healthStatus?: MarketingCampaignHealth;
        status?: CcCampaignStatus;
      }
    ): Promise<{ success: boolean; campaign: CcCampaignDto; message?: string }> => {
      const res = await api.patch(`/cc/campaigns/${id}/lifecycle`, payload);
      invalidateApiGetCache(CC_CAMPAIGN_CACHE_PREFIXES);
      return res.data;
    },

    getReport: async (params?: {
      dateFrom?: string;
      dateTo?: string;
      campaignId?: number;
    }): Promise<CcCampaignReportResponse> => {
      return dedupeApiGet<CcCampaignReportResponse>('/cc/campaigns/report', params, 3_000);
    },

    create: async (
      payload: CreateCcCampaignDto
    ): Promise<{ success: boolean; campaign: CcCampaignDto; message?: string }> => {
      const res = await api.post('/cc/campaigns', payload);
      invalidateApiGetCache(CC_CAMPAIGN_CACHE_PREFIXES);
      return res.data;
    },

    update: async (
      id: number,
      payload: UpdateCcCampaignDto
    ): Promise<{ success: boolean; campaign: CcCampaignDto; message?: string }> => {
      const res = await api.put(`/cc/campaigns/${id}`, payload);
      invalidateApiGetCache(CC_CAMPAIGN_CACHE_PREFIXES);
      return res.data;
    },

    updateStatus: async (
      id: number,
      payload: { status?: CcCampaignStatus; emailStatus?: CcPartnerEmailStatus }
    ): Promise<{ success: boolean; campaign: CcCampaignDto; message?: string }> => {
      const res = await api.patch(`/cc/campaigns/${id}/status`, payload);
      invalidateApiGetCache(CC_CAMPAIGN_CACHE_PREFIXES);
      return res.data;
    },

    remove: async (id: number): Promise<{ success: boolean; message?: string }> => {
      const res = await api.delete(`/cc/campaigns/${id}`);
      invalidateApiGetCache(CC_CAMPAIGN_CACHE_PREFIXES);
      return res.data;
    },

    listLogs: async (
      campaignId: number,
      params?: { dateFrom?: string; dateTo?: string }
    ): Promise<{ logs: CcCampaignLogDto[] }> => {
      return dedupeApiGet<{ logs: CcCampaignLogDto[] }>(`/cc/campaigns/${campaignId}/logs`, params, 2_000);
    },

    createLog: async (
      campaignId: number,
      payload: CreateCcCampaignLogDto
    ): Promise<{ success: boolean; log: CcCampaignLogDto; message?: string }> => {
      const res = await api.post(`/cc/campaigns/${campaignId}/logs`, payload);
      invalidateApiGetCache(CC_CAMPAIGN_CACHE_PREFIXES);
      return res.data;
    },

    deleteLog: async (logId: number): Promise<{ success: boolean; message?: string }> => {
      const res = await api.delete(`/cc/campaigns/logs/${logId}`);
      invalidateApiGetCache(CC_CAMPAIGN_CACHE_PREFIXES);
      return res.data;
    },

    uploadPoster: async (payload: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      dataBase64: string;
    }): Promise<{ success: boolean; storedFileName: string; posterUrl: string; sizeBytes: number; mimeType: string }> => {
      const res = await api.post('/cc/campaigns/posters/upload', payload);
      return res.data;
    },

    fetchPosterBlob: async (posterUrl: string): Promise<Blob> => {
      const res = await api.get<Blob>(posterUrl, { responseType: 'blob' });
      return res.data;
    },
  },
};
