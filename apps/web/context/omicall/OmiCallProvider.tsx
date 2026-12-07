'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { OmiCallOutboundHotlineMode } from '@mos-lab/shared';
import { message } from 'antd';
import { OmiCallDurationProvider, useOmiCallDuration } from './OmiCallDurationContext';
import {
  computeOmiCallReadinessState,
  defaultOmiCallFallback,
  getAdminOmiCallEnabledKey,
  getCurrentStoredUser,
  getFloatingLauncherVisibilityKey,
  readAdminOmiCallEnabled,
  readFloatingLauncherVisibility,
  readLastRotatedHotline,
  readSelectedHotline,
  resolveOmiCallUserAccess,
  saveSelectedHotline,
} from './omicallStorage';
import type { OmiCallErrorInfo, OmiCallHotline } from './omicallRoutingUtils';
import { CallState, CurrentCall, OmiCallContextType } from './types';
import { useAudioManager } from './useAudioManager';
import { useOmiCallActions } from './useOmiCallActions';
import { useOmiCallDialpadController } from './useOmiCallDialpadController';
import { useOmiCallPoolLease } from './useOmiCallPoolLease';
import { useOmiCallSdkScript } from './useOmiCallSdkScript';
import { useOmiCallSipRegistration } from './useOmiCallSipRegistration';
import { useOmiCallWrapupPolling } from './useOmiCallWrapupPolling';

const OmiCallContext = createContext<OmiCallContextType | undefined>(undefined);

