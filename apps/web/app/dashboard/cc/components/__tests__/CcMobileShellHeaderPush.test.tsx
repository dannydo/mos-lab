import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';
import { message as antdMessage } from 'antd';
import { CcMobileShellHeader } from '../CcMobileShellHeader';
import { apiClient } from '~/lib/api-client';

vi.mock('~/lib/api-client', () => ({
  apiClient: {
    notifications: {
      getPushConfig: vi.fn(),
      subscribePush: vi.fn(),
      unsubscribePush: vi.fn(),
      sendTestPush: vi.fn(),
    },
  },
}));

vi.mock('~/context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

function renderHeader() {
  return render(
    <CcMobileShellHeader
      viewMode="month"
      referenceDate={dayjs('2026-12-07')}
      periodLabel="Tháng 12/2026"
      includeVat={true}
      activeTab="thuong"
      tabs={[{ key: 'thuong', label: 'Daily Bonus', icon: <span>$</span> }]}
      onViewModeChange={vi.fn()}
      onNavigate={vi.fn()}
      onValueChange={vi.fn()}
      onIncludeVatChange={vi.fn()}
      onTabChange={vi.fn()}
      onOpenBonusConfig={vi.fn()}
      onOpenTeamManagement={vi.fn()}
    />
  );
}

describe('CcMobileShellHeader PWA Push Notification Button (MOS-FEAT-287)', () => {
  const originalNotification = window.Notification;
  const originalPushManager = (window as unknown as Record<string, unknown>).PushManager;
  const originalServiceWorker = window.navigator.serviceWorker;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.spyOn(antdMessage, 'success').mockImplementation((() => {}) as never);
    vi.spyOn(antdMessage, 'warning').mockImplementation((() => {}) as never);
    vi.spyOn(antdMessage, 'error').mockImplementation((() => {}) as never);
    vi.spyOn(antdMessage, 'info').mockImplementation((() => {}) as never);

    vi.mocked(apiClient.notifications.getPushConfig).mockResolvedValue({
      success: true,
      vapidPublicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8',
      subscribedCount: 0,
    });
    vi.mocked(apiClient.notifications.subscribePush).mockResolvedValue({
      success: true,
      subscribedCount: 1,
    });
    vi.mocked(apiClient.notifications.unsubscribePush).mockResolvedValue({
      success: true,
      subscribedCount: 0,
    });
    vi.mocked(apiClient.notifications.sendTestPush).mockResolvedValue({
      success: true,
      sent: 1,
      failed: 0,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: originalNotification,
    });
    Object.defineProperty(window, 'PushManager', {
      configurable: true,
      writable: true,
      value: originalPushManager,
    });
    Object.defineProperty(window.navigator, 'serviceWorker', {
      configurable: true,
      value: originalServiceWorker,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
  });

  function setupBrowserPushMock(initialPermission: NotificationPermission = 'default', existingSub: unknown = null) {
    const mockSubJson = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test-sub-1',
      expirationTime: null,
      keys: { p256dh: 'p256dh-test-key', auth: 'auth-test-key' },
    };
    const mockSub = {
      endpoint: mockSubJson.endpoint,
      options: {},
      toJSON: () => mockSubJson,
      unsubscribe: vi.fn().mockResolvedValue(true),
    };
    const subscribeSpy = vi.fn().mockResolvedValue(mockSub);
    const getSubscriptionSpy = vi.fn().mockResolvedValue(existingSub);
    const mockReg = {
      pushManager: {
        getSubscription: getSubscriptionSpy,
        subscribe: subscribeSpy,
      },
    };
    const registerSpy = vi.fn().mockResolvedValue(mockReg);

    const NotificationMock = Object.assign(vi.fn(), {
      permission: initialPermission,
      requestPermission: vi.fn().mockImplementation(async () => {
        NotificationMock.permission = 'granted';
        return 'granted';
      }),
    });

    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: NotificationMock,
    });
    Object.defineProperty(window, 'PushManager', {
      configurable: true,
      writable: true,
      value: function PushManager() {},
    });
    Object.defineProperty(window.navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: registerSpy,
        ready: Promise.resolve(mockReg),
        getRegistration: vi.fn().mockResolvedValue(mockReg),
      },
    });

    return { NotificationMock, registerSpy, subscribeSpy, getSubscriptionSpy };
  }

  it('prompts Notification.requestPermission, registers /sw.js, and calls /notifications/subscribe on tap', async () => {
    const { NotificationMock, registerSpy, subscribeSpy } = setupBrowserPushMock('default', null);

    renderHeader();

    const trigger = await waitFor(() =>
      document.querySelector('[data-ui="cc-push-notification-trigger"]') as HTMLButtonElement
    );
    expect(trigger).toBeTruthy();
    expect(trigger.getAttribute('data-push-state')).toBe('prompt');

    fireEvent.click(trigger);

    await waitFor(() => {
      expect(NotificationMock.requestPermission).toHaveBeenCalledTimes(1);
      expect(registerSpy).toHaveBeenCalledWith('/sw.js');
      expect(subscribeSpy).toHaveBeenCalledTimes(1);
      expect(apiClient.notifications.subscribePush).toHaveBeenCalledWith(
        expect.objectContaining({
          subscription: expect.objectContaining({
            endpoint: 'https://fcm.googleapis.com/fcm/send/test-sub-1',
            keys: { p256dh: 'p256dh-test-key', auth: 'auth-test-key' },
          }),
        })
      );
    });

    await waitFor(() => {
      expect(trigger.getAttribute('data-push-state')).toBe('subscribed');
    });
  });

  it('shows blocked state when Notification.permission is denied and opens recovery drawer on tap', async () => {
    setupBrowserPushMock('denied', null);

    renderHeader();

    const trigger = await waitFor(() =>
      document.querySelector('[data-ui="cc-push-notification-trigger"]') as HTMLButtonElement
    );
    expect(trigger).toBeTruthy();
    expect(trigger.getAttribute('data-push-state')).toBe('denied');

    fireEvent.click(trigger);

    await waitFor(() => {
      expect(screen.getByText('Quyền thông báo đang bị chặn')).toBeInTheDocument();
    });
  });

  it('handles ECONNABORTED timeout cleanly without leaving button disabled', async () => {
    setupBrowserPushMock('default', null);
    vi.mocked(apiClient.notifications.subscribePush).mockRejectedValueOnce({
      code: 'ECONNABORTED',
      message: 'timeout of 12000ms exceeded',
    });

    renderHeader();

    const trigger = await waitFor(() =>
      document.querySelector('[data-ui="cc-push-notification-trigger"]') as HTMLButtonElement
    );
    fireEvent.click(trigger);

    await waitFor(() => {
      expect(antdMessage.error).toHaveBeenCalledWith(
        'Kết nối đăng ký thông báo bị quá thời gian. Vui lòng thử lại.'
      );
      expect(trigger.disabled).toBe(false);
    });
  });

  it('hides the trigger when Web Push is unsupported on non-iOS browsers', async () => {
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    Object.defineProperty(window, 'PushManager', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    renderHeader();

    await waitFor(() => {
      expect(document.querySelector('[data-ui="cc-settings-trigger"]')).toBeTruthy();
    });
    expect(document.querySelector('[data-ui="cc-push-notification-trigger"]')).toBeNull();
  });
});
