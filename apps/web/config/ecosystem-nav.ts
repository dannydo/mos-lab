import type { LucideIcon } from 'lucide-react';
import {
  BarChart3,
  BookOpenCheck,
  CalendarCheck,
  CalendarDays,
  Feather,
  FlaskConical,
  LayoutDashboard,
  MessageSquare,
  MessageSquareWarning,
  QrCode,
  Rocket,
  Smartphone,
  Trophy,
  Wallet,
  Warehouse,
} from 'lucide-react';
import {
  canAccessIosConsultationApp,
  hasCcTeamMembership,
  isAdminOrSuperAdminRole,
  isCcRole,
  isCvRole,
  isTelesalesRole,
  MENU_ACCESS_DEFINITIONS,
  normalizeCvFeatherRole,
} from '@mos-lab/shared';
import { buildRoleQuickLinks } from './ecosystem-quick-links';

export type EcosystemAppKey = 'general' | 'chat' | 'ios';
export type EcosystemSuiteKey =
  'reports' | 'calendar' | 'mission' | 'bible' | 'lab' | 'wings-garden' | 'inventory' | 'feedback';
export type EcosystemTone = 'sky' | 'emerald' | 'amber' | 'violet' | 'rose' | 'cyan';

export type QuickSwitchRoleGroup = 'CV_FEATHER' | 'CC' | 'CV_STANDARD' | 'ADMIN_MANAGER' | 'OTHER';

export interface EcosystemAppItem {
  key: EcosystemAppKey;
  label: string;
  subtitle: string;
  href: string;
  icon: LucideIcon;
  tone: EcosystemTone;
  badgeCount?: number;
}

export interface EcosystemSuiteItem {
  key: EcosystemSuiteKey;
  label: string;
  shortLabel?: string;
  subtitle: string;
  href: string;
  action?: 'open-bible' | 'open-feedback';
  icon: LucideIcon;
  tone: EcosystemTone;
  badgeCount?: number;
  comingSoon?: boolean;
  secondaryAction?: {
    key: string;
    label: string;
    href: string;
    icon: LucideIcon;
  };
}

export interface EcosystemQuickLink {
  key: string;
  menuKey?: string;
  label: string;
  shortLabel: string;
  href: string;
  icon: LucideIcon;
  accent?: boolean;
  badgeCount?: number;
}

export const REPORT_MENU_KEYS = ['kpi', 'cb', 'cc', 'cv', 'bk', 'cs', 'financial-goals'] as const;
export const LAB_EXPLICIT_MENU_KEYS = ['labs-hub', 'pilot-dark-lashes', 'cc-payroll-pilot'] as const;

const OPERATIONAL_GENERAL_MENU_KEYS = MENU_ACCESS_DEFINITIONS.filter(
  (def) =>
    !['reports', 'labs', 'bible', 'career'].includes(def.groupKey) &&
    def.key !== 'bug-reports' &&
    def.key !== 'calendar' &&
    def.path.startsWith('/')
).map((def) => def.key);

const LAB_ROUTE_BY_KEY: Record<string, string> = {
  'labs-hub': '/dashboard/labs',
  'pilot-dark-lashes': '/dashboard/pilot-dark-lashes',
  'cc-payroll-pilot': '/dashboard/payroll-pilot',
};

export function isReportPathname(pathname: string): boolean {
  const clean = pathname.split('?')[0];
  return [
    '/dashboard/kpi',
    '/dashboard/cb',
    '/dashboard/cc',
    '/dashboard/cv',
    '/dashboard/bk',
    '/dashboard/cs',
    '/dashboard/financial-goals',
  ].some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
}

export function isMissionPathname(pathname: string): boolean {
  const clean = pathname.split('?')[0];
  return clean === '/dashboard/bug-reports' || clean.startsWith('/dashboard/bug-reports/');
}

export function isLabPathname(pathname: string): boolean {
  const clean = pathname.split('?')[0];
  return [
    '/dashboard/labs',
    '/dashboard/pilot-dark-lashes',
    '/dashboard/pilot-dark-shampoo',
    '/dashboard/payroll-pilot',
    '/dashboard/fm-simulator',
    '/dashboard/pnl-simulator',
    '/fm-simulator',
    '/pnl-simulator',
    '/payroll-adjustment-lab',
    '/payroll-native-cc-run',
  ].some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
}

export function isWingsGardenPathname(pathname: string): boolean {
  const clean = pathname.split('?')[0];
  return clean === '/wings-garden' || clean.startsWith('/wings-garden/');
}

