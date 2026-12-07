import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { buildEcosystemNavModel } from '../../../config/ecosystem-nav';
import { getSidebarGroups } from '../../../config/sidebar.config';
import {
  orderAndResolveDefaultCollapsedGroups,
  shouldRenderFlatSidebar,
} from '../../../config/sidebar/sidebar-role-defaults';
import { buildExpandedMenuItems, buildFlatMenuItems } from '../sidebar-nav/sidebarMenuItems';
import type { SidebarMenuItemBuilderContext } from '../sidebar-nav/sidebarNavTypes';
import { buildSearchableSidebarEntries, filterSidebarEntries } from '../sidebar-nav/sidebarSearchUtils';
import { SidebarFooterDock } from '../sidebar-nav/SidebarFooterDock';
import { SidebarQuickFilter, SidebarQuickFilterResults } from '../sidebar-nav/SidebarQuickFilter';

const noopMenuContext: SidebarMenuItemBuilderContext = {
  collapsed: false,
  isCvAccount: false,
  isPinned: () => false,
  pinLink: vi.fn().mockResolvedValue(undefined),
  unpinLink: vi.fn().mockResolvedValue(undefined),
  onDragStart: vi.fn(),
  onDragOver: vi.fn(),
  onDrop: vi.fn(),
  onPrefetchPath: vi.fn(),
  onNavigateInternal: vi.fn(),
};

