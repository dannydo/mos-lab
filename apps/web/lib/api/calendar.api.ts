import type {
  CancelMosCalendarEventRequest,
  CheckMosCalendarConflictsRequest,
  CheckMosCalendarConflictsResponse,
  CreateMosCalendarEventRequest,
  MosCalendarEventDto,
  MosCalendarListResponse,
  MosCalendarMutationResponse,
  ParseMosCalendarMessageRequest,
  ParseMosCalendarMessageResponse,
  UpdateMosCalendarEventRequest,
  UpdateMosCalendarRsvpRequest,
} from '@mos-lab/shared';
import api, { resolveApiBaseUrl } from '../api';
import { dedupeApiGet, invalidateApiGetCache, type ApiRequestOptions } from './base';

export const calendarApi = {
  calendar: {
    listEvents: async (
      params: {
        from: string;
        to: string;
        conversationId?: string;
        includeTasks?: boolean;
        includeMissions?: boolean;
      },
      options?: ApiRequestOptions
    ): Promise<MosCalendarListResponse> => {
      return dedupeApiGet<MosCalendarListResponse>('/calendar/events', params, 1500, options);
    },

    getEvent: async (
      eventId: string,
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; event: MosCalendarEventDto }> => {
      return dedupeApiGet<{ success: boolean; event: MosCalendarEventDto }>(
        `/calendar/events/${encodeURIComponent(eventId)}`,
        undefined,
        1000,
        options
      );
    },

    createEvent: async (
      payload: CreateMosCalendarEventRequest,
      options?: ApiRequestOptions
    ): Promise<MosCalendarMutationResponse> => {
      const res = await api.post<MosCalendarMutationResponse>('/calendar/events', payload, options);
      invalidateApiGetCache(['/calendar/events', '/notifications']);
      return res.data;
    },

    updateEvent: async (
      eventId: string,
      payload: UpdateMosCalendarEventRequest,
      options?: ApiRequestOptions
    ): Promise<MosCalendarMutationResponse> => {
      const res = await api.patch<MosCalendarMutationResponse>(
        `/calendar/events/${encodeURIComponent(eventId)}`,
        payload,
        options
      );
      invalidateApiGetCache(['/calendar/events', `/calendar/events/${encodeURIComponent(eventId)}`, '/notifications']);
      return res.data;
    },

    cancelEvent: async (
      eventId: string,
      payload?: CancelMosCalendarEventRequest,
      options?: ApiRequestOptions
    ): Promise<MosCalendarMutationResponse> => {
      const res = await api.delete<MosCalendarMutationResponse>(`/calendar/events/${encodeURIComponent(eventId)}`, {
        ...options,
        data: payload,
      });
      invalidateApiGetCache(['/calendar/events', `/calendar/events/${encodeURIComponent(eventId)}`, '/notifications']);
      return res.data;
    },

    rsvpEvent: async (
      eventId: string,
      payload: UpdateMosCalendarRsvpRequest,
      options?: ApiRequestOptions
    ): Promise<MosCalendarMutationResponse> => {
      const res = await api.post<MosCalendarMutationResponse>(
        `/calendar/events/${encodeURIComponent(eventId)}/rsvp`,
        payload,
        options
      );
      invalidateApiGetCache(['/calendar/events', `/calendar/events/${encodeURIComponent(eventId)}`, '/notifications']);
      return res.data;
    },

    parseMessage: async (
      payload: ParseMosCalendarMessageRequest,
      options?: ApiRequestOptions
    ): Promise<ParseMosCalendarMessageResponse> => {
      const res = await api.post<ParseMosCalendarMessageResponse>('/calendar/parse-message', payload, options);
      return res.data;
    },

    checkConflicts: async (
      payload: CheckMosCalendarConflictsRequest,
      options?: ApiRequestOptions
    ): Promise<CheckMosCalendarConflictsResponse> => {
      const res = await api.post<CheckMosCalendarConflictsResponse>('/calendar/conflicts', payload, options);
      return res.data;
    },

    getIcsDownloadUrl: (eventId: string): string => {
      const base = resolveApiBaseUrl();
      return `${base}/calendar/events/${encodeURIComponent(eventId)}/ics`;
    },
  },
};
