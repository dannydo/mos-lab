'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { Grip } from 'lucide-react';
import { AppIcon } from '../ui/AppIcon';
import type { LauncherNavigate } from './MosAppGrid';
import {
  isAdminOrSuperAdminRole,
  isCvRole,
  normalizeCvFeatherRole,
  type ImpersonationTargetItem,
} from '@mos-lab/shared';
import { apiClient, resolveMediaUrl } from '../../lib/api-client';
import {
  exitImpersonation,
  getImpersonationServerSnapshot,
  getImpersonationStateSnapshot,
  startOrSwitchImpersonation,
  subscribeImpersonationState,
} from '../../lib/impersonation';
import {
  getBugReportBadgeServerSnapshot,
  getBugReportBadgeSummary,
  openBugReport,
  subscribeBugReportBadgeSummary,
} from '../../lib/bug-diagnostics';
import { openMosBible } from '../../lib/mos-bible-launcher';
import { safeStorage } from '../../lib/safe-storage';
import { useTheme } from '../../context/ThemeContext';
import { buildEcosystemNavModel, type EcosystemAppKey, resolveActiveService } from '../../config/ecosystem-nav';
import { MosAppLauncherPanel } from './MosAppLauncherPanel';

const UnifiedProfileSheet = dynamic(() => import('../profile/UnifiedProfileSheet'), { ssr: false });

export interface MosAppLauncherProps {
  currentApp: EcosystemAppKey;
  userRole?: string | null;
  teamCodes?: readonly string[] | null;
  isTrainingMentee?: boolean;
  displayName?: string | null;
  unreadChatCount?: number;
  missionBadgeCount?: number;
  menuVisibility?: Record<string, boolean> | null;
  onOpenChat?: () => void;
  onAfterNavigate?: () => void;
  onOpenProfile?: () => void;
  /** Compact circular style for mobile and compact headers. */
  shape?: 'circle' | 'rounded';
  className?: string;
}

