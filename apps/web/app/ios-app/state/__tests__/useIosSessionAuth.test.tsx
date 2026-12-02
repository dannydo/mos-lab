import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { useIosSessionAuth } from '../useIosSessionAuth';
import { apiClient } from '../../../../lib/api-client';

vi.mock('../../../../lib/api-client', () => ({
  apiClient: {
    auth: {
      me: vi.fn(),
    },
  },
}));

function TestAuthHarness({
  setRole,
  setAuthorized,
}: {
  setRole: (role: any) => void;
  setAuthorized: (auth: boolean) => void;
}) {
  useIosSessionAuth(undefined, setRole, setAuthorized);
  return null;
}

describe('useIosSessionAuth', () => {
  const originalLocation = window.location;
  let replaceSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.localStorage.clear();
    replaceSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, pathname: '/ios-app', search: '', replace: replaceSpy },
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('revalidates stale localStorage cv_plus session against /auth/me and redirects downgraded cv staff to /dashboard/cv', async () => {
    window.localStorage.setItem('mos_token', 'stale-jwt-token');
    window.localStorage.setItem(
      'mos_user',
      JSON.stringify({ id: 37, displayName: 'Khanh Cao', role: 'cv_plus', teamCodes: ['CV'] })
    );
    vi.mocked(apiClient.auth.me).mockResolvedValue({
      id: 37,
      displayName: 'Khanh Cao',
      role: 'cv',
      teamCodes: ['CV'],
      isTrainingMentee: false,
    } as any);

    const setRole = vi.fn();
    const setAuthorized = vi.fn();
    render(<TestAuthHarness setRole={setRole} setAuthorized={setAuthorized} />);

    await waitFor(() => {
      expect(replaceSpy).toHaveBeenCalledWith('/dashboard/cv');
    });
    expect(setAuthorized).toHaveBeenLastCalledWith(false);
    expect(setAuthorized).not.toHaveBeenCalledWith(true);
    const updatedStored = JSON.parse(window.localStorage.getItem('mos_user') || '{}');
    expect(updatedStored.role).toBe('cv');
  });
});
