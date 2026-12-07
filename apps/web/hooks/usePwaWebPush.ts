'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { message as antdMessage } from 'antd';
import type { SafeAny } from '@mos-lab/shared';
import { apiClient } from '../lib/api-client';

const PWA_PUSH_SYNC_EVENT = 'mos-pwa-push:changed';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isAbortOrTimeoutError(err: SafeAny): boolean {
  return (
    err?.code === 'ECONNABORTED' ||
    err?.name === 'AbortError' ||
    err?.name === 'CanceledError' ||
    String(err?.message || '')
      .toLowerCase()
      .includes('timeout')
  );
}

function formatPushRequestError(err: SafeAny, fallback: string): string {
  if (err?.code === 'ECONNABORTED' || String(err?.message || '').toLowerCase().includes('timeout')) {
    return 'Kết nối đăng ký thông báo bị quá thời gian. Vui lòng thử lại.';
  }
  return err?.response?.data?.message || err?.message || fallback;
}

function isWebPushSupportedInWindow(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as Record<string, unknown>;
  return Boolean(
    window.navigator &&
      'serviceWorker' in window.navigator &&
      window.navigator.serviceWorker &&
      win.PushManager &&
      window.Notification &&
      typeof window.Notification.requestPermission === 'function'
  );
}

export interface UsePwaWebPushOptions {
  enabled?: boolean;
}

