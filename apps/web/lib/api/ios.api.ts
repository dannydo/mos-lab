import { api, ApiRequestOptions } from './base';
import type {
  IosBookingListQuery,
  IosBookingListResponse,
  IosBookingActionPayload,
  IosBookingActionResponse,
  IosCheckoutStaffOption,
  IosPrintReceiptPayload,
  IosPrintReceiptResponse,
  IosPromotionOption,
  IosAdminComboExpiryActionPayload,
  IosAdminComboExpiryActionResponse,
  IosCustomerHistoryResponse,
  IosCreateCustomerNotePayload,
  IosCreateCustomerNoteResponse,
  IosScanProductRequest,
  IosScanProductResponse,
  IosCustomerLookupCandidate,
  IosBookingServiceCatalogItem,
  IosProductCatalogItem,
  IosCreateBookingRequest,
  IosCreateBookingResponse,
  IosBookingAssignableStaffOption,
  IosStaffOverlapConflictItem,
  IosSimulationMenteeOption,
  IosSimulationAttemptSummary,
  IosUpdateSimulationAttemptRequest,
} from '@mos-lab/shared';

export interface IosPromotionsResponse {
  success: boolean;
  canViewGlobalPromotions?: boolean;
  count?: number;
  promotions: IosPromotionOption[];
  error?: string;
}

export interface IosReferrerLookupResult {
  userId: number;
  name: string;
  phone: string;
  diamondBalance: number;
}

export interface IosReferralDiamondPayload {
  newCustomerId: number;
  referrerUserId: number;
  bookingId: number;
}

