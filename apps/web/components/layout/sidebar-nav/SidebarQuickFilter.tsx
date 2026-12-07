'use client';

import React, { useEffect, useRef } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { AppIcon } from '../../ui/AppIcon';
import type { SearchableSidebarEntry } from './sidebarSearchUtils';

interface SidebarQuickFilterProps {
  query: string;
  onQueryChange: (value: string) => void;
  results: SearchableSidebarEntry[];
  activeIndex: number;
  onActiveIndexChange: (idx: number) => void;
  onSelectEntry: (entry: SearchableSidebarEntry) => void;
  themeMode: string;
  collapsed: boolean;
  isMosChatOpen?: boolean;
  focusRequestTick?: number;
  onRequestExpandSidebar?: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tagName = target.tagName.toUpperCase();
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT';
}

function hasBlockingOverlayOpen(): boolean {
  if (typeof document === 'undefined') return false;
  const openModal = document.querySelector('.ant-modal-wrap:not([style*="display: none"])');
  const openDrawer = document.querySelector('.ant-drawer-open');
  return Boolean(openModal || openDrawer);
}

export const SidebarQuickFilter: React.FC<SidebarQuickFilterProps> = ({
  query,
  onQueryChange,
  results,
  activeIndex,
  onActiveIndexChange,
  onSelectEntry,
  themeMode,
  collapsed,
  isMosChatOpen = false,
  focusRequestTick = 0,
  onRequestExpandSidebar,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingFocusRef = useRef(false);
  const isDark = themeMode === 'dark';

  useEffect(() => {
    if (!collapsed && pendingFocusRef.current) {
      pendingFocusRef.current = false;
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [collapsed]);

  useEffect(() => {
    if (focusRequestTick > 0) {
      if (collapsed) {
        pendingFocusRef.current = true;
        onRequestExpandSidebar?.();
      } else {
        window.requestAnimationFrame(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        });
      }
    }
  }, [focusRequestTick, collapsed, onRequestExpandSidebar]);

  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (isMosChatOpen || hasBlockingOverlayOpen()) return;
      const isCmdK =
        (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k';
      const isSlash =
        event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !isEditableElement(event.target);

      if (!isCmdK && !isSlash) return;
      if (isCmdK && isEditableElement(event.target) && event.target !== inputRef.current) return;

      event.preventDefault();
      if (collapsed) {
        pendingFocusRef.current = true;
        onRequestExpandSidebar?.();
      } else {
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [collapsed, isMosChatOpen, onRequestExpandSidebar]);

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (query) {
        onQueryChange('');
        onActiveIndexChange(0);
      } else {
        inputRef.current?.blur();
      }
      return;
    }

    if (results.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      onActiveIndexChange((activeIndex + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      onActiveIndexChange((activeIndex - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = results[activeIndex] || results[0];
      if (target) {
        onSelectEntry(target);
      }
    }
  };

  return (
    <div
      className={`sticky top-0 z-10 px-2.5 pt-2.5 pb-2 border-b ${
        isDark ? 'border-white/[0.08] bg-[#0b0f19]/95' : 'border-slate-900/[0.08] bg-white/95'
      } backdrop-blur-sm`}
      data-testid="sidebar-quick-filter"
    >
      <div
        className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg border transition-colors ${
          isDark
            ? 'bg-white/[0.04] border-white/[0.09] focus-within:border-[var(--mos-accent,#d4a84b)] focus-within:bg-white/[0.07]'
            : 'bg-slate-100/80 border-slate-200/90 focus-within:border-[var(--mos-accent,#855b0e)] focus-within:bg-white'
        }`}
      >
        <AppIcon icon={Search} size={14} className={isDark ? 'text-white/45 shrink-0' : 'text-slate-400 shrink-0'} />
        <input
          ref={inputRef}
          type="text"
          role="searchbox"
          aria-label="Tìm nhanh menu"
          placeholder="Tìm nhanh menu..."
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            onActiveIndexChange(0);
          }}
          onKeyDown={handleInputKeyDown}
          className={`w-full min-w-0 bg-transparent border-0 outline-none text-xs font-medium ${
            isDark ? 'text-slate-100 placeholder:text-white/40' : 'text-slate-900 placeholder:text-slate-400'
          }`}
        />
        {query ? (
          <button
            type="button"
            aria-label="Xóa từ khóa tìm kiếm"
            onClick={() => {
              onQueryChange('');
              onActiveIndexChange(0);
              inputRef.current?.focus();
            }}
            className={`inline-flex items-center justify-center w-4 h-4 rounded-full cursor-pointer shrink-0 ${
              isDark
                ? 'text-white/55 hover:text-white hover:bg-white/10'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200'
            }`}
          >
            <AppIcon icon={X} size={11} />
          </button>
        ) : (
          <kbd
            className={`hidden sm:inline-flex items-center justify-center px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none shrink-0 border ${
              isDark ? 'bg-white/[0.05] border-white/10 text-white/45' : 'bg-white border-slate-200 text-slate-400'
            }`}
          >
            ⌘K
          </kbd>
        )}
      </div>
    </div>
  );
};

interface SidebarQuickFilterResultsProps {
  query: string;
  results: SearchableSidebarEntry[];
  activeIndex: number;
  onActiveIndexChange: (idx: number) => void;
  onSelectEntry: (entry: SearchableSidebarEntry) => void;
  themeMode: string;
}

export const SidebarQuickFilterResults: React.FC<SidebarQuickFilterResultsProps> = ({
  query,
  results,
  activeIndex,
  onActiveIndexChange,
  onSelectEntry,
  themeMode,
}) => {
  const isDark = themeMode === 'dark';

  if (results.length === 0) {
    return (
      <div className="px-3 py-8 text-center" data-testid="sidebar-quick-filter-empty">
        <div className={`text-xs font-medium ${isDark ? 'text-white/55' : 'text-slate-500'}`}>
          Không tìm thấy mục nào khớp &ldquo;{query.trim()}&rdquo;
        </div>
        <div className={`text-[11px] mt-1 ${isDark ? 'text-white/35' : 'text-slate-400'}`}>
          Thử gõ không dấu, ví dụ: &ldquo;thu hoc phi&rdquo;, &ldquo;lo ca&rdquo;, &ldquo;bao cao cc&rdquo;
        </div>
      </div>
    );
  }

  return (
    <div
      role="listbox"
      aria-label="Kết quả tìm kiếm menu"
      className="px-2 py-2 flex flex-col gap-1"
      data-testid="sidebar-quick-filter-results"
    >
      <div
        className={`px-2 pb-1 text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-white/40' : 'text-slate-400'}`}
      >
        {results.length} kết quả khớp
      </div>
      {results.map((entry, idx) => {
        const isHighlighted = idx === activeIndex;
        const hasBadge = (entry.badgeCount ?? 0) > 0;
        return (
          <button
            key={entry.key}
            type="button"
            role="option"
            aria-selected={isHighlighted}
            onMouseEnter={() => onActiveIndexChange(idx)}
            onClick={() => onSelectEntry(entry)}
            className={`w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
              isHighlighted
                ? isDark
                  ? 'bg-[var(--mos-accent-soft,rgba(212,168,75,0.16))] text-[var(--mos-accent,#e6c77a)]'
                  : 'bg-[var(--mos-accent-soft,rgba(212,168,75,0.12))] text-[var(--mos-accent,#855b0e)]'
                : isDark
                  ? 'text-slate-200 hover:bg-white/[0.04]'
                  : 'text-slate-800 hover:bg-slate-100'
            }`}
          >
            <span className="shrink-0 flex items-center justify-center opacity-85">{entry.icon}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-xs font-semibold truncate">{entry.label}</span>
              {entry.breadcrumb ? (
                <span className={`block text-[10px] truncate ${isDark ? 'text-white/45' : 'text-slate-500'}`}>
                  {entry.breadcrumb}
                </span>
              ) : null}
            </span>
            {hasBadge ? (
              <span className="inline-flex items-center justify-center leading-none px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold tabular-nums shrink-0">
                {entry.badgeCount}
              </span>
            ) : isHighlighted ? (
              <AppIcon icon={CornerDownLeft} size={12} className="opacity-60 shrink-0" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
};
