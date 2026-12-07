import {
  BarChart2,
  Bookmark,
  Calendar,
  Clock,
  Compass,
  FileText,
  Globe,
  Heart,
  Layers,
  Pin,
  Rocket,
  Sparkles,
  Target,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { PinnedLinkItem } from '@mos-lab/shared';
import type { SidebarGroupConfig, SidebarItemConfig } from '../../../config/sidebar.config';
import type { MenuItemLookup, PinnedSidebarItemConfig } from './sidebarNavTypes';
import type React from 'react';

export const SIDEBAR_COLLAPSED_GROUPS_V2_PREFIX = 'mos_sidebar_collapsed_groups_v2';
export const SIDEBAR_COLLAPSED_GROUPS_CHANGED_EVENT = 'mos_sidebar_collapsed_groups_changed';
export const BUG_INBOX_UPDATED_EVENT = 'mos-bug-inbox-updated';
export const SHOW_CUSTOM_CAMPAIGNS_STORAGE_KEY = 'mos_sidebar_show_custom_campaigns';
export const CAMPAIGN_VISIBILITY_STORAGE_KEY = 'mos_sidebar_campaign_visibility';
export const MENU_OPEN_KEYS_STORAGE_KEY = 'mos_menu_openKeys';
export const PINNED_EMPTY_PLACEHOLDER_KEY = 'pinned-empty-placeholder';
export const PINNED_DEFAULT_VISIBLE_LIMIT = 5;

const MOBILE_EXCLUDED_GROUP_KEYS = new Set(['grp-diagrams']);
const MOBILE_EXCLUDED_ITEM_KEYS = new Set([
  'catalog',
  'architecture',
  'diagrams',
  'menu-access',
  'design-system',
  'teams',
]);

export function getPinnedIconComponent(iconName?: string): LucideIcon {
  switch (iconName) {
    case 'Bookmark':
      return Bookmark;
    case 'Sparkles':
      return Sparkles;
    case 'Heart':
      return Heart;
    case 'Rocket':
      return Rocket;
    case 'Target':
      return Target;
    case 'Globe':
      return Globe;
    case 'BarChart2':
      return BarChart2;
    case 'Calendar':
      return Calendar;
    case 'FileText':
      return FileText;
    case 'Clock':
      return Clock;
    case 'Layers':
      return Layers;
    case 'Zap':
      return Zap;
    case 'Compass':
      return Compass;
    default:
      return Pin;
  }
}

export function getCollapsedGroupsStorageKey(scopeKey?: string): string {
  return scopeKey ? `${SIDEBAR_COLLAPSED_GROUPS_V2_PREFIX}:${scopeKey}` : SIDEBAR_COLLAPSED_GROUPS_V2_PREFIX;
}

export function readCollapsedGroupKeys(defaultKeys: string[] = [], scopeKey?: string): string[] {
  if (typeof window === 'undefined') return defaultKeys;
  try {
    const raw = window.localStorage.getItem(getCollapsedGroupsStorageKey(scopeKey));
    if (raw === null) {
      return defaultKeys;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string') : defaultKeys;
  } catch {
    return defaultKeys;
  }
}

export function writeCollapsedGroupKeys(keys: string[], scopeKey?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getCollapsedGroupsStorageKey(scopeKey), JSON.stringify(keys));
  } catch {
    // The in-memory state still works when browser storage is unavailable.
  }
}

export function readShowCustomCampaigns(): boolean {
  if (typeof window === 'undefined') return true;
  const saved = localStorage.getItem(SHOW_CUSTOM_CAMPAIGNS_STORAGE_KEY);
  return saved !== null ? saved === 'true' : true;
}

