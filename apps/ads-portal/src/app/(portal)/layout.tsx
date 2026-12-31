'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from '../../context/ThemeContext';
import {
  LayoutDashboard,
  Users,
  Briefcase,
  Flame,
  MessageSquare,
  Compass,
  Map,
  BookOpen,
  GraduationCap,
  DollarSign,
  UserCog,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Wallet,
  Menu,
  Bell,
  Sparkles,
} from 'lucide-react';
import { Button, Tooltip, Drawer, Badge } from 'antd';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Tổng quan Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { id: 'crm', label: 'CRM Khách hàng', path: '/crm', icon: Users },
  { id: 'lead-manager', label: 'Lead Manager', path: '/lead-manager', icon: Briefcase },
  { id: 'hot-leads', label: 'Hot Leads', path: '/hot-leads', icon: Flame },
  { id: 'follow-up', label: 'Follow-up', path: '/follow-up', icon: MessageSquare },
  { id: 'personas', label: 'Chân dung Khách hàng', path: '/personas', icon: Compass },
  { id: 'optimization', label: 'Bản đồ Tối ưu hóa', path: '/optimization', icon: Map },
  { id: 'playbook', label: 'Kịch bản & Playbook', path: '/playbook', icon: BookOpen },
  { id: 'billing', label: 'Đối soát Kế toán', path: '/billing', icon: Wallet },
  { id: 'courses', label: 'Thông tin Khóa học', path: '/courses', icon: GraduationCap },
  { id: 'commission', label: 'Hoa hồng', path: '/commission', icon: DollarSign },
  { id: 'staff', label: 'Quản lý Nhân sự', path: '/staff', icon: UserCog },
];

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const collapsed = !compact && desktopCollapsed;
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const { themeMode, toggleTheme } = useTheme();

  useEffect(() => {
    setMounted(true);
    const media = window.matchMedia('(max-width: 1023px)');
    const syncMenu = () => {
      setCompact(media.matches);
      if (!media.matches) setMenuOpen(false);
    };
    syncMenu();
    media.addEventListener('change', syncMenu);
    return () => media.removeEventListener('change', syncMenu);
  }, []);

  const activeItem =
    NAV_ITEMS.find((item) => pathname.startsWith(item.path) || (item.path === '/dashboard' && pathname === '/')) ||
    NAV_ITEMS[0];

  const navigation = (
    <>
      {!compact && (
        <div className="flex items-center justify-between p-4 h-[64px] border-b border-default relative">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-primary to-primary-hover flex items-center justify-center text-on-primary font-bold shrink-0 shadow-xs">
              W
            </div>
            {!collapsed && (
              <div className="flex flex-col">
                <span className="font-extrabold text-base tracking-wider text-heading leading-none">WINGS</span>
                <span className="text-[9px] uppercase font-bold text-[var(--mos-accent-text)] tracking-widest mt-0.5">
                  Ad Portal Pro
                </span>
              </div>
            )}
          </div>

          <Tooltip title={collapsed ? 'Mở rộng Sidebar' : 'Thu gọn Sidebar'}>
            <Button
              type="text"
              aria-label={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
              onClick={() => setDesktopCollapsed(!collapsed)}
              className="absolute -right-3 top-4 z-50 w-6 h-6 rounded-full border border-default bg-container flex items-center justify-center p-0 text-secondary hover:text-[var(--mos-accent-text)] shadow-xs"
            >
              {collapsed ? <ChevronRight size={12} /> : <ChevronLeft size={12} />}
            </Button>
          </Tooltip>
        </div>
      )}
      {/* Navigation items list */}
      <nav className="flex-1 py-3 px-2 overflow-y-auto custom-scrollbar flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = pathname.startsWith(item.path) || (item.path === '/dashboard' && pathname === '/');

          return (
            <Tooltip key={item.id} title={collapsed ? item.label : ''} placement="right">
              <Link
                href={item.path}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-3 min-h-11 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all group ${
                  isActive
                    ? 'bg-primary/15 text-[var(--mos-accent-text)] border border-primary/30 font-bold shadow-xs'
                    : 'text-secondary hover:bg-hover hover:text-heading'
                }`}
              >
                <Icon
                  size={17}
                  className={`shrink-0 transition-transform group-hover:scale-110 ${
                    isActive ? 'text-[var(--mos-accent-text)]' : 'text-secondary'
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            </Tooltip>
          );
        })}
      </nav>

      {/* Footer controls (Theme toggle & status) */}
      <div className="p-3 border-t border-default flex flex-col gap-2 shrink-0">
        <div className="flex items-center justify-between gap-2 overflow-hidden">
          {!collapsed && (
            <div className="flex items-center gap-2 text-[11px] font-medium text-secondary shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Online</span>
            </div>
          )}
          <Tooltip title="Chuyển đổi giao diện Sáng / Tối">
            <Button
              type="default"
              size="small"
              aria-label="Chuyển giao diện sáng tối"
              onClick={toggleTheme}
              className="flex items-center gap-1.5 px-2 py-1 h-7 rounded-md shrink-0 text-xs font-semibold border-default"
              icon={mounted ? themeMode === 'dark' ? <Sun size={13} /> : <Moon size={13} /> : <Sun size={13} />}
            >
              {mounted && !collapsed && (themeMode === 'dark' ? 'Sáng' : 'Tối')}
            </Button>
          </Tooltip>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-layout">
      {compact ? (
        <Drawer
          title="Ads Portal"
          placement="left"
          open={menuOpen}
          closable={{ placement: 'end' }}
          width="min(86vw, 320px)"
          onClose={() => setMenuOpen(false)}
          styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column' } }}
        >
          {navigation}
        </Drawer>
      ) : (
        <aside
          className={`fixed top-0 left-0 h-dvh z-40 hidden lg:flex flex-col border-r glass-card ${collapsed ? 'w-[70px]' : 'w-[260px]'}`}
        >
          {navigation}
        </aside>
      )}
      <main className={`min-w-0 flex-1 flex flex-col min-h-screen ${collapsed ? 'lg:ml-[70px]' : 'lg:ml-[260px]'}`}>
        {/* Top Global Floating Header */}
        <header className="sticky top-0 z-30 h-[64px] border-b flex items-center justify-between gap-2 px-3 md:px-6 glass-card backdrop-blur-md transition-colors">
          {/* Breadcrumb & Active Title */}
          <div className="flex items-center min-w-0 gap-2">
            <button
              className="lg:hidden min-h-11 min-w-11 flex items-center justify-center"
              type="button"
              aria-label="Mở menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={20} />
            </button>
            <activeItem.icon size={18} className="text-[var(--mos-accent-text)]" />
            <h1 className="truncate font-extrabold text-sm tracking-tight text-heading uppercase">
              {activeItem.label}
            </h1>
          </div>

          {/* Global Utility Actions */}
          <div className="flex items-center gap-3">
            <Tooltip title="Thông báo hệ thống">
              <div className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer text-secondary transition-colors relative">
                <Badge dot color="var(--mos-accent)">
                  <Bell size={16} />
                </Badge>
              </div>
            </Tooltip>

            <Tooltip title="Trạng thái AI">
              <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 border border-primary/30 text-[var(--mos-accent-text)] text-xs font-bold">
                <Sparkles size={13} />
                <span>AI Active</span>
              </div>
            </Tooltip>
          </div>
        </header>

        {/* Full-width Main Viewport */}
        <div id="main-content" tabIndex={-1} className="min-w-0 flex-1 p-3 md:p-6 w-full max-w-full focus:outline-none">
          {children}
        </div>
      </main>
    </div>
  );
}
