'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Customer, DailyPlan, ListCustomersParams, LocaCareStatus } from '@mos-lab/shared';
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

type MatchFilter = 'all' | 'matched' | 'unmatched';

interface QueueResult {
  statuses: Map<number, LocaCareStatus>;
  customers: Customer[];
  total: number;
  plans: DailyPlan[];
}
const emptyQueue: QueueResult = { customers: [], total: 0, plans: [], statuses: new Map() };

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

function readProcessed(key: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved as Record<number, string>;
  } catch {
    // Browser storage may be unavailable in private mode.
  }
  return {};
}

export function useLocaCareQueue(initialCustomerId: () => number | null, staffId: number) {
  const storageKey = 'loca:processed:' + staffId;
  const [processed, setProcessed] = useState(() => readProcessed(storageKey));
  const [match, setMatch] = useState<MatchFilter>('unmatched');
  const [hideDone, setHideDone] = useState(true);
  const [lastDone, setLastDone] = useState<LocaCareStatus>();
  const [storageError, setStorageError] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [source, setSource] = useState<QueueResult>(emptyQueue);
  const direct = useRef(initialCustomerId());
  const [fresh, setFresh] = useState<LocaCareStatus>();
  const [selectedId, setSelectedIdState] = useState(direct.current);
  function setSelectedId(value: number | null) {
    direct.current = null;
    setSelectedIdState(value);
  }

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

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const point = view === 'TOUCHPOINT' ? touchpoints.find((entry) => entry.key === activePoint) : undefined;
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
    setScanning(true);
    setSource(emptyQueue);
    setFresh(undefined);
    const timer = setTimeout(async () => {
      try {
        // A calendar plan can contain non-LoCa customers. Listing rechecks the current
        // assignment and Combo Live scope before a record is shown here.
        const plans = view === 'PLAN' ? await apiClient.plans.listToday() : [];
        if (abort.signal.aborted) return;
        if ((view === 'PLAN' && plans.length === 0) || (view === 'TOUCHPOINT' && !point)) {
          setSource(emptyQueue);
          return;
        }

        const params: ListCustomersParams = {
          bucket: 'COMBO_LIVE',
          includePotentialBasketTags: false,
          search: search.trim() || undefined,
          assignedStaffId: view === 'PLAN' || scope === 'me' ? 'me' : undefined,
          // The customer API returns the full filtered set for explicit IDs.
          page: 1,
          limit: 200,
        };
        if (view === 'PLAN') params.ids = Array.from(new Set(plans.map((plan) => plan.legacyUserId))).join(',');
        if (view === 'CALLBACK') params.hasCallback = true;
        if (view === 'EXPIRING') params.hsd30 = true;
        if (view === 'TOUCHPOINT' && point) {
          params.daysSinceLastVisitMin = point.key === 'now' ? 1 : point.daysMin;
          params.daysSinceLastVisitMax = point.key === 'now' ? 1 : point.daysMax;
        }

        const customers: Customer[] = [];
        const statuses = new Map<number, LocaCareStatus>();
        const seen = new Set<number>();
        for (let batch = 1; !abort.signal.aborted; batch++) {
          const result = await apiClient.customers.list({ ...params, page: batch }, { signal: abort.signal });
          if (abort.signal.aborted) return;
          for (let start = 0; start < result.data.length; start += 32) {
            const rows = result.data.slice(start, start + 32).filter((row) => !seen.has(row.id));
            if (!rows.length) continue;
            const summaries = await apiClient.customers.getLocaCareStatuses(
              rows.map((row) => row.id),
              { signal: abort.signal }
            );
            if (abort.signal.aborted) return;
            for (const summary of summaries) statuses.set(summary.customerId, summary);
            for (const row of rows) {
              seen.add(row.id);
              customers.push(row);
            }
            setSource({
              customers: [...customers],
              statuses: new Map(statuses),
              total: result.pagination.total,
              plans,
            });
            setLoading(false);
          }
          if (view === 'PLAN' || !result.data.length || batch * Number(params.limit) >= result.pagination.total) break;
        }
      } catch {
        if (!abort.signal.aborted) setError(true);
      } finally {
        if (!abort.signal.aborted) {
          setLoading(false);
          setScanning(false);
        }
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [view, scope, search, point, revision]);

  const statuses = useMemo(() => {
    if (!fresh) return source.statuses;
    return new Map(source.statuses).set(fresh.customerId, fresh);
  }, [source.statuses, fresh]);
  const filtered = useMemo(
    () =>
      source.customers.filter((customer) => {
        const status = statuses.get(customer.id);
        if (hideDone && status && processed[customer.id] === status.revision) return false;
        if (match === 'all') return true;
        return match === 'matched' ? status?.matched : !status?.matched;
      }),
    [source.customers, statuses, hideDone, processed, match]
  );

  const customers = useMemo(() => filtered.slice((page - 1) * pageSize, page * pageSize), [filtered, page, pageSize]);
  const queue = { customers, total: filtered.length, plans: source.plans };
  useEffect(() => {
    if (loading) return;
    const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (page > lastPage && !scanning) {
      setPage(lastPage);
      return;
    }
    if (direct.current != null) {
      const position = filtered.findIndex((row) => row.id === direct.current);
      if (position >= 0) {
        setPage(Math.floor(position / pageSize) + 1);
        direct.current = null;
      }
      return;
    }
    if (scanning && !customers.length) return;
    const target = edge === 'last' ? customers.at(-1) : customers[0];
    setSelectedIdState((current) => (customers.some((row) => row.id === current) ? current : (target?.id ?? null)));
  }, [customers, filtered, edge, page, pageSize, loading, scanning]);

  function markProcessed(status: LocaCareStatus, done: boolean) {
    const next = { ...processed };
    if (done) next[status.customerId] = status.revision;
    else delete next[status.customerId];
    setProcessed(next);
    setLastDone(done ? status : undefined);
    if (done && hideDone && selectedId === status.customerId) setSelectedId(null);
    if (!done) {
      direct.current = status.customerId;
      setSelectedIdState(status.customerId);
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  function resetSelection(target: 'first' | 'last' = 'first') {
    setSelectedId(null);
    setLastDone(undefined);
    setEdge(target);
  }

  return {
    selectedId,
    revision,
    setSelectedId,
    statuses,
    processed,
    match,
    hideDone,
    markProcessed,
    lastDone,
    storageError,
    setFresh,
    scanning,
    scanned: source.customers.length,
    sourceTotal: source.total,
    setMatch: (value: MatchFilter) => {
      resetSelection();
      setPage(1);
      setMatch(value);
    },
    setHideDone: (value: boolean) => {
      resetSelection();
      setPage(1);
      setHideDone(value);
    },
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