export function OmiCallProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<SafeAny>(() => getCurrentStoredUser());

  useEffect(() => {
    const syncUser = () => {
      setCurrentUser(getCurrentStoredUser());
      setToken(localStorage.getItem('mos_token'));
    };
    syncUser();
    window.addEventListener('storage', syncUser);
    window.addEventListener('mos_user_updated', syncUser);
    return () => {
      window.removeEventListener('storage', syncUser);
      window.removeEventListener('mos_user_updated', syncUser);
    };
  }, []);

  const {
    isAdmin,
    isGrowthMember,
    omicallEnabled,
    isSimulationOnly,
    canAccessOmiCall,
    omicallAccessMode,
    omicallPoolGroup,
    isSharedPoolMode,
  } = resolveOmiCallUserAccess(currentUser);

  const [adminOmiCallEnabled, setAdminOmiCallEnabledState] = useState<boolean>(() => {
    return readAdminOmiCallEnabled();
  });

  const [sdkLoaded, setSdkLoaded] = useState(false);
  const [isSdkReady, setIsSdkReady] = useState(false);
  const isSdkReadyRef = useRef(false);
  const pendingOutboundCallRef = useRef<(() => Promise<void>) | null>(null);
  const [sdkError, setSdkErrors] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const isRegisteredRef = useRef(false);
  useEffect(() => {
    isRegisteredRef.current = isRegistered;
  }, [isRegistered]);
  const [sipConfig, setSipConfig] = useState<SafeAny>(null);
  const sipConfigRef = useRef<SafeAny>(null);
  useEffect(() => {
    sipConfigRef.current = sipConfig;
  }, [sipConfig]);
  const [token, setToken] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('mos_token');
    }
    return null;
  });
  const [adminSimulated, setAdminSimulatedState] = useState(false);
  const isSimulated = isSimulationOnly || (isAdmin && adminSimulated);
  const setIsSimulated = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      if (!isAdmin) return;
      setAdminSimulatedState((prev) => (typeof next === 'function' ? next(prev) : next));
    },
    [isAdmin]
  );
  const [availableHotlines, setAvailableHotlines] = useState<OmiCallHotline[]>([]);
  const [outboundHotlineMode, setOutboundHotlineMode] = useState<OmiCallOutboundHotlineMode>(() => {
    const mode = currentUser?.omicallHotlineMode;
    return mode === '0967525290' || mode === '0968900390' || mode === 'AUTO' || mode === 'ROTATE' ? mode : 'ROTATE';
  });
  const outboundHotlineModeRef = useRef<OmiCallOutboundHotlineMode>(outboundHotlineMode);
  useEffect(() => {
    outboundHotlineModeRef.current = outboundHotlineMode;
  }, [outboundHotlineMode]);
  const [selectedHotline, setSelectedHotlineState] = useState<string>(() => readSelectedHotline());
  const selectedHotlineRef = useRef<string>(selectedHotline);
  useEffect(() => {
    selectedHotlineRef.current = isAdmin ? selectedHotline : outboundHotlineMode;
  }, [isAdmin, selectedHotline, outboundHotlineMode]);
  const lastRotatedHotlineRef = useRef<string | null>(readLastRotatedHotline());
  const setSelectedHotline = useCallback(
    (hotline: string) => {
      if (!isAdmin) return;
      const next = hotline || 'ROTATE';
      selectedHotlineRef.current = next;
      setSelectedHotlineState(next);
      saveSelectedHotline(next);
    },
    [isAdmin]
  );
  const [lastCallError, setLastCallError] = useState<OmiCallErrorInfo | null>(null);
  const clearLastCallError = useCallback(() => setLastCallError(null), []);
  const [reconnectTrigger, setReconnectTrigger] = useState(0);
  const simulatedTimerRef = useRef<SafeAny>(null);
  const [omicallReady, setOmicallReadyState] = useState<boolean>(
    () => computeOmiCallReadinessState({ canAccessOmiCall, isAdmin, isSimulationOnly, isSharedPoolMode }).omicallReady
  );
  const [floatingLauncherVisible, setFloatingLauncherVisibleState] = useState<boolean>(
    () =>
      computeOmiCallReadinessState({ canAccessOmiCall, isAdmin, isSimulationOnly, isSharedPoolMode })
        .floatingLauncherVisible
  );
  const [shouldInit, setShouldInit] = useState<boolean>(
    () => computeOmiCallReadinessState({ canAccessOmiCall, isAdmin, isSimulationOnly, isSharedPoolMode }).shouldInit
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const next = computeOmiCallReadinessState({ canAccessOmiCall, isAdmin, isSimulationOnly, isSharedPoolMode });
    setAdminOmiCallEnabledState(next.adminOmiCallEnabled);
    setFloatingLauncherVisibleState(next.floatingLauncherVisible);
    setOmicallReadyState(next.omicallReady);
    setShouldInit(next.shouldInit);
    if (next.syncSelectedHotline) {
      setSelectedHotlineState(readSelectedHotline());
    }
  }, [currentUser?.id, canAccessOmiCall, isAdmin, isSimulationOnly, isSharedPoolMode]);
  const [lastRegisterEvent, setLastRegisterEvent] = useState<SafeAny>(null);

  // Global CallLogModal states
  const [isCallLogModalOpen, setIsCallLogModalOpen] = useState(false);
  const [callLogCustomerInfo, setCallLogCustomerInfo] = useState<{
    legacyUserId: number;
    customerName: string;
    planId?: number | null;
  } | null>(null);

  // Shared AI Analysis states
  const [resolvedLog, setResolvedLog] = useState<SafeAny>(null);
  const [submittingWrapup, setSubmittingWrapup] = useState(false);

  const openCallLogModal = useCallback(
    (info: { legacyUserId: number; customerName: string; planId?: number | null }) => {
      setCallLogCustomerInfo(info);
      setIsCallLogModalOpen(true);
    },
    []
  );

  const closeCallLogModal = useCallback(() => {
    setIsCallLogModalOpen(false);
    setCallLogCustomerInfo(null);
    if (callStateRef.current === 'wrapup') {
      setCallState('idle');
      setCurrentCall(null);
      setResolvedLog(null);
    }
  }, []);

  const setAdminOmiCallEnabled = useCallback(
    (enabled: boolean) => {
      setAdminOmiCallEnabledState(enabled);
      if (typeof window !== 'undefined') {
        localStorage.setItem(getAdminOmiCallEnabledKey(), String(enabled));
      }
      setFloatingLauncherVisibleState(enabled);
      if (enabled) {
        setOmicallReadyState(!isSharedPoolMode);
        if (typeof window !== 'undefined') {
          localStorage.setItem('mos_omicall_auto_init', isSharedPoolMode ? 'false' : 'true');
        }
        setShouldInit(!isSharedPoolMode);
      } else {
        setOmicallReadyState(false);
        if (typeof window !== 'undefined') {
          localStorage.setItem('mos_omicall_auto_init', 'false');
        }
        if (window.OMICallSDK && (window as SafeAny).__omicall_initialized) {
          try {
            window.OMICallSDK.unregister();
          } catch (e) {
            console.warn('[OmiCallContext] Failed to unregister on admin toggle off:', e);
          }
        }
        setIsRegistered(false);
        setShouldInit(false);
      }
    },
    [isSharedPoolMode]
  );

  const reconnectSip = useCallback(() => {
    if (!canAccessOmiCall || isSimulationOnly) return;
    if (isSharedPoolMode) {
      setLastCallError(null);
      setAdminSimulatedState(false);
      return;
    }
    setLastCallError(null);
    setAdminSimulatedState(false);
    setIsRegistered(false);
    isRegisteredRef.current = false;
    setOmicallReadyState(true);
    setShouldInit(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('mos_omicall_auto_init', 'true');
    }
    setReconnectTrigger((n) => n + 1);
  }, [canAccessOmiCall, isSharedPoolMode, isSimulationOnly]);

  // Set ready status helper
  const setOmicallReady = useCallback(
    (ready: boolean) => {
      if (!canAccessOmiCall || isSimulationOnly) return;
      if (isAdmin && ready && !adminOmiCallEnabled) {
        setAdminOmiCallEnabledState(true);
        if (typeof window !== 'undefined') {
          localStorage.setItem(getAdminOmiCallEnabledKey(), 'true');
        }
        setFloatingLauncherVisibleState(true);
      }
      setOmicallReadyState(ready);
      if (typeof window !== 'undefined') {
        localStorage.setItem('mos_omicall_auto_init', String(ready));
        // If we turned it off, unregister OmiCall to release connection resources
        if (!ready) {
          if (pendingOutboundCallRef.current) {
            message.destroy('omicall_queue_msg');
            pendingOutboundCallRef.current = null;
          }
          if (window.OMICallSDK && (window as SafeAny).__omicall_initialized) {
            try {
              window.OMICallSDK.unregister();
            } catch (e) {
              console.warn('[OmiCallContext] Failed to unregister on toggle off:', e);
            }
          }
          setIsRegistered(false);
          setShouldInit(false);
        } else {
          setShouldInit(true);
        }
      }
    },
    [adminOmiCallEnabled, canAccessOmiCall, isAdmin, isSimulationOnly]
  );

  const setFloatingLauncherVisible = useCallback(
    (visible: boolean) => {
      if (!canAccessOmiCall) return;
      setFloatingLauncherVisibleState(visible);
      if (typeof window !== 'undefined') {
        localStorage.setItem(getFloatingLauncherVisibilityKey(), String(visible));
      }
    },
    [canAccessOmiCall]
  );

  // Call States
  const [callState, setCallState] = useState<CallState>('idle');
  const callStateRef = useRef<CallState>('idle');
  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  const [currentCall, setCurrentCall] = useState<CurrentCall | null>(null);
  const currentCallRef = useRef<CurrentCall | null>(null);
  useEffect(() => {
    currentCallRef.current = currentCall;
  }, [currentCall]);

  const [callDuration, setCallDuration] = useState(0);
  const callDurationRef = useRef(0);
  const getCallDuration = useCallback(() => callDurationRef.current || callDuration, [callDuration]);
  const [isMuted, setIsMuted] = useState(false);
  const [isHeld, setIsHeld] = useState(false);

  // Multi-Tab Sync State
  const [isTabMuted] = useState(false);

  // Defer device enumeration until user has real OmiCall access and widget/call is activated
  const shouldEnumerateAudio = canAccessOmiCall && !isSimulationOnly && (omicallReady || callState !== 'idle');

  // Use the extracted Audio Manager hook
  const {
    audioInputDevices,
    audioOutputDevices,
    selectedAudioInputId,
    selectedAudioOutputId,
    setSelectedAudioInputId,
    setSelectedAudioOutputId,
    refreshAudioDevices,
  } = useAudioManager(callState, shouldEnumerateAudio);

  const [isConnectingPool, setIsConnectingPool] = useState(false);

  const shouldPreloadPoolSdk = isSharedPoolMode && canAccessOmiCall && !isSimulationOnly && Boolean(token);
  const { initOmiCallSdk } = useOmiCallSdkScript({
    shouldLoadSdk:
      shouldInit || shouldPreloadPoolSdk || (callState !== 'idle' && canAccessOmiCall && !isSimulationOnly),
    isSdkReadyRef,
    setSdkLoaded,
    setIsSdkReady,
    setSdkErrors,
    setAdminSimulatedState,
    setIsRegistered,
    setLastRegisterEvent,
  });

  useOmiCallWrapupPolling({
    callState,
    currentCall,
    isSimulated,
    setResolvedLog,
    setCurrentCall,
  });

  const {
    poolDialInFlightRef,
    activeLeaseExtension,
    poolBusyInfo,
    isWaitingForPoolSlot,
    cancelPoolWait,
    acquireLeaseForCall,
    bindCallUuidToLease,
    registerLeasedSip,
    releaseLeaseAndUnregister,
  } = useOmiCallPoolLease({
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
  });

  const handleSharedPoolCallEnded = useCallback(() => {
    void releaseLeaseAndUnregister('call_ended');
  }, [releaseLeaseAndUnregister]);

  useOmiCallSipRegistration({
    token,
    shouldInit,
    isSharedPoolMode,
    onSharedPoolCallEnded: handleSharedPoolCallEnded,
    reconnectTrigger,
    isAdmin,
    isSdkReadyRef,
    isRegisteredRef,
    sipConfigRef,
    pendingOutboundCallRef,
    callStateRef,
    currentCallRef,
    initOmiCallSdk,
    refreshAudioDevices,
    setSipConfig,
    setIsRegistered,
    setIsSimulated,
    setAvailableHotlines,
    setOutboundHotlineMode,
    setLastCallError,
    setLastRegisterEvent,
    setCallState,
    setCurrentCall,
    setCallLogCustomerInfo,
    setIsCallLogModalOpen,
  });

  const { makeCall, executeCall, cancelConfirm, answerCall, rejectCall, hangUp, toggleMute, toggleHold } =
    useOmiCallActions({
      canAccessOmiCall,
      isSimulationOnly,
      isSharedPoolMode,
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
      poolDialInFlightRef,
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
    });

  const canUseDialpad = !isSimulationOnly && canAccessOmiCall && (isAdmin || omicallEnabled);
  const { dialpadOpenTrigger, openDialpad, clearDialpadTrigger, attachCustomerToCurrentCall } =
    useOmiCallDialpadController({
      canUseDialpad,
      isAdmin,
      adminOmiCallEnabled,
      isSharedPoolMode,
      omicallReady,
      setAdminOmiCallEnabled,
      setOmicallReady,
      setFloatingLauncherVisible,
      currentCallRef,
      setCurrentCall,
      openCallLogModal,
    });

  const effectiveSelectedHotline = isAdmin ? selectedHotline : outboundHotlineMode;

  const contextValue = useMemo<OmiCallContextType>(
    () => ({
      sdkLoaded,
      isSdkReady,
      sdkError,
      isRegistered,
      isTabMuted,
      callState,
      callDuration,
      getCallDuration,
      currentCall,
      makeCall,
      executeCall,
      cancelConfirm,
      answerCall,
      rejectCall,
      hangUp,
      toggleMute,
      toggleHold,
      isMuted,
      isHeld,
      sipConfig,
      setCallState,
      setCurrentCall,
      isSimulated,
      setIsSimulated,
      audioInputDevices,
      audioOutputDevices,
      selectedAudioInputId,
      selectedAudioOutputId,
      setSelectedAudioInputId,
      setSelectedAudioOutputId,
      refreshAudioDevices,
      omicallReady,
      setOmicallReady,
      floatingLauncherVisible,
      setFloatingLauncherVisible,
      canAccessOmiCall,
      isGrowthMember,
      isAdmin,
      omicallEnabled,
      isSimulationOnly,
      omicallAccessMode,
      omicallPoolGroup,
      isSharedPoolMode,
      activeLeaseExtension,
      poolBusyInfo,
      isWaitingForPoolSlot,
      isConnectingPool,
      cancelPoolWait,
      adminOmiCallEnabled,
      setAdminOmiCallEnabled,
      canUseDialpad,
      dialpadOpenTrigger,
      openDialpad,
      clearDialpadTrigger,
      attachCustomerToCurrentCall,
      lastRegisterEvent,
      availableHotlines,
      selectedHotline: effectiveSelectedHotline,
      outboundHotlineMode,
      setSelectedHotline,
      lastCallError,
      clearLastCallError,
      reconnectSip,
      isCallLogModalOpen,
      callLogCustomerInfo,
      openCallLogModal,
      closeCallLogModal,
      resolvedLog,
      setResolvedLog,
      submittingWrapup,
      setSubmittingWrapup,
    }),
    [
      activeLeaseExtension,
      adminOmiCallEnabled,
      answerCall,
      attachCustomerToCurrentCall,
      audioInputDevices,
      audioOutputDevices,
      availableHotlines,
      callDuration,
      callLogCustomerInfo,
      callState,
      canAccessOmiCall,
      canUseDialpad,
      cancelConfirm,
      cancelPoolWait,
      clearDialpadTrigger,
      clearLastCallError,
      closeCallLogModal,
      currentCall,
      dialpadOpenTrigger,
      effectiveSelectedHotline,
      executeCall,
      floatingLauncherVisible,
      getCallDuration,
      hangUp,
      isAdmin,
      isCallLogModalOpen,
      isConnectingPool,
      isGrowthMember,
      isHeld,
      isMuted,
      isRegistered,
      isSdkReady,
      isSharedPoolMode,
      isSimulated,
      isSimulationOnly,
      isTabMuted,
      isWaitingForPoolSlot,
      lastCallError,
      lastRegisterEvent,
      makeCall,
      omicallAccessMode,
      omicallEnabled,
      omicallPoolGroup,
      omicallReady,
      openCallLogModal,
      openDialpad,
      outboundHotlineMode,
      poolBusyInfo,
      reconnectSip,
      refreshAudioDevices,
      rejectCall,
      resolvedLog,
      sdkError,
      sdkLoaded,
      selectedAudioInputId,
      selectedAudioOutputId,
      setAdminOmiCallEnabled,
      setFloatingLauncherVisible,
      setIsSimulated,
      setOmicallReady,
      setSelectedAudioInputId,
      setSelectedAudioOutputId,
      setSelectedHotline,
      sipConfig,
      submittingWrapup,
      toggleHold,
      toggleMute,
    ]
  );

  return (
    <OmiCallContext.Provider value={contextValue}>
      <OmiCallDurationProvider callState={callState} onCommitDuration={setCallDuration} durationRef={callDurationRef}>
        {children}
      </OmiCallDurationProvider>
      <div id="omicall-root" style={{ display: 'none' }} />
    </OmiCallContext.Provider>
  );
}

export function useOmiCall() {
  const context = useContext(OmiCallContext);
  return context ?? defaultOmiCallFallback;
}

export { useOmiCallDuration };
