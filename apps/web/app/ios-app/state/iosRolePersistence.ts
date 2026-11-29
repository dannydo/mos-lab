import type { IosUserRole } from './iosActorProfile';

/**
 * Admin-selected roles persisted across `/ios-app` sessions.
 * `INVENTORY` (mOS Kho QR) is intentionally excluded so visiting `/ios-app?role=INVENTORY`
 * never hijacks subsequent `/ios-app` consultation navigation.
 */
export const IOS_PERSISTABLE_ADMIN_ROLES: readonly IosUserRole[] = ['CVL', 'CVLL', 'CC', 'CV', 'STORE'];

export function readPersistedAdminIosRole(): IosUserRole | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem('mos_ios_selected_role')?.trim().toUpperCase();
    if (!raw) return null;
    if (IOS_PERSISTABLE_ADMIN_ROLES.includes(raw as IosUserRole)) {
      return raw as IosUserRole;
    }
    if (raw === 'INVENTORY') {
      window.localStorage.removeItem('mos_ios_selected_role');
    }
  } catch {
    // ignore storage errors
  }
  return null;
}
