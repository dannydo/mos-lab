import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MosAppLauncher from '../MosAppLauncher';
import ImpersonationViewportFrame from '../ImpersonationViewportFrame';
import { clearImpersonationStorage, setImpersonationRedirectNotice } from '../../../lib/impersonation';

const mockPush = vi.fn();
const mockGetTargets = vi.fn();
const mockStartOrSwitch = vi.fn();
const mockExit = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/ios-app',
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-client')>();
  return {
    ...actual,
    apiClient: {
      ...actual.apiClient,
      auth: {
        ...actual.apiClient?.auth,
        getImpersonationTargets: (...args: unknown[]) => mockGetTargets(...args),
      },
    },
  };
});

vi.mock('../../../lib/impersonation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/impersonation')>();
  return {
    ...actual,
    startOrSwitchImpersonation: (...args: unknown[]) => mockStartOrSwitch(...args),
    exitImpersonation: (...args: unknown[]) => mockExit(...args),
  };
});

describe('MosAppLauncher quick impersonation & 1px red viewport frame', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearImpersonationStorage();
    mockPush.mockReset();
    mockGetTargets.mockReset();
    mockStartOrSwitch.mockReset();
    mockExit.mockReset();
  });

  it('shows "Đăng nhập với tư cách..." for Super Admin, loads targets, filters Vietnamese tone-insensitively, and starts impersonation', async () => {
    mockGetTargets.mockResolvedValue({
      targets: [
        {
          id: 4,
          username: 'ngoc.anh',
          displayName: 'Ngọc Anh',
          role: 'cv_plus',
          storeCode: 'DT',
          storeName: 'Đề Thám',
        },
        {
          id: 5,
          username: 'linh.sales',
          displayName: 'Linh Telesales',
          role: 'telesales',
          storeCode: 'PXL',
          storeName: 'Phan Xích Long',
        },
      ],
    });
    mockStartOrSwitch.mockResolvedValue(undefined);

    render(<MosAppLauncher currentApp="ios" userRole="super_admin" displayName="Danny Do" />);

    expect(screen.queryByTestId('impersonation-viewport-frame')).toBeNull();

    fireEvent.click(screen.getByTestId('mos-app-launcher-btn'));
    const entryBtn = screen.getByTestId('mos-launcher-impersonate-btn');
    expect(entryBtn).toBeDefined();

    fireEvent.click(entryBtn);

    await waitFor(() => {
      expect(screen.getByTestId('impersonate-target-4')).toBeDefined();
      expect(screen.getByTestId('impersonate-target-5')).toBeDefined();
    });

    const searchInput = screen.getByTestId('mos-launcher-impersonate-search');
    fireEvent.change(searchInput, { target: { value: 'ngoc anh' } });

    expect(screen.getByTestId('impersonate-target-4')).toBeDefined();
    expect(screen.queryByTestId('impersonate-target-5')).toBeNull();

    fireEvent.click(screen.getByTestId('impersonate-target-4'));
    await waitFor(() => {
      expect(mockStartOrSwitch).toHaveBeenCalledWith(4, { stayAtCurrentUrl: true });
    });
  });

  it('hides "Đăng nhập với tư cách..." for non-admin staff when not impersonating', () => {
    render(<MosAppLauncher currentApp="ios" userRole="cv_plus" displayName="Ngọc Anh" />);

    fireEvent.click(screen.getByTestId('mos-app-launcher-btn'));
    expect(screen.queryByTestId('mos-launcher-impersonate-btn')).toBeNull();
  });

  it('renders 1px red viewport border, redirect notice, and impersonating banner with 1-tap exit and direct switch', async () => {
    window.localStorage.setItem('mos_original_token', 'orig-admin-jwt');
    window.localStorage.setItem(
      'mos_original_user',
      JSON.stringify({ id: 1, displayName: 'Danny Do', role: 'super_admin' })
    );
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 4, displayName: 'Ngọc Anh', role: 'cv_plus' }));
    setImpersonationRedirectNotice('Linh không có quyền truy cập trang này — đã chuyển về trang mặc định');

    mockExit.mockResolvedValue(true);
    mockGetTargets.mockResolvedValue({
      targets: [{ id: 5, username: 'linh.sales', displayName: 'Linh Telesales', role: 'telesales', storeCode: 'PXL' }],
    });

    render(
      <>
        <ImpersonationViewportFrame />
        <MosAppLauncher currentApp="ios" userRole="cv_plus" displayName="Ngọc Anh" />
      </>
    );

    const frame = screen.getByTestId('impersonation-viewport-frame');
    expect(frame.className).toContain('border-red-500');
    expect(screen.getByTestId('impersonation-redirect-notice').textContent).toContain('Linh không có quyền');

    expect(screen.getByTestId('mos-launcher-impersonating-dot')).toBeDefined();
    fireEvent.click(screen.getByTestId('mos-app-launcher-btn'));

    expect(screen.getByTestId('mos-launcher-impersonating-banner').textContent).toContain('Ngọc Anh');
    const exitBtn = screen.getByTestId('mos-launcher-exit-impersonation-btn');
    expect(exitBtn.textContent).toContain('Quay về Danny Do');

    // Direct switch opens picker using preserved originalToken
    fireEvent.click(screen.getByTestId('mos-launcher-switch-impersonate-btn'));
    await waitFor(() => {
      expect(mockGetTargets).toHaveBeenCalledWith('orig-admin-jwt');
      expect(screen.getByTestId('impersonate-target-5')).toBeDefined();
    });

    fireEvent.click(screen.getByTestId('mos-launcher-impersonate-back-btn'));
    fireEvent.click(screen.getByTestId('mos-launcher-exit-impersonation-btn'));
    await waitFor(() => {
      expect(mockExit).toHaveBeenCalledWith({ stayAtCurrentUrl: true });
    });
  });
});