export function isCalendarPathname(pathname: string): boolean {
  const clean = pathname.split('?')[0];
  return (
    clean === '/calendar' ||
    clean.startsWith('/calendar/') ||
    clean === '/dashboard/calendar' ||
    clean.startsWith('/dashboard/calendar/')
  );
}

export function isInventoryPathname(pathname: string, search?: string): boolean {
  const clean = pathname.split('?')[0];
  if (clean === '/dashboard/inventory' || clean.startsWith('/dashboard/inventory/')) {
    return true;
  }
  if (clean === '/ios-app' || clean.startsWith('/ios-app/')) {
    const queryStr = (search ?? pathname.split('?')[1] ?? '').replace(/^\?/, '');
    if (!queryStr) return false;
    return new URLSearchParams(queryStr).get('role')?.toUpperCase() === 'INVENTORY';
  }
  return false;
}

export type EcosystemDestination = EcosystemAppItem | EcosystemSuiteItem;

// Explicit surface wins for Chat embedded over another service.
export function resolveActiveService(currentApp: EcosystemAppKey, pathname: string, search?: string) {
  if (currentApp === 'chat' || pathname === '/chat' || pathname === '/dashboard/chat') return 'chat';
  if (isInventoryPathname(pathname, search)) return 'inventory';
  if (currentApp === 'ios' || ['/ios-app', '/dashboard/lobby-consulting', '/lobby-consulting'].includes(pathname)) {
    return 'ios';
  }
  if (isCalendarPathname(pathname)) return 'calendar';
  if (isReportPathname(pathname)) return 'reports';
  if (isMissionPathname(pathname)) return 'mission';
  if (isLabPathname(pathname)) return 'lab';
  if (isWingsGardenPathname(pathname)) return 'wings-garden';
  return 'general';
}

const serviceOrder: EcosystemDestination['key'][] = [
  'general',
  'chat',
  'calendar',
  'ios',
  'reports',
  'mission',
  'bible',
  'lab',
  'wings-garden',
  'inventory',
];

export function getEcosystemApps(model: { coreApps: EcosystemAppItem[]; suiteApps: EcosystemSuiteItem[] }) {
  return [...model.coreApps, ...model.suiteApps.filter((item) => !item.comingSoon)].sort(
    (a, b) => serviceOrder.indexOf(a.key) - serviceOrder.indexOf(b.key)
  );
}

/**
 * Resolves the operational quick-switch group using both the primary role and
 * active CRM team memberships (e.g. a Manager added to the CC team).
 */
export function resolveQuickSwitchRoleGroup(
  role?: string | null,
  teamCodes?: readonly string[] | null,
  isTrainingMentee?: boolean
): QuickSwitchRoleGroup {
  const raw = String(role || '').trim();
  const lower = raw.toLowerCase();
  const normalizedFeather = normalizeCvFeatherRole(raw);

  if (
    normalizedFeather === 'CVL' ||
    normalizedFeather === 'CVLL' ||
    ['cvl', 'cvll', 'cv_plus', 'cv_plus_plus'].includes(lower)
  ) {
    return 'CV_FEATHER';
  }

  if (['cc', 'consultant'].includes(lower)) {
    return 'CC';
  }

  if (isAdminOrSuperAdminRole(raw)) {
    return 'ADMIN_MANAGER';
  }

  if (hasCcTeamMembership(teamCodes)) {
    return 'CC';
  }

  if (isTrainingMentee === true) {
    return 'CV_FEATHER';
  }

  if (isCvRole(raw)) {
    return 'CV_STANDARD';
  }

  return 'OTHER';
}

export function resolveConsultRoleParam(
  role?: string | null,
  teamCodes?: readonly string[] | null,
  savedAdminRole?: string | null,
  isTrainingMentee?: boolean
): 'CVL' | 'CVLL' | 'CC' {
  const roleGroup = resolveQuickSwitchRoleGroup(role, teamCodes, isTrainingMentee);
  const featherTier = normalizeCvFeatherRole(String(role || ''));
  if (roleGroup === 'CC') return 'CC';
  if (featherTier === 'CVLL') return 'CVLL';
  if (
    roleGroup === 'ADMIN_MANAGER' &&
    (savedAdminRole === 'CC' || savedAdminRole === 'CVLL' || savedAdminRole === 'CVL')
  ) {
    return savedAdminRole;
  }
  return 'CVL';
}