export function readCampaignVisibility(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  const saved = localStorage.getItem(CAMPAIGN_VISIBILITY_STORAGE_KEY);
  if (!saved) return {};
  try {
    const parsed = JSON.parse(saved);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function syncOpenKeysForPathname(pathname: string): string[] {
  let keys: string[] = [];
  try {
    const savedOpenKeys = localStorage.getItem(MENU_OPEN_KEYS_STORAGE_KEY);
    const parsed = savedOpenKeys ? JSON.parse(savedOpenKeys) : [];
    if (Array.isArray(parsed)) {
      keys = parsed.filter((key): key is string => typeof key === 'string');
    }
  } catch {
    keys = [];
  }

  let didOpenActiveParent = false;
  const routeParentPairs: Array<[string[], string]> = [
    [['/dashboard/nyc'], 'nyc-parent'],
    [['/dashboard/academy-leads/campaigns/'], 'academy-campaigns-parent'],
    [['/dashboard/inventory'], 'inventory-parent'],
    [['/dashboard/funds'], 'finance-funds-parent'],
  ];

  for (const [segments, parentKey] of routeParentPairs) {
    if (segments.some((segment) => pathname.includes(segment)) && !keys.includes(parentKey)) {
      keys.push(parentKey);
      didOpenActiveParent = true;
    }
  }

  if (didOpenActiveParent) {
    try {
      localStorage.setItem(MENU_OPEN_KEYS_STORAGE_KEY, JSON.stringify(keys));
    } catch {
      // Ignore storage write failures when browser storage is restricted.
    }
  }

  return keys;
}

export function persistOpenMenuKeys(keys: string[]): void {
  try {
    localStorage.setItem(MENU_OPEN_KEYS_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Ignore storage write failures when browser storage is restricted.
  }
}

export function countLeafItems(items: SidebarItemConfig[]): number {
  return items.reduce((total, item) => total + (item.children?.length ? countLeafItems(item.children) : 1), 0);
}

export function sumGroupBadgeCount(items: SidebarItemConfig[]): number {
  return items.reduce((total, item) => {
    const selfCount = typeof item.badgeCount === 'number' && item.badgeCount > 0 ? item.badgeCount : 0;
    const childCount = item.children?.length ? sumGroupBadgeCount(item.children) : 0;
    return total + selfCount + childCount;
  }, 0);
}

export function containsSelectedItem(item: SidebarItemConfig, selectedKey: string): boolean {
  return item.key === selectedKey || item.children?.some((child) => containsSelectedItem(child, selectedKey)) === true;
}

export function findActiveGroupKey(groups: SidebarGroupConfig[], selectedKey: string): string | null {
  for (const group of groups) {
    if (group.items.some((item) => containsSelectedItem(item, selectedKey))) {
      return group.groupKey;
    }
  }
  return null;
}

export function filterMobileSidebarGroups(groups: SidebarGroupConfig[]): SidebarGroupConfig[] {
  const filterItemList = (items: SidebarItemConfig[]): SidebarItemConfig[] =>
    items.flatMap((item) => {
      if (MOBILE_EXCLUDED_ITEM_KEYS.has(item.key)) return [];
      if (item.children?.length) {
        const children = filterItemList(item.children);
        return children.length > 0 ? [{ ...item, children }] : [];
      }
      return [item];
    });

  return groups
    .filter((group) => !MOBILE_EXCLUDED_GROUP_KEYS.has(group.groupKey))
    .map((group) => ({
      ...group,
      items: filterItemList(group.items),
    }))
    .filter((group) => group.items.length > 0);
}

export function buildMenuItemLookup(groups: SidebarGroupConfig[]): MenuItemLookup {
  const byKey = new Map<string, SidebarItemConfig>();
  const byPath = new Map<string, SidebarItemConfig>();

  const traverse = (items: SidebarItemConfig[]) => {
    for (const item of items) {
      if (item.key) byKey.set(item.key, item);
      if (item.path) {
        byPath.set(item.path, item);
        const clean = item.path.split('?')[0];
        if (clean && !byPath.has(clean)) {
          byPath.set(clean, item);
        }
      }
      if (item.children?.length) {
        traverse(item.children);
      }
    }
  };

  for (const group of groups) {
    traverse(group.items);
  }

  return { byKey, byPath };
}

export function normalizePinnedLinkTitle(title: string): string {
  if (title === 'mOS Inbox') return 'mOS Mission';
  if (title === 'Mục Tiêu Telesales T10') return 'Mục Tiêu Telesales';
  return title;
}

export function buildPinnedGroup(
  pinnedLinks: PinnedLinkItem[],
  resolveIcon: (item: PinnedLinkItem) => React.ReactNode,
  menuItemLookup?: MenuItemLookup
): SidebarGroupConfig {
  return {
    groupKey: 'grp-pinned',
    groupTitle: 'ĐÃ GHIM',
    items: pinnedLinks.map((item): PinnedSidebarItemConfig => {
      const matched = menuItemLookup
        ? (item.menuKey ? menuItemLookup.byKey.get(item.menuKey) : undefined) ||
          (item.url
            ? menuItemLookup.byPath.get(item.url) || menuItemLookup.byPath.get(item.url.split('?')[0])
            : undefined)
        : undefined;
      return {
        key: `pinned-${item.id}`,
        label: normalizePinnedLinkTitle(item.title),
        path: item.url,
        icon: resolveIcon(item),
        badgeCount: matched?.badgeCount,
        isExternal: item.isExternal,
        pinnedId: item.id,
        menuKey: item.menuKey || matched?.key,
      };
    }),
  };
}
