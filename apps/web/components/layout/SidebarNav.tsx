'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu } from 'antd';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { isCvRole, type SafeAny } from '@mos-lab/shared';
import { buildEcosystemNavModel } from '../../config/ecosystem-nav';
import { getSelectedMenuKey, getSidebarGroups } from '../../config/sidebar.config';
import {
  orderAndResolveDefaultCollapsedGroups,
  shouldRenderFlatSidebar,
} from '../../config/sidebar/sidebar-role-defaults';
import { usePinnedLinks } from '../../hooks/usePinnedLinks';
import { useResponsiveTier } from '../../hooks/useResponsiveTier';
import { openBugReport } from '../../lib/bug-diagnostics';
import { openMosBible } from '../../lib/mos-bible-launcher';
import { AppIcon } from '../ui/AppIcon';
import { AddPinnedLinkModal } from './AddPinnedLinkModal';
import { SidebarCollapsedRail } from './sidebar-nav/SidebarCollapsedRail';
import { SidebarFooterDock } from './sidebar-nav/SidebarFooterDock';
import { buildExpandedMenuItems, buildFlatMenuItems } from './sidebar-nav/sidebarMenuItems';
import type {
  EcosystemNavigateHandler,
  SidebarMenuItemBuilderContext,
  SidebarNavProps,
} from './sidebar-nav/sidebarNavTypes';
import {
  buildMenuItemLookup,
  buildPinnedGroup,
  filterMobileSidebarGroups,
  findActiveGroupKey,
} from './sidebar-nav/sidebarNavUtils';
import { resolvePinnedIconNode } from './sidebar-nav/SidebarPinnedIcon';
import { SidebarQuickFilter, SidebarQuickFilterResults } from './sidebar-nav/SidebarQuickFilter';
import {
  buildSearchableSidebarEntries,
  filterSidebarEntries,
  type SearchableSidebarEntry,
} from './sidebar-nav/sidebarSearchUtils';
import { usePinnedDragAndDrop } from './sidebar-nav/usePinnedDragAndDrop';
import { useSidebarData } from './sidebar-nav/useSidebarData';
import { useSidebarMenuExpansion } from './sidebar-nav/useSidebarMenuExpansion';

export type { SidebarNavProps };

