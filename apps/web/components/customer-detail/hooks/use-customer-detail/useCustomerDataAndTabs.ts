'use client';

import type { RefObject } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CustomerOwnershipInfo } from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';
import type { CustomerCounts, CustomerTabDataMap, UseCustomerDetailProps } from './types';

interface UseCustomerDataAndTabsParams {
  open: boolean;
  customerId: number | null;
  optionsRef: RefObject<UseCustomerDetailProps>;
}

const DEFAULT_COUNTS: CustomerCounts = {
  bookingCount: 0,
  noteCount: 0,
  callCount: 0,
  timelineCount: 0,
};

export function useCustomerDataAndTabs({ open, customerId, optionsRef }: UseCustomerDataAndTabsParams) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SafeAny>(null);
  const [detailData, setDetailData] = useState<SafeAny>(null);
  const detailRequestRef = useRef<{ customerId: number; promise: Promise<SafeAny> } | null>(null);
  const activeCustomerIdRef = useRef<number | null>(customerId);
  activeCustomerIdRef.current = customerId;
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);
  const [forbiddenOwnership, setForbiddenOwnership] = useState<CustomerOwnershipInfo | null>(null);

  const [activeTab, setActiveTab] = useState<string>('bookings');
  const [tabDataMap, setTabDataMap] = useState<CustomerTabDataMap>({});
  const tabDataMapRef = useRef(tabDataMap);
  tabDataMapRef.current = tabDataMap;

  const requests = useRef(new Map<string, AbortController>());
  const beginRequest = useCallback((key: string) => {
    requests.current.get(key)?.abort();
    const controller = new AbortController();
    requests.current.set(key, controller);
    return controller.signal;
  }, []);

  const fetchDetails = useCallback(async () => {
    if (!customerId) return;
    const signal = beginRequest('summary');
    setLoading(true);
    setForbiddenError(null);
    setForbiddenOwnership(null);
    try {
      const summaryData = await apiClient.customers.getSummary(customerId, { signal });
      if (!signal.aborted) setData(summaryData);
    } catch (err) {
      if (signal.aborted) return;
      console.error('Failed to fetch detailed customer:', err);
      if ((err as SafeAny).response?.status === 403) {
        setForbiddenError(
          (err as SafeAny).response?.data?.message || 'Bạn không có quyền xem thông tin chi tiết khách hàng này.'
        );
        setForbiddenOwnership((err as SafeAny).response?.data?.ownership || null);
      } else {
        optionsRef.current?.onError?.(
          (err as SafeAny).response?.data?.message || 'Không thể tải thông tin chi tiết khách hàng.'
        );
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [beginRequest, customerId, optionsRef]);

  const loadDetailedData = useCallback(async () => {
    if (!customerId) return null;

    if (detailData?.customer?.id === customerId) {
      return detailData;
    }

    if (detailRequestRef.current?.customerId === customerId) {
      return detailRequestRef.current.promise;
    }

    const requestedCustomerId = customerId;
    let request: Promise<SafeAny>;
    request = apiClient.customers
      .getDetailed(customerId)
      .then((nextDetailData) => {
        if (activeCustomerIdRef.current === requestedCustomerId && detailRequestRef.current?.promise === request) {
          setDetailData(nextDetailData);
        }
        return nextDetailData;
      })
      .catch((err) => {
        if (detailRequestRef.current?.promise !== request) return null;
        console.error('Failed to fetch customer report details:', err);
        optionsRef.current?.onError?.(
          (err as SafeAny).response?.data?.message || 'Không thể tải lịch sử giao dịch khách hàng.'
        );
        return null;
      })
      .finally(() => {
        if (detailRequestRef.current?.promise === request) {
          detailRequestRef.current = null;
        }
      });

    detailRequestRef.current = { customerId: requestedCustomerId, promise: request };
    return request;
  }, [customerId, detailData, optionsRef]);

  const fetchTabData = useCallback(
    async (tabKey: string, pageNum = 1, append = false, force = false) => {
      if (!customerId) return;

      const currentTabData = tabDataMapRef.current[tabKey];
      // If already cached and not loading more page 1, skip (unless force is true)
      if (!force && !append && pageNum === 1 && currentTabData?.items && currentTabData.items.length > 0) {
        return;
      }

      const signal = beginRequest(tabKey);
      setTabDataMap((prev) => ({
        ...prev,
        [tabKey]: {
          items: prev[tabKey]?.items || [],
          totalCount: prev[tabKey]?.totalCount || 0,
          hasMore: prev[tabKey]?.hasMore ?? true,
          page: pageNum,
          loading: true,
        },
      }));

      try {
        let res: { items: SafeAny[]; totalCount: number; hasMore: boolean };
        if (tabKey === 'bookings') {
          res = await apiClient.customers.getBookings(customerId, { page: pageNum, limit: 15 }, { signal });
        } else if (tabKey === 'notes') {
          res = await apiClient.customers.getNotes(customerId, { page: pageNum, limit: 15 }, { signal });
        } else if (tabKey === 'timelineNotes') {
          res = await apiClient.customers.getNotes(
            customerId,
            {
              page: pageNum,
              limit: 50,
              excludeSources: 'call_log,booking_note',
            },
            { signal }
          );
        } else if (tabKey === 'calls') {
          res = await apiClient.customers.getCalls(customerId, { page: pageNum, limit: 15 }, { signal });
        } else {
          res = { items: [], totalCount: 0, hasMore: false };
        }

        if (signal.aborted) return;
        setTabDataMap((prev) => {
          const currentItems = append ? prev[tabKey]?.items || [] : [];
          return {
            ...prev,
            [tabKey]: {
              items: [...currentItems, ...res.items],
              totalCount: res.totalCount,
              hasMore: res.hasMore,
              page: pageNum,
              loading: false,
            },
          };
        });
      } catch (err) {
        if (signal.aborted) return;
        console.error(`Failed to fetch tab ${tabKey}:`, err);
        setTabDataMap((prev) => ({
          ...prev,
          [tabKey]: {
            ...prev[tabKey],
            loading: false,
          },
        }));
      }
    },
    [beginRequest, customerId]
  );

  const refetchTabData = useCallback(
    (tabKey: string) => {
      return fetchTabData(tabKey, 1, false, true);
    },
    [fetchTabData]
  );

  const refreshBookingHistory = useCallback(async () => {
    setActiveTab('bookings');
    await Promise.all([fetchDetails(), fetchTabData('bookings', 1, false, true)]);
    optionsRef.current?.onUpdate?.();
  }, [fetchDetails, fetchTabData, optionsRef]);

  const refreshAllDetails = useCallback(async () => {
    const loadedTabs = Object.keys(tabDataMapRef.current).filter((key) =>
      ['bookings', 'notes', 'calls', 'timelineNotes'].includes(key)
    );
    const refresh = Promise.all([fetchDetails(), ...loadedTabs.map((key) => fetchTabData(key, 1, false, true))]);
    const summary = requests.current.get('summary');
    await refresh;
    if (!summary?.signal.aborted) optionsRef.current?.onUpdate?.();
  }, [fetchDetails, fetchTabData, optionsRef]);

  // Instantly refresh customer detail drawer when calls/bookings/customer data are updated
  useEffect(() => {
    if (!open || !customerId) return;
    // One save emits several synchronous events for different dashboard consumers.
    let pending = false;
    const handleDataChanged = (event: Event) => {
      const changedId = Number((event as CustomEvent).detail?.customerId);
      if (pending || (changedId > 0 && changedId !== customerId)) return;
      pending = true;
      queueMicrotask(() => {
        if (!pending) return;
        pending = false;
        void refreshAllDetails();
      });
    };
    window.addEventListener('mos-data-updated', handleDataChanged);
    window.addEventListener('mos-call-log-saved', handleDataChanged);
    window.addEventListener('mos-customer-updated', handleDataChanged);
    window.addEventListener('mos-booking-updated', handleDataChanged);
    return () => {
      pending = false;
      window.removeEventListener('mos-data-updated', handleDataChanged);
      window.removeEventListener('mos-call-log-saved', handleDataChanged);
      window.removeEventListener('mos-customer-updated', handleDataChanged);
      window.removeEventListener('mos-booking-updated', handleDataChanged);
    };
  }, [open, customerId, refreshAllDetails]);

  const handleTabChange = useCallback(
    (key: string) => {
      setActiveTab(key);
      if (key === 'timeline') {
        void Promise.all([
          fetchTabData('timelineNotes', 1, false),
          fetchTabData('notes', 1, false),
          fetchTabData('calls', 1, false),
        ]);
        return;
      }
      void fetchTabData(key, 1, false);
    },
    [fetchTabData]
  );

  useLayoutEffect(() => {
    const controllers = requests.current;
    tabDataMapRef.current = {};
    setTabDataMap({});
    setData(null);
    setDetailData(null);
    setForbiddenError(null);
    setForbiddenOwnership(null);
    if (open && customerId) {
      setActiveTab('bookings');
      void fetchDetails();
      void fetchTabData('bookings', 1, false);
      // Booking cards render their attached CC/CS notes immediately, so warm
      // only this first note page instead of the entire customer dossier.
      void fetchTabData('notes', 1, false);
    } else {
      setLoading(false);
    }
    return () => {
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
      detailRequestRef.current = null;
    };
  }, [open, customerId, fetchDetails, fetchTabData]);

  return {
    activeTab,
    tabDataMap,
    handleTabChange,
    fetchTabData,
    counts: (data?.counts as CustomerCounts | undefined) || DEFAULT_COUNTS,
    loading,
    data,
    detailData,
    forbiddenError,
    forbiddenOwnership,
    customer: data?.customer,
    stats: data?.stats,
    comboBalances: data?.comboBalances || [],
    bookings: data?.bookings || [],
    notes: data?.notes || [],
    calls: data?.calls || [],
    fetchDetails,
    loadDetailedData,
    refetchTabData,
    refreshBookingHistory,
    refreshAllDetails,
  };
}
