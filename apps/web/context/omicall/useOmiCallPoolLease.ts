import { Dispatch, MutableRefObject, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import type { OmiCallDialSource, OmiCallSipPoolAcquireResponse, OmiCallSipPoolStatusPayload } from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import type { CallState } from './types';

interface UseOmiCallPoolLeaseParams {
  isSharedPoolMode: boolean;
  token: string | null;
  isSdkReadyRef: MutableRefObject<boolean>;
  isRegisteredRef: MutableRefObject<boolean>;
  sipConfigRef: MutableRefObject<SafeAny>;
  callStateRef: MutableRefObject<CallState>;
  initOmiCallSdk: () => boolean;
  setSipConfig: Dispatch<SetStateAction<SafeAny>>;
  setIsRegistered: Dispatch<SetStateAction<boolean>>;
  setLastRegisterEvent: Dispatch<SetStateAction<SafeAny>>;
}

export type AcquireLeaseAttemptResult =
  { ok: true; lease: OmiCallSipPoolAcquireResponse } | { ok: false; reason: 'exhausted' | 'error'; message: string };

const HEARTBEAT_INTERVAL_MS = 25_000;
const WAIT_POLL_INTERVAL_MS = 3_000;
const REGISTER_TIMEOUT_MS = 15_000;

export function useOmiCallPoolLease({
  isSharedPoolMode,
  token,
  isSdkReadyRef,
  isRegisteredRef,
  sipConfigRef,
  callStateRef,
  initOmiCallSdk,
  setSipConfig,
  setIsRegistered,
  setLastRegisterEvent,
}: UseOmiCallPoolLeaseParams) {
  const leaseTokenRef = useRef<string | null>(null);
  const leasedExtensionRef = useRef<string | null>(null);
  const lastRegisteredSipUserRef = useRef<string | null>(null);
  const poolDialInFlightRef = useRef(false);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const waitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitRetryHandlerRef = useRef<(() => Promise<void>) | null>(null);

  const [activeLeaseExtension, setActiveLeaseExtension] = useState<string | null>(null);
  const [poolBusyInfo, setPoolBusyInfo] = useState<OmiCallSipPoolStatusPayload | null>(null);
  const [isWaitingForPoolSlot, setIsWaitingForPoolSlot] = useState(false);

  const clearHeartbeatTimer = useCallback(() => {
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const clearWaitTimer = useCallback(() => {
    if (waitTimerRef.current) {
      clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
    waitRetryHandlerRef.current = null;
  }, []);

  const cancelPoolWait = useCallback(() => {
    clearWaitTimer();
    setIsWaitingForPoolSlot(false);
    setPoolBusyInfo(null);
  }, [clearWaitTimer]);

  const startHeartbeat = useCallback(
    (leaseToken: string, phone?: string | null) => {
      clearHeartbeatTimer();
      heartbeatTimerRef.current = setInterval(() => {
        if (!leaseTokenRef.current || leaseTokenRef.current !== leaseToken) return;
        void apiClient.omicall
          .heartbeatPoolLease({
            leaseToken,
            customerPhone: phone || null,
          })
          .catch(() => {});
      }, HEARTBEAT_INTERVAL_MS);
    },
    [clearHeartbeatTimer]
  );

  const releaseLeaseAndUnregister = useCallback(
    async (reason = 'call_ended') => {
      clearHeartbeatTimer();
      clearWaitTimer();
      setIsWaitingForPoolSlot(false);
      setPoolBusyInfo(null);

      const activeToken = leaseTokenRef.current;
      leaseTokenRef.current = null;
      leasedExtensionRef.current = null;
      setActiveLeaseExtension(null);

      if (typeof window !== 'undefined' && window.OMICallSDK && (window as SafeAny).__omicall_initialized) {
        try {
          window.OMICallSDK.unregister?.();
        } catch (err) {
          console.warn('[OmiCallPool] Failed to unregister SDK cleanly:', err);
        }
      }
      isRegisteredRef.current = false;
      setIsRegistered(false);

      if (activeToken) {
        await apiClient.omicall
          .releasePoolLease({
            leaseToken: activeToken,
            reason,
          })
          .catch(() => {});
      }
    },
    [clearHeartbeatTimer, clearWaitTimer, isRegisteredRef, setIsRegistered]
  );

  const acquireLeaseForCall = useCallback(
    async (
      phone: string,
      onSlotAvailableRetry?: () => Promise<void>,
      meta?: { legacyUserId?: number | null; dialSource?: OmiCallDialSource }
    ): Promise<AcquireLeaseAttemptResult> => {
      try {
        const lease = await apiClient.omicall.acquirePoolLease({
          phone,
          legacyUserId: meta?.legacyUserId ?? null,
          dialSource: meta?.dialSource,
        });
        clearWaitTimer();
        setIsWaitingForPoolSlot(false);
        setPoolBusyInfo(null);

        leaseTokenRef.current = lease.leaseToken;
        leasedExtensionRef.current = lease.sipUser;
        setActiveLeaseExtension(lease.sipUser);
        sipConfigRef.current = lease;
        setSipConfig(lease);
        startHeartbeat(lease.leaseToken, phone);
        return { ok: true, lease };
      } catch (err: SafeAny) {
        const status = err?.response?.status;
        const data = err?.response?.data;
        if (status === 409 && data?.code === 'POOL_EXHAUSTED') {
          const busyStatus = (data.status || null) as OmiCallSipPoolStatusPayload | null;
          setPoolBusyInfo(busyStatus);
          setIsWaitingForPoolSlot(true);

          if (onSlotAvailableRetry) {
            clearWaitTimer();
            waitRetryHandlerRef.current = onSlotAvailableRetry;
            waitTimerRef.current = setTimeout(() => {
              if (callStateRef.current !== 'confirming') return;
              const retryFn = waitRetryHandlerRef.current;
              if (retryFn) void retryFn();
            }, WAIT_POLL_INTERVAL_MS);
          }

          return {
            ok: false,
            reason: 'exhausted',
            message: data.message || 'Tất cả đường dây OmiCall đang bận. Đang tự động chờ đường dây trống...',
          };
        }

        const msg = data?.message || err?.message || 'Không thể mượn máy lẻ SIP từ Pool OmiCall.';
        return { ok: false, reason: 'error', message: msg };
      }
    },
    [callStateRef, clearWaitTimer, setSipConfig, sipConfigRef, startHeartbeat]
  );

  const bindCallUuidToLease = useCallback(async (callUuid: string, phone?: string | null) => {
    const activeToken = leaseTokenRef.current;
    if (!activeToken || !callUuid) return;
    await apiClient.omicall
      .heartbeatPoolLease({
        leaseToken: activeToken,
        callUuid,
        customerPhone: phone || null,
      })
      .catch(() => {});
  }, []);

  const registerLeasedSip = useCallback(
    async (lease: OmiCallSipPoolAcquireResponse): Promise<boolean> => {
      if (typeof window === 'undefined' || !window.OMICallSDK) return false;
      if (!isSdkReadyRef.current || !(window as SafeAny).__omicall_initialized) {
        initOmiCallSdk();
      }

      const sdk = window.OMICallSDK;
      const sbState = sdk.getSbState?.();
      if (sbState === 'online' && lastRegisteredSipUserRef.current === lease.sipUser && isRegisteredRef.current) {
        return true;
      }

      if (sbState === 'online' || sbState === 'connecting' || lastRegisteredSipUserRef.current !== lease.sipUser) {
        try {
          sdk.unregister?.();
        } catch (err) {
          console.warn('[OmiCallPool] Pre-register unregister warning:', err);
        }
        isRegisteredRef.current = false;
        setIsRegistered(false);
        await new Promise((resolve) => setTimeout(resolve, 800));
      }

      return await new Promise<boolean>((resolve) => {
        let settled = false;
        let timeoutId: ReturnType<typeof setTimeout> | null = null;

        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          if (timeoutId) clearTimeout(timeoutId);
          try {
            sdk.off?.('register', onRegisterEvent);
          } catch {}
          resolve(ok);
        };

        const onRegisterEvent = (data: SafeAny) => {
          setLastRegisterEvent(data);
          if (data?.status === 'connected') {
            lastRegisteredSipUserRef.current = lease.sipUser;
            isRegisteredRef.current = true;
            setIsRegistered(true);
            finish(true);
          } else if (data?.status === 'failed') {
            isRegisteredRef.current = false;
            setIsRegistered(false);
            finish(false);
          }
        };

        timeoutId = setTimeout(() => {
          setLastRegisterEvent({
            status: 'timeout',
            message: 'Hết thời gian kết nối máy lẻ SIP (15s)',
          });
          finish(false);
        }, REGISTER_TIMEOUT_MS);

        try {
          sdk.on?.('register', onRegisterEvent);
          void Promise.resolve(
            sdk.register({
              sipRealm: lease.sipRealm,
              sipUser: lease.sipUser,
              sipPassword: lease.sipPassword,
              wssUri: 'wss://sig.omicrm.com',
            })
          ).catch((err) => {
            console.warn('[OmiCallPool] sdk.register rejected:', err);
            finish(false);
          });
        } catch (err) {
          console.warn('[OmiCallPool] sdk.register threw:', err);
          finish(false);
        }
      });
    },
    [initOmiCallSdk, isRegisteredRef, isSdkReadyRef, setIsRegistered, setLastRegisterEvent]
  );

  // Release any active pool lease cleanly when the browser tab closes or refreshes
  useEffect(() => {
    if (typeof window === 'undefined' || !isSharedPoolMode) return;

    const releaseOnUnload = () => {
      const activeToken = leaseTokenRef.current;
      if (window.OMICallSDK && (window as SafeAny).__omicall_initialized) {
        try {
          window.OMICallSDK.unregister?.();
        } catch {}
      }
      if (!activeToken || !token) return;
      apiClient.omicall.releasePoolLeaseKeepalive({
        leaseToken: activeToken,
        reason: 'page_unload',
        token,
      });
    };

    window.addEventListener('beforeunload', releaseOnUnload);
    window.addEventListener('pagehide', releaseOnUnload);
    return () => {
      window.removeEventListener('beforeunload', releaseOnUnload);
      window.removeEventListener('pagehide', releaseOnUnload);
    };
  }, [isSharedPoolMode, token]);

  useEffect(() => {
    return () => {
      clearHeartbeatTimer();
      clearWaitTimer();
    };
  }, [clearHeartbeatTimer, clearWaitTimer]);

  return {
    leaseTokenRef,
    leasedExtensionRef,
    poolDialInFlightRef,
    activeLeaseExtension,
    poolBusyInfo,
    isWaitingForPoolSlot,
    cancelPoolWait,
    acquireLeaseForCall,
    bindCallUuidToLease,
    registerLeasedSip,
    releaseLeaseAndUnregister,
  };
}
