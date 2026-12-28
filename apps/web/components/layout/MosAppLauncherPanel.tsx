'use client';

import React, { useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ArrowLeft, ChevronRight, Loader2, LogOut, Search, Users, X } from 'lucide-react';
import type { ImpersonationTargetItem, normalizeCvFeatherRole } from '@mos-lab/shared';
import type { EcosystemDestination } from '../../config/ecosystem-nav';
import { AppIcon } from '../ui/AppIcon';
import type { SidebarEcosystemModel, SidebarNavProps } from './sidebar-nav/sidebarNavTypes';
import { MosAppGrid, type LauncherNavigate } from './MosAppGrid';
import { CvFeather1Badge, CvFeather2Badge } from '../../app/ios-app/components/ui-kit/CvFeatherLabels';
import { MosAppLauncherImpersonateView } from './MosAppLauncherImpersonateView';

const MosMenuDirectory = dynamic(() => import('./MosMenuDirectory').then((m) => m.MosMenuDirectory), {
  loading: () => (
    <p className="p-4 text-sm" role="status">
      Đang tải menu…
    </p>
  ),
});

export interface MosAppLauncherPanelProps extends Pick<SidebarNavProps, 'teamCodes' | 'userIdentity'> {
  panelId: string;
  model: SidebarEcosystemModel;
  activeKey: EcosystemDestination['key'];
  pathname: string;
  panelRef: React.RefObject<HTMLDivElement | null>;
  panelPos: React.CSSProperties;
  isDark: boolean;
  resolvedAvatar?: string;
  effectiveDisplayName: string;
  displayInitial: string;
  featherTier: ReturnType<typeof normalizeCvFeatherRole>;
  effectiveRole: string;
  isCcTeamMember: boolean;
  onClose: () => void;
  onOpenProfileClick: () => void;
  onNavigate: LauncherNavigate;
  isImpersonating?: boolean;
  originalDisplayName?: string;
  canOpenImpersonatePicker?: boolean;
  pickerMode?: boolean;
  impersonationTargets?: ImpersonationTargetItem[];
  loadingTargets?: boolean;
  targetsError?: string | null;
  switchingTargetId?: number | null;
  exitingImpersonation?: boolean;
  onOpenImpersonatePicker?: () => void;
  onCloseImpersonatePicker?: () => void;
  onRetryLoadTargets?: () => void;
  onSelectImpersonateTarget?: (target: ImpersonationTargetItem) => void;
  onExitImpersonation?: () => void;
}

