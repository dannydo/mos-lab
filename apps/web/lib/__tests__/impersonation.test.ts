import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockImpersonate = vi.fn();
const mockEndImpersonation = vi.fn();

vi.mock('../api-client', () => ({
  apiClient: {
    auth: {
      impersonate: (...args: unknown[]) => mockImpersonate(...args),
      endImpersonation: (...args: unknown[]) => mockEndImpersonation(...args),
    },
  },
  resolveMediaUrl: (url: string) => url,
}));

import {
  clearImpersonationStorage,
  consumeImpersonationRedirectNotice,
  exitImpersonation,
  getImpersonationStateSnapshot,
  getRecentImpersonatedIds,
  recordRecentImpersonatedId,
  setImpersonationRedirectNotice,
  startOrSwitchImpersonation,
} from '../impersonation';

describe('impersonation state & lifecycle helpers', () => {
  const originalLocation = window.location;
  const mockReload = vi.fn();
  const mockAssign = vi.fn();

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearImpersonationStorage();
    mockImpersonate.mockReset();
    mockEndImpersonation.mockReset();
    mockReload.mockReset();
    mockAssign.mockReset();

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        reload: mockReload,
        assign: mockAssign,
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('returns referentially stable snapshot when underlying storage has not changed', () => {
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 1, displayName: 'Danny Do', role: 'super_admin' }));
    const snap1 = getImpersonationStateSnapshot();
    const snap2 = getImpersonationStateSnapshot();
    expect(snap1).toBe(snap2);
    expect(snap1.isImpersonating).toBe(false);

    window.localStorage.setItem('mos_original_token', 'orig-jwt');
    window.localStorage.setItem('mos_original_user', JSON.stringify({ id: 1, displayName: 'Danny Do' }));
    const snap3 = getImpersonationStateSnapshot();
    expect(snap3).not.toBe(snap2);
    expect(snap3.isImpersonating).toBe(true);
    expect(snap3.originalUser?.displayName).toBe('Danny Do');
  });

  it('starts fresh impersonation, forces OmiCall auto-init off, records recent target, and reloads current URL', async () => {
    window.localStorage.setItem('mos_token', 'admin-token');
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 1, displayName: 'Danny Do', role: 'super_admin' }));
    window.localStorage.setItem('mos_omicall_auto_init', 'true');

    mockImpersonate.mockResolvedValue({
      token: 'target-token-4',
      user: { id: 4, username: 'ngoc.anh', displayName: 'Ngọc Anh', role: 'cv_plus' },
      resolvedOmicallAutoInit: false,
      impersonation: { auditId: 501, expiresAt: '2026-11-30T04:00:00Z' },
    });

    await startOrSwitchImpersonation(4);

    expect(mockImpersonate).toHaveBeenCalledWith(4, undefined);
    expect(window.localStorage.getItem('mos_original_token')).toBe('admin-token');
    expect(window.localStorage.getItem('mos_original_omicall_auto_init')).toBe('true');
    expect(window.localStorage.getItem('mos_token')).toBe('target-token-4');
    expect(window.localStorage.getItem('mos_omicall_auto_init')).toBe('false');
    expect(window.localStorage.getItem('mos_impersonation_audit_id')).toBe('501');
    expect(getRecentImpersonatedIds()).toEqual([4]);
    expect(mockReload).toHaveBeenCalledTimes(1);
    expect(mockAssign).not.toHaveBeenCalled();
  });

  it('switches directly from target A to target B using originalToken without resetting original backup', async () => {
    window.localStorage.setItem('mos_original_token', 'admin-token');
    window.localStorage.setItem(
      'mos_original_user',
      JSON.stringify({ id: 1, displayName: 'Danny Do', role: 'super_admin' })
    );
    window.localStorage.setItem('mos_token', 'target-token-4');
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 4, displayName: 'Ngọc Anh', role: 'cv_plus' }));
    window.localStorage.setItem('mos_impersonation_audit_id', '501');

    mockEndImpersonation.mockResolvedValue({ success: true });
    mockImpersonate.mockResolvedValue({
      token: 'target-token-5',
      user: { id: 5, username: 'linh.sales', displayName: 'Linh Telesales', role: 'telesales' },
      resolvedOmicallAutoInit: false,
      impersonation: { auditId: 502, expiresAt: '2026-11-30T04:10:00Z' },
    });

    await startOrSwitchImpersonation(5);

    expect(mockEndImpersonation).toHaveBeenCalledWith(501, 'admin-token');
    expect(mockImpersonate).toHaveBeenCalledWith(5, 'admin-token');
    expect(window.localStorage.getItem('mos_original_token')).toBe('admin-token');
    expect(window.localStorage.getItem('mos_token')).toBe('target-token-5');
    expect(window.localStorage.getItem('mos_impersonation_audit_id')).toBe('502');
    expect(mockReload).toHaveBeenCalledTimes(1);
  });

  it('exits impersonation, restores original token/omicall setting, clears backup keys, and reloads in place', async () => {
    window.localStorage.setItem('mos_original_token', 'admin-token');
    window.localStorage.setItem(
      'mos_original_user',
      JSON.stringify({ id: 1, displayName: 'Danny Do', role: 'super_admin' })
    );
    window.localStorage.setItem('mos_original_omicall_auto_init', 'true');
    window.localStorage.setItem('mos_token', 'target-token-4');
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 4, displayName: 'Ngọc Anh', role: 'cv_plus' }));
    window.localStorage.setItem('mos_omicall_auto_init', 'false');
    window.localStorage.setItem('mos_impersonation_audit_id', '501');
    mockEndImpersonation.mockResolvedValue({ success: true });

    const exited = await exitImpersonation();

    expect(exited).toBe(true);
    expect(mockEndImpersonation).toHaveBeenCalledWith(501, 'admin-token');
    expect(window.localStorage.getItem('mos_token')).toBe('admin-token');
    expect(window.localStorage.getItem('mos_omicall_auto_init')).toBe('true');
    expect(window.localStorage.getItem('mos_original_token')).toBeNull();
    expect(window.localStorage.getItem('mos_original_user')).toBeNull();
    expect(window.localStorage.getItem('mos_impersonation_audit_id')).toBeNull();
    expect(mockReload).toHaveBeenCalledTimes(1);
  });

  it('tracks at most 4 recent impersonated IDs and consumes one-shot redirect notices', () => {
    recordRecentImpersonatedId(10);
    recordRecentImpersonatedId(20);
    recordRecentImpersonatedId(30);
    recordRecentImpersonatedId(40);
    recordRecentImpersonatedId(20);
    recordRecentImpersonatedId(50);
    expect(getRecentImpersonatedIds()).toEqual([50, 20, 40, 30]);

    setImpersonationRedirectNotice('Linh không có quyền truy cập trang này');
    expect(consumeImpersonationRedirectNotice()).toBe('Linh không có quyền truy cập trang này');
    expect(consumeImpersonationRedirectNotice()).toBeNull();
  });
});
