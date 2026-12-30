'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  getDefaultRouteForRole,
  isAdminOrSuperAdminRole,
  isCvAllowedPath,
  isCvRole,
  isNonAdminAllowedDashboardPath,
  MENU_ACCESS_DEFINITIONS,
  type SafeAny,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import {
  clearImpersonationStorage,
  exitImpersonation,
  getImpersonationStateSnapshot,
  setImpersonationRedirectNotice,
} from '../../lib/impersonation';

function clearDashboardSessionStorage() {
  localStorage.removeItem('mos_token');
  localStorage.removeItem('mos_user');
  localStorage.removeItem('mos_omicall_auto_init');
  clearImpersonationStorage();
}

function notifyImpersonationRedirect(displayName?: string) {
  if (getImpersonationStateSnapshot().isImpersonating) {
    setImpersonationRedirectNotice(
      `${displayName || 'Nhân viên'} không có quyền truy cập trang này — đã chuyển về trang mặc định`
    );
  }
}

export function useDashboardAuthAndGuard(pathname: string) {
  const router = useRouter();
  const [user, setUser] = useState<SafeAny>(null);
  const [loading, setLoading] = useState(true);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [routeVisibility, setRouteVisibility] = useState<Record<string, boolean>>({});
  const syncedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const tokenStr = localStorage.getItem('mos_token');
    const storedUser = localStorage.getItem('mos_user');
    const originalToken = localStorage.getItem('mos_original_token');
    const originalUser = localStorage.getItem('mos_original_user');
    const hasOriginal = Boolean(originalToken && originalUser);

    if (!hasOriginal) {
      clearImpersonationStorage();
    }

    if (!tokenStr || !storedUser) {
      if (process.env.NODE_ENV !== 'production') {
        apiClient.auth
          .google({ isMock: true, email: 'danny.do@wingslashes.com', name: 'Danny Do' })
          .then((data: SafeAny) => {
            const { token, user: freshUser, resolvedOmicallAutoInit } = data;
            localStorage.setItem('mos_token', token);
            localStorage.setItem('mos_user', JSON.stringify(freshUser));
            localStorage.setItem('mos_omicall_auto_init', String(!!resolvedOmicallAutoInit));
            setUser(freshUser);
            setLoading(false);
          })
          .catch(() => {
            if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
              window.location.href = '/login';
            }
          });
        return;
      }

      clearDashboardSessionStorage();
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
      return;
    }

    try {
      const parsed = JSON.parse(storedUser);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid user payload in storage');
      }
      setUser(parsed);
      setIsImpersonating(hasOriginal);
      setLoading(false);

      if (
        isCvRole(parsed.role) &&
        !isCvAllowedPath(pathname, undefined, parsed.role, parsed.teamCodes, Boolean(parsed.isTrainingMentee))
      ) {
        if (pathname !== '/dashboard/cv') {
          notifyImpersonationRedirect(parsed.displayName);
          router.replace('/dashboard/cv');
        }
        return;
      }

      if (syncedTokenRef.current !== tokenStr) {
        syncedTokenRef.current = tokenStr;
        apiClient.auth
          .me()
          .then((freshUser: SafeAny) => {
            if (freshUser?.id) {
              localStorage.setItem('mos_user', JSON.stringify(freshUser));
              setUser(freshUser);
            }
          })
          .catch((err) => {
            if (syncedTokenRef.current === tokenStr) {
              syncedTokenRef.current = null;
            }
            console.error('Failed to sync profile in background:', err);
          });
      }
    } catch (err) {
      console.error('Failed to parse stored user JSON:', err);
      clearDashboardSessionStorage();
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
    }
  }, [pathname, router]);

  useEffect(() => {
    if (!user?.id || isAdminOrSuperAdminRole(user.role)) return;
    const syncVisibility = (force = false) => {
      apiClient.menuAccess
        .getSidebarVisibility(force ? { force: true } : undefined)
        .then((res) => {
          setRouteVisibility(res?.data?.visibility || {});
        })
        .catch(() => {});
    };
    const handleMenuAccessUpdated = () => syncVisibility(true);
    syncVisibility(false);
    window.addEventListener('menu-access-updated', handleMenuAccessUpdated);
    return () => window.removeEventListener('menu-access-updated', handleMenuAccessUpdated);
  }, [user?.id, user?.role]);

  // Zero-Trust Admin-Only Default Route Guard (Layer 2)
  useEffect(() => {
    if (!user) return;
    if (
      !isAdminOrSuperAdminRole(user.role) &&
      (pathname.startsWith('/dashboard/pnl-simulator') || pathname.startsWith('/dashboard/cskh-report'))
    ) {
      const target = getDefaultRouteForRole(user.role);
      if (target && target !== pathname) {
        notifyImpersonationRedirect(user.displayName);
        router.replace(target);
      }
      return;
    }
    if (
      isCvRole(user.role) &&
      !isCvAllowedPath(pathname, routeVisibility, user.role, user.teamCodes, Boolean(user.isTrainingMentee))
    ) {
      if (pathname !== '/dashboard/cv') {
        notifyImpersonationRedirect(user.displayName);
        router.replace('/dashboard/cv');
      }
      return;
    }
    if (
      !isAdminOrSuperAdminRole(user.role) &&
      Object.keys(routeVisibility).length > 0 &&
      !isNonAdminAllowedDashboardPath(
        pathname,
        routeVisibility,
        user.role,
        user.teamCodes,
        Boolean(user.isTrainingMentee),
        { username: user.username, email: user.email }
      )
    ) {
      const firstAllowedPath =
        MENU_ACCESS_DEFINITIONS.find(
          (def) => routeVisibility[def.key] === true && def.path.startsWith('/')
        )?.path.split('?')[0] || getDefaultRouteForRole(user.role);
      if (firstAllowedPath && firstAllowedPath !== pathname) {
        notifyImpersonationRedirect(user.displayName);
        router.replace(firstAllowedPath);
      }
    }
  }, [user, pathname, routeVisibility, router]);

  const handleAvatarUpdated = useCallback((newAvatarUrl: string) => {
    setUser((prev: SafeAny) => (prev ? { ...prev, avatarUrl: newAvatarUrl, avatar: newAvatarUrl } : prev));
  }, []);

  const handleLogout = useCallback(() => {
    clearDashboardSessionStorage();
    setUser(null);
    setIsImpersonating(false);
    window.location.replace('/login');
  }, []);

  const handleExitImpersonation = useCallback(async () => {
    await exitImpersonation({ stayAtCurrentUrl: true });
  }, []);

  const hasAuthenticatedUser = !loading && Boolean(user?.id);
  const isCvAccount = isCvRole(user?.role);

  return {
    user,
    loading,
    isImpersonating,
    routeVisibility,
    hasAuthenticatedUser,
    isCvAccount,
    handleAvatarUpdated,
    handleLogout,
    handleExitImpersonation,
  };
}
