import { canViewCustomerTipHistory, isAdminOrSuperAdminRole } from '@mos-lab/shared';

const IOS_DOWNGRADED_TIP_PREVIEW_ROLES = new Set(['CV', 'CVL', 'CVLL', 'CC']);

/** Reads real staff role and Admin Role Switch selection (`mos_ios_selected_role`) safely from browser storage. */
export function readIosSessionRoleState(): { storedUserRole: string | null; simulatedIosRole: string | undefined } {
  if (typeof window === 'undefined') return { storedUserRole: null, simulatedIosRole: undefined };
  let storedUserRole: string | null = null;
  try {
    const raw = window.localStorage.getItem('mos_user');
    storedUserRole = raw ? (JSON.parse(raw)?.role as string | undefined) || null : null;
  } catch {
    storedUserRole = null;
  }
  let simulatedIosRole: string | undefined;
  if (isAdminOrSuperAdminRole(storedUserRole)) {
    try {
      const selected = window.localStorage.getItem('mos_ios_selected_role')?.trim();
      if (selected) simulatedIosRole = selected;
    } catch {
      simulatedIosRole = undefined;
    }
  }
  return { storedUserRole, simulatedIosRole };
}

/** Resolves effective customer tip visibility on `/ios-app`, honoring Admin Role Switch downgrades fail-closed. */
export function resolveIosCustomerTipVisibility(serverCanViewTipHistory?: boolean): boolean {
  const { storedUserRole, simulatedIosRole } = readIosSessionRoleState();
  const isAdminPreviewingOperationalRole = Boolean(
    isAdminOrSuperAdminRole(storedUserRole) &&
      simulatedIosRole &&
      IOS_DOWNGRADED_TIP_PREVIEW_ROLES.has(simulatedIosRole.toUpperCase())
  );
  if (isAdminPreviewingOperationalRole) return false;
  return Boolean(serverCanViewTipHistory ?? canViewCustomerTipHistory(storedUserRole));
}
