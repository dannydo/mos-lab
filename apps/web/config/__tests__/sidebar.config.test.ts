import { describe, expect, it } from 'vitest';
import {
  canAccessFmSimulator,
  isNonAdminAllowedDashboardPath,
  MENU_ACCESS_DEFINITIONS,
  resolveMenuKeysForApiPath,
} from '@mos-lab/shared';
import { getSidebarGroups, getSelectedMenuKey } from '../sidebar.config';

it('restricts the CSKH report menu, deep links and all three metrics to admins', () => {
  const key = 'cskh-report';
  const path = '/dashboard/cskh-report';
  const visibility = { [key]: true, bk: true, cs: true, 'cs-hub': true };
  for (const role of ['admin', 'super_admin', 'manager', 'cs', 'telesales']) {
    const allowed = role === 'admin' || role === 'super_admin';
    const items = getSidebarGroups(role, [], true, {}, [], false, visibility).flatMap((group) => group.items);
    expect(items.some((item) => item.key === key && item.path === path)).toBe(allowed);
    expect(isNonAdminAllowedDashboardPath(path + '?tab=done', visibility, role)).toBe(allowed);
  }
  expect(getSelectedMenuKey(path)).toBe(key);
  for (const tab of ['booking', 'done', 'tip']) {
    for (const action of ['leaderboard', 'details']) {
      expect(resolveMenuKeysForApiPath(`/api/kpi/cskh-report/${tab}/${action}`)).toEqual(['__ADMIN_ONLY_DEFAULT__']);
    }
  }
});

it('keeps the shampoo pilot beside lashes for admins and rejects non-admin grants', () => {
  const key = 'pilot-dark-shampoo';
  const path = '/dashboard/' + key;
  const visibility = { [key]: true, 'labs-hub': true };
  for (const role of ['admin', 'super_admin', 'manager', 'cv']) {
    const keys =
      getSidebarGroups(role, [], true, {}, [], false, visibility)
        .find((group) => group.groupKey === 'grp-labs')
        ?.items.map((item) => item.key) ?? [];
    const allowed = role === 'admin' || role === 'super_admin';
    expect(keys.includes(key)).toBe(allowed);
    if (allowed) expect(keys.indexOf(key)).toBe(keys.indexOf('pilot-dark-lashes') + 1);
    expect(isNonAdminAllowedDashboardPath(path + '?tab=sop', visibility, role)).toBe(allowed);
  }
  expect(getSelectedMenuKey(path)).toBe(key);
  expect(resolveMenuKeysForApiPath('/api/customers/dark-shampoo/sessions')).toEqual(['__ADMIN_ONLY_DEFAULT__']);
});

it.each([
  ['qa-shop', 'QA & QC Shop', 'qa-shop', 'templates'],
  ['fal-control-tower', 'FAL Control Tower', 'fal', 'cases'],
  ['holiday-work', 'Lịch nghỉ lễ', 'holiday-work', 'calendar'],
])('keeps navigation and API access aligned for %s', (key, label, slug, endpoint) => {
  const menu = { key, label, path: `/dashboard/${slug}` };
  const items = getSidebarGroups('admin').flatMap((group) => group.items);
  expect(items.filter((item) => item.key === key)).toMatchObject([menu]);
  expect(MENU_ACCESS_DEFINITIONS.filter((item) => item.key === key)).toMatchObject([menu]);
  expect(getSelectedMenuKey(menu.path)).toBe(key);
  expect(getSelectedMenuKey(`${menu.path}/detail`)).toBe(key);
  expect(resolveMenuKeysForApiPath(`/api/${slug}/${endpoint}?branchCode=EP`)).toEqual([key]);
});