export const MosAppLauncherPanel: React.FC<MosAppLauncherPanelProps> = ({
  panelRef,
  panelPos,
  isDark,
  resolvedAvatar,
  effectiveDisplayName,
  displayInitial,
  featherTier,
  effectiveRole,
  isCcTeamMember,
  panelId,
  model,
  activeKey,
  teamCodes,
  userIdentity,
  pathname,
  onClose,
  onOpenProfileClick,
  onNavigate,
  isImpersonating = false,
  originalDisplayName = 'Admin',
  canOpenImpersonatePicker = false,
  pickerMode = false,
  impersonationTargets = [],
  loadingTargets = false,
  targetsError = null,
  switchingTargetId = null,
  exitingImpersonation = false,
  onOpenImpersonatePicker,
  onCloseImpersonatePicker,
  onRetryLoadTargets,
  onSelectImpersonateTarget,
  onExitImpersonation,
}) => {
  const [query, setQuery] = useState('');
  const [allMenus, setAllMenus] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const showDirectory = allMenus || Boolean(query.trim());

  const handleKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // Keep app-specific shortcuts from firing underneath the switcher.
    event.stopPropagation();
    if (
      event.nativeEvent.isComposing ||
      !['Tab', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(event.key)
    )
      return;
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled)')
    );
    const index = focusable.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Tab') {
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        focusable.at(-1)?.focus();
      } else if (!event.shiftKey && index === focusable.length - 1) {
        event.preventDefault();
        focusable[0]?.focus();
      }
      return;
    }
    if (event.target === searchRef.current && event.key === 'Enter' && query.trim()) {
      event.preventDefault();
      contentRef.current?.querySelector<HTMLButtonElement>('[data-menu-key]')?.click();
    }
    const tile = focusable[index];
    if (tile?.matches('[data-launcher-app], [data-launcher-suite]:not([data-launcher-footer])')) {
      const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
      const step = steps[event.key];
      if (!step) return;
      event.preventDefault();
      const tiles = Array.from(tile.parentElement!.children) as HTMLElement[];
      const next = tiles[tiles.indexOf(tile) + step];
      if (next) next.focus();
      else if (step === -3) searchRef.current?.focus();
      else if (step === 3) focusable[focusable.indexOf(tiles[tiles.length - 1]) + 1]?.focus();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    focusable[index + step]?.focus();
  };
  return (
    <>
      {/* Above the floating dialer (10040), below workflow dialogs (10050). */}
      <div className="fixed inset-0 z-[10041] bg-black/30 md:hidden" onClick={onClose} aria-hidden="true" />

      <div
        ref={panelRef}
        id={panelId}
        tabIndex={-1}
        onKeyDown={handleKeys}
        role="dialog"
        aria-label="Hệ sinh thái mOS"
        data-testid="mos-app-launcher-panel"
        style={panelPos}
        className="z-[10042] flex flex-col rounded-3xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface-raised)] text-[var(--mos-text)] shadow-2xl px-3 py-2 outline-none overflow-y-auto overscroll-contain"
      >
        {pickerMode ? (
          <MosAppLauncherImpersonateView
            isDark={isDark}
            targets={impersonationTargets}
            loading={loadingTargets}
            error={targetsError}
            switchingTargetId={switchingTargetId}
            onBack={() => onCloseImpersonatePicker?.()}
            onClose={onClose}
            onRetry={() => onRetryLoadTargets?.()}
            onSelectTarget={(target) => onSelectImpersonateTarget?.(target)}
          />
        ) : (
          <>
            {isImpersonating && (
              <div
                data-testid="mos-launcher-impersonating-banner"
                className={`mb-2.5 px-2.5 py-2 rounded-xl border flex flex-col gap-1.5 ${
                  isDark ? 'bg-red-500/12 border-red-500/40 text-red-100' : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" aria-hidden="true" />
                    <span className="text-[11px] font-bold truncate">
                      Đang xem: <span className="font-extrabold">{effectiveDisplayName}</span>
                    </span>
                  </div>
                  {canOpenImpersonatePicker && onOpenImpersonatePicker && (
                    <button
                      type="button"
                      data-testid="mos-launcher-switch-impersonate-btn"
                      onClick={onOpenImpersonatePicker}
                      disabled={exitingImpersonation}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10.5px] font-bold shrink-0 cursor-pointer transition-colors ${
                        isDark
                          ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                          : 'bg-white border-red-200 text-slate-700 hover:bg-red-100/60'
                      }`}
                    >
                      <Users className="w-3 h-3" />
                      <span>Đổi người</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="mos-launcher-exit-impersonation-btn"
                  disabled={exitingImpersonation}
                  onClick={() => onExitImpersonation?.()}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11.5px] font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {exitingImpersonation ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span className="truncate">Quay về {originalDisplayName}</span>
                </button>
              </div>
            )}

            {/* Header identity + role/team badge (clickable to open Unified Profile Sheet) */}
            <div className="flex shrink-0 items-center justify-between gap-1 mb-2">
              <button
                type="button"
                data-testid="mos-launcher-profile-btn"
                onClick={onOpenProfileClick}
                title="Mở Hồ sơ & Giao diện cá nhân"
                className={`flex items-center gap-2 min-h-11 min-w-0 flex-1 rounded-xl p-1 text-left transition-colors cursor-pointer ${
                  isDark ? 'hover:bg-white/5' : 'hover:bg-slate-100'
                }`}
              >
                <div className="w-8 h-8 rounded-full overflow-hidden border border-amber-400/70 bg-amber-400 text-black font-black text-xs flex items-center justify-center shrink-0">
                  {resolvedAvatar ? (
                    <img src={resolvedAvatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span>{displayInitial}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-extrabold truncate flex items-center gap-1">
                    <span className="truncate">{effectiveDisplayName}</span>
                    <ChevronRight className="w-3 h-3 opacity-50 shrink-0" />
                  </div>
                  <div className="text-[10.5px] opacity-65 truncate">Hồ sơ và cài đặt</div>
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <span
                  className={`inline-flex max-[380px]:hidden! items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border leading-none ${
                    isDark
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {featherTier === 'CVLL' ? (
                    <CvFeather2Badge />
                  ) : featherTier === 'CVL' ? (
                    <CvFeather1Badge />
                  ) : isCcTeamMember && String(effectiveRole || '').toLowerCase() !== 'cc' ? (
                    `${String(effectiveRole || '').toUpperCase()} · Nhóm CC`
                  ) : (
                    String(effectiveRole || 'STAFF').toUpperCase()
                  )}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng bộ chuyển phân hệ"
                  title="Đóng bộ chuyển phân hệ"
                  className={`size-11 md:size-9 rounded-full flex items-center justify-center cursor-pointer ${
                    isDark ? 'bg-white/10 text-slate-300' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <AppIcon icon={X} size="sm" />
                </button>
              </div>
            </div>

            <div className="flex shrink-0 items-center min-h-11 gap-1 rounded-full bg-[var(--mos-surface-muted)] ring-inset focus-within:ring-2 focus-within:ring-[var(--mos-accent)]">
              {showDirectory ? (
                <button
                  type="button"
                  aria-label="Quay lại ứng dụng"
                  title="Quay lại ứng dụng"
                  className="inline-flex size-11 items-center justify-center rounded-full cursor-pointer"
                  onClick={() => {
                    setQuery('');
                    setAllMenus(false);
                    searchRef.current?.focus({ preventScroll: true });
                  }}
                >
                  <AppIcon icon={ArrowLeft} size="md" />
                </button>
              ) : (
                <span className="inline-flex size-11 items-center justify-center text-[var(--mos-text-muted)]">
                  <AppIcon icon={Search} size="md" />
                </span>
              )}
              <input
                ref={searchRef}
                type="search"
                aria-label="Tìm ứng dụng và menu"
                placeholder="Tìm ứng dụng và menu"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  if (contentRef.current) contentRef.current.scrollTop = 0;
                }}
                className="min-w-0 flex-1 bg-transparent pr-4 text-base md:text-sm focus-visible:outline-none! placeholder:text-[var(--mos-text-muted)]"
              />
            </div>
            <div ref={contentRef} className="min-h-0 overflow-y-auto overscroll-contain px-1">
              {showDirectory ? (
                <MosMenuDirectory
                  pathname={pathname}
                  userRole={effectiveRole}
                  userIdentity={userIdentity}
                  teamCodes={teamCodes}
                  model={model}
                  query={query}
                  onNavigate={onNavigate}
                />
              ) : (
                <MosAppGrid
                  model={model}
                  activeKey={activeKey}
                  onNavigate={onNavigate}
                  onClose={onClose}
                  onShowDirectory={() => {
                    setAllMenus(true);
                    if (contentRef.current) contentRef.current.scrollTop = 0;
                    searchRef.current?.focus({ preventScroll: true });
                  }}
                  onImpersonate={!isImpersonating && canOpenImpersonatePicker ? onOpenImpersonatePicker : undefined}
                />
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
};
