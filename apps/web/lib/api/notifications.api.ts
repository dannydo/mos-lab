import type {
  MarkNotificationReadRequest,
  MosChatPushConfigResponse,
  MosNotificationFeedResponse,
  SubscribeMosChatPushRequest,
  SubscribeMosChatPushResponse,
  UnsubscribeMosChatPushRequest,
  UnsubscribeMosChatPushResponse,
} from '@mos-lab/shared';
import { api, dedupeApiGet, invalidateApiGetCache, ApiRequestOptions } from './base';

export const notificationsApi = {
  notifications: {
    getFeed: async (options?: ApiRequestOptions): Promise<MosNotificationFeedResponse> => {
      return dedupeApiGet<MosNotificationFeedResponse>('/notifications', undefined, 5_000, options);
    },
    markAsRead: async (
      notificationId: string,
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; message: string }> => {
      const res = await api.post<{ success: boolean; message: string }>(
        '/notifications/read',
        { notificationId } satisfies MarkNotificationReadRequest,
        options
      );
      invalidateApiGetCache(['/notifications']);
      return res.data;
    },
    markAllAsRead: async (options?: ApiRequestOptions): Promise<{ success: boolean; message: string }> => {
      const res = await api.post<{ success: boolean; message: string }>(
        '/notifications/read',
        { all: true } satisfies MarkNotificationReadRequest,
        options
      );
      invalidateApiGetCache(['/notifications']);
      return res.data;
    },
    markAsUnread: async (
      notificationId: string,
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; message: string }> => {
      const res = await api.post<{ success: boolean; message: string }>(
        '/notifications/read',
        { notificationId, unread: true } satisfies MarkNotificationReadRequest,
        options
      );
      invalidateApiGetCache(['/notifications']);
      return res.data;
    },
    getPushConfig: async (options?: ApiRequestOptions): Promise<MosChatPushConfigResponse> => {
      const res = await api.get<MosChatPushConfigResponse>('/notifications/push/config', {
        signal: options?.signal,
        timeout: options?.timeout ?? 12_000,
        priority: options?.priority ?? 'low',
      });
      return res.data;
    },
    subscribePush: async (
      payload: SubscribeMosChatPushRequest,
      options?: ApiRequestOptions
    ): Promise<SubscribeMosChatPushResponse> => {
      const res = await api.post<SubscribeMosChatPushResponse>('/notifications/subscribe', payload, {
        signal: options?.signal,
        timeout: options?.timeout ?? 12_000,
      });
      return res.data;
    },
    unsubscribePush: async (
      payload: UnsubscribeMosChatPushRequest,
      options?: ApiRequestOptions
    ): Promise<UnsubscribeMosChatPushResponse> => {
      const res = await api.post<UnsubscribeMosChatPushResponse>('/notifications/unsubscribe', payload, {
        signal: options?.signal,
        timeout: options?.timeout ?? 12_000,
      });
      return res.data;
    },
    sendTestPush: async (
      payload?: { title?: string; body?: string; url?: string },
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; sent: number; failed: number }> => {
      const res = await api.post<{ success: boolean; sent: number; failed: number }>(
        '/notifications/push/test',
        payload || {},
        {
          signal: options?.signal,
          timeout: options?.timeout ?? 12_000,
        }
      );
      return res.data;
    },
  },
};
