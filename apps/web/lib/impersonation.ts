'use client';

import type { Staff } from '@mos-lab/shared';
import { apiClient } from './api-client';
import { safeStorage } from './safe-storage';

export const IMPERSONATION_CHANGED_EVENT = 'mos-impersonation:changed';
export const RECENT_IMPERSONATED_IDS_KEY = 'mos_impersonate_recent_ids';
export const IMPERSONATION_REDIRECT_NOTICE_KEY = 'mos_impersonate_redirect_notice';

const MAX_RECENT_IMPERSONATIONS = 4;

export interface ImpersonationSnapshot {
  isImpersonating: boolean;
  originalUser: Partial<Staff> | null;
  currentUser: Partial<Staff> | null;
  originalToken: string | null;
}

const SERVER_SNAPSHOT: ImpersonationSnapshot = Object.freeze({
  isImpersonating: false,
  originalUser: null,
  currentUser: null,
  originalToken: null,
});

let cachedCacheKey: string | null = null;
let cachedSnapshot: ImpersonationSnapshot = SERVER_SNAPSHOT;

function parseStoredUser(raw: string | null): Partial<Staff> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<Staff>) : null;
  } catch {
    return null;
  }
}

function emitImpersonationChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(IMPERSONATION_CHANGED_EVENT));
}

export function getImpersonationServerSnapshot(): ImpersonationSnapshot {
  return SERVER_SNAPSHOT;
}

/**
 * Returns a referentially stable snapshot for `useSyncExternalStore`.
 * Only allocates a new object when underlying storage strings actually change.
 */
export function getImpersonationStateSnapshot(): ImpersonationSnapshot {
  if (typeof window === 'undefined') return SERVER_SNAPSHOT;

  const originalToken = safeStorage.getItem('mos_original_token');
  const rawOriginalUser = safeStorage.getItem('mos_original_user');
  const rawCurrentUser = safeStorage.getItem('mos_user');
  const cacheKey = `${originalToken || ''}\u0000${rawOriginalUser || ''}\u0000${rawCurrentUser || ''}`;

  if (cachedCacheKey === cacheKey) {
    return cachedSnapshot;
  }

  const originalUser = parseStoredUser(rawOriginalUser);
  const currentUser = parseStoredUser(rawCurrentUser);
  const isImpersonating = Boolean(originalToken && originalUser);

  cachedCacheKey = cacheKey;
  cachedSnapshot = Object.freeze({
    isImpersonating,
    originalUser,
    currentUser,
    originalToken: isImpersonating ? originalToken : null,
  });

  return cachedSnapshot;
}