describe('Sidebar Refactor UX: Quick Filter, Role Defaults, Pinned Cap, Flat Mode & Footer Dock', () => {
  it('filters menu items and linked ecosystem apps with Vietnamese tone-insensitive queries', () => {
    const groups = getSidebarGroups(
      'admin',
      [{ id: 9, slug: 'spring-vip', name: 'Chiến dịch Mùa Xuân', status: 'ACTIVE' }],
      true,
      {},
      [],
      true
    );
    const ecosystemModel = buildEcosystemNavModel({
      userRole: 'admin',
      unreadChatCount: 5,
      missionBadgeCount: 2,
      bugAttentionCount: 1,
    });

    const entries = buildSearchableSidebarEntries({
      sidebarGroups: groups,
      activeCampaigns: [{ id: 9, slug: 'spring-vip', name: 'Chiến dịch Mùa Xuân', status: 'ACTIVE' }],
      ecosystemModel,
    });

    expect(filterSidebarEntries(entries, 'thu hoc phi').some((e) => e.key === 'academy-payment-management')).toBe(true);
    expect(filterSidebarEntries(entries, 'lo ca').some((e) => e.key === 'loca')).toBe(true);
    expect(filterSidebarEntries(entries, 'chat').some((e) => e.key === 'eco-chat')).toBe(true);
    expect(filterSidebarEntries(entries, 'kinh thanh').some((e) => e.key === 'eco-bible')).toBe(true);
    expect(filterSidebarEntries(entries, 'wings garden').some((e) => e.key === 'eco-wings-garden')).toBe(true);
  });

  it('orders groups by role and sets smart initial collapse defaults while flattening CV accounts <= 6 items', () => {
    const cvGroups = getSidebarGroups('cv');
    expect(shouldRenderFlatSidebar(cvGroups)).toBe(true);
    const flatItems = buildFlatMenuItems(cvGroups, { ...noopMenuContext, isCvAccount: true });
    expect(flatItems.every((item) => item.type !== 'group')).toBe(true);

    const adminGroups = getSidebarGroups('admin', [], true, {}, [], true);
    expect(shouldRenderFlatSidebar(adminGroups)).toBe(false);
    const adminDefaults = orderAndResolveDefaultCollapsedGroups(adminGroups, { userRole: 'admin' });
    expect(adminDefaults.orderedGroups[0]?.groupKey).toBe('grp-home');
    expect(adminDefaults.defaultCollapsedGroupKeys).toEqual([
      'grp-academy',
      'grp-operations',
      'grp-labs',
      'grp-system',
    ]);

    const telesalesGroups = getSidebarGroups('telesales', [], true, {}, [], true);
    const bkDefaults = orderAndResolveDefaultCollapsedGroups(telesalesGroups, { userRole: 'telesales' });
    expect(bkDefaults.orderedGroups.slice(0, 2).map((g) => g.groupKey)).toEqual(['grp-crm', 'grp-operations']);
  });

  it('caps ĐÃ GHIM to 5 visible items with Xem thêm (+6) toggle and removes static group item counts', () => {
    const pinnedGroup = {
      groupKey: 'grp-pinned',
      groupTitle: 'ĐÃ GHIM',
      items: Array.from({ length: 11 }, (_, idx) => ({
        key: `pinned-${idx + 1}`,
        label: `Mục ghim ${idx + 1}`,
        path: `/dashboard/p-${idx + 1}`,
        pinnedId: `id-${idx + 1}`,
      })),
    };

    const homeGroup = {
      groupKey: 'grp-home',
      groupTitle: 'TRANG CHỦ',
      items: [{ key: 'bug-reports', label: 'mOS Mission', path: '/dashboard/bug-reports', badgeCount: 4 }],
    };

    const onToggleShowAllPinned = vi.fn();
    const collapsedItems = buildExpandedMenuItems({
      groups: [pinnedGroup, homeGroup],
      collapsedGroupKeys: ['grp-home'],
      collapsed: false,
      themeMode: 'dark',
      showAllPinned: false,
      onToggleShowAllPinned,
      onGroupCollapse: vi.fn(),
      onOpenAddPinnedModal: vi.fn(),
      menuContext: noopMenuContext,
    });

    // 5 visible pinned items + 1 "Xem thêm (+6)" toggle
    expect(collapsedItems[0].children).toHaveLength(6);
    expect(collapsedItems[0].children[5].key).toBe('pinned-toggle-more');

    const expandedItems = buildExpandedMenuItems({
      groups: [pinnedGroup, homeGroup],
      collapsedGroupKeys: [],
      collapsed: false,
      themeMode: 'dark',
      showAllPinned: true,
      onToggleShowAllPinned,
      onGroupCollapse: vi.fn(),
      onOpenAddPinnedModal: vi.fn(),
      menuContext: noopMenuContext,
    });

    // 11 visible pinned items + 1 "Thu gọn danh sách ghim" toggle
    expect(expandedItems[0].children).toHaveLength(12);
    // Group header shows badge ONLY when collapsed with pending count > 0, never static leaf counts
    const { container: collapsedHeader } = render(<>{collapsedItems[1].label}</>);
    expect(collapsedHeader.textContent).toContain('4');
    const { container: openHeader } = render(<>{expandedItems[1].label}</>);
    expect(openHeader.textContent).not.toContain('4');
    expect(openHeader.textContent).not.toContain('1');
  });

  it('triggers keyboard navigation on SidebarQuickFilter and renders SidebarFooterDock actions', () => {
    const onSelectEntry = vi.fn();
    const onQueryChange = vi.fn();
    const entries = [
      {
        key: 'academy-payment-management',
        label: 'Thu học phí',
        breadcrumb: 'ACADEMY',
        href: '/dashboard/academy-leads/payments',
        searchText: 'thu hoc phi academy',
      },
    ];

    render(
      <>
        <SidebarQuickFilter
          query="thu"
          onQueryChange={onQueryChange}
          results={entries}
          activeIndex={0}
          onActiveIndexChange={vi.fn()}
          onSelectEntry={onSelectEntry}
          themeMode="dark"
          collapsed={false}
        />
        <SidebarQuickFilterResults
          query="thu"
          results={entries}
          activeIndex={0}
          onActiveIndexChange={vi.fn()}
          onSelectEntry={onSelectEntry}
          themeMode="dark"
        />
      </>
    );

    const searchInput = screen.getByRole('searchbox', { name: 'Tìm nhanh menu' });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    expect(onSelectEntry).toHaveBeenCalledWith(entries[0]);

    const onEcosystemNavigate = vi.fn();
    const adminEco = buildEcosystemNavModel({ userRole: 'admin', bugAttentionCount: 2 });
    const { rerender } = render(
      <SidebarFooterDock ecosystemModel={adminEco} themeMode="dark" onEcosystemNavigate={onEcosystemNavigate} />
    );

    fireEvent.click(screen.getByText('Kinh Thánh'));
    expect(onEcosystemNavigate).toHaveBeenCalledWith('bible', '#mos-bible', 'open-bible');
    expect(screen.getByText('Báo lỗi & Góp ý')).toBeInTheDocument();

    const cvEco = buildEcosystemNavModel({ userRole: 'cv' });
    rerender(<SidebarFooterDock ecosystemModel={cvEco} themeMode="light" onEcosystemNavigate={onEcosystemNavigate} />);
    expect(screen.getByText('Kinh Thánh')).toBeInTheDocument();
    expect(screen.queryByText('Báo lỗi & Góp ý')).toBeNull();
  });
});
