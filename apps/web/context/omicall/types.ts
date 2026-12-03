import type {
  OmiCallAccessMode,
  OmiCallDialSource,
  OmiCallOutboundHotlineMode,
  OmiCallSipPoolGroup,
  OmiCallSipPoolStatusPayload,
} from '@mos-lab/shared';
import type { OmiCallErrorInfo, OmiCallHotline } from './omicallRoutingUtils';

declare global {
  interface Window {
    OMICallSDK: SafeAny;
    OMICallUI: SafeAny;
    AudioContext: SafeAny;
    webkitAudioContext: SafeAny;
    __mosLastOmiCallAudioDiagnostics?: SafeAny;
    __mosLastOmiCallMicrophoneReinforcement?: SafeAny;
    __mosOmiCallPeerConnections?: Set<RTCPeerConnection>;
    __mosOmiCallPeerConnectionTrackerInstalled?: boolean;
    __mosOmiCallMediaConstraintPatchInstalled?: boolean;
  }
}

export type CallState = 'idle' | 'confirming' | 'ringing' | 'incoming' | 'connected' | 'analyzing' | 'wrapup';

export interface DialpadPresetCustomer {
  id: number;
  name: string;
  phone?: string | null;
  avatar?: string | null;
}

export interface DialpadOpenTrigger {
  customer: DialpadPresetCustomer | null;
  requestId: number;
}

export interface CurrentCall {
  phone: string;
  name: string;
  direction: 'inbound' | 'outbound';
  callUuid?: string | null;
  sdkUid?: string | null;
  legacyUserId?: number | null;
  dialSource?: OmiCallDialSource | null;
  avatar?: string | null;
  planId?: number | null;
  routedHotline?: string | null;
  rejectCode?: string | null;
  blockedProvider?: string | null;
}

export interface MakeCallOptions {
  autoEnableAdmin?: boolean;
  dialSource?: OmiCallDialSource;
}

export interface OmiCallContextType {
  sdkLoaded: boolean;
  isSdkReady: boolean;
  sdkError: boolean;
  isRegistered: boolean;
  isTabMuted: boolean;
  callState: CallState;
  callDuration: number;
  getCallDuration?: () => number;
  currentCall: CurrentCall | null;
  makeCall: (
    phone: string,
    name?: string,
    customerId?: number,
    avatar?: string,
    planId?: number,
    options?: MakeCallOptions
  ) => Promise<void>;
  executeCall: () => Promise<void>;
  cancelConfirm: () => void;
  answerCall: () => void;
  rejectCall: () => void;
  hangUp: () => void;
  toggleMute: () => void;
  toggleHold: () => void;
  isMuted: boolean;
  isHeld: boolean;
  sipConfig: SafeAny;
  setCallState: (state: CallState) => void;
  setCurrentCall: (call: CurrentCall | null) => void;
  isSimulated: boolean;
  setIsSimulated: (simulated: boolean) => void;
  audioInputDevices: MediaDeviceInfo[];
  audioOutputDevices: MediaDeviceInfo[];
  selectedAudioInputId: string;
  selectedAudioOutputId: string;
  setSelectedAudioInputId: (deviceId: string) => void;
  setSelectedAudioOutputId: (deviceId: string) => void;
  refreshAudioDevices: () => Promise<void>;
  omicallReady: boolean;
  setOmicallReady: (ready: boolean) => void;
  /** Per-user browser preference for the idle floating OmiCall launcher. Active call controls are never hidden. */
  floatingLauncherVisible: boolean;
  setFloatingLauncherVisible: (visible: boolean) => void;
  lastRegisterEvent?: SafeAny;
  availableHotlines: OmiCallHotline[];
  selectedHotline: string;
  outboundHotlineMode: OmiCallOutboundHotlineMode;
  setSelectedHotline: (hotline: string) => void;
  lastCallError: OmiCallErrorInfo | null;
  clearLastCallError: () => void;
  reconnectSip: () => void;

  // Global CallLogModal features
  isCallLogModalOpen: boolean;
  callLogCustomerInfo: { legacyUserId: number; customerName: string; planId?: number | null } | null;
  openCallLogModal: (info: { legacyUserId: number; customerName: string; planId?: number | null }) => void;
  closeCallLogModal: () => void;

  // Department & Role Access Controls
  canAccessOmiCall: boolean;
  isGrowthMember: boolean;
  isAdmin: boolean;
  omicallEnabled: boolean;
  isSimulationOnly: boolean;
  omicallAccessMode: OmiCallAccessMode;
  omicallPoolGroup: OmiCallSipPoolGroup | null;
  isSharedPoolMode: boolean;
  activeLeaseExtension: string | null;
  poolBusyInfo: OmiCallSipPoolStatusPayload | null;
  isWaitingForPoolSlot: boolean;
  isConnectingPool?: boolean;
  cancelPoolWait: () => void;
  adminOmiCallEnabled: boolean;
  setAdminOmiCallEnabled: (enabled: boolean) => void;
  canUseDialpad: boolean;
  dialpadOpenTrigger: DialpadOpenTrigger | null;
  openDialpad: (customer?: DialpadPresetCustomer | null) => void;
  clearDialpadTrigger: () => void;
  attachCustomerToCurrentCall: (customer: DialpadPresetCustomer) => void;

  // Share AI analysis wrapup polling properties
  resolvedLog: SafeAny;
  setResolvedLog: (log: SafeAny) => void;
  submittingWrapup: boolean;
  setSubmittingWrapup: (submitting: boolean) => void;
}