describe('Sidebar Configuration CV Invariants', () => {
  const cvRoles = [
    'cv',
    'lt',
    'technician',
    'ktv',
    'cvl',
    'cvll',
    'cv_plus',
    'cv_plus_plus',
    'CV🪶',
    '🪶CV',
    'CV Lông',
    'CV 1 lông',
    'CV L',
    'CV 1L',
    'CV 𝓁',
    'CV 1𝓁',
    'CV Lờ',
    'CV 1 Lờ',
    '🪶CV🪶',
  ];

  it.each(cvRoles)('should hide dashboard, CRM customer list, and telesales for CV role: %s', (role) => {
    const groups = getSidebarGroups(role);
    const allItems = groups.flatMap((g) => g.items);
    const allItemKeys = new Set<string>();

    const collectKeys = (items: typeof allItems) => {
      for (const item of items) {
        allItemKeys.add(item.key);
        if (item.children) {
          collectKeys(item.children);
        }
      }
    };
    collectKeys(allItems);

    // CV must never see management dashboard
    expect(allItemKeys.has('dashboard')).toBe(false);

    // CV must never see customer CRM or campaigns
    expect(allItemKeys.has('customers-all')).toBe(false);
    expect(allItemKeys.has('my-customers')).toBe(false);
    expect(allItemKeys.has('referrals')).toBe(false);
    expect(allItemKeys.has('nyc-parent')).toBe(false);
    expect(allItemKeys.has('loca')).toBe(false);
    expect(allItemKeys.has('cs-hub')).toBe(false);

    // CV must never see telesales call operations
    expect(allItemKeys.has('plans')).toBe(false);
    expect(allItemKeys.has('calls')).toBe(false);
    expect(allItemKeys.has('omicall')).toBe(false);
    expect(allItemKeys.has('telesale-target')).toBe(false);
    expect(allItemKeys.has('telesale-review')).toBe(false);
    expect(allItemKeys.has('telesale-competency')).toBe(false);

    // CV must never see other role reports
    expect(allItemKeys.has('kpi')).toBe(false);
    expect(allItemKeys.has('cc')).toBe(false);
    expect(allItemKeys.has('bk')).toBe(false);
    expect(allItemKeys.has('cs')).toBe(false);

    // Standard CV sees ONLY cv and career-path; CVL/CVLL also unlock fm-simulator; pnl-simulator is strictly Admin-only
    expect(allItemKeys.has('cv')).toBe(true);
    expect(allItemKeys.has('career-path')).toBe(true);
    expect(allItemKeys.has('pnl-simulator')).toBe(false);
    const expectedKeys = canAccessFmSimulator(role) ? ['career-path', 'cv', 'fm-simulator'] : ['career-path', 'cv'];
    expect([...allItemKeys].sort()).toEqual(expectedKeys);
  });

  it('should allow CV to see an additional item only when explicitly unlocked via menuVisibility', () => {
    const groups = getSidebarGroups('cv', [], true, {}, [], false, {
      cv: true,
      'career-path': true,
      'schedule-calendar': true,
      'bug-reports': false,
    });
    const allItems = groups.flatMap((g) => g.items);
    const allItemKeys = new Set<string>();
    const collectKeys = (items: typeof allItems) => {
      for (const item of items) {
        allItemKeys.add(item.key);
        if (item.children) collectKeys(item.children);
      }
    };
    collectKeys(allItems);
    expect(allItemKeys.has('cv')).toBe(true);
    expect(allItemKeys.has('career-path')).toBe(true);
    expect(allItemKeys.has('schedule-calendar')).toBe(true);
    expect(allItemKeys.has('bug-reports')).toBe(false);
  });

  it('should show dashboard and flattened customer items for admin and manager roles', () => {
    const adminGroups = getSidebarGroups('admin');
    const adminItems = adminGroups.flatMap((g) => g.items);
    expect(adminItems.some((item) => item.key === 'dashboard')).toBe(true);
    expect(adminItems.some((item) => item.key === 'customers-all')).toBe(true);
    expect(adminItems.some((item) => item.key === 'my-customers')).toBe(true);

    const managerGroups = getSidebarGroups('manager');
    const managerItems = managerGroups.flatMap((g) => g.items);
    expect(managerItems.some((item) => item.key === 'dashboard')).toBe(true);
    expect(managerItems.some((item) => item.key === 'my-customers')).toBe(true);
    expect(managerItems.some((item) => item.key === 'customers-all')).toBe(false);
  });

  it('should configure internal funds under merged reports/finance group with parent Quỹ Hoạt Động Nội Bộ and child Quản lý Quỹ (MOS-BUG-174)', () => {
    const adminGroups = getSidebarGroups('admin');
    const reportsGroup = adminGroups.find((g) => g.groupKey === 'grp-reports');
    expect(reportsGroup).toBeDefined();

    const fundsParent = reportsGroup?.items.find((item) => item.key === 'finance-funds-parent');
    expect(fundsParent).toBeDefined();
    expect(fundsParent?.label).toBe('Quỹ Hoạt Động Nội Bộ');
    expect(fundsParent?.children).toBeDefined();
    expect(fundsParent?.children?.length).toBe(1);

    const fundsManage = fundsParent?.children?.[0];
    expect(fundsManage?.key).toBe('finance-funds-manage');
    expect(fundsManage?.label).toBe('Quản lý Quỹ');
    expect(fundsManage?.path).toBe('/dashboard/funds');

    expect(getSelectedMenuKey('/dashboard/funds')).toBe('finance-funds-manage');
  });

  it('should render dynamic fund items under Quỹ Hoạt Động Nội Bộ when active funds are provided (MOS-FEAT-177 Step 2)', () => {
    const mockFunds = [
      { id: 'fund-telesale', code: 'FUND_TELESALE', name: 'Quỹ Telesale' },
      { id: 'fund-marketing', code: 'FUND_MARKETING', name: 'Quỹ Marketing' },
    ];
    const adminGroups = getSidebarGroups('admin', [], true, {}, [], false, {}, {}, {}, 0, mockFunds);
    const reportsGroup = adminGroups.find((g) => g.groupKey === 'grp-reports');
    const fundsParent = reportsGroup?.items.find((item) => item.key === 'finance-funds-parent');
    expect(fundsParent?.children).toHaveLength(3);
    expect(fundsParent?.children?.[0].key).toBe('finance-fund-fund-telesale');
    expect(fundsParent?.children?.[0].label).toBe('Quỹ Telesale');
    expect(fundsParent?.children?.[1].key).toBe('finance-fund-fund-marketing');
    expect(fundsParent?.children?.[1].label).toBe('Quỹ Marketing');
    expect(fundsParent?.children?.[2].key).toBe('finance-funds-manage');
  });

  it('has zero duplicate sidebar item keys for super_admin and admin', () => {
    for (const role of ['super_admin', 'admin']) {
      const groups = getSidebarGroups(role);
      const keys: string[] = [];
      const collect = (items: (typeof groups)[number]['items']) => {
        for (const item of items) {
          keys.push(item.key);
          if (item.children) collect(item.children);
        }
      };
      groups.forEach((g) => collect(g.items));
      expect(new Set(keys).size, `duplicate keys for ${role}`).toBe(keys.length);
    }
  });

  it('shows Báo Cáo CSKH 24h strictly for admin/super_admin and hides it for non-admins', () => {
    const collectKeys = (groups: ReturnType<typeof getSidebarGroups>) => {
      const keys = new Set<string>();
      const walk = (items: (typeof groups)[number]['items']) => {
        for (const item of items) {
          keys.add(item.key);
          if (item.children) walk(item.children);
        }
      };
      groups.forEach((g) => walk(g.items));
      return keys;
    };

    expect(collectKeys(getSidebarGroups('admin')).has('cskh-24h')).toBe(true);
    expect(collectKeys(getSidebarGroups('super_admin')).has('cskh-24h')).toBe(true);
    for (const role of ['cs', 'cskh', 'telesales', 'manager', 'cc', 'cv']) {
      expect(
        collectKeys(
          getSidebarGroups(role, [], true, {}, [], false, { 'cskh-24h': true, cs: true, 'cs-hub': true })
        ).has('cskh-24h')
      ).toBe(false);
    }
    expect(getSelectedMenuKey('/dashboard/cskh-24h')).toBe('cskh-24h');
  });

  it('shows Customer Care 24h strictly for admin/super_admin and hides it for non-admins (MOS-FEAT-296)', () => {
    const collectKeys = (groups: ReturnType<typeof getSidebarGroups>) => {
      const keys = new Set<string>();
      const walk = (items: (typeof groups)[number]['items']) => {
        for (const item of items) {
          keys.add(item.key);
          if (item.children) walk(item.children);
        }
      };
      groups.forEach((g) => walk(g.items));
      return keys;
    };

    expect(collectKeys(getSidebarGroups('admin')).has('customer-care-24h')).toBe(true);
    expect(collectKeys(getSidebarGroups('super_admin')).has('customer-care-24h')).toBe(true);
    for (const role of ['cs', 'cskh', 'telesales', 'manager', 'cc', 'cv']) {
      expect(
        collectKeys(
          getSidebarGroups(role, [], true, {}, [], false, {
            'customer-care-24h': true,
            cs: true,
            'cs-hub': true,
          })
        ).has('customer-care-24h')
      ).toBe(false);
    }
    expect(getSelectedMenuKey('/dashboard/customer-care-24h')).toBe('customer-care-24h');
  });

  it('keeps mOS Mission (bug-reports) and labs-hub hidden for manager by default and shows them when granted', () => {
    const collectKeys = (groups: ReturnType<typeof getSidebarGroups>) => {
      const keys = new Set<string>();
      const walk = (items: (typeof groups)[number]['items']) => {
        for (const item of items) {
          keys.add(item.key);
          if (item.children) walk(item.children);
        }
      };
      groups.forEach((g) => walk(g.items));
      return keys;
    };

    const defaultManagerKeys = collectKeys(getSidebarGroups('manager'));
    expect(defaultManagerKeys.has('bug-reports')).toBe(false);
    expect(defaultManagerKeys.has('labs-hub')).toBe(false);
    expect(defaultManagerKeys.has('pilot-dark-lashes')).toBe(false);
    expect(defaultManagerKeys.has('cc-payroll-pilot')).toBe(false);

    const grantedManagerKeys = collectKeys(
      getSidebarGroups('manager', [], true, {}, [], false, {
        'bug-reports': true,
        'labs-hub': true,
      })
    );
    expect(grantedManagerKeys.has('bug-reports')).toBe(true);
    expect(grantedManagerKeys.has('labs-hub')).toBe(true);
    expect(grantedManagerKeys.has('pilot-dark-lashes')).toBe(false);
  });

  it('caps dynamic NYC and Academy campaigns to max 5 ACTIVE items + view all link', () => {
    const nycCampaigns = [
      { id: 1, slug: 'c1', name: 'C1', status: 'ACTIVE' },
      { id: 2, slug: 'c2', name: 'C2', status: 'PAUSED' },
      { id: 3, slug: 'c3', name: 'C3', status: 'ACTIVE' },
      { id: 4, slug: 'c4', name: 'C4', status: 'ACTIVE' },
      { id: 5, slug: 'c5', name: 'C5', status: 'ACTIVE' },
      { id: 6, slug: 'c6', name: 'C6', status: 'ACTIVE' },
      { id: 7, slug: 'c7', name: 'C7', status: 'ACTIVE' },
    ];
    const academyCampaigns = nycCampaigns.map((c) => ({ ...c, slug: `ac-${c.slug}`, name: `AC-${c.name}` }));

    const groups = getSidebarGroups('admin', nycCampaigns, true, {}, academyCampaigns, true);
    const crmGroup = groups.find((g) => g.groupKey === 'grp-crm');
    const nycChildren = crmGroup?.items.find((i) => i.key === 'nyc-parent')?.children ?? [];
    const dynamicNyc = nycChildren.filter((c) => c.key.startsWith('nyc-campaign-'));
    expect(dynamicNyc).toHaveLength(5);
    expect(dynamicNyc.some((c) => c.key === 'nyc-campaign-c2')).toBe(false);
    expect(dynamicNyc.some((c) => c.key === 'nyc-campaign-c7')).toBe(false);
    expect(nycChildren[nycChildren.length - 1]?.label).toBe('Xem tất cả chiến dịch →');

    const academyGroup = groups.find((g) => g.groupKey === 'grp-academy');
    const academyCampaignChildren =
      academyGroup?.items.find((i) => i.key === 'academy-campaigns-parent')?.children ?? [];
    const dynamicAcademy = academyCampaignChildren.filter((c) => c.key.startsWith('academy-campaign-'));
    expect(dynamicAcademy).toHaveLength(5);
    expect(academyCampaignChildren[academyCampaignChildren.length - 1]?.label).toBe('Xem tất cả chiến dịch →');
  });

  it('consolidates sidebar into at most 7 semantic groups and places mOS Mission & Career Path in grp-home', () => {
    const adminGroups = getSidebarGroups('admin', [], true, {}, [], true, {}, {}, {}, 4);
    expect(adminGroups.map((g) => g.groupKey)).toEqual([
      'grp-home',
      'grp-crm',
      'grp-academy',
      'grp-operations',
      'grp-reports',
      'grp-labs',
      'grp-system',
    ]);
    const homeGroup = adminGroups.find((g) => g.groupKey === 'grp-home');
    const labsGroup = adminGroups.find((g) => g.groupKey === 'grp-labs');
    expect(homeGroup?.items.find((i) => i.key === 'bug-reports')).toMatchObject({
      label: 'mOS Mission',
      badgeCount: 4,
    });
    expect(homeGroup?.items.find((i) => i.key === 'career-path')).toMatchObject({
      label: 'Career Path',
      path: '/dashboard/career-path',
    });
    expect(labsGroup?.items.some((i) => i.key === 'career-path')).toBe(false);
    const opsGroup = adminGroups.find((g) => g.groupKey === 'grp-operations');
    expect(opsGroup?.items.find((i) => i.key === 'telesale-target')?.label).toBe('Mục Tiêu Telesales');
  });

  it('grants Vy Dao (manager) Social Radar visibility while hiding it from other managers', () => {
    const vyAcademyGroup = getSidebarGroups(
      'manager',
      [],
      true,
      {},
      [],
      true,
      {},
      { academy: true },
      { username: 'vy.dao@wingslashes.com' }
    ).find((g) => g.groupKey === 'grp-academy');
    expect(vyAcademyGroup?.items.some((i) => i.key === 'academy-social-radar')).toBe(true);

    const otherManagerAcademyGroup = getSidebarGroups(
      'manager',
      [],
      true,
      {},
      [],
      true,
      {},
      { academy: true },
      { username: 'other.manager@wingslashes.com' }
    ).find((g) => g.groupKey === 'grp-academy');
    expect(otherManagerAcademyGroup?.items.some((i) => i.key === 'academy-social-radar')).toBe(false);
  });

  it('grants Đẫm Ti (manager) telesale-target sidebar visibility without unlocking related routes or other managers', () => {
    const restrictedVisibility = {
      'telesale-target': false,
      'telesale-review': false,
      'telesale-competency': false,
      bk: false,
    };

    const damTiOpsGroup = getSidebarGroups(
      'manager',
      [],
      true,
      {},
      [],
      false,
      restrictedVisibility,
      {},
      { username: 'tamnguyen05011992@gmail.com' }
    ).find((g) => g.groupKey === 'grp-operations');
    expect(damTiOpsGroup?.items.some((i) => i.key === 'telesale-target')).toBe(true);
    expect(damTiOpsGroup?.items.some((i) => i.key === 'telesale-review')).toBe(false);
    expect(damTiOpsGroup?.items.some((i) => i.key === 'telesale-competency')).toBe(false);

    const otherManagerGroups = getSidebarGroups(
      'manager',
      [],
      true,
      {},
      [],
      false,
      restrictedVisibility,
      {},
      { username: 'vy.dao@wingslashes.com' }
    );
    const otherOpsGroup = otherManagerGroups.find((g) => g.groupKey === 'grp-operations');
    expect(otherOpsGroup?.items.some((i) => i.key === 'telesale-target')).toBe(false);
  });

  it('shows company-assets sidebar item for admin and hr, while hiding it from cv and telesales', () => {
    const collectKeys = (groups: ReturnType<typeof getSidebarGroups>) => {
      const keys = new Set<string>();
      const walk = (items: (typeof groups)[number]['items']) => {
        for (const it of items) {
          keys.add(it.key);
          if (it.children) walk(it.children);
        }
      };
      for (const g of groups) walk(g.items);
      return keys;
    };

    expect(collectKeys(getSidebarGroups('admin')).has('company-assets')).toBe(true);
    expect(collectKeys(getSidebarGroups('super_admin')).has('company-assets')).toBe(true);
    expect(collectKeys(getSidebarGroups('hr')).has('company-assets')).toBe(true);
    expect(collectKeys(getSidebarGroups('cv')).has('company-assets')).toBe(false);
    expect(collectKeys(getSidebarGroups('telesales')).has('company-assets')).toBe(false);
    expect(getSelectedMenuKey('/dashboard/company-assets')).toBe('company-assets');
  });
});
