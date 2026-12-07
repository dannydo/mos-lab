'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  persistOpenMenuKeys,
  readCollapsedGroupKeys,
  SIDEBAR_COLLAPSED_GROUPS_CHANGED_EVENT,
  syncOpenKeysForPathname,
  writeCollapsedGroupKeys,
} from './sidebarNavUtils';

interface UseSidebarMenuExpansionOptions {
  pathname: string;
  defaultCollapsedGroupKeys?: string[];
  storageScopeKey?: string;
  activeGroupKey?: string | null;
}

export function useSidebarMenuExpansion({
  pathname,
  defaultCollapsedGroupKeys = [],
  storageScopeKey,
  activeGroupKey = null,
}: UseSidebarMenuExpansionOptions) {
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const [collapsedGroupKeys, setCollapsedGroupKeys] = useState<string[]>(() =>
    readCollapsedGroupKeys(defaultCollapsedGroupKeys, storageScopeKey)
  );
  const [openRailMenuKey, setOpenRailMenuKey] = useState<string | null>(null);

  const defaultKeysSignature = defaultCollapsedGroupKeys.join('|');

  useEffect(() => {
    const syncCollapsedGroups = () =>
      setCollapsedGroupKeys(readCollapsedGroupKeys(defaultCollapsedGroupKeys, storageScopeKey));
    syncCollapsedGroups();
    window.addEventListener('storage', syncCollapsedGroups);
    window.addEventListener(SIDEBAR_COLLAPSED_GROUPS_CHANGED_EVENT, syncCollapsedGroups);
    return () => {
      window.removeEventListener('storage', syncCollapsedGroups);
      window.removeEventListener(SIDEBAR_COLLAPSED_GROUPS_CHANGED_EVENT, syncCollapsedGroups);
    };
  }, [defaultKeysSignature, storageScopeKey]);

  useEffect(() => {
    setOpenRailMenuKey(null);
  }, [pathname]);

  useEffect(() => {
    setOpenKeys(syncOpenKeysForPathname(pathname));
  }, [pathname]);

  const handleOpenChange = useCallback((keys: string[]) => {
    setOpenKeys(keys);
    persistOpenMenuKeys(keys);
  }, []);

  const handleGroupCollapse = useCallback(
    (groupKey: string) => {
      setCollapsedGroupKeys((currentKeys) => {
        const nextKeys = currentKeys.includes(groupKey)
          ? currentKeys.filter((key) => key !== groupKey)
          : [...currentKeys, groupKey];
        writeCollapsedGroupKeys(nextKeys, storageScopeKey);
        window.queueMicrotask(() => window.dispatchEvent(new Event(SIDEBAR_COLLAPSED_GROUPS_CHANGED_EVENT)));
        return nextKeys;
      });
    },
    [storageScopeKey]
  );

  // Ensure the group containing the current route is never hidden behind a closed section on page load/navigation.
  const effectiveCollapsedGroupKeys = useMemo(
    () => (activeGroupKey ? collapsedGroupKeys.filter((key) => key !== activeGroupKey) : collapsedGroupKeys),
    [activeGroupKey, collapsedGroupKeys]
  );

  return {
    openKeys,
    handleOpenChange,
    collapsedGroupKeys: effectiveCollapsedGroupKeys,
    handleGroupCollapse,
    openRailMenuKey,
    setOpenRailMenuKey,
  };
}
