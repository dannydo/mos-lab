import {
  AudioOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  CustomerServiceOutlined,
  HeartOutlined,
  PhoneOutlined,
  SafetyCertificateOutlined,
  ShopOutlined,
} from '@ant-design/icons';
import {
  BookOpen,
  CalendarCheck,
  CalendarDays,
  Egg,
  GraduationCap,
  Headphones,
  LayoutDashboard,
  Megaphone,
  Presentation,
  Radar,
  Rocket,
  Settings2,
  Sparkles,
  Target,
  Trophy,
  UserRound,
  UserRoundCog,
  UserRoundPlus,
  UsersRound,
  WalletCards,
} from 'lucide-react';
import { canAccessIosConsultationApp, DASHBOARD_FEATURES, type SafeAny } from '@mos-lab/shared';
import { AppIcon } from '../../components/ui/AppIcon';
import type { SidebarGroupConfig, SidebarItemConfig } from './sidebar-types';

const MAX_SIDEBAR_DYNAMIC_CAMPAIGNS = 5;

function pickTopActiveCampaigns(
  campaigns: SafeAny[],
  options: {
    activeSlug?: string | null;
    isVisible?: (campaign: SafeAny) => boolean;
  } = {}
): SafeAny[] {
  if (!Array.isArray(campaigns) || campaigns.length === 0) return [];
  const { activeSlug, isVisible } = options;

  const eligibleActive: SafeAny[] = [];
  let matchedCurrent: SafeAny | undefined;

  for (const campaign of campaigns) {
    const slug = String(campaign?.slug || '').trim();
    const name = String(campaign?.name || '').trim();
    if (!slug || !name) continue;
    if (campaign?.status === 'DELETED') continue;
    if (isVisible && !isVisible(campaign)) continue;

    const isActiveStatus = !campaign?.status || String(campaign.status).toUpperCase() === 'ACTIVE';
    if (activeSlug && slug === activeSlug) {
      matchedCurrent = campaign;
    }
    if (isActiveStatus) {
      eligibleActive.push(campaign);
    }
  }

  const capped = eligibleActive.slice(0, MAX_SIDEBAR_DYNAMIC_CAMPAIGNS);
  if (matchedCurrent && !capped.some((c) => String(c?.slug || '').trim() === activeSlug)) {
    return [...capped.slice(0, MAX_SIDEBAR_DYNAMIC_CAMPAIGNS - 1), matchedCurrent];
  }
  return capped;
}

function extractCampaignSlug(pathname: string | undefined, prefix: string): string | null {
  if (!pathname || !pathname.startsWith(prefix)) return null;
  const slug = pathname.slice(prefix.length).split('/')[0]?.trim();
  return slug || null;
}

