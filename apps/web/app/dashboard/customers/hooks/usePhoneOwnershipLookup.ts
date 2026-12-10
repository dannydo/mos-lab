'use client';

import { useEffect, useState } from 'react';
import { type CustomerOwnershipLookupItem, isEligiblePhoneLookupQuery } from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';

interface UsePhoneOwnershipLookupParams {
  searchQuery: string;
  listLoading: boolean;
  listCount: number;
  enabled?: boolean;
}

export function usePhoneOwnershipLookup({
  searchQuery,
  listLoading,
  listCount,
  enabled = true,
}: UsePhoneOwnershipLookupParams) {
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupItems, setLookupItems] = useState<CustomerOwnershipLookupItem[]>([]);

  useEffect(() => {
    const trimmed = String(searchQuery || '').trim();
    if (!enabled || listLoading || listCount > 0 || !isEligiblePhoneLookupQuery(trimmed)) {
      setLookupItems([]);
      setLookupLoading(false);
      return;
    }

    const abortController = new AbortController();
    const timer = setTimeout(async () => {
      setLookupLoading(true);
      try {
        const res = await apiClient.customers.lookupOwnership(trimmed, {
          signal: abortController.signal,
        });
        if (!abortController.signal.aborted) {
          setLookupItems(res?.data || []);
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('Phone ownership lookup failed:', err);
          setLookupItems([]);
        }
      } finally {
        if (!abortController.signal.aborted) {
          setLookupLoading(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      abortController.abort();
    };
  }, [searchQuery, listLoading, listCount, enabled]);

  return { lookupLoading, lookupItems };
}
