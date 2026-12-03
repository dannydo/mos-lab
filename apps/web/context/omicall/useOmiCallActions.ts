import { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  validateVietnamDialpadPhone,
  type OmiCallDialSource,
  type OmiCallOutboundHotlineMode,
  type OmiCallSipPoolAcquireResponse,
} from '@mos-lab/shared';
import { message, notification } from 'antd';
import { apiClient } from '../../lib/api-client';
import { cleanupOmiCallMediaBridge } from './mediaBridge';
import { normalizeVietnamPhone, type OmiCallErrorInfo } from './omicallRoutingUtils';
import { CallState, CurrentCall, type MakeCallOptions } from './types';
import { playRingback, stopRingback, stopRingtone } from './useAudioManager';
import {
  prepareOmiCallAudioResources,
  resolveExplicitHotline,
  type PreparedOmiCallAudio,
} from './useOmiCallCallHelpers';
import type { AcquireLeaseAttemptResult } from './useOmiCallPoolLease';
import {
  clearIncomingNotification,
  ensureOmiCallSwitchboardOnline,
  getOmiCallSdkUid,
  recordOmiCallAudioDiagnostics,
  reinforceOmiCallMicrophoneSender,
  scheduleOmiCallMediaBridgeSync,
} from './useSipConnection';

interface UseOmiCallActionsParams {
  canAccessOmiCall: boolean;
  isSimulationOnly: boolean;
  isSharedPoolMode?: boolean;
  isAdmin: boolean;
  adminOmiCallEnabled: boolean;
  setAdminOmiCallEnabled: (enabled: boolean) => void;
  isTabMuted: boolean;
  isSimulated: boolean;
  isRegistered: boolean;
  isRegisteredRef: MutableRefObject<boolean>;
  sipConfig: SafeAny;
  sipConfigRef: MutableRefObject<SafeAny>;
  selectedHotlineRef?: MutableRefObject<string>;
  outboundHotlineModeRef?: MutableRefObject<OmiCallOutboundHotlineMode>;
  lastRotatedHotlineRef?: MutableRefObject<string | null>;
  currentCall: CurrentCall | null;
  isHeld: boolean;
  isSdkReadyRef: MutableRefObject<boolean>;
  pendingOutboundCallRef: MutableRefObject<(() => Promise<void>) | null>;
  simulatedTimerRef: MutableRefObject<SafeAny>;
  currentCallRef: MutableRefObject<CurrentCall | null>;
  initOmiCallSdk: () => boolean;
  refreshAudioDevices: () => Promise<void>;
  acquireLeaseForCall?: (
    phone: string,
    onSlotAvailableRetry?: () => Promise<void>,
    meta?: { legacyUserId?: number | null; dialSource?: OmiCallDialSource }
  ) => Promise<AcquireLeaseAttemptResult>;
  registerLeasedSip?: (lease: OmiCallSipPoolAcquireResponse) => Promise<boolean>;
  bindCallUuidToLease?: (callUuid: string, phone?: string | null) => Promise<void>;
  releaseLeaseAndUnregister?: (reason?: string) => Promise<void>;
  cancelPoolWait?: () => void;
  poolDialInFlightRef?: MutableRefObject<boolean>;
  setIsConnectingPool?: Dispatch<SetStateAction<boolean>>;
  setOmicallReadyState: Dispatch<SetStateAction<boolean>>;
  setShouldInit: Dispatch<SetStateAction<boolean>>;
  setCallState: Dispatch<SetStateAction<CallState>>;
  setCurrentCall: Dispatch<SetStateAction<CurrentCall | null>>;
  setIsSimulated: Dispatch<SetStateAction<boolean>>;
  setLastCallError?: Dispatch<SetStateAction<OmiCallErrorInfo | null>>;
  setIsMuted: Dispatch<SetStateAction<boolean>>;
  setIsHeld: Dispatch<SetStateAction<boolean>>;
  setCallLogCustomerInfo: Dispatch<
    SetStateAction<{ legacyUserId: number; customerName: string; planId?: number | null } | null>
  >;
  setIsCallLogModalOpen: Dispatch<SetStateAction<boolean>>;
}

