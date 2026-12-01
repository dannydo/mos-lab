'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  isAdminOrSuperAdminRole,
  isCanonicalSuperAdminIdentity,
  isTelesalesRole,
  type OmiCallOutboundHotlineMode,
} from '@mos-lab/shared';
import { message } from 'antd';
import { OmiCallDurationProvider, useOmiCallDuration } from './OmiCallDurationContext';
import {
  defaultOmiCallFallback,
  getAdminOmiCallEnabledKey,
  getCurrentStoredUser,
  getFloatingLauncherVisibilityKey,
  readAdminOmiCallEnabled,
  readFloatingLauncherVisibility,
  readLastRotatedHotline,
  readSelectedHotline,
  saveSelectedHotline,
} from './omicallStorage';
import type { OmiCallErrorInfo, OmiCallHotline } from './omicallRoutingUtils';
import { CallState, CurrentCall, OmiCallContextType } from './types';
import { useAudioManager } from './useAudioManager';
import { useOmiCallActions } from './useOmiCallActions';
import { useOmiCallSipRegistration } from './useOmiCallSipRegistration';
import { useOmiCallWrapupPolling } from './useOmiCallWrapupPolling';
import {
  getMicrophoneConstraints,
  installOmiCallMediaConstraintPatch,
  installOmiCallPeerConnectionTracker,
  recordOmiCallAudioDiagnostics,
  reinforceOmiCallMicrophoneSender,
} from './useSipConnection';

const OmiCallContext = createContext<OmiCallContextType | undefined>(undefined);

