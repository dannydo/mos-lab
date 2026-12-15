'use client';

import { useEffect, useRef } from 'react';
import type { AiScreenSnapshot } from '@mos-lab/shared';
import { captureActiveScreenSnapshot } from './maiScreenSnapshot';

interface UseGlobalContextAwarenessParams {
  enabled: boolean;
  isOpen: boolean;
  pathname: string | null;
  onSnapshot: (snapshot: AiScreenSnapshot | null) => void;
}

function getSnapshotSignature(snapshot: AiScreenSnapshot | null): string {
  if (!snapshot) return 'null';
  const { capturedAt: _ignored, ...rest } = snapshot;
  return JSON.stringify(rest);
}

/**
 * Observes the active `.dashboard-content` workspace ONLY while MAI Sidebar is open and
 * context sharing is enabled, publishing debounced KPI/table snapshots into MaiAgentContext.
 */
export function useGlobalContextAwareness({
  enabled,
  isOpen,
  pathname,
  onSnapshot,
}: UseGlobalContextAwarenessParams): void {
  const onSnapshotRef = useRef(onSnapshot);
  onSnapshotRef.current = onSnapshot;
  const lastSignatureRef = useRef<string>('');

  useEffect(() => {
    if (!enabled || !isOpen || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    let cancelled = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let initialTimer: ReturnType<typeof setTimeout> | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let observer: MutationObserver | null = null;

    const captureAndEmit = () => {
      if (cancelled) return;
      const snapshot = captureActiveScreenSnapshot();
      const sig = getSnapshotSignature(snapshot);
      if (sig === lastSignatureRef.current) return;
      lastSignatureRef.current = sig;
      onSnapshotRef.current(snapshot);
    };

    initialTimer = setTimeout(captureAndEmit, 300);
    settleTimer = setTimeout(captureAndEmit, 1200);

    const root = document.querySelector('.dashboard-content') || document.querySelector('main');
    if (root && typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(() => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(captureAndEmit, 800);
      });
      observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    return () => {
      cancelled = true;
      if (initialTimer) clearTimeout(initialTimer);
      if (settleTimer) clearTimeout(settleTimer);
      if (debounceTimer) clearTimeout(debounceTimer);
      observer?.disconnect();
    };
  }, [enabled, isOpen, pathname]);
}
