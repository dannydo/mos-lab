'use client';

import { useMemo } from 'react';
import { getSidebarGroups } from '../../../config/sidebar.config';
import { orderAndResolveDefaultCollapsedGroups } from '../../../config/sidebar/sidebar-role-defaults';
import type { SidebarNavProps } from './sidebarNavTypes';
import { useSidebarData } from './useSidebarData';

type MenuParams = Pick<SidebarNavProps, 'userRole' | 'teamCodes' | 'userIdentity'> & {
  isCvAccount: boolean;
  pathname: string;
  directory?: boolean;
};

export function useSidebarMenu({ userRole, teamCodes, userIdentity, isCvAccount, pathname, directory }: MenuParams) {
  const {
    visibilityStatus,
    activeCampaigns,
    academySidebarCampaigns,
    academyAccess,
    menuVisibility,
    categoryVisibility,
    bugInboxApprovalCount,
    bkReviewActionCount,
    showCustomCampaigns,
    campaignVisibility,
  } = useSidebarData({ userRole, userIdentity, isCvAccount, directory });

  const sidebarGroups = getSidebarGroups(
    userRole,
    activeCampaigns,
    showCustomCampaigns,
    campaignVisibility,
    academySidebarCampaigns,
    academyAccess,
    menuVisibility,
    categoryVisibility,
    { ...userIdentity, teamCodes },
    bugInboxApprovalCount,
    [],
    bkReviewActionCount,
    pathname
  );

  const { orderedGroups, defaultCollapsedGroupKeys, profileKey } = useMemo(
    () => orderAndResolveDefaultCollapsedGroups(sidebarGroups, { userRole, teamCodes }),
    [sidebarGroups, teamCodes, userRole]
  );

  return {
    orderedGroups,
    defaultCollapsedGroupKeys,
    profileKey,
    visibilityStatus,
    menuVisibility,
    bugInboxApprovalCount,
    activeCampaigns,
    academySidebarCampaigns,
    showCustomCampaigns,
    campaignVisibility,
  };
}