export function useOmiCallActions({
  canAccessOmiCall,
  isSimulationOnly,
  isSharedPoolMode = false,
  isAdmin,
  adminOmiCallEnabled,
  setAdminOmiCallEnabled,
  isTabMuted,
  isSimulated,
  isRegistered,
  isRegisteredRef,
  sipConfig,
  sipConfigRef,
  selectedHotlineRef,
  outboundHotlineModeRef,
  lastRotatedHotlineRef,
  currentCall,
  isHeld,
  isSdkReadyRef,
  pendingOutboundCallRef,
  simulatedTimerRef,
  currentCallRef,
  initOmiCallSdk,
  refreshAudioDevices,
  acquireLeaseForCall,
  registerLeasedSip,
  bindCallUuidToLease,
  releaseLeaseAndUnregister,
  cancelPoolWait,
  poolDialInFlightRef: externalPoolDialInFlightRef,
  setIsConnectingPool,
  setOmicallReadyState,
  setShouldInit,
  setCallState,
  setCurrentCall,
  setIsSimulated,
  setLastCallError,
  setIsMuted,
  setIsHeld,
  setCallLogCustomerInfo,
  setIsCallLogModalOpen,
}: UseOmiCallActionsParams) {
  const poolDialInFlightRef = externalPoolDialInFlightRef ?? { current: false };

  const makeCall = async (
    phone: string,
    name?: string,
    customerId?: number,
    avatar?: string,
    planId?: number,
    options?: MakeCallOptions
  ) => {
    if (!canAccessOmiCall) {
      message.warning('Chỉ bộ phận Growth, Booking & CSKH mới có quyền thực hiện cuộc gọi tổng đài.');
      return;
    }
    if (isAdmin && !adminOmiCallEnabled) {
      if (options?.autoEnableAdmin) {
        setAdminOmiCallEnabled(true);
      } else {
        message.info('Vui lòng bật công cụ OmiCall trong menu cá nhân trước khi thực hiện cuộc gọi.');
        return;
      }
    }
    if (isTabMuted) {
      message.warning('Có cuộc gọi đang diễn ra trên một tab khác.');
      return;
    }

    const dialSource: OmiCallDialSource = options?.dialSource || 'PROFILE';
    let cleanPhone = normalizeVietnamPhone(phone);
    if (dialSource === 'DIALPAD' || dialSource === 'ALTERNATE_PHONE') {
      if (isSimulationOnly) {
        message.warning('Tài khoản đang ở chế độ Mô phỏng — không hỗ trợ Dialpad gọi ra.');
        return;
      }
      const validation = validateVietnamDialpadPhone(phone);
      if (!validation.valid) {
        message.warning(validation.reason || 'Số điện thoại không hợp lệ.');
        return;
      }
      cleanPhone = validation.normalized;
    }

    setLastCallError?.(null);

    setCallState('confirming');
    if (!isSimulationOnly && !isSharedPoolMode) {
      setOmicallReadyState(true);
    }
    setCurrentCall({
      phone: cleanPhone,
      name: name || 'Khách hàng',
      direction: 'outbound',
      legacyUserId: customerId,
      dialSource,
      avatar: avatar || null,
      planId: planId || null,
      callUuid: null,
    });
    if (!isSimulationOnly && !isSharedPoolMode) {
      setShouldInit(true);
    }
  };

  const executeCall = async () => {
    const activeCallTarget = currentCallRef.current || currentCall;
    if (!activeCallTarget) return;
    const {
      phone: cleanPhone,
      name,
      legacyUserId: customerId,
      dialSource: rawDialSource,
      avatar,
      planId,
    } = activeCallTarget;
    const dialSource: OmiCallDialSource = rawDialSource || 'PROFILE';
    const sendCallIntent = (extension?: string, callUuid?: string) =>
      void apiClient.omicall
        ?.recordCallIntent?.({
          phone: cleanPhone,
          ...(extension ? { extension } : {}),
          ...(callUuid ? { callUuid } : {}),
          ...(customerId ? { legacyUserId: customerId } : {}),
          ...(dialSource !== 'PROFILE' ? { dialSource } : {}),
        })
        ?.catch?.(() => {});
    setLastCallError?.(null);

    if (isSimulated && (isSimulationOnly || isAdmin)) {
      if (simulatedTimerRef.current) clearTimeout(simulatedTimerRef.current);
      stopRingback();
      setCurrentCall((prev) => (prev ? { ...prev, callUuid: null } : prev));
      setCallState('connected');
      return;
    }

    if (isSharedPoolMode && acquireLeaseForCall && registerLeasedSip && releaseLeaseAndUnregister) {
      if (poolDialInFlightRef.current) return;
      poolDialInFlightRef.current = true;
      setIsConnectingPool?.(true);

      let preparedMicrophonePatch: PreparedOmiCallAudio['patch'] | null = null;
      let preparedMicrophoneStream: MediaStream | null | undefined = null;

      try {
        if (!window.OMICallSDK) {
          message.error('Thư viện OmiCall WebSDK chưa sẵn sàng. Vui lòng tải lại trang.');
          return;
        }
        if (!isSdkReadyRef.current || !(window as SafeAny).__omicall_initialized) {
          initOmiCallSdk();
        }

        const preflight = await prepareOmiCallAudioResources(refreshAudioDevices, ' (Pool)');
        if (!preflight) return;
        preparedMicrophoneStream = preflight.stream;
        preparedMicrophonePatch = preflight.patch;

        const leaseRes = await acquireLeaseForCall(
          cleanPhone,
          async () => {
            await executeCall();
          },
          { legacyUserId: customerId ?? null, dialSource }
        );
        if (!leaseRes.ok) {
          preparedMicrophonePatch?.releaseIfUnused();
          if (leaseRes.reason !== 'exhausted') {
            message.error(leaseRes.message, 8);
          }
          return;
        }

        const registeredOk = await registerLeasedSip(leaseRes.lease);
        if (!registeredOk) {
          preparedMicrophonePatch?.releaseIfUnused();
          await releaseLeaseAndUnregister('register_failed');
          message.error('Không thể kết nối máy lẻ SIP trong Pool. Vui lòng thử lại.');
          return;
        }

        const configuredMode = leaseRes.lease.outboundHotlineMode || outboundHotlineModeRef?.current || 'ROTATE';
        const explicitHotline = resolveExplicitHotline(
          configuredMode,
          isAdmin,
          selectedHotlineRef?.current,
          lastRotatedHotlineRef
        );

        sendCallIntent(leaseRes.lease.sipUser);

        const callOptions: Record<string, unknown> = {
          userData: JSON.stringify({
            customerName: name || 'Khách hàng',
          }),
        };
        if (explicitHotline) {
          callOptions.sipNumber = { number: explicitHotline };
        }

        const omicallCall = await window.OMICallSDK.makeCall(cleanPhone, callOptions);
        if (omicallCall?.uuid) {
          sendCallIntent(leaseRes.lease.sipUser, omicallCall.uuid);
          void bindCallUuidToLease?.(omicallCall.uuid, cleanPhone);
        }

        if (!omicallCall) {
          preparedMicrophonePatch?.release();
          await releaseLeaseAndUnregister('make_call_failed');
          const failInfo: OmiCallErrorInfo = {
            code: 'MAKE_CALL_FAILED',
            phone: cleanPhone,
            message:
              'Tổng đài OmiCall không khởi tạo được cuộc gọi đi. Vui lòng kiểm tra trạng thái kết nối SIP, cước hoặc đầu số nhà mạng.',
            at: Date.now(),
          };
          setLastCallError?.(failInfo);
          notification.error({
            message: 'Không thực hiện được cuộc gọi OmiCall',
            description: failInfo.message,
            duration: 6,
          });
          setCallState('idle');
          setCurrentCall(null);
          return;
        }

        omicallCall.__mosMicrophoneStream = preparedMicrophoneStream;
        omicallCall.__mosPreparedMicrophonePatch = preparedMicrophonePatch;
        scheduleOmiCallMediaBridgeSync(omicallCall);
        void reinforceOmiCallMicrophoneSender(omicallCall, 'outbound-created');
        void recordOmiCallAudioDiagnostics(omicallCall, 'outbound-created');
        setCallState('ringing');
        setIsMuted(false);
        setIsHeld(false);
        setCurrentCall({
          phone: cleanPhone,
          name: name || 'Khách hàng',
          direction: 'outbound',
          callUuid: omicallCall.uuid || null,
          sdkUid: getOmiCallSdkUid(omicallCall),
          legacyUserId: customerId,
          dialSource,
          avatar: avatar || null,
          planId: planId || null,
          routedHotline: omicallCall?.sipNumber?.number || explicitHotline || null,
        });
        playRingback();
      } catch (err) {
        preparedMicrophonePatch?.release();
        await releaseLeaseAndUnregister('dial_exception');
        const errMsg = (err as SafeAny)?.message || 'Không thể khởi tạo cuộc gọi đi';
        console.error('[OmiCallContext] Pool makeCall failed:', err);
        setLastCallError?.({
          code: 'MAKE_CALL_EXCEPTION',
          phone: cleanPhone,
          message: errMsg,
          at: Date.now(),
        });
        message.error('Lỗi khi thực hiện cuộc gọi: ' + errMsg);
        setCallState('idle');
        setCurrentCall(null);
      } finally {
        poolDialInFlightRef.current = false;
        setIsConnectingPool?.(false);
      }
      return;
    }

    const isReady = isSdkReadyRef.current && (window as SafeAny).__omicall_initialized;
    const sbState = window.OMICallSDK?.getSbState?.();
    const isConnecting = sbState === 'connecting';
    const isCurrentlyRegistered = isRegistered || isRegisteredRef.current || sbState === 'online';

    if (!window.OMICallSDK || !isReady || !isCurrentlyRegistered || isConnecting) {
      if (window.OMICallSDK && !isReady) {
        initOmiCallSdk();
      }
      console.log('[OmiCallContext] SDK is initializing or connecting. Queueing outbound call...');
      message.loading({
        content: 'Đang kết nối tổng đài OmiCall, cuộc gọi sẽ tự động thực hiện ngay khi sẵn sàng...',
        key: 'omicall_queue_msg',
        duration: 8,
      });

      pendingOutboundCallRef.current = async () => {
        message.destroy('omicall_queue_msg');
        await executeCall();
      };
      return;
    }

    const preflight = await prepareOmiCallAudioResources(refreshAudioDevices, '');
    if (!preflight) return;
    let preparedMicrophonePatch: PreparedOmiCallAudio['patch'] | null = preflight.patch;
    const preparedMicrophoneStream: MediaStream = preflight.stream;

    try {
      const isSwitchboardOnline = await ensureOmiCallSwitchboardOnline();
      if (!isSwitchboardOnline) {
        preparedMicrophonePatch?.releaseIfUnused();
        message.error('Tổng đài OmiCall chưa trực tuyến. Vui lòng thử lại sau vài giây.');
        return;
      }

      const activeSipConfig = sipConfigRef.current || sipConfig;
      const resolvedExt = activeSipConfig?.sipUser || activeSipConfig?.extension || undefined;
      const configuredMode = outboundHotlineModeRef?.current || activeSipConfig?.outboundHotlineMode || 'ROTATE';
      const explicitHotline = resolveExplicitHotline(
        configuredMode,
        isAdmin,
        selectedHotlineRef?.current,
        lastRotatedHotlineRef
      );

      sendCallIntent(resolvedExt);

      const callOptions: Record<string, unknown> = {
        userData: JSON.stringify({
          customerName: name || 'Khách hàng',
        }),
      };
      if (explicitHotline) {
        callOptions.sipNumber = { number: explicitHotline };
      }

      const omicallCall = await window.OMICallSDK.makeCall(cleanPhone, callOptions);
      if (omicallCall?.uuid) {
        sendCallIntent(resolvedExt, omicallCall.uuid);
      }

      if (!omicallCall) {
        preparedMicrophonePatch?.release();
        const failInfo: OmiCallErrorInfo = {
          code: 'MAKE_CALL_FAILED',
          phone: cleanPhone,
          message:
            'Tổng đài OmiCall không khởi tạo được cuộc gọi đi. Vui lòng kiểm tra trạng thái kết nối SIP, cước hoặc đầu số nhà mạng.',
          at: Date.now(),
        };
        console.warn('[OmiCallContext] OmiCall SDK did not create an outbound call.');
        setLastCallError?.(failInfo);
        notification.error({
          message: 'Không thực hiện được cuộc gọi OmiCall',
          description: failInfo.message,
          duration: 6,
        });
        setCallState('idle');
        setCurrentCall(null);
        return;
      }

      omicallCall.__mosMicrophoneStream = preparedMicrophoneStream;
      omicallCall.__mosPreparedMicrophonePatch = preparedMicrophonePatch;
      scheduleOmiCallMediaBridgeSync(omicallCall);
      void reinforceOmiCallMicrophoneSender(omicallCall, 'outbound-created');
      void recordOmiCallAudioDiagnostics(omicallCall, 'outbound-created');
      setCallState('ringing');
      setIsMuted(false);
      setIsHeld(false);
      setCurrentCall({
        phone: cleanPhone,
        name: name || 'Khách hàng',
        direction: 'outbound',
        callUuid: omicallCall.uuid || null,
        sdkUid: getOmiCallSdkUid(omicallCall),
        legacyUserId: customerId,
        dialSource,
        avatar: avatar || null,
        planId: planId || null,
        routedHotline: omicallCall?.sipNumber?.number || explicitHotline || null,
      });
      playRingback();
    } catch (err) {
      preparedMicrophonePatch?.release();
      const errMsg = (err as SafeAny)?.message || 'Không thể khởi tạo cuộc gọi đi';
      console.error('[OmiCallContext] makeCall failed:', err);
      setLastCallError?.({
        code: 'MAKE_CALL_EXCEPTION',
        phone: cleanPhone,
        message: errMsg,
        at: Date.now(),
      });
      message.error('Lỗi khi thực hiện cuộc gọi: ' + errMsg);
      setCallState('idle');
      setCurrentCall(null);
    }
  };

  const cancelConfirm = () => {
    if (pendingOutboundCallRef.current) {
      message.destroy('omicall_queue_msg');
      pendingOutboundCallRef.current = null;
    }
    if (isSharedPoolMode) {
      cancelPoolWait?.();
      void releaseLeaseAndUnregister?.('cancel_confirm');
    }
    setCallState('idle');
    setCurrentCall(null);
  };

  const answerCall = () => {
    const activeCall = (window as SafeAny).activeCall;
    scheduleOmiCallMediaBridgeSync(activeCall);
    void reinforceOmiCallMicrophoneSender(activeCall, 'answer');
    void recordOmiCallAudioDiagnostics(activeCall, 'answer');
    if (activeCall && typeof activeCall.accept === 'function') {
      activeCall.accept();
    } else if (window.OMICallSDK && typeof (window.OMICallSDK as SafeAny).answer === 'function') {
      (window.OMICallSDK as SafeAny).answer();
    } else {
      console.warn('[OmiCallContext] answerCall method not found');
    }
    setCallState('connected');
    stopRingtone();
    stopRingback();
    clearIncomingNotification();
  };

  const rejectCall = () => {
    const activeCall = (window as SafeAny).activeCall;
    const callForCleanup = activeCall || currentCallRef.current;
    try {
      if (activeCall && typeof activeCall.decline === 'function') {
        activeCall.decline();
      } else if (window.OMICallSDK && typeof (window.OMICallSDK as SafeAny).decline === 'function') {
        (window.OMICallSDK as SafeAny).decline();
      } else {
        console.warn('[OmiCallContext] rejectCall method not found');
      }
    } catch (err: SafeAny) {
      console.warn('[OmiCallContext] Safely caught rejectCall PeerConnection exception:', err?.message || err);
    }
    setCallState('idle');
    setCurrentCall(null);
    stopRingtone();
    stopRingback();
    clearIncomingNotification();
    if (typeof cleanupOmiCallMediaBridge === 'function') {
      cleanupOmiCallMediaBridge(callForCleanup);
    }
    if (isSharedPoolMode) {
      void releaseLeaseAndUnregister?.('reject');
    }
  };

  const hangUp = () => {
    if (isSimulated) {
      if (simulatedTimerRef.current) clearTimeout(simulatedTimerRef.current);
      setCallState('wrapup');
      stopRingback();

      // Auto-open global CallLogModal only for customer calls (not internal staff calls)
      const activeCallDetail = currentCallRef.current;
      if (activeCallDetail?.legacyUserId) {
        setCallLogCustomerInfo({
          legacyUserId: activeCallDetail.legacyUserId,
          customerName: activeCallDetail.name || 'Khách hàng',
          planId: activeCallDetail.planId || null,
        });
        setIsCallLogModalOpen(true);
      }
      return;
    }

    const activeCall = (window as SafeAny).activeCall;
    const callForCleanup = activeCall || currentCallRef.current;
    try {
      if (activeCall && typeof activeCall.end === 'function') {
        activeCall.end();
      } else if (window.OMICallSDK && typeof (window.OMICallSDK as SafeAny).hangup === 'function') {
        (window.OMICallSDK as SafeAny).hangup();
      } else {
        console.warn('[OmiCallContext] hangUp method not found');
      }
    } catch (err: SafeAny) {
      console.warn('[OmiCallContext] Safely caught hangUp PeerConnection exception:', err?.message || err);
    }
    setCallState('wrapup');
    stopRingback();
    setTimeout(() => {
      if (typeof cleanupOmiCallMediaBridge === 'function') {
        cleanupOmiCallMediaBridge(callForCleanup);
      }
    }, 3000);
    if (isSharedPoolMode) {
      setTimeout(() => {
        void releaseLeaseAndUnregister?.('hangup');
      }, 300);
    }
  };

  const toggleMute = () => {
    const activeCall = (window as SafeAny).activeCall;
    try {
      if (activeCall && typeof activeCall.mute === 'function') {
        activeCall.mute((audioEnabled: boolean) => {
          const muted = !audioEnabled;
          activeCall.__mosUserMuted = muted;
          setIsMuted(muted);
          void recordOmiCallAudioDiagnostics(activeCall, muted ? 'muted' : 'unmuted');
        });
      } else if (window.OMICallSDK && typeof (window.OMICallSDK as SafeAny).mute === 'function') {
        (window.OMICallSDK as SafeAny).mute((audioEnabled: boolean) => {
          setIsMuted(!audioEnabled);
        });
      } else {
        setIsMuted((prev) => !prev);
      }
    } catch (err: SafeAny) {
      console.warn('[OmiCallContext] Safely caught toggleMute PeerConnection exception:', err?.message || err);
      setIsMuted((prev) => !prev);
    }
  };

  const toggleHold = () => {
    const nextHold = !isHeld;
    const activeCall = (window as SafeAny).activeCall;
    try {
      if (activeCall && typeof activeCall.hold === 'function') {
        activeCall.hold(nextHold);
        setIsHeld(nextHold);
      } else if (window.OMICallSDK && typeof (window.OMICallSDK as SafeAny).hold === 'function') {
        (window.OMICallSDK as SafeAny).hold(nextHold);
        setIsHeld(nextHold);
      } else {
        setIsHeld(nextHold);
      }
    } catch (err: SafeAny) {
      console.warn('[OmiCallContext] Safely caught toggleHold PeerConnection exception:', err?.message || err);
      setIsHeld(nextHold);
    }
  };

  return {
    makeCall,
    executeCall,
    cancelConfirm,
    answerCall,
    rejectCall,
    hangUp,
    toggleMute,
    toggleHold,
  };
}