function readStoredUserSnapshot(): {
  role?: string;
  email?: string;
  username?: string;
  teamCodes?: string[];
  isTrainingMentee?: boolean;
  displayName?: string;
  avatarUrl?: string | null;
  avatar?: string | null;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = safeStorage.getItem('mos_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export const MosAppLauncher: React.FC<MosAppLauncherProps> = ({
  currentApp,
  userRole,
  teamCodes,
  isTrainingMentee: isTrainingMenteeProp,
  displayName,
  unreadChatCount = 0,
  missionBadgeCount,
  menuVisibility: menuVisibilityProp,
  onOpenChat,
  onAfterNavigate,
  onOpenProfile,
  shape = 'rounded',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [internalProfileOpen, setInternalProfileOpen] = useState(false);
  const [fetchedVisibility, setFetchedVisibility] = useState<Record<string, boolean> | null>(null);
  const [panelPos, setPanelPos] = useState<React.CSSProperties>({});
  const [pickerMode, setPickerMode] = useState(false);
  const [impersonationTargets, setImpersonationTargets] = useState<ImpersonationTargetItem[] | null>(null);
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [switchingTargetId, setSwitchingTargetId] = useState<number | null>(null);
  const [exitingImpersonation, setExitingImpersonation] = useState(false);
  const panelId = React.useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { themeMode = 'dark' } = useTheme();
  const isDark = themeMode === 'dark';
  const impersonation = React.useSyncExternalStore(
    subscribeImpersonationState,
    getImpersonationStateSnapshot,
    getImpersonationServerSnapshot
  );

  let pathname = '';
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    pathname = usePathname() || '';
  } catch {
    pathname = typeof window !== 'undefined' ? window.location.pathname : '';
  }

  let router: ReturnType<typeof useRouter> | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    router = useRouter();
  } catch {
    router = null;
  }

  const currentSearch = typeof window !== 'undefined' ? window.location.search : '';
  const stored = useMemo(() => readStoredUserSnapshot(), [userRole, teamCodes, isTrainingMenteeProp]);
  const effectiveRole = userRole ?? stored?.role ?? '';
  const effectiveTeamCodes = teamCodes ?? stored?.teamCodes ?? undefined;
  const effectiveIsTrainingMentee = isTrainingMenteeProp ?? Boolean(stored?.isTrainingMentee);
  const effectiveDisplayName = displayName ?? stored?.displayName ?? 'Nhân sự Wings';
  const rawAvatar = stored?.avatarUrl || stored?.avatar;
  const resolvedAvatar = rawAvatar
    ? typeof resolveMediaUrl === 'function'
      ? resolveMediaUrl(
          String(rawAvatar).replace(/^https?:\/\/(s|api|www)?\.?wingslashes\.com/, 'https://cdn.wingslashes.com')
        )
      : String(rawAvatar)
    : undefined;
  const displayInitial = (effectiveDisplayName || 'W').trim().charAt(0).toUpperCase();

  const bugBadge = React.useSyncExternalStore(
    subscribeBugReportBadgeSummary,
    getBugReportBadgeSummary,
    getBugReportBadgeServerSnapshot
  );
  const isCv = isCvRole(effectiveRole);
  const actionRequiredCount = Math.max(0, Number(bugBadge.actionRequiredCount) || 0);
  const unreadBugCount = Math.max(0, Number(bugBadge.unreadCount) || 0);
  const bugAttentionCount = !isCv ? (actionRequiredCount > 0 ? actionRequiredCount : unreadBugCount) : 0;
  // Deduplicate with footer feedback action: when missionBadgeCount is omitted, mOS Mission carries the single badge.
  const effectiveMissionBadge =
    missionBadgeCount !== undefined ? Math.max(0, Number(missionBadgeCount) || 0) : bugAttentionCount;
  const relevantChatCount = currentApp !== 'chat' ? Math.max(0, Number(unreadChatCount) || 0) : 0;
  const totalOutsideBadgeCount = relevantChatCount + bugAttentionCount;

  useEffect(() => {
    if (menuVisibilityProp || isAdminOrSuperAdminRole(effectiveRole) || typeof window === 'undefined') return;
    if (!safeStorage.getItem('mos_token')) return;
    if (typeof apiClient?.menuAccess?.getSidebarVisibility !== 'function') return;
    let version = 0;
    const sync = (force = false) => {
      const request = ++version;
      void Promise.resolve(apiClient.menuAccess.getSidebarVisibility(force ? { force: true } : undefined))
        .then((res) => {
          if (request === version) setFetchedVisibility(res?.data?.visibility ?? null);
        })
        .catch(() => {
          if (request === version) setFetchedVisibility(null);
        });
    };
    const refresh = () => sync(true);
    sync();
    window.addEventListener('menu-access-updated', refresh);
    return () => {
      version++;
      window.removeEventListener('menu-access-updated', refresh);
    };
  }, [menuVisibilityProp, effectiveRole, open]);

  const effectiveMenuVisibility = menuVisibilityProp ?? fetchedVisibility;
  const savedAdminRole = typeof window !== 'undefined' ? safeStorage.getItem('mos_ios_selected_role') : null;

  const navModel = useMemo(
    () =>
      buildEcosystemNavModel({
        userRole: effectiveRole,
        teamCodes: effectiveTeamCodes,
        isTrainingMentee: effectiveIsTrainingMentee,
        unreadChatCount,
        missionBadgeCount: effectiveMissionBadge,
        bugAttentionCount,
        savedAdminRole,
        menuVisibility: effectiveMenuVisibility,
      }),
    [
      effectiveRole,
      effectiveTeamCodes,
      effectiveIsTrainingMentee,
      unreadChatCount,
      effectiveMissionBadge,
      bugAttentionCount,
      savedAdminRole,
      effectiveMenuVisibility,
    ]
  );

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      const viewport = window.visualViewport;
      const width = Math.min(380, window.innerWidth - 24);
      const left = Math.max(12, Math.min(Math.round(rect?.left ?? 12), window.innerWidth - width - 12));
      const height = viewport?.height ?? window.innerHeight;
      const offset = viewport?.offsetTop ?? 0;
      const top = Math.max(offset + 8, Math.min(Math.round((rect?.bottom || 48) + 6), offset + height - 240));
      setPanelPos({ position: 'fixed', top, left, width, maxHeight: offset + height - top - 12 });
    };
    updatePosition();
    panelRef.current?.focus({ preventScroll: true });
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus({ preventScroll: true });
    };
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    window.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('scroll', updatePosition);
    window.addEventListener('keydown', handleKey, true);
    document.addEventListener('mousedown', handleOutside);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('scroll', updatePosition);
      window.removeEventListener('keydown', handleKey, true);
      document.removeEventListener('mousedown', handleOutside);
    };
  }, [open]);

  const navigateTo: LauncherNavigate = (href, key, action) => {
    setOpen(false);
    if (action === 'open-bible') {
      openMosBible();
      return;
    }
    if (action === 'open-feedback') {
      openBugReport(undefined, { preferHistoryIfPending: true });
      return;
    }
    if (key !== 'chat' && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('mos_chat_is_open_v1', 'false');
      } catch {}
      window.dispatchEvent(new CustomEvent('mos-chat:close'));
    }
    onAfterNavigate?.();
    if (key === 'chat' && onOpenChat) {
      onOpenChat();
      return;
    }
    if (router) {
      router.push(href);
    } else if (typeof window !== 'undefined') {
      window.location.assign(href);
    }
  };

  const featherTier = normalizeCvFeatherRole(String(effectiveRole || ''));
  const activeKey = resolveActiveService(currentApp, pathname, currentSearch);
  const canOpenImpersonatePicker = isAdminOrSuperAdminRole(effectiveRole) || impersonation.isImpersonating;
  const originalDisplayName =
    impersonation.originalUser?.displayName || impersonation.originalUser?.username || 'Admin';

  useEffect(() => {
    if (!open) {
      setPickerMode(false);
    }
  }, [open]);

  const loadImpersonationTargets = useCallback(async () => {
    setLoadingTargets(true);
    setTargetsError(null);
    try {
      const tokenOverride = impersonation.isImpersonating ? (impersonation.originalToken ?? undefined) : undefined;
      const res = await apiClient.auth.getImpersonationTargets(tokenOverride);
      setImpersonationTargets(Array.isArray(res?.targets) ? res.targets : []);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        'Không thể tải danh sách nhân viên.';
      setTargetsError(msg);
    } finally {
      setLoadingTargets(false);
    }
  }, [impersonation.isImpersonating, impersonation.originalToken]);

  const handleOpenImpersonatePicker = useCallback(() => {
    setPickerMode(true);
    if (impersonationTargets === null && !loadingTargets) {
      void loadImpersonationTargets();
    }
  }, [impersonationTargets, loadingTargets, loadImpersonationTargets]);

  const handleSelectImpersonateTarget = useCallback(async (target: ImpersonationTargetItem) => {
    setSwitchingTargetId(target.id);
    setTargetsError(null);
    try {
      await startOrSwitchImpersonation(target.id, { stayAtCurrentUrl: true });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err as { message?: string })?.message ||
        'Đăng nhập giả lập thất bại.';
      setTargetsError(msg);
      setSwitchingTargetId(null);
    }
  }, []);

  const handleExitImpersonation = useCallback(async () => {
    setExitingImpersonation(true);
    try {
      await exitImpersonation({ stayAtCurrentUrl: true });
    } finally {
      setExitingImpersonation(false);
    }
  }, []);

  const overlayNode = open ? (
    <MosAppLauncherPanel
      panelRef={panelRef}
      panelPos={panelPos}
      isDark={isDark}
      resolvedAvatar={resolvedAvatar}
      effectiveDisplayName={effectiveDisplayName}
      displayInitial={displayInitial}
      featherTier={featherTier}
      effectiveRole={effectiveRole}
      isCcTeamMember={navModel.isCcTeamMember}
      panelId={panelId}
      model={navModel}
      activeKey={activeKey}
      pathname={pathname}
      teamCodes={effectiveTeamCodes}
      userIdentity={stored ?? undefined}
      onClose={() => {
        setOpen(false);
        buttonRef.current?.focus({ preventScroll: true });
      }}
      onOpenProfileClick={() => {
        setOpen(false);
        if (onOpenProfile) {
          onOpenProfile();
        } else {
          setInternalProfileOpen(true);
        }
      }}
      onNavigate={navigateTo}
      isImpersonating={impersonation.isImpersonating}
      originalDisplayName={originalDisplayName}
      canOpenImpersonatePicker={canOpenImpersonatePicker}
      pickerMode={pickerMode}
      impersonationTargets={impersonationTargets ?? []}
      loadingTargets={loadingTargets}
      targetsError={targetsError}
      switchingTargetId={switchingTargetId}
      exitingImpersonation={exitingImpersonation}
      onOpenImpersonatePicker={handleOpenImpersonatePicker}
      onCloseImpersonatePicker={() => setPickerMode(false)}
      onRetryLoadTargets={() => void loadImpersonationTargets()}
      onSelectImpersonateTarget={(target) => void handleSelectImpersonateTarget(target)}
      onExitImpersonation={() => void handleExitImpersonation()}
    />
  ) : null;

  return (
    <div ref={rootRef} className={`relative inline-flex items-center shrink-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        data-testid="mos-app-launcher-btn"
        aria-label="Mở bộ chuyển nhanh Hệ sinh thái mOS"
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        aria-expanded={open}
        title={
          impersonation.isImpersonating
            ? `Đang xem dưới quyền ${effectiveDisplayName} — Bấm để quay về ${originalDisplayName}`
            : totalOutsideBadgeCount > 0
              ? `Chuyển nhanh Hệ sinh thái mOS (${totalOutsideBadgeCount} thông báo mới)`
              : 'Chuyển nhanh Hệ sinh thái mOS'
        }
        onClick={() => setOpen((prev) => !prev)}
        className={`${shape === 'circle' ? 'size-8 rounded-full' : 'size-11 md:size-9 rounded-full'} relative inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--mos-accent)] ${
          open
            ? 'bg-[var(--mos-accent-soft)] text-[var(--mos-accent)]'
            : 'bg-[var(--mos-surface-muted)] text-[var(--mos-text)] hover:bg-[var(--mos-accent-soft)]'
        } ${impersonation.isImpersonating ? 'ring-1 ring-red-500/50' : ''}`}
      >
        <AppIcon icon={Grip} size="lg" strokeWidth={2.6} />
        {impersonation.isImpersonating && !open && totalOutsideBadgeCount === 0 && (
          <span
            data-testid="mos-launcher-impersonating-dot"
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-500 border border-[var(--mos-surface,#0e131f)]"
            aria-hidden="true"
          />
        )}
        {totalOutsideBadgeCount > 0 && !open && (
          <span
            className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-extrabold leading-none flex items-center justify-center border border-[var(--mos-surface,#0e131f)] tabular-nums"
            aria-hidden="true"
          >
            {totalOutsideBadgeCount > 99 ? '99+' : totalOutsideBadgeCount}
          </span>
        )}
      </button>

      {overlayNode && typeof document !== 'undefined' && document.body
        ? createPortal(overlayNode, document.body)
        : overlayNode}

      {!onOpenProfile && internalProfileOpen && (
        <UnifiedProfileSheet
          open={internalProfileOpen}
          onClose={() => setInternalProfileOpen(false)}
          appContext={currentApp}
        />
      )}
    </div>
  );
};

export default MosAppLauncher;