export function usePwaWebPush({ enabled = true }: UsePwaWebPushOptions = {}) {
  const [isMounted, setIsMounted] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isStandalonePwa, setIsStandalonePwa] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [subscribedCount, setSubscribedCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  const vapidPublicKeyRef = useRef<string>('');

  const syncSubscriptionState = useCallback(async (signal?: AbortSignal) => {
    if (typeof window === 'undefined') return;
    const notificationsApi = apiClient?.notifications;
    if (!notificationsApi?.getPushConfig) return;

    const pushSupported = isWebPushSupportedInWindow();
    if (window.Notification?.permission) {
      setPermission(window.Notification.permission);
    }

    try {
      const cfg = await notificationsApi.getPushConfig({ signal });
      if (signal?.aborted) return;
      if (cfg?.vapidPublicKey) {
        vapidPublicKeyRef.current = cfg.vapidPublicKey;
      }
      if (typeof cfg?.subscribedCount === 'number') {
        setSubscribedCount(cfg.subscribedCount);
      }

      if (!pushSupported) return;

      const reg = await window.navigator.serviceWorker.register('/sw.js');
      if (signal?.aborted) return;

      let existingSub = await reg.pushManager.getSubscription();
      if (signal?.aborted) return;

      if (existingSub && cfg?.vapidPublicKey && existingSub.options?.applicationServerKey) {
        try {
          const currentKeyBytes = new Uint8Array(existingSub.options.applicationServerKey);
          const expectedKeyBytes = urlBase64ToUint8Array(cfg.vapidPublicKey);
          const keysMatch =
            currentKeyBytes.length === expectedKeyBytes.length &&
            currentKeyBytes.every((byte, index) => byte === expectedKeyBytes[index]);
          if (!keysMatch) {
            await existingSub.unsubscribe().catch(() => {});
            existingSub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: expectedKeyBytes,
            });
          }
        } catch {
          // ignore key renewal errors during background sync
        }
      }

      if (!existingSub && window.Notification?.permission === 'granted' && cfg?.vapidPublicKey) {
        try {
          existingSub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(cfg.vapidPublicKey),
          });
        } catch {
          // ignore background auto-subscribe errors
        }
      }

      if (existingSub) {
        setIsSubscribed(true);
        const subJson = existingSub.toJSON();
        if (subJson.endpoint && subJson.keys?.p256dh && subJson.keys?.auth && notificationsApi.subscribePush) {
          const syncRes = await notificationsApi
            .subscribePush(
              {
                subscription: {
                  endpoint: subJson.endpoint,
                  expirationTime: subJson.expirationTime ?? null,
                  keys: {
                    p256dh: subJson.keys.p256dh,
                    auth: subJson.keys.auth,
                  },
                  userAgent: (window.navigator.userAgent || '').slice(0, 180),
                },
              },
              { signal }
            )
            .catch(() => null);
          if (!signal?.aborted && syncRes && typeof syncRes.subscribedCount === 'number') {
            setSubscribedCount(syncRes.subscribedCount);
          }
        }
      } else {
        setIsSubscribed(false);
      }
    } catch (err) {
      if (!isAbortOrTimeoutError(err)) {
        // Silent fallback in background init so KPI pages remain unaffected
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled) return;

    setIsMounted(true);
    const ua = window.navigator.userAgent || '';
    const iosDetected =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    const standaloneDetected =
      Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches) ||
      Boolean((window.navigator as SafeAny).standalone);

    setIsIos(iosDetected);
    setIsStandalonePwa(standaloneDetected);

    const pushSupported = isWebPushSupportedInWindow();
    setIsSupported(pushSupported);

    if (window.Notification?.permission) {
      setPermission(window.Notification.permission);
    }

    const controller = new AbortController();
    void syncSubscriptionState(controller.signal);

    let permStatus: PermissionStatus | null = null;
    const handlePermissionChange = () => {
      if (window.Notification?.permission) {
        setPermission(window.Notification.permission);
      }
    };
    if (window.navigator.permissions?.query) {
      window.navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          if (controller.signal.aborted) return;
          permStatus = status;
          status.addEventListener('change', handlePermissionChange);
        })
        .catch(() => {});
    }

    const handleExternalSync = (event: Event) => {
      const detail = (event as CustomEvent<{ isSubscribed?: boolean; permission?: NotificationPermission; subscribedCount?: number }>)
        .detail;
      if (detail) {
        if (typeof detail.isSubscribed === 'boolean') setIsSubscribed(detail.isSubscribed);
        if (detail.permission) setPermission(detail.permission);
        if (typeof detail.subscribedCount === 'number') setSubscribedCount(detail.subscribedCount);
      }
    };
    window.addEventListener(PWA_PUSH_SYNC_EVENT, handleExternalSync);

    return () => {
      controller.abort();
      permStatus?.removeEventListener('change', handlePermissionChange);
      window.removeEventListener(PWA_PUSH_SYNC_EVENT, handleExternalSync);
    };
  }, [enabled, syncSubscriptionState]);

  const requestNotificationPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false;
    if (!isWebPushSupportedInWindow()) {
      antdMessage.warning(
        'Trên iPhone, hãy bấm "Chia sẻ → Thêm vào MH chính" rồi mở app mOS để bật thông báo.'
      );
      return false;
    }

    setIsLoading(true);
    try {
      const perm = await window.Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        antdMessage.warning('Bạn cần cho phép quyền Thông báo để nhận cảnh báo khi dùng PWA.');
        window.dispatchEvent(new CustomEvent(PWA_PUSH_SYNC_EVENT, { detail: { permission: perm, isSubscribed: false } }));
        return false;
      }

      if (!vapidPublicKeyRef.current) {
        const cfg = await apiClient.notifications.getPushConfig();
        vapidPublicKeyRef.current = cfg.vapidPublicKey;
      }

      const reg = await window.navigator.serviceWorker.register('/sw.js');
      await window.navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        if (!vapidPublicKeyRef.current) {
          throw new Error('Không lấy được khóa VAPID từ máy chủ.');
        }
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKeyRef.current),
        });
      }

      const subJson = sub.toJSON();
      if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
        throw new Error('Không lấy được khóa mã hóa Push Subscription từ trình duyệt.');
      }

      const res = await apiClient.notifications.subscribePush({
        subscription: {
          endpoint: subJson.endpoint,
          expirationTime: subJson.expirationTime ?? null,
          keys: {
            p256dh: subJson.keys.p256dh,
            auth: subJson.keys.auth,
          },
          userAgent: (window.navigator.userAgent || '').slice(0, 180),
        },
      });

      setIsSubscribed(true);
      setSubscribedCount(res.subscribedCount);
      window.dispatchEvent(
        new CustomEvent(PWA_PUSH_SYNC_EVENT, {
          detail: {
            permission: perm,
            isSubscribed: true,
            subscribedCount: res.subscribedCount,
          },
        })
      );
      antdMessage.success('Đã bật thông báo PWA thành công!');
      return true;
    } catch (err: SafeAny) {
      antdMessage.error(formatPushRequestError(err, 'Không thể đăng ký thông báo đẩy PWA.'));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const disablePushNotifications = useCallback(async (): Promise<void> => {
    if (typeof window === 'undefined' || !('serviceWorker' in window.navigator)) return;
    setIsLoading(true);
    try {
      const reg = await window.navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => {});
        const res = await apiClient.notifications.unsubscribePush({ endpoint }).catch(() => null);
        if (res && typeof res.subscribedCount === 'number') {
          setSubscribedCount(res.subscribedCount);
        }
      }
      setIsSubscribed(false);
      window.dispatchEvent(new CustomEvent(PWA_PUSH_SYNC_EVENT, { detail: { isSubscribed: false } }));
      antdMessage.info('Đã tắt thông báo PWA trên thiết bị này.');
    } catch (err: SafeAny) {
      antdMessage.error(formatPushRequestError(err, 'Không thể tắt thông báo trên thiết bị này.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const sendTestNotification = useCallback(async (url = '/dashboard/cc'): Promise<boolean> => {
    setIsTesting(true);
    try {
      const res = await apiClient.notifications.sendTestPush({ url });
      if (res.sent > 0) {
        antdMessage.success('Đã gửi thông báo thử nghiệm tới thiết bị của bạn!');
        return true;
      }
      antdMessage.warning('Chưa có thiết bị nào được đăng ký. Hãy bật thông báo trước.');
      return false;
    } catch (err: SafeAny) {
      antdMessage.error(formatPushRequestError(err, 'Không thể gửi thông báo thử nghiệm.'));
      return false;
    } finally {
      setIsTesting(false);
    }
  }, []);

  const needsIosHomeScreen = isIos && !isStandalonePwa && !isSupported;
  const shouldShowTrigger = isMounted && (isSupported || needsIosHomeScreen);

  return {
    isMounted,
    isSupported,
    isIos,
    isStandalonePwa,
    needsIosHomeScreen,
    shouldShowTrigger,
    permission,
    isSubscribed,
    subscribedCount,
    isLoading,
    isTesting,
    requestNotificationPermission,
    disablePushNotifications,
    sendTestNotification,
  };
}