export const ECOSYSTEM_ICONS = {
  general: LayoutDashboard,
  chat: MessageSquare,
  ios: Smartphone,
  reports: BarChart3,
  calendar: CalendarDays,
  mission: Rocket,
  bible: BookOpenCheck,
  lab: FlaskConical,
  wingsGarden: Feather,
  inventory: Warehouse,
  qrCode: QrCode,
  feedback: MessageSquareWarning,
  today: CalendarCheck,
  ccKpi: BarChart3,
  cvIncome: Wallet,
  careerPath: Trophy,
} as const;

export function resolveGeneralLandingHref(
  userRole?: string | null,
  menuVisibility?: Record<string, boolean> | null
): string {
  if (isAdminOrSuperAdminRole(userRole)) return '/dashboard';
  if (menuVisibility && Object.keys(menuVisibility).length > 0) {
    if (menuVisibility.dashboard === true) return '/dashboard';
    const firstOperationalKey = OPERATIONAL_GENERAL_MENU_KEYS.find((key) => menuVisibility[key] === true);
    if (firstOperationalKey) {
      const def = MENU_ACCESS_DEFINITIONS.find((item) => item.key === firstOperationalKey);
      if (def?.path && def.path.startsWith('/')) {
        return def.path;
      }
    }
    const firstAllowed = MENU_ACCESS_DEFINITIONS.find(
      (def) => menuVisibility[def.key] === true && def.path.startsWith('/')
    );
    if (firstAllowed?.path) {
      return firstAllowed.path;
    }
  }
  if (isCvRole(userRole)) return '/dashboard/cv';
  return '/dashboard';
}

function resolveReportsSuite(params: {
  userRole?: string | null;
  teamCodes?: readonly string[] | null;
  isAdmin: boolean;
  isCv: boolean;
  hasVisibilityMap: boolean;
  menuVisibility?: Record<string, boolean> | null;
}): EcosystemSuiteItem | null {
  const { userRole, teamCodes, isAdmin, isCv, hasVisibilityMap, menuVisibility } = params;
  const rawRole = String(userRole || '').trim();
  const lowerRole = rawRole.toLowerCase();
  const upperTeams = new Set(
    (teamCodes || []).map((c) =>
      String(c || '')
        .trim()
        .toUpperCase()
    )
  );

  const isCc = isCcRole(rawRole) || hasCcTeamMembership(teamCodes);
  const isBk =
    isTelesalesRole(rawRole) ||
    lowerRole === 'bk' ||
    upperTeams.has('BK') ||
    upperTeams.has('BK_TELESALES') ||
    upperTeams.has('TELESALES');
  const isCs =
    ['cs', 'coca', 'control'].includes(lowerRole) ||
    upperTeams.has('CS') ||
    upperTeams.has('BK_CS') ||
    upperTeams.has('BK_CONTROL');

  const metaByKey: Record<string, { label: string; shortLabel: string; href: string; subtitle: string }> = {
    cv: { label: 'Báo cáo CV', shortLabel: 'Báo cáo CV', href: '/dashboard/cv', subtitle: 'Thu nhập & Ca làm' },
    cc: { label: 'Báo cáo CC', shortLabel: 'Báo cáo CC', href: '/dashboard/cc', subtitle: 'KPI & Thưởng CC' },
    bk: { label: 'Báo cáo BK', shortLabel: 'Báo cáo BK', href: '/dashboard/bk', subtitle: 'KPI & Hoa hồng BK' },
    cs: { label: 'Báo cáo CS', shortLabel: 'Báo cáo CS', href: '/dashboard/cs', subtitle: 'Báo cáo CSKH' },
    kpi: { label: 'mOS Reports', shortLabel: 'Reports', href: '/dashboard/kpi', subtitle: 'KPI & Hiệu suất' },
    cb: { label: 'Dashboard $CB', shortLabel: '$CB', href: '/dashboard/cb', subtitle: 'Doanh thu trực tiếp' },
    'financial-goals': {
      label: 'Mục tiêu TC',
      shortLabel: 'Tài chính',
      href: '/dashboard/financial-goals',
      subtitle: 'Mục tiêu Tài chính',
    },
  };

  const priorityOrder = isAdmin
    ? ['kpi', 'cc', 'cv', 'bk', 'cs', 'cb', 'financial-goals']
    : isCv
      ? ['cv', 'cc', 'bk', 'cs', 'kpi', 'cb', 'financial-goals']
      : isCc
        ? ['cc', 'kpi', 'bk', 'cs', 'cv', 'cb', 'financial-goals']
        : isBk
          ? ['bk', 'kpi', 'cc', 'cs', 'cv', 'cb', 'financial-goals']
          : isCs
            ? ['cs', 'kpi', 'bk', 'cc', 'cv', 'cb', 'financial-goals']
            : ['kpi', 'cc', 'bk', 'cs', 'cv', 'cb', 'financial-goals'];

  let chosenKey: string | undefined;
  if (isAdmin) {
    chosenKey = 'kpi';
  } else if (hasVisibilityMap) {
    chosenKey = priorityOrder.find((key) =>
      isCv && key === 'cv' ? menuVisibility?.cv !== false : menuVisibility?.[key] === true
    );
  } else {
    chosenKey = priorityOrder[0];
  }

  if (!chosenKey) return null;
  const meta = metaByKey[chosenKey] || metaByKey.kpi;
  return {
    key: 'reports',
    label: meta.label,
    shortLabel: meta.shortLabel,
    subtitle: meta.subtitle,
    href: meta.href,
    icon: ECOSYSTEM_ICONS.reports,
    tone: 'violet',
  };
}

