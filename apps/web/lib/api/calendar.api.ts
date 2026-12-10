import type {
  ApproveMosCalendarEventRequest,
  CancelMosCalendarEventRequest,
  CheckMosCalendarConflictsRequest,
  CheckMosCalendarConflictsResponse,
  CreateMosCalendarEventRequest,
  MosCalendarDelegationDto,
  MosCalendarDelegationsResponse,
  MosCalendarEventDto,
  MosCalendarListResponse,
  MosCalendarMutationResponse,
  MosCalendarSavedLocationsResponse,
  ParseMosCalendarMessageRequest,
  ParseMosCalendarMessageResponse,
  SaveMosCalendarLocationRequest,
  SaveMosCalendarLocationResponse,
  UpdateMosCalendarEventRequest,
  UpdateMosCalendarRsvpRequest,
  UpsertMosCalendarDelegationRequest,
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
        targetStaffId?: number;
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

    approveEvent: async (
      eventId: string,
      payload: ApproveMosCalendarEventRequest,
      options?: ApiRequestOptions
    ): Promise<MosCalendarMutationResponse> => {
      const res = await api.post<MosCalendarMutationResponse>(
        `/calendar/events/${encodeURIComponent(eventId)}/approval`,
        payload,
        options
      );
      invalidateApiGetCache(['/calendar/events', `/calendar/events/${encodeURIComponent(eventId)}`, '/notifications']);
      return res.data;
    },

    listDelegations: async (options?: ApiRequestOptions): Promise<MosCalendarDelegationsResponse> => {
      return dedupeApiGet<MosCalendarDelegationsResponse>('/calendar/delegations', undefined, 1500, options);
    },

    upsertDelegation: async (
      payload: UpsertMosCalendarDelegationRequest,
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; delegation: MosCalendarDelegationDto }> => {
      const res = await api.post<{ success: boolean; delegation: MosCalendarDelegationDto }>(
        '/calendar/delegations',
        payload,
        options
      );
      invalidateApiGetCache(['/calendar/delegations']);
      return res.data;
    },

    deleteDelegation: async (delegationId: number, options?: ApiRequestOptions): Promise<{ success: boolean }> => {
      const res = await api.delete<{ success: boolean }>(
        `/calendar/delegations/${encodeURIComponent(String(delegationId))}`,
        options
      );
      invalidateApiGetCache(['/calendar/delegations']);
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

    listSavedLocations: async (options?: ApiRequestOptions): Promise<MosCalendarSavedLocationsResponse> => {
      return dedupeApiGet<MosCalendarSavedLocationsResponse>('/calendar/locations', undefined, 1500, options);
    },

    saveLocation: async (
      payload: SaveMosCalendarLocationRequest,
      options?: ApiRequestOptions
    ): Promise<SaveMosCalendarLocationResponse> => {
      const res = await api.post<SaveMosCalendarLocationResponse>('/calendar/locations', payload, options);
      invalidateApiGetCache(['/calendar/locations']);
      return res.data;
    },

    deleteSavedLocation: async (
      locationId: string,
      options?: ApiRequestOptions
    ): Promise<MosCalendarSavedLocationsResponse> => {
      const res = await api.delete<MosCalendarSavedLocationsResponse>(
        `/calendar/locations/${encodeURIComponent(locationId)}`,
        options
      );
      invalidateApiGetCache(['/calendar/locations']);
      return res.data;
    },
  },
};
