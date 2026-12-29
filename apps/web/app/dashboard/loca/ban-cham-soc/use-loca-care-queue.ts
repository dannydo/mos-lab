'use client';

import { useEffect, useState } from 'react';
import type { Customer, DailyPlan, ListCustomersParams } from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import type { Touchpoint } from '../hooks/use-loca-data/types';

export type LocaCareQueueView = 'PLAN' | 'TOUCHPOINT' | 'CALLBACK' | 'EXPIRING' | 'DIRECTORY';

export const queueViews: { value: LocaCareQueueView; label: string }[] = [
  { value: 'PLAN', label: 'Kế hoạch hôm nay' },
  { value: 'TOUCHPOINT', label: 'Theo mốc LoCa' },
  { value: 'CALLBACK', label: 'Lịch gọi lại' },
  { value: 'EXPIRING', label: 'Gói cận hạn' },
  { value: 'DIRECTORY', label: 'Tra cứu LoCa' },
];

export const queuePageSizeOptions = [10, 12, 20, 50, 100];
const defaultPageSize = 12;

interface QueueResult {
  customers: Customer[];
  total: number;
  plans: DailyPlan[];
}
const emptyQueue: QueueResult = { customers: [], total: 0, plans: [] };

function parseConfig(raw: unknown): Touchpoint[] {
  if (!raw || typeof raw !== 'object' || !('LOCA_ALL' in raw) || !Array.isArray(raw.LOCA_ALL)) return [];
  return raw.LOCA_ALL.filter((point): point is Touchpoint =>
    Boolean(
      point &&
      typeof point.key === 'string' &&
      point.key &&
      typeof point.label === 'string' &&
      Number.isInteger(point.daysMin) &&
      Number.isInteger(point.daysMax) &&
      point.daysMin <= point.daysMax
    )
  );
}

export function useLocaCareQueue(initialCustomerId: () => number | null) {
  const [selectedId, setSelectedId] = useState(initialCustomerId);
  const [edge, setEdge] = useState<'first' | 'last'>('first');
  const [view, setView] = useState<LocaCareQueueView>('DIRECTORY');
  const [directoryScope, setDirectoryScope] = useState<'me' | 'ALL'>('ALL');
  const [workScope, setWorkScope] = useState<'me' | 'ALL'>('me');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [activePoint, setActivePoint] = useState<string>();
  const [touchpoints, setTouchpoints] = useState<Touchpoint[]>([]);
  const [configError, setConfigError] = useState(false);
  const [configLoading, setConfigLoading] = useState(true);
  const [queue, setQueue] = useState<QueueResult>(emptyQueue);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const point = touchpoints.find((entry) => entry.key === activePoint);
  const scope = view === 'DIRECTORY' ? directoryScope : workScope;

  useEffect(() => {
    let cancelled = false;
    apiClient.loca
      .getConfig()
      .then((raw) => {
        if (cancelled) return;
        const points = parseConfig(raw);
        setTouchpoints(points);
        setActivePoint(points[0]?.key);
      })
      .catch(() => {
        if (!cancelled) setConfigError(true);
      })
      .finally(() => {
        if (!cancelled) setConfigLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError(false);
    const timer = setTimeout(async () => {
      try {
        // A calendar plan can contain non-LoCa customers. Listing rechecks the current
        // assignment and Combo Live scope before a record is shown here.
        const plans = view === 'PLAN' ? await apiClient.plans.listToday() : [];
        if (abort.signal.aborted) return;
        if ((view === 'PLAN' && plans.length === 0) || (view === 'TOUCHPOINT' && !point)) {
          setQueue(emptyQueue);
          return;
        }

        const params: ListCustomersParams = {
          bucket: 'COMBO_LIVE',
          includePotentialBasketTags: false,
          search: search.trim() || undefined,
          assignedStaffId: view === 'PLAN' || scope === 'me' ? 'me' : undefined,
          // The customer API returns the full filtered set for explicit IDs.
          page: view === 'PLAN' ? 1 : page,
          limit: pageSize,
        };
        if (view === 'PLAN') params.ids = Array.from(new Set(plans.map((plan) => plan.legacyUserId))).join(',');
        if (view === 'CALLBACK') params.hasCallback = true;
        if (view === 'EXPIRING') params.hsd30 = true;
        if (view === 'TOUCHPOINT' && point) {
          params.daysSinceLastVisitMin = point.key === 'now' ? 1 : point.daysMin;
          params.daysSinceLastVisitMax = point.key === 'now' ? 1 : point.daysMax;
        }

        const result = await apiClient.customers.list(params, { signal: abort.signal });
        if (abort.signal.aborted) return;
        const total = result.pagination.total;
        const lastPage = Math.max(1, Math.ceil(total / pageSize));
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        const customers = view === 'PLAN' ? result.data.slice((page - 1) * pageSize, page * pageSize) : result.data;
        setQueue({ customers, total, plans });
        const target = edge === 'last' ? customers.at(-1) : customers[0];
        setSelectedId((current) => {
          // Keep a direct link even if that customer is outside the initial page.
          if (current != null && (!revision || customers.some((customer) => customer.id === current))) return current;
          return target?.id ?? null;
        });
      } catch {
        if (!abort.signal.aborted) {
          setQueue(emptyQueue);
          setError(true);
        }
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [view, scope, search, page, pageSize, point, revision, edge]);

  function resetSelection(target: 'first' | 'last' = 'first') {
    setLoading(true);
    setSelectedId(null);
    setEdge(target);
  }

  return {
    selectedId,
    setSelectedId,
    view,
    scope,
    search,
    page,
    pageSize,
    touchpoints,
    activePoint,
    point,
    queue,
    loading,
    error,
    configError,
    configLoading,
    setView: (value: LocaCareQueueView) => {
      if (value === view) return;
      resetSelection();
      setView(value);
      setPage(1);
    },
    setScope: (value: 'me' | 'ALL') => {
      if (value === scope) return;
      resetSelection();
      if (view === 'DIRECTORY') setDirectoryScope(value);
      else setWorkScope(value);
      setPage(1);
    },
    openDirectory: () => {
      resetSelection();
      setView('DIRECTORY');
      setDirectoryScope('ALL');
      setPage(1);
    },
    setSearch: (value: string) => {
      if (value === search) return;
      resetSelection();
      setSearch(value);
      setPage(1);
    },
    setActivePoint: (value: string) => {
      if (value === activePoint) return;
      resetSelection();
      setActivePoint(value);
      setPage(1);
    },
    changePagination: (nextPage: number, nextPageSize: number, target: 'first' | 'last' = 'first') => {
      if (nextPage === page && nextPageSize === pageSize) return;
      resetSelection(target);
      setPageSize(nextPageSize);
      setPage(nextPageSize === pageSize ? nextPage : 1);
    },
    reload: () => setRevision((value) => value + 1),
  };
}
