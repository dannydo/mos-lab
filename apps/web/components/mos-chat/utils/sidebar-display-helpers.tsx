'use client';

import React from 'react';
import type { MosChatConversation } from '@mos-lab/shared';
import { FeatherSvg } from '../../../app/ios-app/components/ui-kit/CvFeatherLabels';
import { AI_COPILOT_CONV_ID } from '../constants/chat-constants';

export const SIDEBAR_WIDTH_DEFAULT = 280;
export const SIDEBAR_WIDTH_MIN = 220;
export const SIDEBAR_WIDTH_MAX = 420;
export const SIDEBAR_DM_DEFAULT_LIMIT = 8;

export type MosChatSidebarDensity = 'comfortable' | 'compact';

const UNICODE_FEATHER = '\u{1FAB6}';

/**
 * Render a conversation display name, replacing any legacy Unicode feather
 * character with the Wings vector `<FeatherSvg />` badge.
 */
export function renderSidebarDisplayName(name: string): React.ReactNode {
  if (!name || !name.includes(UNICODE_FEATHER)) {
    return name;
  }
  const parts = name.split(UNICODE_FEATHER);
  return parts.map((part, idx) => (
    <React.Fragment key={idx}>
      {part}
      {idx < parts.length - 1 && <FeatherSvg className="w-3 h-3 text-amber-400 inline-block align-[-1px] mx-0.5" />}
    </React.Fragment>
  ));
}

/**
 * Strip markdown emphasis, inline code, links, and heading/quote prefixes
 * so single-line sidebar message previews read cleanly.
 */
export function formatSidebarPreviewText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*(?:#{1,6}\s+|>\s+)/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Cap large counter badges at `99+` to prevent horizontal crowding.
 */
export function formatCompactBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

export interface SelectVisibleSectionItemsParams {
  sectionId: string;
  items: MosChatConversation[];
  activeConversationId?: string;
  pinnedIds: string[];
  isExpanded: boolean;
  isSearching: boolean;
  unreadOnly: boolean;
  getEffectiveUnreadCount: (conv: MosChatConversation) => number;
  limit?: number;
}

export interface SelectVisibleSectionItemsResult {
  visibleItems: MosChatConversation[];
  hiddenCount: number;
  canToggleExpand: boolean;
}

/**
 * Fold long Direct Message lists to `limit` items while always keeping
 * pinned, AI, self-note, active, and unread conversations visible.
 */
export function selectVisibleSectionItems({
  sectionId,
  items,
  activeConversationId,
  pinnedIds,
  isExpanded,
  isSearching,
  unreadOnly,
  getEffectiveUnreadCount,
  limit = SIDEBAR_DM_DEFAULT_LIMIT,
}: SelectVisibleSectionItemsParams): SelectVisibleSectionItemsResult {
  const isFoldableSection = sectionId === 'dm' && !isSearching && !unreadOnly && items.length > limit;
  if (!isFoldableSection) {
    return {
      visibleItems: items,
      hiddenCount: 0,
      canToggleExpand: false,
    };
  }

  const pinnedSet = new Set(pinnedIds);
  const retainedIds = new Set<string>();

  for (const conv of items) {
    const isPriority =
      pinnedSet.has(conv.id) ||
      conv.id === AI_COPILOT_CONV_ID ||
      Boolean(conv.isSelf || conv.id.startsWith('dm-self-')) ||
      conv.id === activeConversationId ||
      getEffectiveUnreadCount(conv) > 0;
    if (isPriority) {
      retainedIds.add(conv.id);
    }
  }

  for (const conv of items) {
    if (retainedIds.size >= limit) break;
    if (!retainedIds.has(conv.id)) {
      retainedIds.add(conv.id);
    }
  }

  const visibleWhenCollapsed = items.filter((conv) => retainedIds.has(conv.id));
  const hiddenCount = items.length - visibleWhenCollapsed.length;

  if (hiddenCount <= 0) {
    return {
      visibleItems: items,
      hiddenCount: 0,
      canToggleExpand: false,
    };
  }

  return {
    visibleItems: isExpanded ? items : visibleWhenCollapsed,
    hiddenCount: isExpanded ? 0 : hiddenCount,
    canToggleExpand: true,
  };
}
