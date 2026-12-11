import type {
  BulkCreateSocialSourcesRequest,
  BulkCreateSocialSourcesResponse,
  CreateSocialCrawlSourceRequest,
  DiscoverSocialSourcesRequest,
  DiscoverSocialSourcesResponse,
  ListSocialQuestionsParams,
  ListSocialQuestionsResponse,
  PromoteSocialQuestionRequest,
  SocialCrawlSourceDto,
  SocialKnowledgeItemDto,
  SocialQuestionDto,
  SocialRadarKpiSummaryDto,
  SocialRadarRealtimeEvent,
  SocialSalesPresenceDto,
  SocialWorkerNodeDto,
  SubmitSocialReplyRequest,
  UpdateSocialCrawlSourceRequest,
  UpdateSocialEngagementRequest,
  UpsertSocialKnowledgeItemRequest,
} from '@mos-lab/shared';
import { api, dedupeInFlightApiGet, invalidateApiGetCache, resolveApiBaseUrl } from './base';
import { safeStorage } from '../safe-storage';

function invalidateSocialCache() {
  invalidateApiGetCache(['/academy-social/']);
}

export const academySocialApi = {
  academySocial: {
    heartbeatPresence: async (payload: {
      isOnline: boolean;
      acceptsHotAutoAssign?: boolean;
    }): Promise<SocialSalesPresenceDto> => {
      const res = await api.post<SocialSalesPresenceDto>('/academy-social/presence', payload, { isPolling: true });
      return res.data;
    },

    listQuestions: async (params: ListSocialQuestionsParams): Promise<ListSocialQuestionsResponse> => {
      return dedupeInFlightApiGet<ListSocialQuestionsResponse>(
        '/academy-social/questions',
        params as Record<string, unknown>
      );
    },

    claimQuestion: async (id: number): Promise<SocialQuestionDto> => {
      const res = await api.post<SocialQuestionDto>(`/academy-social/questions/${id}/claim`);
      invalidateSocialCache();
      return res.data;
    },

    releaseQuestion: async (id: number): Promise<SocialQuestionDto> => {
      const res = await api.post<SocialQuestionDto>(`/academy-social/questions/${id}/release`);
      invalidateSocialCache();
      return res.data;
    },

    regenerateDrafts: async (id: number): Promise<SocialQuestionDto> => {
      const res = await api.post<SocialQuestionDto>(`/academy-social/questions/${id}/regenerate-drafts`);
      invalidateSocialCache();
      return res.data;
    },

    submitReply: async (id: number, payload: SubmitSocialReplyRequest): Promise<SocialQuestionDto> => {
      const res = await api.post<SocialQuestionDto>(`/academy-social/questions/${id}/reply`, payload);
      invalidateSocialCache();
      return res.data;
    },

    updateEngagement: async (id: number, payload: UpdateSocialEngagementRequest): Promise<SocialQuestionDto> => {
      const res = await api.patch<SocialQuestionDto>(`/academy-social/questions/${id}/engagement`, payload);
      invalidateSocialCache();
      return res.data;
    },

    promoteToLead: async (id: number, payload: PromoteSocialQuestionRequest): Promise<SocialQuestionDto> => {
      const res = await api.post<SocialQuestionDto>(`/academy-social/questions/${id}/promote`, payload);
      invalidateSocialCache();
      invalidateApiGetCache(['/academy-sales/']);
      return res.data;
    },

    dismissQuestion: async (id: number): Promise<SocialQuestionDto> => {
      const res = await api.post<SocialQuestionDto>(`/academy-social/questions/${id}/dismiss`);
      invalidateSocialCache();
      return res.data;
    },

    seedDemoData: async () => {
      const res = await api.post('/academy-social/demo-seed');
      invalidateSocialCache();
      return res.data;
    },

    listSources: async (): Promise<{ items: SocialCrawlSourceDto[] }> => {
      return dedupeInFlightApiGet<{ items: SocialCrawlSourceDto[] }>('/academy-social/sources');
    },

    createSource: async (payload: CreateSocialCrawlSourceRequest): Promise<SocialCrawlSourceDto> => {
      const res = await api.post<SocialCrawlSourceDto>('/academy-social/sources', payload);
      invalidateSocialCache();
      return res.data;
    },

    discoverSources: async (payload: DiscoverSocialSourcesRequest): Promise<DiscoverSocialSourcesResponse> => {
      const res = await api.post<DiscoverSocialSourcesResponse>('/academy-social/sources/discover', payload, {
        timeout: 40_000,
      });
      return res.data;
    },

    bulkCreateSources: async (payload: BulkCreateSocialSourcesRequest): Promise<BulkCreateSocialSourcesResponse> => {
      const res = await api.post<BulkCreateSocialSourcesResponse>('/academy-social/sources/bulk', payload);
      invalidateSocialCache();
      return res.data;
    },

    updateSource: async (id: number, payload: UpdateSocialCrawlSourceRequest): Promise<SocialCrawlSourceDto> => {
      const res = await api.patch<SocialCrawlSourceDto>(`/academy-social/sources/${id}`, payload);
      invalidateSocialCache();
      return res.data;
    },

    deleteSource: async (id: number): Promise<void> => {
      await api.delete(`/academy-social/sources/${id}`);
      invalidateSocialCache();
    },

    listKnowledge: async (): Promise<{ items: SocialKnowledgeItemDto[] }> => {
      return dedupeInFlightApiGet<{ items: SocialKnowledgeItemDto[] }>('/academy-social/knowledge');
    },

    createKnowledge: async (payload: UpsertSocialKnowledgeItemRequest): Promise<SocialKnowledgeItemDto> => {
      const res = await api.post<SocialKnowledgeItemDto>('/academy-social/knowledge', payload);
      invalidateSocialCache();
      return res.data;
    },

    updateKnowledge: async (id: number, payload: UpsertSocialKnowledgeItemRequest): Promise<SocialKnowledgeItemDto> => {
      const res = await api.patch<SocialKnowledgeItemDto>(`/academy-social/knowledge/${id}`, payload);
      invalidateSocialCache();
      return res.data;
    },

    deleteKnowledge: async (id: number): Promise<void> => {
      await api.delete(`/academy-social/knowledge/${id}`);
      invalidateSocialCache();
    },

    listWorkers: async (): Promise<{ items: SocialWorkerNodeDto[] }> => {
      return dedupeInFlightApiGet<{ items: SocialWorkerNodeDto[] }>('/academy-social/workers');
    },

    getAnalytics: async (): Promise<SocialRadarKpiSummaryDto> => {
      return dedupeInFlightApiGet<SocialRadarKpiSummaryDto>('/academy-social/analytics');
    },

    /**
     * Authenticated SSE subscription using fetch ReadableStream so the JWT stays in Authorization header.
     */
    subscribeStream: (
      onEvent: (event: SocialRadarRealtimeEvent) => void,
      onStatusChange?: (connected: boolean) => void
    ): (() => void) => {
      const controller = new AbortController();
      let closed = false;

      const connect = async () => {
        const token = safeStorage.getItem('mos_token');
        if (!token || closed) return;
        const base = resolveApiBaseUrl().replace(/\/+$/, '');
        try {
          const response = await fetch(`${base}/academy-social/stream`, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'text/event-stream',
            },
            signal: controller.signal,
          });
          if (!response.ok || !response.body) {
            onStatusChange?.(false);
            return;
          }
          onStatusChange?.(true);
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (!closed) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() ?? '';
            for (const block of blocks) {
              const dataLine = block
                .split('\n')
                .find((line) => line.startsWith('data:'))
                ?.slice(5)
                .trim();
              if (!dataLine) continue;
              try {
                const parsed = JSON.parse(dataLine) as SocialRadarRealtimeEvent;
                onEvent(parsed);
              } catch {
                // Ignore malformed SSE frame
              }
            }
          }
        } catch {
          onStatusChange?.(false);
        } finally {
          if (!closed) {
            onStatusChange?.(false);
            setTimeout(() => {
              if (!closed) void connect();
            }, 5000);
          }
        }
      };

      void connect();
      return () => {
        closed = true;
        controller.abort();
      };
    },
  },
};
