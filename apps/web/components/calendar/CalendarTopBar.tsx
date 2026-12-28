'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { toVnDateParts } from '@mos-lab/shared';
import { useTheme } from '../../context/ThemeContext';
import { HeaderIconButton } from '../ui/HeaderIconButton';
import { MosAppLauncher } from '../layout/MosAppLauncher';
import { HeaderNotificationCenter } from '../notification-center/HeaderNotificationCenter';
import { DESKTOP_VIEW_OPTIONS, type CalendarViewMode } from './calendar-types';

export interface CalendarTopBarCurrentUser {
  id?: number | string;
  role?: string | null;
  username?: string | null;
  email?: string | null;
  teamCodes?: readonly string[] | null;
  displayName?: string | null;
}

export interface CalendarTopBarProps {
  currentUser: CalendarTopBarCurrentUser | null;
  viewMode: CalendarViewMode;
  onChangeViewMode: (mode: CalendarViewMode) => void;
  headerTitle: string;
  onToday: () => void;
  onStepDate: (dir: -1 | 1) => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  loading: boolean;
  onRefresh: () => void;
  onNavigateChat?: (conversationId?: string, messageId?: string) => void;
}

const VIEW_LABELS: Record<CalendarViewMode, string> = {
  day: 'Ngày',
  three_day: '3 ngày',
  week: 'Tuần',
  month: 'Tháng',
  year: 'Năm',
  agenda: 'Lịch biểu',
};

