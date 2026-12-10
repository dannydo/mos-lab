import type { AcademySimulationRolePlay } from '@mos-lab/shared';

export const ACA_SIM_MODE_SESSION_KEY = 'mos_aca_simulation_mode_active';
export const ACA_SIM_ROLE_PLAY_SESSION_KEY = 'mos_aca_simulation_role_play';
export const ACA_SIM_INSTRUCTOR_SESSION_KEY = 'mos_aca_simulation_instructor_id';
export const ACA_SIM_TARGET_STAFF_SESSION_KEY = 'mos_aca_simulation_target_staff_id';
export const ACA_SIM_CHANGED_EVENT = 'academy-simulation:changed';

export interface AcademySimTransportState {
  enabled: boolean;
  targetStaffId: number | null;
  rolePlay: AcademySimulationRolePlay;
  rolePlayInstructorId: number | null;
}

function readSessionString(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSessionString(key: string, value: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export function getAcademySimTransportState(): AcademySimTransportState {
  if (typeof window === 'undefined') {
    return { enabled: false, targetStaffId: null, rolePlay: 'AUTO', rolePlayInstructorId: null };
  }
  const urlSim = new URLSearchParams(window.location.search).get('sim') === '1';
  const sessionEnabled = readSessionString(ACA_SIM_MODE_SESSION_KEY) === '1';
  const enabled = urlSim || sessionEnabled;
  const rawTarget = Number(readSessionString(ACA_SIM_TARGET_STAFF_SESSION_KEY) || 0);
  const rawInst = Number(readSessionString(ACA_SIM_INSTRUCTOR_SESSION_KEY) || 0);
  const rawRole = readSessionString(ACA_SIM_ROLE_PLAY_SESSION_KEY);
  const rolePlay: AcademySimulationRolePlay = rawRole === 'SALES' || rawRole === 'INSTRUCTOR' ? rawRole : 'AUTO';

  return {
    enabled,
    targetStaffId: Number.isInteger(rawTarget) && rawTarget > 0 ? rawTarget : null,
    rolePlay,
    rolePlayInstructorId: Number.isInteger(rawInst) && rawInst > 0 ? rawInst : null,
  };
}

export function setAcademySimTransportState(patch: Partial<AcademySimTransportState>) {
  const current = getAcademySimTransportState();
  const next: AcademySimTransportState = { ...current, ...patch };
  writeSessionString(ACA_SIM_MODE_SESSION_KEY, next.enabled ? '1' : null);
  writeSessionString(ACA_SIM_TARGET_STAFF_SESSION_KEY, next.targetStaffId ? String(next.targetStaffId) : null);
  writeSessionString(ACA_SIM_ROLE_PLAY_SESSION_KEY, next.rolePlay !== 'AUTO' ? next.rolePlay : null);
  writeSessionString(
    ACA_SIM_INSTRUCTOR_SESSION_KEY,
    next.rolePlayInstructorId ? String(next.rolePlayInstructorId) : null
  );
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ACA_SIM_CHANGED_EVENT, { detail: next }));
  }
  return next;
}

export function getAcademySimCacheSuffix(): string {
  const st = getAcademySimTransportState();
  if (!st.enabled) return '';
  return `sim=1&t=${st.targetStaffId || 0}&r=${st.rolePlay}&i=${st.rolePlayInstructorId || 0}`;
}

export function notifyAcademySimDataChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ACA_SIM_CHANGED_EVENT, { detail: getAcademySimTransportState() }));
  }
}
