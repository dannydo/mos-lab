'use client';

import { useCallback, useEffect, useState } from 'react';
import dayjs from 'dayjs';
import type { OnlineStaffPresenceItem } from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import { pollWithAbort, pollingCoordinator } from '../../lib/api/base';

export interface DashboardOnlineMember {
  id: string;
  initials: string;
  name: string;
  avatarUrl: string | null;
  color: string;
}

const ONLINE_MEMBER_COLOR_MAP: Record<string, string> = {
  TN: 'linear-gradient(135deg, #EC4899, #DB2777)',
  HM: 'linear-gradient(135deg, #A855F7, #9333EA)',
  VT: 'linear-gradient(135deg, #06B6D4, #0891B2)',
  KL: 'linear-gradient(135deg, #10B981, #059669)',
  TH: 'linear-gradient(135deg, #F97316, #EA580C)',
  DD: 'linear-gradient(135deg, #D4A84B, #B8902F)',
};

const isDocumentVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible';

function mapOnlineMembers(list: OnlineStaffPresenceItem[]): DashboardOnlineMember[] {
  return list.map((m) => {
    const initials = m.displayName
      ? m.displayName
          .split(' ')
          .map((n: string) => n[0])
          .join('')
          .slice(0, 2)
          .toUpperCase()
      : m.username?.slice(0, 2).toUpperCase() || '??';

    const rawAvatar = m.avatarUrl || null;
    const formattedAvatar = rawAvatar
      ? rawAvatar.replace(/^https?:\/\/(s|api|www)?\.?wingslashes\.com/, 'https://cdn.wingslashes.com')
      : null;

    return {
      id: String(m.id),
      initials,
      name: m.displayName || m.username,
      avatarUrl: formattedAvatar,
      color: ONLINE_MEMBER_COLOR_MAP[initials] || 'linear-gradient(135deg, #6B7280, #4B5563)',
    };
  });
}

export function useDashboardHeaderPolling(hasAuthenticatedUser: boolean, isCvAccount: boolean) {
  const [onlineMembers, setOnlineMembers] = useState<DashboardOnlineMember[]>([]);
  const [dailyCallsCount, setDailyCallsCount] = useState(0);
  const [pendingAllocationCount, setPendingAllocationCount] = useState(0);
  const [workingCvCount, setWorkingCvCount] = useState(0);
  const [deployedAt, setDeployedAt] = useState<string | null>(null);

  const fetchPendingAllocationsCount = useCallback(async () => {
    await pollWithAbort('layout:pendingAllocations', async (signal) => {
      const list = await apiClient.allocation.getPendingBatches({ signal, isPolling: true });
      const nextCount = list?.length || 0;
      setPendingAllocationCount((prev) => (prev === nextCount ? prev : nextCount));
      return list;
    });
  }, []);

  const fetchDailyCallsCount = useCallback(async () => {
    await pollWithAbort('layout:dailyCalls', async (signal) => {
      const todayStr = dayjs().format('YYYY-MM-DD');
      const res = await apiClient.calls.listDaily({ date: todayStr, scope: 'me' }, { signal, isPolling: true });
      const nextCount = res?.length || 0;
      setDailyCallsCount((prev) => (prev === nextCount ? prev : nextCount));
      return res;
    });
  }, []);

  const fetchShellSummary = useCallback(async () => {
    await pollWithAbort('layout:shellSummary', async (signal) => {
      const summary = await apiClient.dashboardShell.getSummary({ signal, isPolling: true });
      if (!summary) return summary;

      setDeployedAt((prev) => (prev === summary.deployedAt ? prev : summary.deployedAt));

      if (!isCvAccount) {
        setWorkingCvCount((prev) => (prev === summary.workingCvCount ? prev : summary.workingCvCount));
        setPendingAllocationCount((prev) =>
          prev === summary.pendingAllocationCount ? prev : summary.pendingAllocationCount
        );
        setDailyCallsCount((prev) => (prev === summary.dailyCallsCount ? prev : summary.dailyCallsCount));

        if (Array.isArray(summary.onlineStaff)) {
          const mapped = mapOnlineMembers(summary.onlineStaff);
          setOnlineMembers((prev) => {
            try {
              return JSON.stringify(prev) === JSON.stringify(mapped) ? prev : mapped;
            } catch {
              return mapped;
            }
          });
        }
      }
      return summary;
    });
  }, [isCvAccount]);

  useEffect(() => {
    if (!hasAuthenticatedUser) return;
    const initialTimer = setTimeout(() => {
      if (isDocumentVisible()) void fetchShellSummary();
    }, 350);
    const interval = setInterval(() => {
      if (isDocumentVisible()) void fetchShellSummary();
    }, 30_000);

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        pollingCoordinator.abortAll('TAB_HIDDEN');
      } else if (document.visibilityState === 'visible') {
        void fetchShellSummary();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      pollingCoordinator.abortAll('UNMOUNT');
    };
  }, [fetchShellSummary, hasAuthenticatedUser]);

  return {
    onlineMembers,
    dailyCallsCount,
    pendingAllocationCount,
    workingCvCount,
    deployedAt,
    fetchDailyCallsCount,
    fetchPendingAllocationsCount,
  };
}