function SidebarNavComponent({
  collapsed,
  themeMode,
  token: _token,
  userRole,
  teamCodes,
  isTrainingMentee,
  userId,
  userIdentity,
  unreadChatCount = 0,
  bugAttentionCount = 0,
  isMosChatOpen = false,
  onRequestExpandSidebar,
  onOpenChat,
  onNavigate,
}: SidebarNavProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const assignedStaffId = searchParams.get('assignedStaffId');
  const isCvAccount = isCvRole(userRole);

  const [filterQuery, setFilterQuery] = useState('');
  const [activeResultIndex, setActiveResultIndex] = useState(0);
  const [focusSearchTick, setFocusSearchTick] = useState(0);
  const [showAllPinned, setShowAllPinned] = useState(false);

  const { pinnedLinks, isPinned, pinLink, unpinLink, reorderLinks } = usePinnedLinks(
    isCvAccount ? undefined : userId || userIdentity?.username
  );
  const [isAddPinnedModalOpen, setIsAddPinnedModalOpen] = useState(false);

  const { handleDragStart, handleDragOver, handleDrop } = usePinnedDragAndDrop(pinnedLinks, reorderLinks);
  const {
    activeCampaigns,
    academySidebarCampaigns,
    academyAccess,
    menuVisibility,
    categoryVisibility,
    bugInboxApprovalCount,
    bkReviewActionCount,
    showCustomCampaigns,
    campaignVisibility,
  } = useSidebarData({ userRole, userIdentity, isCvAccount });

  const [savedAdminRole, setSavedAdminRole] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      setSavedAdminRole(window.localStorage.getItem('mos_ios_selected_role'));
    } catch {
      setSavedAdminRole(null);
    }
  }, [pathname]);

  useEffect(() => {
    setFilterQuery('');
    setActiveResultIndex(0);
  }, [pathname]);

  const ecosystemModel = useMemo(
    () =>
      buildEcosystemNavModel({
        userRole,
        teamCodes,
        isTrainingMentee,
        unreadChatCount,
        missionBadgeCount: bugInboxApprovalCount,
        bugAttentionCount,
        savedAdminRole,
        menuVisibility,
      }),
    [
      userRole,
      teamCodes,
      isTrainingMentee,
      unreadChatCount,
      bugInboxApprovalCount,
      bugAttentionCount,
      savedAdminRole,
      menuVisibility,
    ]
  );

  const handleNavigateInternal = useCallback(
    (path: string) => {
      router.push(path);
      onNavigate?.();
    },
    [onNavigate, router]
  );

  const handlePrefetchPath = useCallback(
    (path: string) => {
      router.prefetch(path);
    },
    [router]
  );

  const handleEcosystemNavigate: EcosystemNavigateHandler = useCallback(
    (key, href, action, comingSoon) => {
      if (comingSoon) return;
      if (action === 'open-bible') {
        openMosBible();
        onNavigate?.();
        return;
      }
      if (action === 'open-feedback') {
        openBugReport(undefined, { preferHistoryIfPending: true });
        onNavigate?.();
        return;
      }
      if (key === 'chat' && onOpenChat) {
        onOpenChat();
        onNavigate?.();
        return;
      }
      router.push(href);
      onNavigate?.();
    },
    [onNavigate, onOpenChat, router]
  );

  const selectedKey = getSelectedMenuKey(pathname, assignedStaffId, academySidebarCampaigns, searchParams.get('tab'));
  const sidebarGroups = getSidebarGroups(
    userRole,
    activeCampaigns,
    showCustomCampaigns,
    campaignVisibility,
    academySidebarCampaigns,
    academyAccess,
    menuVisibility,
    categoryVisibility,
    userIdentity,
    bugInboxApprovalCount,
    [],
    bkReviewActionCount,
    pathname
  );

  const tier = useResponsiveTier();
  const responsiveGroups = tier === 'mobile' ? filterMobileSidebarGroups(sidebarGroups) : sidebarGroups;

  const { orderedGroups, defaultCollapsedGroupKeys, profileKey } = useMemo(
    () => orderAndResolveDefaultCollapsedGroups(responsiveGroups, { userRole, teamCodes }),
    [responsiveGroups, teamCodes, userRole]
  );

  const activeGroupKey = useMemo(() => findActiveGroupKey(orderedGroups, selectedKey), [orderedGroups, selectedKey]);
  const storageScopeKey = `${userIdentity?.username || 'anon'}:${profileKey}`;

  const { openKeys, handleOpenChange, collapsedGroupKeys, handleGroupCollapse, openRailMenuKey, setOpenRailMenuKey } =
    useSidebarMenuExpansion({
      pathname,
      defaultCollapsedGroupKeys,
      storageScopeKey,
      activeGroupKey,
    });

  const menuItemLookup = useMemo(() => buildMenuItemLookup(orderedGroups), [orderedGroups]);
  const pinnedGroup = useMemo(
    () => buildPinnedGroup(pinnedLinks, (item) => resolvePinnedIconNode(item, menuItemLookup, true), menuItemLookup),
    [menuItemLookup, pinnedLinks]
  );

  const showPinnedGroup = !isCvAccount && pinnedGroup.items.length > 0;
  const isFlatSidebar = useMemo(() => shouldRenderFlatSidebar(orderedGroups), [orderedGroups]);
  const allDisplayedGroups = useMemo(
    () => (showPinnedGroup ? [pinnedGroup, ...orderedGroups] : orderedGroups),
    [orderedGroups, pinnedGroup, showPinnedGroup]
  );

  const selectedKeys = useMemo(() => {
    const keys = [selectedKey];
    if (!isCvAccount) {
      for (const item of pinnedLinks) {
        const cleanUrl = item.url?.split('?')[0];
        if (item.menuKey === selectedKey || item.url === pathname || (cleanUrl && cleanUrl === pathname)) {
          keys.push(`pinned-${item.id}`);
        }
      }
    }
    return keys;
  }, [isCvAccount, pathname, pinnedLinks, selectedKey]);

  const searchableEntries = useMemo(
    () =>
      buildSearchableSidebarEntries({
        sidebarGroups: orderedGroups,
        activeCampaigns,
        academySidebarCampaigns,
        showCustomCampaigns,
        campaignVisibility,
        ecosystemModel,
      }),
    [academySidebarCampaigns, activeCampaigns, campaignVisibility, ecosystemModel, orderedGroups, showCustomCampaigns]
  );

  const searchResults = useMemo(
    () => filterSidebarEntries(searchableEntries, filterQuery),
    [filterQuery, searchableEntries]
  );

  const handleSelectSearchEntry = (entry: SearchableSidebarEntry) => {
    setFilterQuery('');
    setActiveResultIndex(0);
    if (entry.action === 'open-bible') {
      openMosBible();
      onNavigate?.();
      return;
    }
    if (entry.action === 'open-feedback') {
      openBugReport(undefined, { preferHistoryIfPending: true });
      onNavigate?.();
      return;
    }
    if (entry.action === 'open-chat' && onOpenChat) {
      onOpenChat();
      onNavigate?.();
      return;
    }
    if (entry.isExternal) {
      window.open(entry.href, '_blank', 'noopener,noreferrer');
      onNavigate?.();
      return;
    }
    handleNavigateInternal(entry.href);
  };

  const menuContext: SidebarMenuItemBuilderContext = useMemo(
    () => ({
      collapsed,
      isCvAccount,
      isPinned,
      pinLink,
      unpinLink,
      onDragStart: handleDragStart,
      onDragOver: handleDragOver,
      onDrop: handleDrop,
      onPrefetchPath: handlePrefetchPath,
      onNavigateInternal: handleNavigateInternal,
    }),
    [
      collapsed,
      handleDragOver,
      handleDragStart,
      handleDrop,
      handleNavigateInternal,
      handlePrefetchPath,
      isCvAccount,
      isPinned,
      pinLink,
      unpinLink,
    ]
  );

  const expandedMenuItems = (() => {
    if (isFlatSidebar && !showPinnedGroup) {
      return buildFlatMenuItems(orderedGroups, menuContext);
    }
    if (isFlatSidebar && showPinnedGroup) {
      return [
        ...buildExpandedMenuItems({
          groups: [pinnedGroup],
          collapsedGroupKeys,
          collapsed,
          themeMode,
          showAllPinned,
          onToggleShowAllPinned: () => setShowAllPinned((prev) => !prev),
          onGroupCollapse: handleGroupCollapse,
          onOpenAddPinnedModal: () => setIsAddPinnedModalOpen(true),
          menuContext,
        }),
        ...buildFlatMenuItems(orderedGroups, menuContext),
      ];
    }
    return buildExpandedMenuItems({
      groups: allDisplayedGroups,
      collapsedGroupKeys,
      collapsed,
      themeMode,
      showAllPinned,
      onToggleShowAllPinned: () => setShowAllPinned((prev) => !prev),
      onGroupCollapse: handleGroupCollapse,
      onOpenAddPinnedModal: () => setIsAddPinnedModalOpen(true),
      menuContext,
    });
  })();

  const handleRequestExpandSearch = () => {
    onRequestExpandSidebar?.();
    setFocusSearchTick((n) => n + 1);
  };

  const quickFilterElement = (
    <SidebarQuickFilter
      query={filterQuery}
      onQueryChange={setFilterQuery}
      results={searchResults}
      activeIndex={activeResultIndex}
      onActiveIndexChange={setActiveResultIndex}
      onSelectEntry={handleSelectSearchEntry}
      themeMode={themeMode}
      collapsed={collapsed}
      isMosChatOpen={isMosChatOpen}
      focusRequestTick={focusSearchTick}
      onRequestExpandSidebar={onRequestExpandSidebar}
    />
  );

  if (collapsed) {
    return (
      <>
        <div className="sr-only">{quickFilterElement}</div>
        <SidebarCollapsedRail
          ecosystemModel={ecosystemModel}
          pathname={pathname}
          themeMode={themeMode}
          isCvAccount={isCvAccount}
          pinnedLinks={pinnedLinks}
          menuItemLookup={menuItemLookup}
          displayedGroups={orderedGroups}
          selectedKey={selectedKey}
          openRailMenuKey={openRailMenuKey}
          onOpenRailMenuKeyChange={setOpenRailMenuKey}
          onEcosystemNavigate={handleEcosystemNavigate}
          onRequestExpandSearch={handleRequestExpandSearch}
          onPrefetchPath={handlePrefetchPath}
          onNavigateInternal={handleNavigateInternal}
          menuContext={menuContext}
        />
      </>
    );
  }

  const isSearching = filterQuery.trim().length > 0;

  return (
    <>
      <nav aria-label="Main Navigation" className="sidebar-nav-container flex flex-col min-h-full">
        {quickFilterElement}
        <div className="flex-1 min-h-0">
          {isSearching ? (
            <SidebarQuickFilterResults
              query={filterQuery}
              results={searchResults}
              activeIndex={activeResultIndex}
              onActiveIndexChange={setActiveResultIndex}
              onSelectEntry={handleSelectSearchEntry}
              themeMode={themeMode}
            />
          ) : (
            <Menu
              theme={themeMode === 'dark' ? 'dark' : 'light'}
              mode="inline"
              inlineCollapsed={false}
              inlineIndent={16}
              selectedKeys={selectedKeys}
              openKeys={openKeys}
              onOpenChange={handleOpenChange}
              triggerSubMenuAction="hover"
              subMenuOpenDelay={0.12}
              subMenuCloseDelay={0.16}
              getPopupContainer={() => document.body}
              expandIcon={({ isOpen }: SafeAny) =>
                isOpen ? (
                  <AppIcon icon={ChevronDown} className="sidebar-menu-chevron" size="disclosure" />
                ) : (
                  <AppIcon icon={ChevronRight} className="sidebar-menu-chevron" size="disclosure" />
                )
              }
              items={expandedMenuItems}
              style={{
                background: 'transparent',
                paddingTop: '4px',
                borderRight: 0,
              }}
              className="antd-custom-menu"
            />
          )}
        </div>
        <SidebarFooterDock
          ecosystemModel={ecosystemModel}
          themeMode={themeMode}
          onEcosystemNavigate={handleEcosystemNavigate}
        />
      </nav>
      <AddPinnedLinkModal
        open={isAddPinnedModalOpen}
        onClose={() => setIsAddPinnedModalOpen(false)}
        onAdd={pinLink}
        currentPath={pathname}
        themeMode={themeMode}
      />
    </>
  );
}

const SidebarNav = React.memo(SidebarNavComponent);
SidebarNav.displayName = 'SidebarNav';
export default SidebarNav;