export const iosApi = {
  ios: {
    async getPromotions(
      params?: { role?: string; keyword?: string },
      options?: ApiRequestOptions
    ): Promise<IosPromotionsResponse> {
      const res = await api.get<IosPromotionsResponse>('/ios/promotions', {
        params,
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data;
    },

    async listCheckoutEligibleStaff(
      storeId?: number,
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; staff: IosCheckoutStaffOption[]; error?: string }> {
      const res = await api.get<{ success: boolean; staff: IosCheckoutStaffOption[]; error?: string }>(
        '/ios/staff/checkout-eligible',
        {
          params: storeId ? { storeId } : undefined,
          signal: options?.signal,
          priority: options?.priority,
          timeout: options?.timeout,
        }
      );
      return res.data;
    },

    async getBookings(params?: IosBookingListQuery, options?: ApiRequestOptions): Promise<IosBookingListResponse> {
      const normalizedParams: Record<string, unknown> = { ...(params ?? {}) };
      if (typeof params?.demo === 'boolean') {
        normalizedParams.demo = params.demo ? '1' : undefined;
      }
      if (typeof params?.sim === 'boolean') {
        normalizedParams.sim = params.sim ? '1' : undefined;
      }
      const res = await api.get<IosBookingListResponse>('/ios/bookings', {
        params: normalizedParams,
        signal: options?.signal,
        isPolling: options?.isPolling,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data;
    },

    async executeBookingAction(
      payload: IosBookingActionPayload,
      options?: ApiRequestOptions
    ): Promise<IosBookingActionResponse> {
      const res = await api.post<IosBookingActionResponse>('/ios/bookings', payload, {
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data;
    },

    async lookupCustomers(
      query: string,
      options?: ApiRequestOptions
    ): Promise<{
      success: boolean;
      customers: IosCustomerLookupCandidate[];
    }> {
      const res = await api.get<{ success: boolean; customers: IosCustomerLookupCandidate[] }>(
        '/ios/customers/lookup',
        {
          params: { q: query },
          signal: options?.signal,
          priority: options?.priority,
          timeout: options?.timeout,
        }
      );
      return res.data;
    },

    async getServiceCatalog(options?: ApiRequestOptions): Promise<{
      success: boolean;
      services: IosBookingServiceCatalogItem[];
    }> {
      const res = await api.get<{ success: boolean; services: IosBookingServiceCatalogItem[] }>(
        '/ios/services/catalog',
        {
          signal: options?.signal,
          priority: options?.priority,
          timeout: options?.timeout,
        }
      );
      return res.data;
    },

    async getProductCatalog(options?: ApiRequestOptions): Promise<{
      success: boolean;
      products: IosProductCatalogItem[];
    }> {
      const res = await api.get<{ success: boolean; products: IosProductCatalogItem[] }>('/ios/products/catalog', {
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data;
    },

    async createBooking(
      payload: IosCreateBookingRequest,
      options?: ApiRequestOptions
    ): Promise<IosCreateBookingResponse> {
      const res = await api.post<IosCreateBookingResponse>('/ios/bookings/create', payload, {
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data;
    },

    async getAssignableStaff(
      storeId?: number,
      options?: ApiRequestOptions
    ): Promise<{
      success: boolean;
      staff: IosBookingAssignableStaffOption[];
    }> {
      const res = await api.get<{ success: boolean; staff: IosBookingAssignableStaffOption[] }>(
        '/ios/staff/assignable',
        {
          params: storeId ? { storeId } : undefined,
          signal: options?.signal,
          priority: options?.priority,
          timeout: options?.timeout,
        }
      );
      return res.data;
    },

    async checkStaffConflicts(
      params: { storeId: number; staffId: number; date: string; timeSlot: string; duration?: number },
      options?: ApiRequestOptions
    ): Promise<{
      success: boolean;
      conflicts: IosStaffOverlapConflictItem[];
    }> {
      const res = await api.get<{ success: boolean; conflicts: IosStaffOverlapConflictItem[] }>(
        '/ios/staff/conflicts',
        {
          params,
          signal: options?.signal,
          priority: options?.priority,
          timeout: options?.timeout,
        }
      );
      return res.data;
    },

    async listSimulationMentees(
      date?: string,
      options?: ApiRequestOptions
    ): Promise<{
      success: boolean;
      mentees: IosSimulationMenteeOption[];
    }> {
      const res = await api.get<{ success: boolean; mentees: IosSimulationMenteeOption[] }>('/ios/simulation/mentees', {
        params: date ? { date } : undefined,
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data;
    },

    async listSimulationAttempts(
      params: { bookingId: number; menteeStaffId?: number },
      options?: ApiRequestOptions
    ): Promise<{
      success: boolean;
      attempts: IosSimulationAttemptSummary[];
    }> {
      const res = await api.get<{ success: boolean; attempts: IosSimulationAttemptSummary[] }>(
        '/ios/simulation/attempts',
        {
          params,
          signal: options?.signal,
          priority: options?.priority,
          timeout: options?.timeout,
        }
      );
      return res.data;
    },

    async updateSimulationAttempt(
      attemptId: string,
      payload: IosUpdateSimulationAttemptRequest,
      options?: ApiRequestOptions
    ): Promise<{
      success: boolean;
      attempt: IosSimulationAttemptSummary;
    }> {
      const res = await api.patch<{ success: boolean; attempt: IosSimulationAttemptSummary }>(
        `/ios/simulation/attempts/${encodeURIComponent(attemptId)}`,
        payload,
        {
          signal: options?.signal,
          priority: options?.priority,
          timeout: options?.timeout,
        }
      );
      return res.data;
    },

    async printReceipt(payload: IosPrintReceiptPayload, options?: ApiRequestOptions): Promise<IosPrintReceiptResponse> {
      const res = await api.post<IosPrintReceiptResponse>('/ios/print-receipt', payload, {
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout ?? 8000,
      });
      return res.data;
    },

    async scanProduct(payload: IosScanProductRequest, options?: ApiRequestOptions): Promise<IosScanProductResponse> {
      const res = await api.post<IosScanProductResponse>('/ios/products/scan', payload, {
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout ?? 10000,
      });
      return res.data;
    },

    async updateComboBalanceExpiry(
      payload: IosAdminComboExpiryActionPayload,
      options?: ApiRequestOptions
    ): Promise<IosAdminComboExpiryActionResponse> {
      const res = await api.post<IosAdminComboExpiryActionResponse>('/ios/combo-balances/expiry', payload, {
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data;
    },

    async getCustomerHistory(
      customerId: number,
      params?: { bookingId?: number; sim?: boolean; role?: string },
      options?: ApiRequestOptions
    ): Promise<IosCustomerHistoryResponse> {
      const res = await api.get<IosCustomerHistoryResponse>(`/ios/customers/${customerId}/history`, {
        params,
        signal: options?.signal,
        priority: options?.priority,
        timeout: options?.timeout,
      });
      return res.data;
    },

    async lookupReferrerByPhone(
      phone: string,
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; referrer?: IosReferrerLookupResult; error?: string }> {
      const res = await api.get<{ success: boolean; referrer?: IosReferrerLookupResult; error?: string }>(
        '/ios/referrer/lookup',
        {
          params: { phone },
          signal: options?.signal,
          timeout: options?.timeout ?? 6000,
        }
      );
      return res.data;
    },

    async grantReferralDiamond(
      payload: IosReferralDiamondPayload,
      options?: ApiRequestOptions
    ): Promise<{ success: boolean; diamondGranted?: number; error?: string }> {
      const res = await api.post<{ success: boolean; diamondGranted?: number; error?: string }>(
        '/ios/referral/grant-diamond',
        payload,
        {
          signal: options?.signal,
          timeout: options?.timeout ?? 8000,
        }
      );
      return res.data;
    },

    async createCustomerNote(
      customerId: number,
      payload: IosCreateCustomerNotePayload,
      options?: ApiRequestOptions
    ): Promise<IosCreateCustomerNoteResponse> {
      const res = await api.post<IosCreateCustomerNoteResponse>(`/ios/customers/${customerId}/notes`, payload, {
        signal: options?.signal,
        timeout: options?.timeout ?? 8000,
      });
      return res.data;
    },
  },
};
