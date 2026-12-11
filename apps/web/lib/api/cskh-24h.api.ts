import type {
  Cskh24hQueryParams,
  Cskh24hReportResponse,
  Cskh24hVisitsQueryParams,
  Cskh24hVisitsResponse,
} from '@mos-lab/shared';
import api from '../api';
import { dedupeApiGet } from './base';

export const cskh24hApi = {
  getCskh24hReport: async (params?: Cskh24hQueryParams): Promise<Cskh24hReportResponse> => {
    const res = await dedupeApiGet<{ success: boolean; data: Cskh24hReportResponse }>(
      '/cskh-24h/report',
      params as Record<string, unknown> | undefined,
      15_000
    );
    return res.data;
  },

  getCskh24hVisits: async (params?: Cskh24hVisitsQueryParams): Promise<Cskh24hVisitsResponse> => {
    return dedupeApiGet<Cskh24hVisitsResponse>(
      '/cskh-24h/visits',
      params as Record<string, unknown> | undefined,
      5_000
    );
  },

  exportCskh24hCsv: async (params?: Cskh24hVisitsQueryParams): Promise<Blob> => {
    const res = await api.get<Blob>('/cskh-24h/export', {
      params,
      responseType: 'blob',
    });
    return res.data;
  },
};
