'use client';

import { useEffect, useRef, useState } from 'react';
import type { InventoryRolePreviewKey, InventorySseEventPayload } from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';

export function useInventorySse(opts: {
  enabled: boolean;
  previewRole?: InventoryRolePreviewKey;
  previewStoreId?: number | null;
  onEvent: (event: InventorySseEventPayload) => void;
}) {
  const { enabled, previewRole, previewStoreId, onEvent } = opts;
  const [connected, setConnected] = useState(false);
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof EventSource === 'undefined') {
      setConnected(false);
      return;
    }

    const url = apiClient.inventory.getSseEventsUrl({ previewRole, previewStoreId });
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let backoffMs = 1000;
    let disposed = false;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const closeSource = () => {
      clearReconnectTimer();
      if (source) {
        source.close();
        source = null;
      }
      setConnected(false);
    };

    const listen = (es: EventSource, type: InventorySseEventPayload['type']) => {
      es.addEventListener(type, (evt) => {
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as InventorySseEventPayload;
          handlerRef.current(parsed);
        } catch {
          // Ignore malformed frame
        }
      });
    };

    const connect = () => {
      if (disposed || document.hidden || source) return;
      const es = new EventSource(url);
      source = es;

      es.addEventListener('connected', () => {
        backoffMs = 1000;
        setConnected(true);
      });
      es.onopen = () => {
        backoffMs = 1000;
        setConnected(true);
      };
      es.onerror = () => {
        setConnected(false);
        es.close();
        if (source === es) {
          source = null;
        }
        if (disposed || document.hidden || reconnectTimer !== null) return;
        const delay = backoffMs;
        backoffMs = Math.min(30_000, backoffMs * 2);
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          connect();
        }, delay);
      };

      listen(es, 'check-update');
      listen(es, 'output-assign');
      listen(es, 'order-add');
      listen(es, 'job-completed');
      listen(es, 'order-push-digest');
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        closeSource();
      } else {
        backoffMs = 1000;
        connect();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (!document.hidden) {
      connect();
    }

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      closeSource();
    };
  }, [enabled, previewRole, previewStoreId]);

  return { connected };
}
