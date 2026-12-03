import { Dispatch, MutableRefObject, SetStateAction, useCallback, useEffect } from 'react';
import { message } from 'antd';
import {
  getMicrophoneConstraints,
  installOmiCallMediaConstraintPatch,
  installOmiCallPeerConnectionTracker,
  recordOmiCallAudioDiagnostics,
  reinforceOmiCallMicrophoneSender,
} from './useSipConnection';

interface UseOmiCallSdkScriptParams {
  shouldLoadSdk: boolean;
  isSdkReadyRef: MutableRefObject<boolean>;
  setSdkLoaded: Dispatch<SetStateAction<boolean>>;
  setIsSdkReady: Dispatch<SetStateAction<boolean>>;
  setSdkErrors: Dispatch<SetStateAction<boolean>>;
  setAdminSimulatedState: Dispatch<SetStateAction<boolean>>;
  setIsRegistered: Dispatch<SetStateAction<boolean>>;
  setLastRegisterEvent: Dispatch<SetStateAction<SafeAny>>;
}

export function useOmiCallSdkScript({
  shouldLoadSdk,
  isSdkReadyRef,
  setSdkLoaded,
  setIsSdkReady,
  setSdkErrors,
  setAdminSimulatedState,
  setIsRegistered,
  setLastRegisterEvent,
}: UseOmiCallSdkScriptParams) {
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
  }, [isSdkReadyRef, setIsSdkReady]);

  useEffect(() => {
    if (typeof window === 'undefined' || !shouldLoadSdk) return;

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
      setAdminSimulatedState(false);
      setIsRegistered(false);
      setLastRegisterEvent({ status: 'failed', message: 'Không tải được OmiCall WebSDK (core.min.js)' });
    };
    document.body.appendChild(script);
  }, [
    initOmiCallSdk,
    setAdminSimulatedState,
    setIsRegistered,
    setLastRegisterEvent,
    setSdkErrors,
    setSdkLoaded,
    shouldLoadSdk,
  ]);

  return { initOmiCallSdk };
}
