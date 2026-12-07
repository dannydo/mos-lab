import {
  isAdminOrSuperAdminRole,
  isCanonicalSuperAdminIdentity,
  isCskhRole,
  isTelesalesRole,
  type OmiCallAccessMode,
  type OmiCallSipPoolGroup,
} from '@mos-lab/shared';
import { OmiCallContextType } from './types';

export function resolveOmiCallUserAccess(currentUser: SafeAny) {
  const isAdmin = Boolean(
    currentUser &&
    (isAdminOrSuperAdminRole(currentUser.role) ||
      isCanonicalSuperAdminIdentity({ username: currentUser.username, email: currentUser.email }))
  );
  const teamCodes = Array.isArray(currentUser?.teamCodes) ? currentUser.teamCodes : [];
  const isGrowthMember = Boolean(
    currentUser &&
    (currentUser.isGrowthMember === true ||
      isTelesalesRole(currentUser.role) ||
      isCskhRole(currentUser.role) ||
      teamCodes.includes('BK_CS') ||
      teamCodes.includes('BK_CONTROL'))
  );
  const omicallEnabled = Boolean(
    currentUser &&
    (currentUser.omicallEnabled === true ||
      (currentUser.omicallEnabled === undefined && currentUser.canAccessOmiCall === true))
  );
  const omicallAccessMode: OmiCallAccessMode =
    currentUser?.omicallAccessMode === 'SHARED_POOL' ? 'SHARED_POOL' : 'DEDICATED';
  const omicallPoolGroup: OmiCallSipPoolGroup | null =
    currentUser?.omicallPoolGroup === 'TELESALES_POOL' ||
    currentUser?.omicallPoolGroup === 'CSKH' ||
    currentUser?.omicallPoolGroup === 'ADMIN'
      ? currentUser.omicallPoolGroup
      : null;
  const isSharedPoolMode = (omicallEnabled || isAdmin) && omicallAccessMode === 'SHARED_POOL';
  const isSimulationOnly = !isAdmin && isGrowthMember && !omicallEnabled;
  const canAccessOmiCall = isAdmin || omicallEnabled || isSimulationOnly;
  return {
    isAdmin,
    isGrowthMember,
    omicallEnabled,
    isSimulationOnly,
    canAccessOmiCall,
    omicallAccessMode,
    omicallPoolGroup,
    isSharedPoolMode,
  };
}

export const FLOATING_LAUNCHER_VISIBILITY_KEY = 'mos_omicall_floating_launcher_visible';

export function getCurrentStoredUser() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('mos_user') || localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getFloatingLauncherVisibilityKey() {
  if (typeof window === 'undefined') return FLOATING_LAUNCHER_VISIBILITY_KEY;

  try {
    const currentUser = getCurrentStoredUser();
    const identity = currentUser?.id ?? currentUser?.username;
    return identity ? `${FLOATING_LAUNCHER_VISIBILITY_KEY}:${identity}` : FLOATING_LAUNCHER_VISIBILITY_KEY;
  } catch {
    return FLOATING_LAUNCHER_VISIBILITY_KEY;
  }
}

export function readFloatingLauncherVisibility() {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(getFloatingLauncherVisibilityKey()) !== 'false';
}

export function getAdminOmiCallEnabledKey(): string {
  if (typeof window === 'undefined') return 'mos_admin_omicall_enabled';
  try {
    const currentUser = getCurrentStoredUser();
    const identity = currentUser?.id ?? currentUser?.username;
    return identity ? `mos_admin_omicall_enabled:${identity}` : 'mos_admin_omicall_enabled';
  } catch {
    return 'mos_admin_omicall_enabled';
  }
}

export function readAdminOmiCallEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(getAdminOmiCallEnabledKey()) === 'true';
}

export function getSelectedHotlineKey(): string {
  if (typeof window === 'undefined') return 'mos_omicall_selected_hotline';
  try {
    const currentUser = getCurrentStoredUser();
    const identity = currentUser?.id ?? currentUser?.username;
    return identity ? `mos_omicall_selected_hotline:${identity}` : 'mos_omicall_selected_hotline';
  } catch {
    return 'mos_omicall_selected_hotline';
  }
}

export function readSelectedHotline(): string {
  if (typeof window === 'undefined') return 'ROTATE';
  return localStorage.getItem(getSelectedHotlineKey()) || 'ROTATE';
}

export function saveSelectedHotline(hotline: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(getSelectedHotlineKey(), hotline || 'ROTATE');
}

export function getLastRotatedHotlineKey(): string {
  if (typeof window === 'undefined') return 'mos_omicall_last_rotated_hotline';
  try {
    const currentUser = getCurrentStoredUser();
    const identity = currentUser?.id ?? currentUser?.username;
    return identity ? `mos_omicall_last_rotated_hotline:${identity}` : 'mos_omicall_last_rotated_hotline';
  } catch {
    return 'mos_omicall_last_rotated_hotline';
  }
}

