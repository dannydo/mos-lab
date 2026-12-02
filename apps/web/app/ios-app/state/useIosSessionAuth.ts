'use client';

import { useEffect } from 'react';
import {
  canAccessIosConsultationApp,
  isAdminOrSuperAdminRole,
  isCvRole,
  resolveLockedIosRoleForUser,
} from '@mos-lab/shared';
import { apiClient } from '../../../lib/api-client';
import { getImpersonationStateSnapshot, setImpersonationRedirectNotice } from '../../../lib/impersonation';
import { readPersistedAdminIosRole } from './iosRolePersistence';
import type { IosUserRole } from './useIosAppState';

/**
 * Authorizes `/ios-app` access using both primary role and active CRM team membership (`CC`),
 * refreshing `/auth/me` once when a cached session predates `teamCodes`.
 */
export function useIosSessionAuth(
  roleParam: IosUserRole | undefined,
  setRole: (role: IosUserRole) => void,
  setAuthorized: (authorized: boolean) => void
) {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    const applyAuthorizedUser = (userObj: any) => {
      const userRole = String(userObj?.role || '').trim();
      const teamCodes = Array.isArray(userObj?.teamCodes) ? userObj.teamCodes : undefined;
      const isTrainingMentee = Boolean(userObj?.isTrainingMentee);
      const userIsAdmin = isAdminOrSuperAdminRole(userRole);
      const effectiveRoleParam = roleParam || (userIsAdmin ? readPersistedAdminIosRole() : null) || undefined;
      const lockedRole = resolveLockedIosRoleForUser(userRole, effectiveRoleParam, teamCodes, isTrainingMentee);
      setRole(lockedRole);
      setAuthorized(true);
    };

    try {
      const token = window.localStorage.getItem('mos_token');
      const rawUser = window.localStorage.getItem('mos_user');
      if (!token || !rawUser) {
        const nextPath = `${window.location.pathname}${window.location.search}`;
        window.location.replace(`/login?next=${encodeURIComponent(nextPath)}`);
        return;
      }
      const parsed = JSON.parse(rawUser);
      const userRole = String(parsed?.role || '').trim();
      const teamCodes = Array.isArray(parsed?.teamCodes) ? parsed.teamCodes : undefined;
      const isTrainingMentee = Boolean(parsed?.isTrainingMentee);
      const wasLocallyAuthorized = canAccessIosConsultationApp(userRole, teamCodes, isTrainingMentee);

      const redirectUnauthorized = (effectiveRole: string, displayName?: string) => {
        setAuthorized(false);
        if (getImpersonationStateSnapshot().isImpersonating) {
          setImpersonationRedirectNotice(
            `${displayName || 'Nhân viên'} không có quyền truy cập trang này — đã chuyển về trang mặc định`
          );
        }
        window.location.replace(isCvRole(effectiveRole) ? '/dashboard/cv' : '/dashboard');
      };

      // Always revalidate against /auth/me so role revocations (e.g. CVL -> CV) take effect immediately
      // even when localStorage still holds an older cached profile.
      void Promise.resolve(apiClient.auth.me())
        .then((freshUser) => {
          if (cancelled) return;
          const freshRole = String(freshUser?.role || userRole).trim();
          const freshTeamCodes = Array.isArray(freshUser?.teamCodes) ? freshUser.teamCodes : undefined;
          const freshIsTrainingMentee = Boolean(freshUser?.isTrainingMentee);
          const mergedUser = freshUser?.id ? { ...parsed, ...freshUser } : parsed;
          if (freshUser?.id) {
            try {
              window.localStorage.setItem('mos_user', JSON.stringify(mergedUser));
            } catch {}
          }
          if (freshUser?.id && canAccessIosConsultationApp(freshRole, freshTeamCodes, freshIsTrainingMentee)) {
            applyAuthorizedUser(mergedUser);
            return;
          }
          redirectUnauthorized(freshRole, freshUser?.displayName || parsed?.displayName);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const status = Number(
            (err as { response?: { status?: number }; status?: number })?.response?.status ??
              (err as { status?: number })?.status ??
              0
          );
          if (status === 401) {
            window.location.replace('/login');
            return;
          }
          if (wasLocallyAuthorized && status !== 403) {
            applyAuthorizedUser(parsed);
            return;
          }
          redirectUnauthorized(userRole, parsed?.displayName);
        });
    } catch {
      window.location.replace('/login');
    }

    return () => {
      cancelled = true;
    };
  }, [roleParam, setRole, setAuthorized]);
}
