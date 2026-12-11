import type {
  DailyReconciliationCalendarStatusDto,
  DailyReconciliationDaySummaryDto,
  SaveDailyReconciliationPayload,
} from '@mos-lab/shared';
import { api, invalidateApiGetCache, swrApiGet } from './base';

export const dailyReconciliationApi = {
  dailyReconciliation: {
    getDay: async (date?: string): Promise<{ success: boolean; data: DailyReconciliationDaySummaryDto }> => {
      return swrApiGet('/daily-reconciliation/day', date ? { date } : undefined, {
        ttlMs: 15_000,
        swrMs: 45_000,
      });
    },

    getCalendar: async (params?: {
      days?: number;
      endDate?: string;
    }): Promise<{ success: boolean; data: DailyReconciliationCalendarStatusDto[] }> => {
      return swrApiGet('/daily-reconciliation/calendar', params, {
        ttlMs: 30_000,
        swrMs: 60_000,
      });
    },

    saveDay: async (
      date: string,
      payload: SaveDailyReconciliationPayload
    ): Promise<{ success: boolean; data: DailyReconciliationDaySummaryDto }> => {
      const response = await api.put(`/daily-reconciliation/day/${date}`, payload);
      invalidateApiGetCache(['/daily-reconciliation/']);
      return response.data;
    },
  },
};
