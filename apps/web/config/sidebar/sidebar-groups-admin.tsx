import {
  BarChartOutlined,
  BgColorsOutlined,
  CalendarOutlined,
  CustomerServiceOutlined,
  SafetyCertificateOutlined,
  ShareAltOutlined,
  ShopOutlined,
  SolutionOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import {
  Award,
  BarChart3,
  Calculator,
  CalendarClock,
  CheckCircle2,
  DollarSign,
  Droplets,
  FlaskConical,
  Laptop,
  PhoneCall,
  QrCode,
  Settings2,
  Sparkles,
  Wallet,
  WalletCards,
  Warehouse,
} from 'lucide-react';
import { ADMIN_FEATURES, DASHBOARD_FEATURES, isFmRole, type SafeAny } from '@mos-lab/shared';
import { AppIcon } from '../../components/ui/AppIcon';
import type { SidebarGroupConfig, SidebarItemConfig } from './sidebar-types';

export function buildAdminAndReportSidebarGroups(params: {
  normalizedRole: string;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  bkReviewActionCount?: number;
  activeFunds: SafeAny[];
}): {
  reportsGroup: SidebarGroupConfig;
  labsGroup: SidebarGroupConfig;
  systemGroup: SidebarGroupConfig | null;
} {
  const { normalizedRole, isAdmin, isSuperAdmin, bkReviewActionCount = 0, activeFunds } = params;

  // Group 5: BÁO CÁO & TÀI CHÍNH (merges Reports/KPI + Finance)
  const reportAndFinanceItems: SidebarItemConfig[] = [
    {
      key: 'kpi',
      label: 'KPI hiệu suất',
      icon: <BarChartOutlined />,
      path: '/dashboard/kpi',
    },
    {
      key: 'cc',
      label: 'Báo Cáo CC',
      icon: <AppIcon icon={BarChart3} size="sm" />,
      path: '/dashboard/cc',
    },
    {
      key: 'cv',
      label: 'Báo Cáo CV',
      icon: <AppIcon icon={Wallet} size="sm" />,
      path: '/dashboard/cv',
    },
    {
      key: 'bk',
      label: 'Báo Cáo BK',
      icon: <CalendarOutlined />,
      badgeCount: isAdmin ? bkReviewActionCount : undefined,
      path: '/dashboard/bk',
    },
    {
      key: 'cs',
      label: 'Báo Cáo CS',
      icon: <CustomerServiceOutlined />,
      path: '/dashboard/cs',
    },
    ...(isAdmin
      ? [
          {
            key: 'cskh-report',
            label: 'Báo Cáo CSKH',
            icon: <AppIcon icon={BarChart3} size="sm" />,
            path: '/dashboard/cskh-report',
          },
          {
            key: 'cskh-24h',
            label: 'Báo Cáo CSKH 24h',
            icon: <AppIcon icon={PhoneCall} size="sm" className="text-sky-500" />,
            path: '/dashboard/cskh-24h',
          },
        ]
      : []),
    {
      key: 'financial-goals',
      label: 'Mục Tiêu Tài Chính',
      icon: <AppIcon icon={DollarSign} size="sm" className="text-amber-500" />,
      path: '/dashboard/financial-goals',
    },
  ];

  if (isAdmin || isFmRole(normalizedRole)) {
    reportAndFinanceItems.push({
      key: 'finance-cash-float',
      label: isAdmin ? 'Quỹ tiền mặt & Nộp quỹ' : 'Quỹ Tiền Mặt CN',
      icon: <AppIcon icon={WalletCards} size="sm" className="text-amber-500" />,
      path: '/dashboard/finance/cash-float',
    });
  }

  if (isAdmin || ['manager', 'accountant', 'boss', 'cho'].includes(normalizedRole)) {
    reportAndFinanceItems.push({
      key: 'finance-cash-flow',
      label: 'Dự báo dòng tiền',
      icon: <AppIcon icon={WalletCards} size="sm" className="text-emerald-500" />,
      path: '/dashboard/finance/cash-flow',
    });

    reportAndFinanceItems.push({
      key: 'finance-daily-reconciliation',
      label: 'Đối Soát Tiền Vào',
      icon: <AppIcon icon={CheckCircle2} size="sm" className="text-emerald-500" />,
      path: '/dashboard/finance/daily-reconciliation',
    });

    const fundChildren: SidebarItemConfig[] = [];
    if (Array.isArray(activeFunds) && activeFunds.length > 0) {
      activeFunds.forEach((f: SafeAny) => {
        fundChildren.push({
          key: `finance-fund-${f.id || f.code}`,
          label: f.name,
          icon: <AppIcon icon={WalletCards} size="sm" className="text-emerald-500" />,
          path: `/dashboard/funds?fundId=${f.id || f.code}`,
        });
      });
    }

    fundChildren.push({
      key: 'finance-funds-manage',
      label: 'Quản lý Quỹ',
      icon: <AppIcon icon={Settings2} size="sm" />,
      path: '/dashboard/funds',
    });

    reportAndFinanceItems.push({
      key: 'finance-funds-parent',
      label: 'Quỹ Hoạt Động Nội Bộ',
      icon: <AppIcon icon={WalletCards} size="sm" className="text-emerald-500" />,
      children: fundChildren,
    });
  }

  const reportsGroup: SidebarGroupConfig = {
    groupKey: 'grp-reports',
    groupTitle: 'BÁO CÁO & TÀI CHÍNH',
    items: reportAndFinanceItems,
  };

  // Group 6: mOS LAB · R&D
  const labsGroup: SidebarGroupConfig = {
    groupKey: 'grp-labs',
    groupTitle: 'mOS LAB · R&D',
    items: [
      {
        key: 'labs-hub',
        label: 'Vườn ươm mOS Lab',
        icon: <AppIcon icon={FlaskConical} size="sm" className="text-cyan-500" />,
        path: '/dashboard/labs',
      },
      {
        key: 'pilot-dark-lashes',
        label: 'Pilot Uốn Mi Đề Thám',
        icon: <AppIcon icon={Sparkles} size="sm" />,
        path: '/dashboard/pilot-dark-lashes',
      },
      {
        key: 'pilot-dark-shampoo',
        label: 'Pilot Gội Đầu Bóng Tối',
        icon: <AppIcon icon={Droplets} size="sm" />,
        path: '/dashboard/pilot-dark-shampoo',
      },
      {
        key: 'cc-payroll-pilot',
        label: 'Pilot Payroll CC',
        icon: <SafetyCertificateOutlined />,
        path: '/dashboard/payroll-pilot',
      },
      {
        key: 'fm-simulator',
        label: 'Mô Phỏng FM',
        icon: <AppIcon icon={Award} size="sm" className="text-amber-500" />,
        path: '/dashboard/fm-simulator',
      },
      ...(isAdmin
        ? [
            {
              key: 'pnl-simulator',
              label: 'Mô Phỏng P&L',
              icon: <AppIcon icon={Calculator} size="sm" className="text-emerald-500" />,
              path: '/dashboard/pnl-simulator',
            },
          ]
        : []),
    ],
  };

  // Group 7: NHÂN SỰ, KHO & HỆ THỐNG (merges HR/Schedule + Inventory + System)
  const systemGroupItems: SidebarItemConfig[] = [];
  if (isAdmin) {
    for (const { menu } of ADMIN_FEATURES) {
      systemGroupItems.push({ key: menu.key, label: menu.label, path: menu.path, icon: <SolutionOutlined /> });
    }
  }
  if (isAdmin || ['manager', 'hr', 'lead'].includes(normalizedRole)) {
    systemGroupItems.push({
      key: 'staff-directory',
      label: 'Danh sách nhân sự',
      icon: <SolutionOutlined />,
      path: '/dashboard/staff',
    });
  }

  systemGroupItems.push({
    key: DASHBOARD_FEATURES.holidayWork.menu.key,
    label: DASHBOARD_FEATURES.holidayWork.menu.label,
    icon: <AppIcon icon={CalendarClock} size="sm" />,
    path: DASHBOARD_FEATURES.holidayWork.menu.path,
  });

  if (isAdmin || ['manager', 'hr', 'lead'].includes(normalizedRole)) {
    systemGroupItems.push({
      key: 'teams',
      label: 'Cấu hình Đội nhóm',
      icon: <TeamOutlined />,
      path: '/dashboard/staff/teams',
    });
  }

  if (isAdmin || normalizedRole === 'hr') {
    systemGroupItems.push({
      key: 'company-assets',
      label: 'Tài Sản & Thiết Bị IT',
      icon: <AppIcon icon={Laptop} size="sm" className="text-indigo-500" />,
      path: '/dashboard/company-assets',
    });
  }

  if (isAdmin) {
    systemGroupItems.push(
      {
        key: 'inventory-parent',
        label: 'Kho & Vật Tư',
        icon: <AppIcon icon={Warehouse} size="sm" />,
        children: [
          { key: 'inventory-items', label: 'Quản Lý Kho (Tồn & Luân Chuyển)', path: '/dashboard/inventory/items' },
          { key: 'inventory-orders', label: 'Phiếu Xuất / Nhập Kho', path: '/dashboard/inventory/orders' },
          { key: 'inventory-limits', label: 'Định Mức Tồn Kho', path: '/dashboard/inventory/limits' },
          { key: 'inventory-assign', label: 'Vật Tư Đang Giao NV', path: '/dashboard/inventory/assign' },
          { key: 'inventory-assets', label: 'Theo Dõi Tài Sản', path: '/dashboard/inventory/assets' },
          { key: 'inventory-scan-logs', label: 'Lịch Sử Quét Mã QR', path: '/dashboard/inventory/scan-logs' },
          { key: 'inventory-catalog', label: 'Danh Mục SKU / Thương Hiệu / Kho', path: '/dashboard/inventory/catalog' },
          { key: 'inventory-jobs', label: 'Cron Jobs & Tự Động Hóa', path: '/dashboard/inventory/jobs' },
          {
            key: 'inventory-qr-mobile',
            label: 'Mở Quét Kho Mobile (QR)',
            icon: <AppIcon icon={QrCode} size="sm" />,
            path: '/ios-app?role=INVENTORY',
          },
        ],
      },
      {
        key: 'catalog',
        label: 'Quản lý Catalog',
        icon: <ShopOutlined />,
        path: '/dashboard/catalog',
      }
    );
  }

  if (isSuperAdmin) {
    systemGroupItems.push({
      key: 'menu-access',
      label: 'Quyền hiển thị menu',
      icon: <AppIcon icon={Settings2} size="sm" />,
      path: '/dashboard/staff/menu-access',
    });
  }

  if (isAdmin) {
    systemGroupItems.push(
      {
        key: 'architecture',
        label: 'Sơ đồ Kiến trúc AI',
        icon: <ShareAltOutlined />,
        path: '/dashboard/architecture',
      },
      {
        key: 'design-system',
        label: 'Hệ Thống Thiết Kế',
        icon: <BgColorsOutlined />,
        path: '/dashboard/design-system',
      }
    );
  }

  const systemGroup: SidebarGroupConfig | null =
    systemGroupItems.length > 0
      ? {
          groupKey: 'grp-system',
          groupTitle: 'NHÂN SỰ, KHO & HỆ THỐNG',
          items: systemGroupItems,
        }
      : null;

  return { reportsGroup, labsGroup, systemGroup };
}
