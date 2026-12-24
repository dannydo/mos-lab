import type { MenuAccessDefinition } from './menu-access.types.js';

export { BUSINESS_FEATURES, BUSINESS_MODULES } from './business-features.js';

interface DashboardFeature {
  menu: MenuAccessDefinition & { path: `/dashboard/${string}` };
  apiPrefix: `/${string}`;
}

// Access grants remain in the menu policy. API prefixes are relative to /api.
export const DASHBOARD_FEATURES = {
  qaShop: {
    menu: {
      key: 'qa-shop',
      label: 'QA & QC Shop',
      groupKey: 'quality',
      groupLabel: 'QA / QC',
      path: '/dashboard/qa-shop',
    },
    apiPrefix: '/qa-shop',
  },
  fal: {
    menu: {
      key: 'fal-control-tower',
      label: 'FAL Control Tower',
      groupKey: 'quality',
      groupLabel: 'QA / QC',
      path: '/dashboard/fal',
    },
    apiPrefix: '/fal',
  },
  holidayWork: {
    menu: {
      key: 'holiday-work',
      label: 'Lịch nghỉ lễ',
      groupKey: 'schedule',
      groupLabel: 'Nhân sự & lịch làm việc',
      path: '/dashboard/holiday-work',
    },
    apiPrefix: '/holiday-work',
  },
} as const satisfies Record<string, DashboardFeature>;

export const REGISTERED_DASHBOARD_FEATURES = Object.values(DASHBOARD_FEATURES);

// New dashboards stay outside the configurable permission matrix until explicitly released.
export const ADMIN_DASHBOARDS = {
  // feature:new
} as const satisfies Record<string, DashboardFeature>;

export const ADMIN_FEATURES: readonly DashboardFeature[] = Object.values(ADMIN_DASHBOARDS);

export function findAdminDashboard(path: string) {
  const clean = path.split('?')[0];
  return ADMIN_FEATURES.find(({ menu }) => clean === menu.path || clean.startsWith(menu.path + '/'));
}