export function subscribeImpersonationState(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleCustom = () => callback();
  const handleStorage = (event: StorageEvent) => {
    if (
      !event.key ||
      event.key === 'mos_original_token' ||
      event.key === 'mos_original_user' ||
      event.key === 'mos_user' ||
      event.key === 'mos_token'
    ) {
      callback();
    }
  };
  window.addEventListener(IMPERSONATION_CHANGED_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(IMPERSONATION_CHANGED_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

export function getRecentImpersonatedIds(): number[] {
  const raw = safeStorage.getItem(RECENT_IMPERSONATED_IDS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((id) => Number(id))
      .filter((id) => Number.isInteger(id) && id > 0)
      .slice(0, MAX_RECENT_IMPERSONATIONS);
  } catch {
    return [];
  }
}

export function recordRecentImpersonatedId(userId: number): number[] {
  const normalizedId = Number(userId);
  if (!Number.isInteger(normalizedId) || normalizedId <= 0) {
    return getRecentImpersonatedIds();
  }
  const next = [normalizedId, ...getRecentImpersonatedIds().filter((id) => id !== normalizedId)].slice(
    0,
    MAX_RECENT_IMPERSONATIONS
  );
  safeStorage.setItem(RECENT_IMPERSONATED_IDS_KEY, JSON.stringify(next));
  return next;
}

export function setImpersonationRedirectNotice(messageText: string): void {
  if (typeof window === 'undefined' || !messageText) return;
  try {
    window.sessionStorage.setItem(IMPERSONATION_REDIRECT_NOTICE_KEY, messageText);
  } catch {
    // Ignore restricted sessionStorage environments
  }
}

export function consumeImpersonationRedirectNotice(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.sessionStorage.getItem(IMPERSONATION_REDIRECT_NOTICE_KEY);
    if (value) {
      window.sessionStorage.removeItem(IMPERSONATION_REDIRECT_NOTICE_KEY);
    }
    return value;
  } catch {
    return null;
  }
}

export function clearImpersonationStorage(): void {
  safeStorage.removeItem('mos_original_token');
  safeStorage.removeItem('mos_original_user');
  safeStorage.removeItem('mos_original_omicall_auto_init');
  safeStorage.removeItem('mos_impersonation_audit_id');
  emitImpersonationChanged();
}

export interface ImpersonationNavigationOptions {
  stayAtCurrentUrl?: boolean;
  fallbackUrl?: string;
}

function finishImpersonationNavigation(options?: ImpersonationNavigationOptions): void {
  if (typeof window === 'undefined') return;
  if (options?.stayAtCurrentUrl !== false) {
    window.location.reload();
    return;
  }
  window.location.assign(options.fallbackUrl || '/');
}

/**
 * Starts a fresh impersonation session or directly switches from target A to target B
 * using the preserved original administrator session token.
 */
export async function startOrSwitchImpersonation(
  targetUserId: number,
  options?: ImpersonationNavigationOptions
): Promise<void> {
  const existingOrigToken = safeStorage.getItem('mos_original_token');
  const existingOrigUser = safeStorage.getItem('mos_original_user');
  const isDirectSwitch = Boolean(existingOrigToken && existingOrigUser);

  let authTokenForImpersonate: string | undefined;

  if (isDirectSwitch && existingOrigToken) {
    authTokenForImpersonate = existingOrigToken;
    const prevAuditId = Number(safeStorage.getItem('mos_impersonation_audit_id'));
    if (Number.isInteger(prevAuditId) && prevAuditId > 0) {
      await apiClient.auth.endImpersonation(prevAuditId, existingOrigToken).catch(() => {});
    }
  } else {
    const currentToken = safeStorage.getItem('mos_token');
    const currentUser = safeStorage.getItem('mos_user');
    if (!currentToken || !currentUser) {
      throw new Error('Không tìm thấy phiên quản trị hiện tại để quay lại.');
    }
    safeStorage.setItem('mos_original_token', currentToken);
    safeStorage.setItem('mos_original_user', currentUser);

    const currentOmicallAutoInit = safeStorage.getItem('mos_omicall_auto_init');
    if (currentOmicallAutoInit !== null) {
      safeStorage.setItem('mos_original_omicall_auto_init', currentOmicallAutoInit);
    } else {
      safeStorage.removeItem('mos_original_omicall_auto_init');
    }
  }

  let res;
  try {
    res = await apiClient.auth.impersonate(targetUserId, authTokenForImpersonate);
  } catch (err) {
    // Roll back stored original backup only if we wrote it for a fresh session
    if (!isDirectSwitch) {
      safeStorage.removeItem('mos_original_token');
      safeStorage.removeItem('mos_original_user');
      safeStorage.removeItem('mos_original_omicall_auto_init');
    }
    throw err;
  }

  safeStorage.setItem('mos_token', res.token);
  safeStorage.setItem('mos_user', JSON.stringify(res.user));
  // Always keep OmiCall auto-init disabled while impersonating
  safeStorage.setItem('mos_omicall_auto_init', 'false');

  if (res.impersonation?.auditId) {
    safeStorage.setItem('mos_impersonation_audit_id', String(res.impersonation.auditId));
  } else {
    safeStorage.removeItem('mos_impersonation_audit_id');
  }

  recordRecentImpersonatedId(targetUserId);
  emitImpersonationChanged();
  finishImpersonationNavigation(options);
}

/**
 * Restores the original Admin / Super Admin session without logging out.
 */
export async function exitImpersonation(options?: ImpersonationNavigationOptions): Promise<boolean> {
  const origToken = safeStorage.getItem('mos_original_token');
  const origUser = safeStorage.getItem('mos_original_user');
  if (!origToken || !origUser) {
    clearImpersonationStorage();
    return false;
  }

  const auditId = Number(safeStorage.getItem('mos_impersonation_audit_id'));
  const originalOmicallAutoInit = safeStorage.getItem('mos_original_omicall_auto_init');

  safeStorage.setItem('mos_token', origToken);
  safeStorage.setItem('mos_user', origUser);
  if (originalOmicallAutoInit !== null) {
    safeStorage.setItem('mos_omicall_auto_init', originalOmicallAutoInit);
  } else {
    safeStorage.removeItem('mos_omicall_auto_init');
  }

  safeStorage.removeItem('mos_original_token');
  safeStorage.removeItem('mos_original_user');
  safeStorage.removeItem('mos_original_omicall_auto_init');
  safeStorage.removeItem('mos_impersonation_audit_id');

  if (Number.isInteger(auditId) && auditId > 0) {
    await apiClient.auth.endImpersonation(auditId, origToken).catch((err) => {
      console.error('Failed to record impersonation exit:', err);
    });
  }

  emitImpersonationChanged();
  finishImpersonationNavigation(options);
  return true;
}
