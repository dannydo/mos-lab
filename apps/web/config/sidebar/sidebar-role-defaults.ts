import { hasCcTeamMembership, isAdminOrSuperAdminRole, isCcRole, isTelesalesRole } from '@mos-lab/shared';
import type { SidebarGroupConfig, SidebarItemConfig } from './sidebar-types';

export const FLAT_SIDEBAR_MAX_ITEMS = 6;

export type SidebarRoleProfileKey = 'TELESALES' | 'CS' | 'CC' | 'QA_QC' | 'HR' | 'ADMIN_MANAGER';

interface SidebarRoleProfile {
  profileKey: SidebarRoleProfileKey;
  groupOrder: readonly string[];
  defaultExpandedGroupKeys: readonly string[];
}

const ROLE_PROFILES: Record<SidebarRoleProfileKey, SidebarRoleProfile> = {
  TELESALES: {
    profileKey: 'TELESALES',
    groupOrder: ['grp-crm', 'grp-operations', 'grp-academy', 'grp-home', 'grp-reports', 'grp-labs', 'grp-system'],
    defaultExpandedGroupKeys: ['grp-crm', 'grp-operations'],
  },
  CS: {
    profileKey: 'CS',
    groupOrder: ['grp-crm', 'grp-home', 'grp-reports', 'grp-operations', 'grp-academy', 'grp-labs', 'grp-system'],
    defaultExpandedGroupKeys: ['grp-crm', 'grp-home'],
  },
  CC: {
    profileKey: 'CC',
    groupOrder: ['grp-home', 'grp-reports', 'grp-crm', 'grp-operations', 'grp-labs', 'grp-academy', 'grp-system'],
    defaultExpandedGroupKeys: ['grp-home', 'grp-reports'],
  },
  QA_QC: {
    profileKey: 'QA_QC',
    groupOrder: ['grp-operations', 'grp-home', 'grp-crm', 'grp-reports', 'grp-academy', 'grp-labs', 'grp-system'],
    defaultExpandedGroupKeys: ['grp-operations', 'grp-home'],
  },
  HR: {
    profileKey: 'HR',
    groupOrder: ['grp-system', 'grp-home', 'grp-reports', 'grp-crm', 'grp-operations', 'grp-academy', 'grp-labs'],
    defaultExpandedGroupKeys: ['grp-system', 'grp-home'],
  },
  ADMIN_MANAGER: {
    profileKey: 'ADMIN_MANAGER',
    groupOrder: ['grp-home', 'grp-crm', 'grp-reports', 'grp-academy', 'grp-operations', 'grp-labs', 'grp-system'],
    defaultExpandedGroupKeys: ['grp-home', 'grp-crm', 'grp-reports'],
  },
};

export function resolveSidebarRoleProfile(
  userRole?: string | null,
  teamCodes?: readonly string[] | null
): SidebarRoleProfile {
  const raw = String(userRole || '').trim();
  const lower = raw.toLowerCase();
  const upperTeams = new Set(
    (teamCodes || []).map((code) =>
      String(code || '')
        .trim()
        .toUpperCase()
    )
  );

  if (isAdminOrSuperAdminRole(raw)) {
    return ROLE_PROFILES.ADMIN_MANAGER;
  }
  if (
    isTelesalesRole(raw) ||
    lower === 'bk' ||
    upperTeams.has('BK') ||
    upperTeams.has('BK_TELESALES') ||
    upperTeams.has('TELESALES')
  ) {
    return ROLE_PROFILES.TELESALES;
  }
  if (
    ['cs', 'cskh', 'coca', 'control'].includes(lower) ||
    upperTeams.has('CS') ||
    upperTeams.has('BK_CS') ||
    upperTeams.has('BK_CONTROL')
  ) {
    return ROLE_PROFILES.CS;
  }
  if (isCcRole(raw) || hasCcTeamMembership(teamCodes)) {
    return ROLE_PROFILES.CC;
  }
  if (['qa', 'qc', 'qa_qc'].includes(lower)) {
    return ROLE_PROFILES.QA_QC;
  }
  if (lower === 'hr') {
    return ROLE_PROFILES.HR;
  }
  return ROLE_PROFILES.ADMIN_MANAGER;
}

export function countGroupLeafItems(items: SidebarItemConfig[]): number {
  return items.reduce((total, item) => total + (item.children?.length ? countGroupLeafItems(item.children) : 1), 0);
}

export function shouldRenderFlatSidebar(groups: SidebarGroupConfig[]): boolean {
  const totalLeaves = groups.reduce((sum, group) => sum + countGroupLeafItems(group.items), 0);
  return totalLeaves <= FLAT_SIDEBAR_MAX_ITEMS;
}

export function orderAndResolveDefaultCollapsedGroups(
  groups: SidebarGroupConfig[],
  options: { userRole?: string | null; teamCodes?: readonly string[] | null }
): {
  profileKey: SidebarRoleProfileKey;
  orderedGroups: SidebarGroupConfig[];
  defaultCollapsedGroupKeys: string[];
} {
  const profile = resolveSidebarRoleProfile(options.userRole, options.teamCodes);
  const rankMap = new Map(profile.groupOrder.map((key, idx) => [key, idx]));

  const orderedGroups = [...groups].sort((a, b) => {
    const rankA = rankMap.get(a.groupKey) ?? Number.MAX_SAFE_INTEGER;
    const rankB = rankMap.get(b.groupKey) ?? Number.MAX_SAFE_INTEGER;
    return rankA - rankB;
  });

  const expandedSet = new Set(profile.defaultExpandedGroupKeys);
  const defaultCollapsedGroupKeys = orderedGroups
    .filter((group) => !expandedSet.has(group.groupKey))
    .map((group) => group.groupKey);

  return {
    profileKey: profile.profileKey,
    orderedGroups,
    defaultCollapsedGroupKeys,
  };
}