export function buildEcosystemNavModel(params: {
  userRole?: string | null;
  teamCodes?: readonly string[] | null;
  isTrainingMentee?: boolean;
  unreadChatCount?: number;
  missionBadgeCount?: number;
  bugAttentionCount?: number;
  savedAdminRole?: string | null;
  menuVisibility?: Record<string, boolean> | null;
}): {
  roleGroup: QuickSwitchRoleGroup;
  canAccessIos: boolean;
  isCcTeamMember: boolean;
  consultRoleParam: 'CVL' | 'CVLL' | 'CC';
  coreApps: EcosystemAppItem[];
  suiteApps: EcosystemSuiteItem[];
  footerActions: EcosystemSuiteItem[];
  quickLinks: EcosystemQuickLink[];
} {
  const {
    userRole,
    teamCodes,
    isTrainingMentee = false,
    unreadChatCount = 0,
    missionBadgeCount = 0,
    bugAttentionCount = 0,
    savedAdminRole,
    menuVisibility,
  } = params;
  const roleGroup = resolveQuickSwitchRoleGroup(userRole, teamCodes, isTrainingMentee);
  const canAccessIos = canAccessIosConsultationApp(userRole, teamCodes, isTrainingMentee);
  const isCcTeamMember = hasCcTeamMembership(teamCodes);
  const consultRoleParam = resolveConsultRoleParam(userRole, teamCodes, savedAdminRole, isTrainingMentee);
  const isCv = isCvRole(userRole);
  const isAdmin = isAdminOrSuperAdminRole(userRole);
  const hasVisibilityMap = Boolean(menuVisibility && Object.keys(menuVisibility).length > 0);

  const generalHref = resolveGeneralLandingHref(userRole, menuVisibility);
  const iosHref = `/ios-app?role=${consultRoleParam}`;

  const hasOperationalGeneralMenu = OPERATIONAL_GENERAL_MENU_KEYS.some((k) => menuVisibility?.[k] === true);
  const canSeeGeneral = isAdmin || (hasVisibilityMap ? hasOperationalGeneralMenu : !isCv);

  const coreApps: EcosystemAppItem[] = [];
  if (canSeeGeneral) {
    coreApps.push({
      key: 'general',
      label: 'mOS General',
      subtitle: 'Vận hành & CRM',
      href: generalHref,
      icon: ECOSYSTEM_ICONS.general,
      tone: 'sky',
    });
  }

  coreApps.push({
    key: 'chat',
    label: 'mOS Chat',
    subtitle: 'Nội bộ & MAI AI',
    href: '/chat',
    icon: ECOSYSTEM_ICONS.chat,
    tone: 'emerald',
    badgeCount: unreadChatCount > 0 ? unreadChatCount : undefined,
  });

  if (canAccessIos) {
    coreApps.push({
      key: 'ios',
      label: 'iOS-App',
      subtitle: 'Tư vấn tại sảnh',
      href: iosHref,
      icon: ECOSYSTEM_ICONS.ios,
      tone: 'amber',
    });
  }

  const suiteApps: EcosystemSuiteItem[] = [];

  const reportsItem = resolveReportsSuite({
    userRole,
    teamCodes,
    isAdmin,
    isCv,
    hasVisibilityMap,
    menuVisibility,
  });
  if (reportsItem) {
    suiteApps.push(reportsItem);
  }

  // mOS Calendar is open to all authenticated staff (non-admins view only events they are invited to)
  suiteApps.push({
    key: 'calendar',
    label: 'mOS Calendar',
    shortLabel: 'Calendar',
    subtitle: 'Lịch họp & Hẹn',
    href: '/calendar',
    icon: ECOSYSTEM_ICONS.calendar,
    tone: 'sky',
  });

  // Zero-Trust: mOS Mission is blocked for CV and requires Admin or explicit 'bug-reports' grant
  const canSeeMission = !isCv && (isAdmin || menuVisibility?.['bug-reports'] === true);
  if (canSeeMission) {
    suiteApps.push({
      key: 'mission',
      label: 'mOS Mission',
      shortLabel: 'Mission',
      subtitle: 'Nhiệm vụ & Lỗi',
      href: '/dashboard/bug-reports',
      icon: ECOSYSTEM_ICONS.mission,
      tone: 'rose',
      badgeCount: missionBadgeCount > 0 ? missionBadgeCount : undefined,
    });
  }

  // mOS Bible is open by default to all staff unless explicitly disabled in Menu Access
  const canSeeBible = isAdmin || !hasVisibilityMap || menuVisibility?.['mos-bible'] !== false;
  if (canSeeBible) {
    suiteApps.push({
      key: 'bible',
      label: 'mOS Bible',
      shortLabel: 'Bible',
      subtitle: 'Kinh Thánh · Quiz',
      href: '#mos-bible',
      action: 'open-bible',
      icon: ECOSYSTEM_ICONS.bible,
      tone: 'amber',
    });
  }

  // Zero-Trust: mOS Lab requires Admin or explicit grant to labs-hub / pilot modules (career-path alone does not unlock Lab)
  const grantedLabKey = isAdmin ? 'labs-hub' : LAB_EXPLICIT_MENU_KEYS.find((key) => menuVisibility?.[key] === true);
  if (grantedLabKey) {
    suiteApps.push({
      key: 'lab',
      label: 'mOS Lab',
      shortLabel: 'Lab',
      subtitle: 'Sản phẩm R&D',
      href: LAB_ROUTE_BY_KEY[grantedLabKey] || '/dashboard/labs',
      icon: ECOSYSTEM_ICONS.lab,
      tone: 'cyan',
    });
  }

  // Zero-Trust: Wings Garden is visible & navigable only for Admin / Super Admin
  if (isAdmin) {
    suiteApps.push({
      key: 'wings-garden',
      label: 'Wings Garden',
      shortLabel: 'Wings Garden',
      subtitle: 'Thiên Đường Nối Lông',
      href: '/wings-garden',
      icon: ECOSYSTEM_ICONS.wingsGarden,
      tone: 'emerald',
    });

    // Zero-Trust: mOS Kho is visible & navigable only for Admin / Super Admin
    suiteApps.push({
      key: 'inventory',
      label: 'mOS Kho',
      shortLabel: 'mOS Kho',
      subtitle: 'Quản trị · Quét QR',
      href: '/dashboard/inventory/items',
      icon: ECOSYSTEM_ICONS.inventory,
      tone: 'amber',
      secondaryAction: {
        key: 'inventory-qr',
        label: 'Mở Quét Kho Mobile (QR)',
        href: '/ios-app?role=INVENTORY',
        icon: ECOSYSTEM_ICONS.qrCode,
      },
    });
  }

  // Footer utility actions: Báo lỗi & Góp ý for non-CV staff (dedupe badge if mOS Mission is already shown)
  const footerActions: EcosystemSuiteItem[] = [];
  if (!isCv) {
    footerActions.push({
      key: 'feedback',
      label: 'Báo lỗi & Góp ý',
      shortLabel: 'Góp ý',
      subtitle: 'Phản hồi · Theo dõi xử lý',
      href: '#bug-report',
      action: 'open-feedback',
      icon: ECOSYSTEM_ICONS.feedback,
      tone: 'amber',
      badgeCount: !canSeeMission && bugAttentionCount > 0 ? bugAttentionCount : undefined,
    });
  }

  const quickLinks = buildRoleQuickLinks({
    roleGroup,
    consultRoleParam,
    unreadChatCount,
    isAdmin,
    hasVisibilityMap,
    menuVisibility,
  });

  return {
    roleGroup,
    canAccessIos,
    isCcTeamMember,
    consultRoleParam,
    coreApps,
    suiteApps,
    footerActions,
    quickLinks,
  };
}
