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

      if (canAccessIosConsultationApp(userRole, teamCodes, isTrainingMentee)) {
        applyAuthorizedUser(parsed);
        return;
      }

      void Promise.resolve(apiClient.auth.me())
        .then((freshUser) => {
          if (cancelled) return;
          const freshRole = String(freshUser?.role || userRole).trim();
          const freshTeamCodes = Array.isArray(freshUser?.teamCodes) ? freshUser.teamCodes : undefined;
          const freshIsTrainingMentee = Boolean(freshUser?.isTrainingMentee);
          if (freshUser?.id && canAccessIosConsultationApp(freshRole, freshTeamCodes, freshIsTrainingMentee)) {
            try {
              window.localStorage.setItem('mos_user', JSON.stringify({ ...parsed, ...freshUser }));
            } catch {}
            applyAuthorizedUser(freshUser);
            return;
          }
          if (getImpersonationStateSnapshot().isImpersonating) {
            setImpersonationRedirectNotice(
              `${freshUser?.displayName || parsed?.displayName || 'Nhân viên'} không có quyền truy cập trang này — đã chuyển về trang mặc định`
            );
          }
          window.location.replace(isCvRole(freshRole) ? '/dashboard/cv' : '/dashboard');
        })
        .catch(() => {
          if (!cancelled) {
            if (getImpersonationStateSnapshot().isImpersonating) {
              setImpersonationRedirectNotice(
                `${parsed?.displayName || 'Nhân viên'} không có quyền truy cập trang này — đã chuyển về trang mặc định`
              );
            }
            window.location.replace(isCvRole(userRole) ? '/dashboard/cv' : '/dashboard');
          }
        });
    } catch {
      window.location.replace('/login');
    }

    return () => {
      cancelled = true;
    };
  }, [roleParam, setRole, setAuthorized]);
}