export function buildPrimarySidebarGroups(params: {
  normalizedRole: string;
  isAdmin: boolean;
  isCv: boolean;
  isLocaAllowed: boolean;
  activeCampaigns: SafeAny[];
  showCustomCampaigns: boolean;
  campaignVisibility: Record<string, boolean>;
  academySidebarCampaigns: SafeAny[];
  academyAccess: boolean;
  canAccessSocialRadar?: boolean;
  bugInboxApprovalCount?: number;
  bkReviewActionCount?: number;
  currentPathname?: string;
}): {
  homeGroup: SidebarGroupConfig;
  crmGroup: SidebarGroupConfig;
  academyGroup: SidebarGroupConfig | null;
  operationsGroup: SidebarGroupConfig;
} {
  const {
    normalizedRole,
    isAdmin,
    isCv,
    isLocaAllowed,
    activeCampaigns,
    showCustomCampaigns,
    campaignVisibility,
    academySidebarCampaigns,
    academyAccess,
    canAccessSocialRadar = false,
    bugInboxApprovalCount = 0,
    bkReviewActionCount = 0,
    currentPathname,
  } = params;

  // Group 1: TRANG CHỦ (includes mOS Mission at top level so action badges stay immediately visible)
  const homeItems: SidebarItemConfig[] = [
    {
      key: 'dashboard',
      label: 'Tổng quan',
      icon: <AppIcon icon={LayoutDashboard} size="sm" />,
      path: '/dashboard',
    },
    {
      key: 'today',
      label: 'Hôm nay',
      icon: <AppIcon icon={CalendarCheck} size="sm" />,
      path: '/dashboard/today',
    },
    {
      key: 'schedule-calendar',
      label: 'Lịch & Công suất',
      icon: <CalendarOutlined />,
      path: '/dashboard/schedule-calendar',
    },
    {
      key: 'calendar',
      label: 'mOS Calendar',
      keywords: ['lịch hẹn nội bộ', 'lịch họp'],
      icon: <AppIcon icon={CalendarDays} size="sm" />,
      path: '/calendar',
    },
    {
      key: 'branches',
      label: 'Chi nhánh',
      icon: <ShopOutlined />,
      path: '/dashboard/branches',
    },
  ];

  if (isAdmin || canAccessIosConsultationApp(normalizedRole)) {
    homeItems.push({
      key: 'my-cash-float',
      label: 'Ví Quỹ Cá Nhân',
      icon: <AppIcon icon={WalletCards} size="sm" />,
      path: '/dashboard/my-cash-float',
    });
  }

  homeItems.push({
    key: 'career-path',
    label: 'Career Path',
    icon: <AppIcon icon={Trophy} size="sm" />,
    path: '/dashboard/career-path',
    keywords: ['lo trinh', 'thang cap', 'chuoi', 'banana', 'exp'],
  });

  if (!isCv) {
    homeItems.push({
      key: 'bug-reports',
      label: 'mOS Mission',
      icon: <AppIcon icon={Rocket} size="sm" />,
      badgeCount: bugInboxApprovalCount,
      path: '/dashboard/bug-reports',
      keywords: ['nhiem vu', 'bao loi', 'ticket', 'mission'],
    });
  }

  const homeGroup: SidebarGroupConfig = {
    groupKey: 'grp-home',
    groupTitle: 'TRANG CHỦ',
    items: homeItems,
  };

  // Group 2: KHÁCH HÀNG & CHIẾN DỊCH (flattened customer entries, capped ACTIVE NYC campaigns)
  const crmGroupItems: SidebarItemConfig[] = [];
  if (isAdmin) {
    crmGroupItems.push({
      key: 'customers-all',
      label: 'Tất cả KH',
      icon: <AppIcon icon={UsersRound} size="sm" />,
      path: '/dashboard/customers?assignedStaffId=all',
      keywords: ['khach hang', 'crm'],
    });
  }
  crmGroupItems.push(
    {
      key: 'my-customers',
      label: 'KH của tôi',
      icon: <AppIcon icon={UserRound} size="sm" />,
      // A personal queue must not inherit a prior campaign/bucket tab.
      path: '/dashboard/customers?assignedStaffId=me&tab=ALL',
      keywords: ['khach hang', 'crm'],
    },
    {
      key: 'referrals',
      label: 'KH giới thiệu',
      icon: <AppIcon icon={UserRoundPlus} size="sm" />,
      path: '/dashboard/referrals',
    },
    {
      // Customer booking work, distinct from internal staff scheduling.
      key: 'my-appointments',
      label: 'Lịch hẹn của tôi',
      icon: <CalendarOutlined />,
      path: '/dashboard/appointments',
    },
    {
      key: 'cs-hub',
      label: 'Trung Tâm CSKH',
      icon: <CustomerServiceOutlined />,
      path: '/dashboard/cskh',
    },
    ...(isAdmin
      ? [
          {
            key: 'customer-care-24h',
            label: 'Customer Care 24h',
            icon: <AppIcon icon={Headphones} size="sm" className="text-sky-500" />,
            path: '/dashboard/customer-care-24h',
            keywords: ['cskh 24h', 'customer care 24h', 'workstation'],
          },
        ]
      : [])
  );

  if (isLocaAllowed) {
    crmGroupItems.push({
      key: 'loca',
      label: 'Chiến dịch LoCa',
      icon: <HeartOutlined />,
      path: '/dashboard/loca',
    });
  }

  const nycChildren: SidebarItemConfig[] = [
    {
      key: 'nyc-main',
      label: 'NYC Chính',
      icon: <AppIcon icon={Target} size="sm" />,
      path: '/dashboard/nyc',
    },
  ];

  if (showCustomCampaigns) {
    const activeNycSlug = extractCampaignSlug(currentPathname, '/dashboard/nyc/campaigns/');
    const visibleNycCampaigns = pickTopActiveCampaigns(activeCampaigns, {
      activeSlug: activeNycSlug,
      isVisible: (c) =>
        campaignVisibility[c.slug] !== false && (c.id === undefined || campaignVisibility[String(c.id)] !== false),
    });

    visibleNycCampaigns.forEach((c: SafeAny) => {
      nycChildren.push({
        key: `nyc-campaign-${c.slug}`,
        label: c.name,
        icon: <AppIcon icon={Rocket} size="sm" className="text-emerald-500" />,
        path: `/dashboard/nyc/campaigns/${c.slug}`,
      });
    });
  }

  nycChildren.push({
    key: 'nyc-campaigns-mgmt',
    label: 'Xem tất cả chiến dịch →',
    icon: <AppIcon icon={Settings2} size="sm" />,
    path: '/dashboard/nyc/campaigns',
    keywords: ['quan ly chien dich nyc'],
  });

  crmGroupItems.push({
    key: 'nyc-parent',
    label: 'Chiến dịch NYC',
    icon: <ClockCircleOutlined />,
    children: nycChildren,
  });

  if (isAdmin) {
    crmGroupItems.push({
      key: 'marketing-hub',
      label: 'Marketing & Sales Hub',
      icon: <AppIcon icon={Megaphone} size="sm" />,
      path: '/dashboard/marketing-hub',
      keywords: ['marketing', 'sales', 'campaign', 'chien dich', 'doi tac', 'partner'],
    });
  }

  const crmGroup: SidebarGroupConfig = {
    groupKey: 'grp-crm',
    groupTitle: 'KHÁCH HÀNG & CHIẾN DỊCH',
    items: crmGroupItems,
  };

  // Group 3: ACADEMY (flattened direct children inside grp-academy, no redundant 'Academy > Academy' wrapper)
  const academyItems: SidebarItemConfig[] = [];
  if (academyAccess || canAccessSocialRadar) {
    const activeAcademySlug = extractCampaignSlug(currentPathname, '/dashboard/academy-leads/campaigns/');
    const visibleAcademyCampaigns = pickTopActiveCampaigns(academySidebarCampaigns, {
      activeSlug: activeAcademySlug,
    });

    const academyCampaignsEntry: SidebarItemConfig =
      visibleAcademyCampaigns.length > 0
        ? {
            key: 'academy-campaigns-parent',
            label: 'Chiến dịch',
            icon: <AppIcon icon={Rocket} size="sm" />,
            children: [
              ...visibleAcademyCampaigns.map((campaign: SafeAny) => ({
                key: `academy-campaign-${String(campaign.slug).trim()}`,
                label: String(campaign.name).trim(),
                icon: <AppIcon icon={Rocket} size="sm" className="text-emerald-500" />,
                path: `/dashboard/academy-leads/campaigns/${String(campaign.slug).trim()}`,
              })),
              {
                key: 'academy-campaigns',
                label: 'Xem tất cả chiến dịch →',
                icon: <AppIcon icon={Settings2} size="sm" />,
                path: '/dashboard/academy-leads/campaigns',
                keywords: ['chien dich academy'],
              },
            ],
          }
        : {
            key: 'academy-campaigns',
            label: 'Chiến dịch',
            icon: <AppIcon icon={Rocket} size="sm" />,
            path: '/dashboard/academy-leads/campaigns',
          };

    academyItems.push(
      {
        key: 'academy-customers',
        label: 'Học viên',
        icon: <AppIcon icon={UsersRound} size="sm" />,
        path: '/dashboard/academy-leads',
      },
      {
        key: 'academy-lead-manager',
        label: 'Lead Manager',
        icon: <AppIcon icon={GraduationCap} size="sm" />,
        path: '/dashboard/academy-leads/lead-manager',
      },
      academyCampaignsEntry,
      {
        key: 'academy-workshops',
        label: 'Workshop OS',
        icon: <AppIcon icon={Presentation} size="sm" />,
        path: '/dashboard/academy-leads/workshops',
      },
      {
        key: 'academy-courses',
        label: 'Khóa học',
        icon: <AppIcon icon={BookOpen} size="sm" />,
        path: '/dashboard/academy-leads/courses',
      },
      {
        key: 'academy-payment-management',
        label: 'Thu học phí',
        icon: <AppIcon icon={WalletCards} size="sm" />,
        path: '/dashboard/academy-leads/payments',
      },
      {
        key: 'academy-instructors',
        label: 'Giảng viên',
        icon: <AppIcon icon={UserRoundCog} size="sm" />,
        path: '/dashboard/academy-leads/instructors',
      },
      {
        key: 'post-hub',
        label: 'Chiến Thần',
        icon: <AppIcon icon={Egg} size="sm" />,
        path: '/dashboard/post-hub',
      }
    );

    if (isAdmin || canAccessSocialRadar) {
      academyItems.push({
        key: 'academy-social-radar',
        label: 'Social Radar',
        icon: <AppIcon icon={Radar} size="sm" />,
        path: '/dashboard/academy-leads/social-radar',
        keywords: ['social', 'radar', 'crawler', 'facebook', 'tiktok', 'youtube', 'forum', 'seeding'],
      });
    }
  }

  const academyGroup: SidebarGroupConfig | null =
    academyItems.length > 0
      ? {
          groupKey: 'grp-academy',
          groupTitle: 'ACADEMY',
          items: academyItems,
        }
      : null;

  // Group 4: CUỘC GỌI & CHẤT LƯỢNG (merges Telesales Call Operations + QA/QC)
  const operationsItems: SidebarItemConfig[] = [
    {
      key: 'plans',
      label: 'Kế hoạch gọi',
      icon: <CalendarOutlined />,
      path: '/dashboard/plans',
    },
    {
      key: 'calls',
      label: 'Lịch sử cuộc gọi',
      icon: <PhoneOutlined />,
      path: '/dashboard/calls',
    },
    {
      key: 'omicall',
      label: 'Cuộc gọi OmiCall (AI)',
      icon: <AudioOutlined />,
      path: '/dashboard/omicall',
    },
    {
      key: 'telesale-target',
      label: 'Mục Tiêu Telesales',
      icon: <AppIcon icon={Target} size="sm" className="text-amber-500" />,
      path: '/dashboard/telesale-target',
    },
    {
      key: 'telesale-review',
      label: 'Review KPI & AI Coaching BK',
      icon: <AppIcon icon={Sparkles} size="sm" className="text-amber-500" />,
      badgeCount: isAdmin ? bkReviewActionCount : undefined,
      path: '/dashboard/telesale-review',
    },
    {
      key: 'telesale-competency',
      label: 'Khung Năng Lực Telesales',
      icon: <AppIcon icon={Trophy} size="sm" className="text-amber-500" />,
      path: '/dashboard/telesale-competency',
    },
    {
      key: DASHBOARD_FEATURES.qaShop.menu.key,
      label: DASHBOARD_FEATURES.qaShop.menu.label,
      icon: <SafetyCertificateOutlined />,
      path: DASHBOARD_FEATURES.qaShop.menu.path,
    },
  ];

  if (['admin', 'manager', 'oc', 'cc'].includes(normalizedRole)) {
    operationsItems.push({
      key: DASHBOARD_FEATURES.fal.menu.key,
      label: DASHBOARD_FEATURES.fal.menu.label,
      icon: <SafetyCertificateOutlined />,
      path: DASHBOARD_FEATURES.fal.menu.path,
    });
  }

  const operationsGroup: SidebarGroupConfig = {
    groupKey: 'grp-operations',
    groupTitle: 'CUỘC GỌI & CHẤT LƯỢNG',
    items: operationsItems,
  };

  return { homeGroup, crmGroup, academyGroup, operationsGroup };
}