export function OmiCallProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<SafeAny>(() => getCurrentStoredUser());

  useEffect(() => {
    const syncUser = () => {
      setCurrentUser(getCurrentStoredUser());
      setToken(localStorage.getItem('mos_token'));
    };
    window.addEventListener('storage', syncUser);
    window.addEventListener('mos_user_updated', syncUser);
    return () => {
      window.removeEventListener('storage', syncUser);
      window.removeEventListener('mos_user_updated', syncUser);
    };
  }, []);

  const isAdmin = Boolean(
    currentUser &&
    (isAdminOrSuperAdminRole(currentUser.role) ||
      isCanonicalSuperAdminIdentity({ username: currentUser.username, email: currentUser.email }))
  );
  const isGrowthMember = Boolean(
    currentUser && (currentUser.isGrowthMember === true || isTelesalesRole(currentUser.role))
  );
  // Strict per-staff gate: non-admin staff MUST be explicitly enabled by Admin (`canAccessOmiCall === true`)
  const canAccessOmiCall = isAdmin || Boolean(currentUser && currentUser.canAccessOmiCall === true);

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
  const [isSimulated, setIsSimulatedState] = useState(false);
  const setIsSimulated = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setIsSimulatedState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        // Only Admin / Super Admin may toggle Simulation Mode manually
        if (!isAdmin && resolved) return false;
        return resolved;
      });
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
  const [omicallReady, setOmicallReadyState] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      if (!canAccessOmiCall) return false;
      if (isAdmin && !readAdminOmiCallEnabled()) return false;
      return localStorage.getItem('mos_omicall_auto_init') === 'true';
    }
    return false;
  });
  const [floatingLauncherVisible, setFloatingLauncherVisibleState] = useState<boolean>(() => {
    if (!canAccessOmiCall) return false;
    if (isAdmin) return readAdminOmiCallEnabled() && readFloatingLauncherVisibility();
    return readFloatingLauncherVisibility();
  });
  const [shouldInit, setShouldInit] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      if (!canAccessOmiCall) return false;
      if (isAdmin && !readAdminOmiCallEnabled()) return false;
      const t = localStorage.getItem('mos_token');
      const r = localStorage.getItem('mos_omicall_auto_init') === 'true';
      return !!(t && r);
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!canAccessOmiCall) {
      setAdminOmiCallEnabledState(false);
      setFloatingLauncherVisibleState(false);
      setOmicallReadyState(false);
      setShouldInit(false);
      return;
    }

    if (isAdmin) {
      const enabled = readAdminOmiCallEnabled();
      const autoInit = enabled && localStorage.getItem('mos_omicall_auto_init') === 'true';
      setAdminOmiCallEnabledState(enabled);
      setFloatingLauncherVisibleState(enabled && readFloatingLauncherVisibility());
      setOmicallReadyState(autoInit);
      setShouldInit(Boolean(localStorage.getItem('mos_token') && autoInit));
      return;
    }

    const autoInit = localStorage.getItem('mos_omicall_auto_init') === 'true';
    setAdminOmiCallEnabledState(false);
    setFloatingLauncherVisibleState(readFloatingLauncherVisibility());
    setOmicallReadyState(autoInit);
    setShouldInit(Boolean(localStorage.getItem('mos_token') && autoInit));
    setSelectedHotlineState(readSelectedHotline());
  }, [currentUser?.id, canAccessOmiCall, isAdmin]);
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

  const setAdminOmiCallEnabled = useCallback((enabled: boolean) => {
    setAdminOmiCallEnabledState(enabled);
    if (typeof window !== 'undefined') {
      localStorage.setItem(getAdminOmiCallEnabledKey(), String(enabled));
    }
    setFloatingLauncherVisibleState(enabled);
    if (enabled) {
      setOmicallReadyState(true);
      if (typeof window !== 'undefined') {
        localStorage.setItem('mos_omicall_auto_init', 'true');
      }
      setShouldInit(true);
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
  }, []);

  const reconnectSip = useCallback(() => {
    if (!canAccessOmiCall) return;
    setLastCallError(null);
    setIsSimulatedState(false);
    setIsRegistered(false);
    isRegisteredRef.current = false;
    setOmicallReadyState(true);
    setShouldInit(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('mos_omicall_auto_init', 'true');
    }
    setReconnectTrigger((n) => n + 1);
  }, [canAccessOmiCall]);

  // Set ready status helper
  const setOmicallReady = useCallback(
    (ready: boolean) => {
      if (!canAccessOmiCall) return;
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
    [adminOmiCallEnabled, canAccessOmiCall, isAdmin]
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

  // Defer device enumeration until user has OmiCall access and widget/call is activated
  const shouldEnumerateAudio = canAccessOmiCall && (omicallReady || callState !== 'idle');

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

  // Listen to audio input selected reinforcement requests
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleReinforce = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const activeCall = (window as SafeAny).activeCall;
      if (activeCall) {
        void reinforceOmiCallMicrophoneSender(activeCall, detail.reason, { forceNewStream: detail.forceNewStream });
        void recordOmiCallAudioDiagnostics(activeCall, detail.reason);
      }
    };
    window.addEventListener('mos_omicall_reinforce', handleReinforce);

    const handleNotification = (e: Event) => {
      const { type, content, duration } = (e as CustomEvent).detail;
      if (type === 'success') message.success(content, duration);
      else if (type === 'error') message.error(content, duration);
      else if (type === 'warning') message.warning(content, duration);
      else if (type === 'info') message.info(content, duration);
    };
    window.addEventListener('omicall-notification', handleNotification);

    return () => {
      window.removeEventListener('mos_omicall_reinforce', handleReinforce);
      window.removeEventListener('omicall-notification', handleNotification);
    };
  }, []);

  const initOmiCallSdk = useCallback(() => {
    if (typeof window === 'undefined' || !window.OMICallSDK) return false;
    if ((window as SafeAny).__omicall_initialized && isSdkReadyRef.current) return true;

    try {
      console.log('[OmiCallContext] Initializing OmiCall SDK singleton...');
      window.OMICallSDK.init({
        allowMultiTab: true,
        rootBody: document.getElementById('omicall-root') || document.body,
        media: {
          constraints: {
            audio: getMicrophoneConstraints(),
            video: false,
          },
        },
      });
      (window as SafeAny).__omicall_initialized = true;
      setIsSdkReady(true);
      isSdkReadyRef.current = true;
      return true;
    } catch (e) {
      console.error('[OmiCallContext] Failed to init OMICallSDK:', e);
      return false;
    }
  }, []);

  // 1. Dynamic Script Loading
  useEffect(() => {
    if (typeof window === 'undefined' || !shouldInit) return;

    installOmiCallMediaConstraintPatch();
    installOmiCallPeerConnectionTracker();

    const existing = document.querySelector('script[src*="core.min.js"]');
    if (existing) {
      setSdkLoaded(true);
      if (window.OMICallSDK) {
        initOmiCallSdk();
      }
      return;
    }

    const scriptUrl = process.env.NEXT_PUBLIC_OMICALL_SDK_URL || '/core.min.js';
    const script = document.createElement('script');
    script.src = scriptUrl;
    script.setAttribute('omi-call-sdk', '');
    script.type = 'text/javascript';
    script.async = true;
    script.onload = () => {
      console.log('[OmiCallContext] OmiCall SDK loaded successfully');
      setSdkLoaded(true);
      if (window.OMICallSDK) {
        initOmiCallSdk();
      }
    };
    script.onerror = () => {
      console.error('[OmiCallContext] Failed to load OmiCall SDK script.');
      setSdkErrors(true);
      setIsSimulatedState(false);
      setIsRegistered(false);
      setLastRegisterEvent({ status: 'failed', message: 'Không tải được OmiCall WebSDK (core.min.js)' });
    };
    document.body.appendChild(script);
  }, [initOmiCallSdk, shouldInit]);

  useOmiCallWrapupPolling({
    callState,
    currentCall,
    isSimulated,
    setResolvedLog,
    setCurrentCall,
  });

  useOmiCallSipRegistration({
    token,
    shouldInit,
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
      adminOmiCallEnabled,
      setAdminOmiCallEnabled,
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
      adminOmiCallEnabled,
      answerCall,
      audioInputDevices,
      audioOutputDevices,
      availableHotlines,
      callDuration,
      callLogCustomerInfo,
      callState,
      canAccessOmiCall,
      cancelConfirm,
      clearLastCallError,
      closeCallLogModal,
      currentCall,
      effectiveSelectedHotline,
      executeCall,
      floatingLauncherVisible,
      getCallDuration,
      hangUp,
      isAdmin,
      isCallLogModalOpen,
      isGrowthMember,
      isHeld,
      isMuted,
      isRegistered,
      isSdkReady,
      isSimulated,
      isTabMuted,
      lastCallError,
      lastRegisterEvent,
      makeCall,
      omicallReady,
      openCallLogModal,
      outboundHotlineMode,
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