export const CalendarTopBar: React.FC<CalendarTopBarProps> = ({
  currentUser,
  viewMode,
  onChangeViewMode,
  headerTitle,
  onToday,
  onStepDate,
  sidebarOpen,
  onToggleSidebar,
  searchQuery,
  onChangeSearchQuery,
  searchInputRef,
  loading,
  onRefresh,
  onNavigateChat,
}) => {
  const { themeMode = 'dark', toggleTheme } = useTheme();
  const isDark = themeMode === 'dark';
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const todayDayNum = toVnDateParts(new Date()).day;

  useEffect(() => {
    if (!viewMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (!viewMenuRef.current?.contains(e.target as Node)) {
        setViewMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [viewMenuOpen]);

  return (
    <header className="relative flex-wrap md:flex-nowrap md:h-14 shrink-0 px-1 sm:px-4 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0e131f] flex items-center justify-between gap-x-0 md:gap-x-2 z-30">
      {/* Left Cluster: App Launcher + Sidebar Toggle + Google Calendar Emblem + Date Nav */}
      <div className="flex items-center h-14 gap-0 sm:gap-2.5 min-w-0">
        <MosAppLauncher
          currentApp="general"
          userRole={currentUser?.role}
          teamCodes={currentUser?.teamCodes}
          displayName={currentUser?.displayName}
        />

        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Thu gọn thanh lịch bên trái' : 'Mở thanh lịch bên trái'}
          aria-expanded={sidebarOpen}
          title="Ẩn/hiện lịch nhỏ & bộ lọc"
          className="size-11 md:size-9 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
        >
          <Menu size={18} />
        </button>

        {/* Calendar Emblem */}
        <div className="hidden md:flex items-center gap-2 pr-1 select-none shrink-0">
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-black font-black text-xs flex flex-col items-center justify-center shadow-sm leading-none"
          >
            <span className="text-[8px] uppercase tracking-tighter opacity-75">LỊCH</span>
            <span className="text-[13px] font-black tabular-nums">{todayDayNum}</span>
          </div>
          <span className="hidden xl:inline text-[15px] font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100">
            mOS Calendar
          </span>
        </div>
      </div>

      {/* Today + Prev / Next + Period Heading */}
      <div className="order-last md:order-none flex items-center gap-1 min-[360px]:gap-1.5 min-[360px]:px-2 pb-1 md:p-0 min-w-0 w-full md:w-auto md:flex-1">
        <button
          type="button"
          onClick={onToday}
          title="Chuyển về hôm nay (Phím T)"
          className="h-11 md:h-8 px-2.5 sm:px-3.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-white/5 text-xs font-bold text-neutral-800 dark:text-neutral-100 hover:border-amber-500 hover:bg-amber-500/10 cursor-pointer shrink-0 transition-colors"
        >
          Hôm nay
        </button>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            aria-label="Khoảng trước"
            title="Khoảng trước (Phím K)"
            onClick={() => onStepDate(-1)}
            className="size-11 md:size-8 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer transition-colors"
          >
            <ChevronLeft size={17} />
          </button>
          <button
            type="button"
            aria-label="Khoảng sau"
            title="Khoảng sau (Phím J)"
            onClick={() => onStepDate(1)}
            className="size-11 md:size-8 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer transition-colors"
          >
            <ChevronRight size={17} />
          </button>
        </div>

        <h1 className="m-0 text-xs min-[360px]:text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100 md:truncate tabular-nums">
          {headerTitle}
        </h1>
      </div>

      {/* Right Cluster: Search + View Selector + Refresh + Theme + Chat + Notification Center */}
      <div className="flex items-center gap-0 sm:gap-2 shrink-0 max-md:[&_.mos-header-action]:size-11!">
        {/* Desktop Inline Search */}
        <div className="hidden lg:flex items-center relative w-56 xl:w-64">
          <Search size={14} className="absolute left-3 text-neutral-400 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Tìm kiếm lịch hẹn"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Tìm lịch, người, nhóm... (/)"
            className="w-full h-8 pl-8 pr-7 rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-100/80 dark:bg-white/5 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-amber-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Xóa tìm kiếm"
              onClick={() => onChangeSearchQuery('')}
              className="absolute right-2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Tablet/Mobile Search Trigger */}
        <button
          type="button"
          aria-label="Mở tìm kiếm lịch hẹn"
          onClick={() => setMobileSearchOpen((v) => !v)}
          className="lg:hidden size-11 md:size-8 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <Search size={16} />
        </button>

        {/* Desktop View Mode Dropdown (Day / Week / Month / Year / Agenda) */}
        <div ref={viewMenuRef} className="relative hidden md:block">
          <button
            type="button"
            data-testid="calendar-view-dropdown-btn"
            aria-haspopup="listbox"
            aria-expanded={viewMenuOpen}
            onClick={() => setViewMenuOpen((v) => !v)}
            className="h-8 px-3 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-white/5 text-xs font-bold text-neutral-800 dark:text-neutral-100 inline-flex items-center gap-1.5 hover:border-amber-500 cursor-pointer transition-colors"
          >
            <span>{VIEW_LABELS[viewMode]}</span>
            <ChevronDown size={14} className="opacity-70" />
          </button>

          {viewMenuOpen && (
            <div
              role="listbox"
              aria-label="Chọn chế độ xem lịch"
              className="absolute right-0 mt-1.5 w-44 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#131926] shadow-xl py-1 z-50"
            >
              {DESKTOP_VIEW_OPTIONS.map((opt) => {
                const active = viewMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    data-view-option={opt.id}
                    onClick={() => {
                      onChangeViewMode(opt.id);
                      setViewMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      active
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 font-bold'
                        : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-white/10 font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {active ? <Check size={13} className="text-amber-500" /> : <span className="w-[13px]" />}
                      <span>{opt.label}</span>
                    </span>
                    <kbd className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-neutral-100 dark:bg-white/10 text-neutral-500 dark:text-neutral-400">
                      {opt.shortcut}
                    </kbd>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label="Làm mới lịch hẹn"
          title="Làm mới dữ liệu"
          onClick={onRefresh}
          className="size-11 md:size-8 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer transition-colors"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin text-amber-500' : ''} />
        </button>

        <button
          type="button"
          aria-label={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
          title={isDark ? 'Giao diện Sáng' : 'Giao diện Tối'}
          onClick={toggleTheme}
          className="size-11 md:size-8 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer transition-colors"
        >
          {isDark ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} />}
        </button>

        <HeaderIconButton
          action="mos-chat"
          label="Mở mOS Chat"
          title="Mở mOS Chat"
          icon={MessageSquare}
          tone="accent"
          onClick={() => onNavigateChat?.()}
        />

        <HeaderNotificationCenter
          themeMode={themeMode}
          onOpenChat={(convId, msgId) => onNavigateChat?.(convId, msgId)}
        />
      </div>

      {/* Mobile Search Bar Overlay */}
      {mobileSearchOpen && (
        <div className="lg:hidden absolute left-0 right-0 top-14 px-3 py-2 bg-white dark:bg-[#0e131f] border-b border-neutral-200 dark:border-neutral-800 shadow-lg flex items-center gap-2 z-40">
          <Search size={15} className="text-neutral-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Tìm lịch hẹn, người tham dự, nhóm chat..."
            className="flex-1 h-8 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none"
          />
          <button
            type="button"
            aria-label="Đóng tìm kiếm"
            onClick={() => {
              onChangeSearchQuery('');
              setMobileSearchOpen(false);
            }}
            className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </header>
  );
};
