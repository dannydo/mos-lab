import type {
  ShampooBooking,
  ShampooSummary,
  ShampooSession,
  ShampooMetrics,
  ShampooPilotRow,
  ShampooUpdate,
  AllocationAuditQueryParams,
  AllocationAuditStatsResponse,
  AllocationHistoryQueryParams,
  AssignmentHistoryDetailsResponse,
  AssignmentHistoryResponse,
  BookerAllocationBatchSummary,
  BookingPromotionOptionsResponse,
  BookingRescheduleEligibilityResponse,
  BulkDeleteCustomersResponse,
  CallLog,
  CreateAllocationBatchDto,
  CreateCallRequest,
  CreateCustomerInput,
  CreateCustomerResponse,
  CreateElsaReservationInput,
  CreatePotentialBasketInput,
  Customer,
  CustomerAllocationBatch,
  CustomerAllocationItem,
  CustomerAssignmentTimelineItem,
  CustomerCreationOptionsResponse,
  CustomerElsaReservation,
  CustomerHistoryEntry,
  CustomerOwnershipLookupResponse,
  CustomerPotentialBasketSummary,
  CustomerPotentialBasketTag,
  CustomerServiceFilterOptionsResponse,
  CustomerStatsResponse,
  CustomerWeeklyProgress,
  CvRealtimeStatusResponse,
  CvScheduleRosterResponse,
  DailyCallEntry,
  DailyPlan,
  DeclineAllocationBatchDto,
  DetailedCustomerResponse,
  ListAppointmentsResponse,
  ListCustomersParams,
  ListCustomersResponse,
  LocaCareReport,
  LocaCareStatus,
  LocaStaffActivityResponse,
  MissedLog,
  MissedSummaryStats,
  PinPotentialCustomersInput,
  PotentialBasketsListResponse,
  Promotion,
  RandomIdsResponse,
  RecallAllocationBatchDto,
  ReferralsPaginatedResponse,
  ReleaseElsaReservationInput,
  RevokePreviewResponse,
  SaveMissedLogInput,
  Service,
  SetCustomerPotentialBasketsInput,
  Staff,
  TouchpointStatus,
  UnpinPotentialCustomersInput,
  UpdateBookingRequest,
  UpdatePotentialBasketInput,
} from '@mos-lab/shared';

import { previewLocaCareReport } from './loca-care-preview';
import { saveCall } from './save-call';
import { api, dedupeApiGet, dedupeInFlightApiGet, invalidateApiGetCache, swrApiGet, ApiRequestOptions } from './base';

