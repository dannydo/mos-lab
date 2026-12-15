import type {
  AssetHandoverDto,
  CompanyAssetDetailDto,
  CompanyAssetDto,
  CompanyAssetsSummaryDto,
  CreateAssetHandoverInput,
  CreateCompanyAssetInput,
  CreateFleetAccessRuleInput,
  CreateFleetJobInput,
  FleetAccessRuleDto,
  FleetAgentStatusDto,
  FleetJobDto,
  UpdateCompanyAssetInput,
} from '@mos-lab/shared';
import { api, dedupeApiGet, invalidateApiGetCache, type ApiRequestOptions } from './base';

const CACHE_PREFIXES = ['/company-assets'];

export const companyAssetsApi = {
  companyAssets: {
    getSummary: async (options?: ApiRequestOptions): Promise<CompanyAssetsSummaryDto> => {
      return dedupeApiGet<CompanyAssetsSummaryDto>('/company-assets/summary', undefined, 5_000, options);
    },
    list: async (
      params?: {
        category?: string;
        status?: string;
        isFleetManaged?: boolean;
        fleetOnline?: boolean;
        custodianStaffId?: number;
        keyword?: string;
      },
      options?: ApiRequestOptions
    ): Promise<CompanyAssetDto[]> => {
      const res = await dedupeApiGet<{ assets: CompanyAssetDto[] }>('/company-assets', params, 5_000, options);
      return Array.isArray(res.assets) ? res.assets : [];
    },
    getDetail: async (id: number, options?: ApiRequestOptions): Promise<CompanyAssetDetailDto> => {
      return dedupeApiGet<CompanyAssetDetailDto>(`/company-assets/${id}`, undefined, 3_000, options);
    },
    create: async (data: CreateCompanyAssetInput): Promise<CompanyAssetDto> => {
      const res = await api.post<{ asset: CompanyAssetDto }>('/company-assets', data);
      invalidateApiGetCache(CACHE_PREFIXES);
      return res.data.asset;
    },
    update: async (id: number, data: UpdateCompanyAssetInput): Promise<CompanyAssetDto> => {
      const res = await api.patch<{ asset: CompanyAssetDto }>(`/company-assets/${id}`, data);
      invalidateApiGetCache(CACHE_PREFIXES);
      return res.data.asset;
    },
    createHandover: async (
      assetId: number,
      data: CreateAssetHandoverInput
    ): Promise<{ asset: CompanyAssetDto; handover: AssetHandoverDto }> => {
      const res = await api.post<{ asset: CompanyAssetDto; handover: AssetHandoverDto }>(
        `/company-assets/${assetId}/handovers`,
        data
      );
      invalidateApiGetCache(CACHE_PREFIXES);
      return res.data;
    },
    listAccessRules: async (assetId?: number, options?: ApiRequestOptions): Promise<FleetAccessRuleDto[]> => {
      const res = await dedupeApiGet<{ rules: FleetAccessRuleDto[] }>(
        '/company-assets/access-rules',
        assetId ? { assetId } : undefined,
        5_000,
        options
      );
      return Array.isArray(res.rules) ? res.rules : [];
    },
    createAccessRule: async (data: CreateFleetAccessRuleInput): Promise<FleetAccessRuleDto> => {
      const res = await api.post<{ rule: FleetAccessRuleDto }>('/company-assets/access-rules', data);
      invalidateApiGetCache(CACHE_PREFIXES);
      return res.data.rule;
    },
    deleteAccessRule: async (ruleId: number): Promise<void> => {
      await api.delete(`/company-assets/access-rules/${ruleId}`);
      invalidateApiGetCache(CACHE_PREFIXES);
    },
    listJobs: async (assetId?: number, options?: ApiRequestOptions): Promise<FleetJobDto[]> => {
      const res = await dedupeApiGet<{ jobs: FleetJobDto[] }>(
        '/company-assets/jobs',
        assetId ? { assetId } : undefined,
        3_000,
        options
      );
      return Array.isArray(res.jobs) ? res.jobs : [];
    },
    createJob: async (data: CreateFleetJobInput): Promise<FleetJobDto> => {
      const res = await api.post<{ job: FleetJobDto }>('/company-assets/jobs', data);
      invalidateApiGetCache(CACHE_PREFIXES);
      return res.data.job;
    },
    cancelJob: async (jobId: number): Promise<FleetJobDto> => {
      const res = await api.post<{ job: FleetJobDto }>(`/company-assets/jobs/${jobId}/cancel`);
      invalidateApiGetCache(CACHE_PREFIXES);
      return res.data.job;
    },
    getBridgeStatus: async (options?: ApiRequestOptions): Promise<FleetAgentStatusDto[]> => {
      const res = await dedupeApiGet<{ agents: FleetAgentStatusDto[] }>(
        '/company-assets/bridge-status',
        undefined,
        5_000,
        options
      );
      return Array.isArray(res.agents) ? res.agents : [];
    },
  },
};