export function readLastRotatedHotline(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(getLastRotatedHotlineKey());
}

export function saveLastRotatedHotline(hotline: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(getLastRotatedHotlineKey(), hotline);
}

export interface OmiCallReadinessState {
  adminOmiCallEnabled: boolean;
  floatingLauncherVisible: boolean;
  omicallReady: boolean;
  shouldInit: boolean;
  syncSelectedHotline: boolean;
}

export function computeOmiCallReadinessState(params: {
  canAccessOmiCall: boolean;
  isAdmin: boolean;
  isSimulationOnly: boolean;
  isSharedPoolMode: boolean;
}): OmiCallReadinessState {
  const { canAccessOmiCall, isAdmin, isSimulationOnly, isSharedPoolMode } = params;
  if (typeof window === 'undefined' || !canAccessOmiCall) {
    return {
      adminOmiCallEnabled: false,
      floatingLauncherVisible: false,
      omicallReady: false,
      shouldInit: false,
      syncSelectedHotline: false,
    };
  }
  if (isSimulationOnly) {
    return {
      adminOmiCallEnabled: false,
      floatingLauncherVisible: readFloatingLauncherVisibility(),
      omicallReady: false,
      shouldInit: false,
      syncSelectedHotline: false,
    };
  }
  if (isSharedPoolMode) {
    const enabled = isAdmin ? readAdminOmiCallEnabled() : false;
    return {
      adminOmiCallEnabled: enabled,
      floatingLauncherVisible: isAdmin ? enabled && readFloatingLauncherVisibility() : readFloatingLauncherVisibility(),
      omicallReady: false,
      shouldInit: false,
      syncSelectedHotline: true,
    };
  }
  if (isAdmin) {
    const enabled = readAdminOmiCallEnabled();
    const autoInit = enabled && localStorage.getItem('mos_omicall_auto_init') === 'true';
    return {
      adminOmiCallEnabled: enabled,
      floatingLauncherVisible: enabled && readFloatingLauncherVisibility(),
      omicallReady: autoInit,
      shouldInit: Boolean(localStorage.getItem('mos_token') && autoInit),
      syncSelectedHotline: false,
    };
  }
  const autoInit = localStorage.getItem('mos_omicall_auto_init') === 'true';
  return {
    adminOmiCallEnabled: false,
    floatingLauncherVisible: readFloatingLauncherVisibility(),
    omicallReady: autoInit,
    shouldInit: Boolean(localStorage.getItem('mos_token') && autoInit),
    syncSelectedHotline: true,
  };
}

export const defaultOmiCallFallback: OmiCallContextType = {
  sdkLoaded: false,
  isSdkReady: false,
  sdkError: false,
  isRegistered: false,
  isTabMuted: false,
  callState: 'idle',
  callDuration: 0,
  currentCall: null,
  makeCall: async () => {},
  executeCall: async () => {},
  cancelConfirm: () => {},
  answerCall: () => {},
  rejectCall: () => {},
  hangUp: () => {},
  toggleMute: () => {},
  toggleHold: () => {},
  isMuted: false,
  isHeld: false,
  sipConfig: null,
  setCallState: () => {},
  setCurrentCall: () => {},
  isSimulated: false,
  setIsSimulated: () => {},
  audioInputDevices: [],
  audioOutputDevices: [],
  selectedAudioInputId: '',
  selectedAudioOutputId: '',
  setSelectedAudioInputId: () => {},
  setSelectedAudioOutputId: () => {},
  refreshAudioDevices: async () => {},
  omicallReady: false,
  setOmicallReady: () => {},
  floatingLauncherVisible: false,
  setFloatingLauncherVisible: () => {},
  availableHotlines: [],
  selectedHotline: 'ROTATE',
  outboundHotlineMode: 'ROTATE',
  setSelectedHotline: () => {},
  lastCallError: null,
  clearLastCallError: () => {},
  reconnectSip: () => {},
  isCallLogModalOpen: false,
  callLogCustomerInfo: null,
  openCallLogModal: () => {},
  closeCallLogModal: () => {},
  canAccessOmiCall: false,
  isGrowthMember: false,
  isAdmin: false,
  omicallEnabled: false,
  isSimulationOnly: false,
  omicallAccessMode: 'DEDICATED',
  omicallPoolGroup: null,
  isSharedPoolMode: false,
  activeLeaseExtension: null,
  poolBusyInfo: null,
  isWaitingForPoolSlot: false,
  cancelPoolWait: () => {},
  adminOmiCallEnabled: false,
  setAdminOmiCallEnabled: () => {},
  canUseDialpad: false,
  dialpadOpenTrigger: null,
  openDialpad: () => {},
  clearDialpadTrigger: () => {},
  attachCustomerToCurrentCall: () => {},
  resolvedLog: null,
  setResolvedLog: () => {},
  submittingWrapup: false,
  setSubmittingWrapup: () => {},
};