export const customersApi = {
  customers: {
    shampooSessions: async () => (await api.get<ShampooPilotRow[]>('/customers/dark-shampoo/sessions')).data,
    shampooHistory: async (id: number) => (await api.get<ShampooSummary[]>(`/customers/${id}/dark-shampoo`)).data,
    shampooSession: async (id: number, sessionId: number) =>
      (await api.get<ShampooSession>(`/customers/${id}/dark-shampoo/${sessionId}`)).data,
    shampooMetrics: async () => (await api.get<ShampooMetrics[]>('/customers/dark-shampoo/metrics')).data,
    bookShampoo: async (id: number, data: ShampooBooking) =>
      (await api.post<ShampooSession>(`/customers/${id}/dark-shampoo`, data)).data,
    updateShampoo: async (id: number, sessionId: number, data: ShampooUpdate) =>
      (await api.patch<ShampooSession>(`/customers/${id}/dark-shampoo/${sessionId}`, data)).data,
    list: async (params: ListCustomersParams, options?: ApiRequestOptions): Promise<ListCustomersResponse> => {
      return dedupeInFlightApiGet<ListCustomersResponse>('/customers', params, options);
    },
    lookupOwnership: async (phone: string, options?: ApiRequestOptions): Promise<CustomerOwnershipLookupResponse> => {
      return dedupeInFlightApiGet<CustomerOwnershipLookupResponse>('/customers/ownership-lookup', { phone }, options);
    },
    getStats: async (params: ListCustomersParams, options?: ApiRequestOptions): Promise<CustomerStatsResponse> => {
      if (params.shampooMinutes)
        return dedupeInFlightApiGet<CustomerStatsResponse>('/customers/stats', params, options);
      return swrApiGet<CustomerStatsResponse>('/customers/stats', params as Record<string, unknown>, {
        ...options,
        ttlMs: 20_000,
        swrMs: 45_000,
      });
    },
    getCreationOptions: async (): Promise<CustomerCreationOptionsResponse> => {
      return swrApiGet<CustomerCreationOptionsResponse>('/customers/create-options', undefined, {
        ttlMs: 45_000,
        swrMs: 90_000,
      });
    },
    create: async (data: CreateCustomerInput): Promise<CreateCustomerResponse> => {
      const response = await api.post('/customers/create', data);
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/nyc-stats']);
      return response.data;
    },
    getLocaStats: async (
      params?: Record<string, unknown>
    ): Promise<{
      tabs: Record<string, number>;
      touchpoints: Record<string, number>;
    }> => {
      return swrApiGet('/customers/loca-stats', params, { ttlMs: 20_000, swrMs: 45_000 });
    },
    getNycStats: async (
      params?: Record<string, unknown>,
      options?: ApiRequestOptions
    ): Promise<{
      tabs: Record<string, number>;
      touchpoints: Record<string, number>;
    }> => {
      return swrApiGet('/customers/nyc-stats', params, {
        ...options,
        ttlMs: 20_000,
        swrMs: 45_000,
      });
    },
    getDetails: async (id: number): Promise<Customer> => {
      const response = await api.get(`/customers/${id}`);
      return response.data;
    },
    reserveElsa: async (
      id: number,
      data: CreateElsaReservationInput
    ): Promise<{ success: boolean; data: CustomerElsaReservation; message: string }> => {
      const response = await api.post(`/customers/${id}/elsa-reservation`, data);
      return response.data;
    },
    updateElsa: async (
      id: number,
      data: Partial<CreateElsaReservationInput> & { isReminderDismissed?: boolean }
    ): Promise<{ success: boolean; data: CustomerElsaReservation; message: string }> => {
      const response = await api.put(`/customers/${id}/elsa-reservation`, data);
      return response.data;
    },
    releaseElsa: async (
      id: number,
      data?: ReleaseElsaReservationInput
    ): Promise<{ success: boolean; message: string }> => {
      const response = await api.post(`/customers/${id}/elsa-reservation/release`, data || {});
      return response.data;
    },
    getElsaReservation: async (
      id: number
    ): Promise<{
      success: boolean;
      data: { active: CustomerElsaReservation | null; history: CustomerElsaReservation[] };
    }> => {
      const response = await api.get(`/customers/${id}/elsa-reservation`);
      return response.data;
    },
    getElsaReminders: async (
      daysAhead = 7
    ): Promise<{ success: boolean; data: CustomerElsaReservation[]; total: number }> => {
      const response = await api.get('/customers/elsa/reminders', { params: { daysAhead } });
      return response.data;
    },
    toggleTouchpoint: async (data: {
      customerId: number;
      touchpointKey: string;
      isChecked: boolean;
      status?: TouchpointStatus | null;
      note?: string;
      cycleDate?: string;
      callbackDate?: string;
    }): Promise<{ success: boolean; touchpoint: SafeAny }> => {
      const response = await api.post('/customers/loca-touchpoint', data);
      invalidateApiGetCache(['/customers/loca-stats', '/customers/nyc-stats', '/customers/stats']);
      return response.data;
    },
    previewLocaCareReport,
    getLocaCareStatuses: async (ids: number[], options?: ApiRequestOptions): Promise<LocaCareStatus[]> => {
      const response = await api.post<LocaCareStatus[]>('/loca-care/statuses', ids, { signal: options?.signal });
      return response.data;
    },
    getLocaCareReport: async (id: number, options?: ApiRequestOptions): Promise<LocaCareReport> => {
      const response = await api.get<LocaCareReport>(`/loca-care/customers/${id}/report`, { signal: options?.signal });
      return response.data;
    },
    getHistory: async (id: number): Promise<CustomerHistoryEntry[]> => {
      const response = await api.get(`/customers/${id}/history`);
      return response.data;
    },
    getRandomIds: async (params: Record<string, unknown>): Promise<RandomIdsResponse | number[]> => {
      const response = await api.get('/customers/random-ids', { params });
      return response.data;
    },
    revokePreview: async (data: { customerIds: number[] }): Promise<RevokePreviewResponse> => {
      const response = await api.post('/customers/revoke/preview', data);
      return response.data;
    },
    assign: async (data: {
      customerIds: number[];
      staffId: number;
      durationDays?: number;
      sourceType?: string;
      sourceFilterSummary?: string;
      sourceFilterJson?: string;
      parentBatchId?: string;
    }): Promise<{ success: boolean; count: number; batchId?: string }> => {
      const response = await api.post('/customers/assign', data);
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/nyc-stats']);
      return response.data;
    },
    revoke: async (data: {
      customerIds: number[];
      reason: string;
      targetStaffId?: number | null;
      batchId?: string;
      parentBatchId?: string;
    }): Promise<{
      success: boolean;
      count: number;
      revokedCount?: number;
      skippedUnassignedCount?: number;
      alreadyExpiredCount?: number;
      batchId?: string;
    }> => {
      const response = await api.post('/customers/revoke', data);
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/nyc-stats']);
      return response.data;
    },
    unassign: async (data: {
      customerIds: number[];
      reason?: string;
    }): Promise<{ success: boolean; count: number }> => {
      const response = await api.post('/customers/unassign', data);
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/nyc-stats']);
      return response.data;
    },
    retain: async (data: {
      customerIds: number[];
      isRetained?: boolean;
    }): Promise<{ success: boolean; message: string }> => {
      const response = await api.post('/customers/retain', data);
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/booker-retain-quota']);
      return response.data;
    },
    getRetainQuota: async (): Promise<{ retainedCount: number; quotaLimit: number; remainingQuota: number }> => {
      return dedupeInFlightApiGet('/customers/booker-retain-quota');
    },
    getPotentialBaskets: async (options?: ApiRequestOptions): Promise<PotentialBasketsListResponse> => {
      return dedupeInFlightApiGet<PotentialBasketsListResponse>('/customers/potential-baskets', undefined, options);
    },
    createPotentialBasket: async (
      data: CreatePotentialBasketInput
    ): Promise<{ success: boolean; basket: CustomerPotentialBasketSummary }> => {
      const response = await api.post('/customers/potential-baskets', data);
      invalidateApiGetCache(['/customers/potential-baskets', '/customers/stats']);
      return response.data;
    },
    updatePotentialBasket: async (
      basketId: number,
      data: UpdatePotentialBasketInput
    ): Promise<{ success: boolean; basket: CustomerPotentialBasketSummary }> => {
      const response = await api.patch(`/customers/potential-baskets/${basketId}`, data);
      invalidateApiGetCache(['/customers/potential-baskets']);
      return response.data;
    },
    deletePotentialBasket: async (basketId: number): Promise<{ success: boolean }> => {
      const response = await api.delete(`/customers/potential-baskets/${basketId}`);
      invalidateApiGetCache(['/customers/potential-baskets', '/customers/stats']);
      return response.data;
    },
    pinToPotentialBaskets: async (
      data: PinPotentialCustomersInput
    ): Promise<{
      success: boolean;
      message: string;
      pinnedCount: number;
      basketIds: number[];
      response: PotentialBasketsListResponse;
    }> => {
      const response = await api.post('/customers/potential-baskets/items', data);
      invalidateApiGetCache(['/customers/potential-baskets', '/customers/stats']);
      return response.data;
    },
    setCustomerPotentialBaskets: async (
      customerId: number,
      data: SetCustomerPotentialBasketsInput
    ): Promise<{
      success: boolean;
      message: string;
      customerId: number;
      potentialBaskets: CustomerPotentialBasketTag[];
    }> => {
      const response = await api.put(`/customers/potential-baskets/customers/${customerId}`, data);
      invalidateApiGetCache(['/customers/potential-baskets', '/customers/stats']);
      return response.data;
    },
    unpinFromPotentialBaskets: async (
      data: UnpinPotentialCustomersInput
    ): Promise<{
      success: boolean;
      message: string;
      removedCount: number;
      response: PotentialBasketsListResponse;
    }> => {
      const response = await api.post('/customers/potential-baskets/items/remove', data);
      invalidateApiGetCache(['/customers/potential-baskets', '/customers/stats']);
      return response.data;
    },
    getStaff: async (params?: Record<string, unknown>): Promise<Staff[]> => {
      const response = await api.get('/customers/staff', { params });
      return response.data;
    },
    getLocaStaffActivity: async (params?: Record<string, unknown>): Promise<LocaStaffActivityResponse> => {
      const response = await api.get('/customers/loca-staff-activity', { params });
      return response.data;
    },
    getAssignmentHistory: async (params: Record<string, unknown>): Promise<AssignmentHistoryResponse> => {
      const response = await api.get('/customers/assignment-history', { params });
      return response.data;
    },
    getAssignmentHistoryDetails: async (batchId: string): Promise<AssignmentHistoryDetailsResponse> => {
      const response = await api.get(`/customers/assignment-history/${batchId}/details`);
      return response.data;
    },
    undoAssignment: async (
      batchId: string,
      reason: string,
      force = true
    ): Promise<{
      success: boolean;
      revertedCount: number;
      totalCount: number;
      skippedCount: number;
    }> => {
      const response = await api.post('/customers/assignment-history/undo', { batchId, reason, force });
      return response.data;
    },
    getTimeline: async (customerId: number): Promise<{ data: CustomerAssignmentTimelineItem[] }> => {
      const response = await api.get(`/customers/${customerId}/assignment-timeline`);
      return response.data;
    },
    getReferrals: async (params?: {
      page?: number;
      pageSize?: number;
      search?: string;
      timeFilter?: string;
    }): Promise<ReferralsPaginatedResponse> => {
      const response = await api.get('/customers/referrals', { params });
      return response.data;
    },
    getAppointments: async (params: Record<string, unknown>): Promise<ListAppointmentsResponse> => {
      const data = await dedupeApiGet<ListAppointmentsResponse>('/customers/appointments', params, 2000);
      return data;
    },
    getCvRealtimeStatus: async (
      params?: { countOnly?: boolean | string },
      options?: ApiRequestOptions
    ): Promise<CvRealtimeStatusResponse> => {
      const response = await api.get('/customers/cv-realtime-status', {
        params,
        signal: options?.signal,
        isPolling: options?.isPolling,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return response.data;
    },
    getCvScheduleRoster: async (date: string): Promise<CvScheduleRosterResponse> => {
      const response = await api.get('/customers/cv-schedule-roster', { params: { date } });
      return response.data;
    },
    getMissedSummary: async (params?: {
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
    }): Promise<MissedSummaryStats> => {
      const response = await api.get('/customers/missed/summary', { params });
      return response.data;
    },
    saveMissedLog: async (data: SaveMissedLogInput): Promise<{ success: boolean; data: MissedLog }> => {
      const response = await api.post('/customers/missed/log', data);
      return response.data;
    },
    deleteBooking: async (orderId: number): Promise<{ success: boolean; message: string }> => {
      const response = await api.delete(`/customers/booking/${orderId}`);
      return response.data;
    },
    getDetailed: async (id: number): Promise<DetailedCustomerResponse> => {
      const response = await api.get(`/customers/${id}/detailed`);
      return response.data;
    },
    getSummary: async (id: number, options?: ApiRequestOptions): Promise<SafeAny> => {
      const response = await api.get(`/customers/${id}/summary`, { signal: options?.signal });
      return response.data;
    },
    getBookings: async (
      id: number,
      params?: { page?: number; limit?: number },
      options?: ApiRequestOptions
    ): Promise<{ items: SafeAny[]; totalCount: number; hasMore: boolean }> => {
      const response = await api.get(`/customers/${id}/bookings`, { params, signal: options?.signal });
      return response.data;
    },
    getNotes: async (
      id: number,
      params?: { page?: number; limit?: number; excludeSources?: string },
      options?: ApiRequestOptions
    ): Promise<{ items: SafeAny[]; totalCount: number; hasMore: boolean }> => {
      const response = await api.get(`/customers/${id}/notes`, { params, signal: options?.signal });
      return response.data;
    },
    getCalls: async (
      id: number,
      params?: { page?: number; limit?: number },
      options?: ApiRequestOptions
    ): Promise<{ items: SafeAny[]; totalCount: number; hasMore: boolean }> => {
      const response = await api.get(`/customers/${id}/calls`, { params, signal: options?.signal });
      return response.data;
    },
    delete: async (id: number): Promise<{ success: boolean; message: string }> => {
      const response = await api.delete(`/customers/${id}`);
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/nyc-stats']);
      return response.data;
    },
    restore: async (id: number): Promise<{ success: boolean; message: string }> => {
      const response = await api.post(`/customers/${id}/restore`);
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/nyc-stats']);
      return response.data;
    },
    bulkDelete: async (ids: number[]): Promise<BulkDeleteCustomersResponse> => {
      const response = await api.post('/customers/bulk-delete', { ids });
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/nyc-stats']);
      return response.data;
    },
    update: async (
      id: number,
      data: {
        name: string;
        email: string | null;
        gender: string | null;
        isForeign?: boolean;
        dob: string | null;
        phones: Array<{ id?: number; phone_number: string; is_disabled?: boolean; is_deleted?: boolean }>;
      }
    ): Promise<Customer> => {
      const response = await api.put(`/customers/${id}`, data);
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/nyc-stats']);
      return response.data;
    },
    getPromotions: async (): Promise<Promotion[]> => {
      const response = await api.get('/customers/promotions');
      return response.data;
    },
    getServices: async (): Promise<Service[]> => {
      return dedupeApiGet<Service[]>('/customers/services', undefined, 60_000);
    },
    getServiceFilterOptions: async (): Promise<CustomerServiceFilterOptionsResponse> => {
      return swrApiGet<CustomerServiceFilterOptionsResponse>('/customers/service-filter-options', undefined, {
        ttlMs: 45_000,
        swrMs: 120_000,
      });
    },
    getBookingSlots: async (params: Record<string, unknown>): Promise<unknown> => {
      const response = await api.get('/customers/booking-slots', { params });
      return response.data;
    },
    createBooking: async (data: Record<string, unknown>): Promise<unknown> => {
      const response = await api.post('/customers/booking', data);
      invalidateApiGetCache(['/customers/stats', '/customers/loca-stats', '/customers/nyc-stats']);
      return response.data;
    },
    getBookingPromotionOptions: async (orderId: number): Promise<BookingPromotionOptionsResponse> => {
      const response = await api.get(`/customers/booking/${orderId}/promotions`);
      return response.data;
    },
    getRescheduleEligibility: async (orderId: number): Promise<BookingRescheduleEligibilityResponse> => {
      const response = await api.get(`/customers/booking/${orderId}/reschedule-eligibility`);
      return response.data;
    },
    updateBooking: async (
      orderId: number,
      data: UpdateBookingRequest
    ): Promise<{ success: boolean; orderId: number }> => {
      const response = await api.put(`/customers/booking/${orderId}`, data);
      return response.data;
    },
    createNote: async (
      id: number,
      data: { note: string; noteFieldKey: 'note' | 'order_note'; isSticky?: boolean }
    ): Promise<{ success: boolean; message: string }> => {
      const response = await api.post(`/customers/${id}/notes`, data);
      return response.data;
    },
    unpinNote: async (customerId: number, noteId: number): Promise<{ success: boolean; message: string }> => {
      const response = await api.post(`/customers/${customerId}/notes/${noteId}/unpin`, {});
      return response.data;
    },
    pinNote: async (customerId: number, noteId: number): Promise<{ success: boolean; message: string }> => {
      const response = await api.post(`/customers/${customerId}/notes/${noteId}/pin`, {});
      return response.data;
    },
  },
  plans: {
    create: async (data: {
      legacyUserId: number;
      date?: string;
      bucket?: string;
      priority?: number;
    }): Promise<DailyPlan> => {
      const response = await api.post('/plans', data);
      return response.data;
    },
    listToday: async (): Promise<DailyPlan[]> => {
      return dedupeInFlightApiGet<DailyPlan[]>('/plans/today');
    },
    confirm: async (planId: number, data?: Record<string, unknown>): Promise<DailyPlan> => {
      const response = await api.put(`/plans/${planId}/confirm`, data);
      return response.data;
    },
    getWeekly: async (params: { weekStart: string; assignedStaffId?: string }): Promise<CustomerWeeklyProgress[]> => {
      const response = await api.get('/plans/weekly', { params });
      return response.data;
    },
    getSuggestions: async (): Promise<unknown> => {
      const response = await api.get('/plans/suggest');
      return response.data;
    },
  },
  calls: {
    create: async (data: CreateCallRequest): Promise<CallLog> => {
      const saved = await saveCall(data);
      invalidateApiGetCache(['/calls/daily', '/customers']);
      return saved;
    },
    listByCustomer: async (customerId: number): Promise<CallLog[]> => {
      const response = await api.get(`/calls/${customerId}`);
      return response.data;
    },
    listDaily: async (
      params: {
        date: string;
        scope: 'all' | 'me' | 'nyc';
        staffId?: string;
      },
      options?: ApiRequestOptions
    ): Promise<DailyCallEntry[]> => {
      const data = await dedupeApiGet<DailyCallEntry[]>(
        '/calls/daily',
        params as Record<string, unknown>,
        30000,
        options
      );
      return data;
    },
  },
  savedFilters: {
    list: async (): Promise<unknown[]> => {
      return swrApiGet<unknown[]>('/saved-filters', undefined, { ttlMs: 45_000, swrMs: 120_000 });
    },
    create: async (data: Record<string, unknown>): Promise<unknown> => {
      const response = await api.post('/saved-filters', data);
      invalidateApiGetCache(['/saved-filters']);
      return response.data;
    },
    delete: async (id: string | number): Promise<{ success: boolean }> => {
      const response = await api.delete(`/saved-filters/${id}`);
      invalidateApiGetCache(['/saved-filters']);
      return response.data;
    },
  },
  bookingAudit: {
    getLogsForOrder: async (orderId: number) => {
      const response = await api.get(`/customers/booking/${orderId}/logs`);
      return response.data;
    },
    getAuditLogReport: async (params?: Record<string, any>) => {
      const response = await api.get('/kpi/booking-audit-logs', { params });
      return response.data;
    },
    cancelBooking: async (id: number, data?: { reasonCategory?: string; reasonNote?: string }) => {
      const response = await api.delete(`/customers/booking/${id}`, { data });
      return response.data;
    },
    rescheduleBooking: async (id: number, data: Record<string, any>) => {
      const response = await api.put(`/customers/booking/${id}`, data);
      return response.data;
    },
  },
  allocation: {
    createBatch: async (data: CreateAllocationBatchDto): Promise<CustomerAllocationBatch> => {
      const response = await api.post('/allocation/batch', data);
      invalidateApiGetCache(['/allocation/pending', '/customers/stats', '/customers/loca-stats']);
      return response.data;
    },
    getPendingBatches: async (options?: ApiRequestOptions): Promise<CustomerAllocationBatch[]> => {
      const data = await dedupeApiGet<CustomerAllocationBatch[]>('/allocation/pending', undefined, 5000, options);
      return data;
    },
    getMyBatches: async (): Promise<BookerAllocationBatchSummary[]> => {
      const response = await api.get('/allocation/my-batches');
      return response.data;
    },
    getBatchDetails: async (
      batchId: number
    ): Promise<{ batch: CustomerAllocationBatch; items: CustomerAllocationItem[] }> => {
      const response = await api.get(`/allocation/batches/${batchId}`);
      return response.data;
    },
    acceptBatch: async (batchId: number): Promise<{ success: boolean; message: string; count: number }> => {
      const response = await api.post(`/allocation/batches/${batchId}/accept`);
      invalidateApiGetCache(['/allocation/pending', '/customers/stats', '/customers/loca-stats']);
      return response.data;
    },
    declineBatch: async (
      batchId: number,
      data: DeclineAllocationBatchDto
    ): Promise<{ success: boolean; message: string }> => {
      const response = await api.post(`/allocation/batches/${batchId}/decline`, data);
      invalidateApiGetCache(['/allocation/pending']);
      return response.data;
    },
    recallBatch: async (
      batchId: number,
      data: RecallAllocationBatchDto
    ): Promise<{ success: boolean; message: string; count: number }> => {
      const response = await api.post(`/allocation/batches/${batchId}/recall`, data);
      invalidateApiGetCache(['/allocation/pending', '/customers/stats', '/customers/loca-stats']);
      return response.data;
    },
    checkExpired: async (): Promise<{ success: boolean; message: string }> => {
      const response = await api.post('/allocation/check-expired');
      return response.data;
    },
    get30DayHistory: async (
      params?: AllocationHistoryQueryParams
    ): Promise<{ items: CustomerAllocationBatch[]; total: number }> => {
      const response = await api.get('/allocation/history', { params });
      return response.data;
    },
    getAuditStats: async (params?: AllocationAuditQueryParams): Promise<AllocationAuditStatsResponse> => {
      const response = await api.get('/allocation/audit-stats', { params });
      return response.data;
    },
  },
};
