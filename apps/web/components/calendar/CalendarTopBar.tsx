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
import { MosAppLauncher } from '../layout/MosAppLauncher';
import { HeaderNotificationCenter } from '../notification-center/HeaderNotificationCenter';
import { HeaderIconButton } from '../ui/HeaderIconButton';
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
  const viewTrigger = useRef<HTMLButtonElement>(null);
  const closeViewMenu = () => {
    setViewMenuOpen(false);
    viewTrigger.current?.focus();
  };
  const todayDayNum = toVnDateParts(new Date()).day;

  useEffect(() => {
    if (!viewMenuOpen) return;
    viewMenuRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    const handleOutside = (e: MouseEvent) => {
      if (!viewMenuRef.current?.contains(e.target as Node)) {
        setViewMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeViewMenu();
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const options = Array.from(viewMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []);
      const index = options.findIndex((option) => option === document.activeElement);
      if (index < 0) return;
      e.preventDefault();
      options[(index + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length].focus();
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [viewMenuOpen]);

  return (
    <header className="h-14 shrink-0 px-2.5 sm:px-4 border-b border-[var(--mos-surface-border)] bg-[var(--mos-surface)] flex items-center justify-between gap-2 z-30">
      {/* Left Cluster: App Launcher + Sidebar Toggle + Google Calendar Emblem + Date Nav */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
        <MosAppLauncher
          currentApp="general"
          userRole={currentUser?.role}
          teamCodes={currentUser?.teamCodes}
          displayName={currentUser?.displayName}
          shape="circle"
        />

        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Thu gọn thanh lịch bên trái' : 'Mở thanh lịch bên trái'}
          aria-expanded={sidebarOpen}
          title="Ẩn/hiện lịch nhỏ & bộ lọc"
          className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--mos-text-muted)] hover:bg-mos-accent-soft cursor-pointer shrink-0 transition-colors"
        >
          <Menu size={18} />
        </button>

        {/* Calendar Emblem */}
        <div className="hidden sm:flex items-center gap-2 pr-1 select-none shrink-0">
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-black font-black text-xs flex flex-col items-center justify-center shadow-sm leading-none"
          >
            <span className="text-[8px] uppercase tracking-tighter opacity-75">LỊCH</span>
            <span className="text-[13px] font-black tabular-nums">{todayDayNum}</span>
          </div>
          <span className="hidden md:inline text-[15px] font-extrabold tracking-tight text-[var(--mos-text)]">
            mOS Calendar
          </span>
        </div>

        {/* Today + Prev / Next + Period Heading */}
        <div className="flex items-center gap-1 sm:gap-1.5 ml-0.5 sm:ml-2 min-w-0">
          <button
            type="button"
            onClick={onToday}
            title="Chuyển về hôm nay (Phím T)"
            className="h-8 px-2.5 sm:px-3.5 rounded-lg border border-[var(--mos-surface-border)] bg-[var(--mos-surface)] text-xs font-bold text-[var(--mos-text)] hover:border-mos-accent hover:bg-amber-500/10 cursor-pointer shrink-0 transition-colors"
          >
            Hôm nay
          </button>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              aria-label="Khoảng trước"
              title="Khoảng trước (Phím K)"
              onClick={() => onStepDate(-1)}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--mos-text-muted)] hover:bg-mos-accent-soft cursor-pointer transition-colors"
            >
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              aria-label="Khoảng sau"
              title="Khoảng sau (Phím J)"
              onClick={() => onStepDate(1)}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--mos-text-muted)] hover:bg-mos-accent-soft cursor-pointer transition-colors"
            >
              <ChevronRight size={17} />
            </button>
          </div>

          <h1 className="m-0 text-sm sm:text-base font-extrabold text-[var(--mos-text)] truncate tabular-nums">
            {headerTitle}
          </h1>
        </div>
      </div>

      {/* Right Cluster: Search + View Selector + Refresh + Theme + Notification Center */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Desktop Inline Search */}
        <div className="hidden lg:flex items-center relative w-56 xl:w-64">
          <Search size={14} className="absolute left-3 text-[var(--mos-text-muted)] pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Tìm kiếm lịch hẹn"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Tìm lịch, người, nhóm... (/)"
            className="w-full h-8 pl-8 pr-7 rounded-full border border-[var(--mos-surface-border)] bg-[var(--mos-surface-muted)] text-xs text-[var(--mos-text)] placeholder:text-[var(--mos-text-muted)] focus:outline-none focus:border-amber-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Xóa tìm kiếm"
              onClick={() => onChangeSearchQuery('')}
              className="absolute right-2 text-[var(--mos-text-muted)] hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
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
          className="lg:hidden w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--mos-text-muted)] hover:bg-mos-accent-soft cursor-pointer"
        >
          <Search size={16} />
        </button>

        {/* Desktop View Mode Dropdown (Day / Week / Month / Year / Agenda) */}
        <div
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setViewMenuOpen(false);
          }}
          ref={viewMenuRef}
          className="relative hidden md:block"
        >
          <button
            type="button"
            ref={viewTrigger}
            data-testid="calendar-view-dropdown-btn"
            aria-haspopup="listbox"
            aria-expanded={viewMenuOpen}
            onClick={() => setViewMenuOpen((v) => !v)}
            className="h-8 px-3 rounded-lg border border-[var(--mos-surface-border)] bg-[var(--mos-surface)] text-xs font-bold text-[var(--mos-text)] inline-flex items-center gap-1.5 hover:border-mos-accent cursor-pointer transition-colors"
          >
            <span>{VIEW_LABELS[viewMode]}</span>
            <ChevronDown size={14} className="opacity-70" />
          </button>

          {viewMenuOpen && (
            <div
              role="listbox"
              aria-label="Chọn chế độ xem lịch"
              className="absolute right-0 mt-1.5 w-44 rounded-xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface)] shadow-xl py-1 z-50"
            >
              {DESKTOP_VIEW_OPTIONS.map((opt) => {
                const active = viewMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={active}
                    data-view-option={opt.id}
                    onClick={() => {
                      onChangeViewMode(opt.id);
                      closeViewMenu();
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      active
                        ? 'bg-mos-accent-soft text-mos-accent-text font-bold'
                        : 'text-[var(--mos-text)] hover:bg-mos-accent-soft font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {active ? <Check size={13} className="text-mos-accent-text" /> : <span className="w-[13px]" />}
                      <span>{opt.label}</span>
                    </span>
                    <kbd className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--mos-surface-muted)] text-[var(--mos-text-muted)]">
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
          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--mos-text-muted)] hover:bg-mos-accent-soft cursor-pointer transition-colors"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin text-mos-accent-text' : ''} />
        </button>

        <button
          type="button"
          aria-label={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
          title={isDark ? 'Giao diện Sáng' : 'Giao diện Tối'}
          onClick={toggleTheme}
          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--mos-text-muted)] hover:bg-mos-accent-soft cursor-pointer transition-colors"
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
        <div className="lg:hidden absolute left-0 right-0 top-14 px-3 py-2 bg-[var(--mos-surface)] border-b border-[var(--mos-surface-border)] shadow-lg flex items-center gap-2 z-40">
          <Search size={15} className="text-[var(--mos-text-muted)] shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Tìm lịch hẹn, người tham dự, nhóm chat..."
            className="flex-1 h-8 bg-transparent text-xs text-[var(--mos-text)] focus:outline-none"
          />
          <button
            type="button"
            aria-label="Đóng tìm kiếm"
            onClick={() => {
              onChangeSearchQuery('');
              setMobileSearchOpen(false);
            }}
            className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-mos-accent-soft cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </header>
  );
};
