/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
export type SafeAny = any;

export type UserRole =
  | 'telesales'
  | 'manager'
  | 'admin'
  | 'super_admin'
  | 'oc'
  | 'cc'
  | 'ls'
  | 'technician'
  | 'qa'
  | 'qc'
  | 'qa_qc'
  | 'hr'
  | 'fm'
  | 'cho'
  | 'boss'
  | 'teacher'
  | 'ht'
  | 'accountant';

export type EmploymentStatus = 'ACTIVE' | 'ON_LEAVE' | 'RESIGNED';
export type ContractStatus = 'PROBATION' | 'OFFICIAL' | 'TERMINATED';

export interface StaffAuditLog {
  id: number;
  staffId: number;
  actorStaffId?: number | null;
  actorStaffName?: string | null;
  action: string;
  fieldName: string;
  oldValue?: string | null;
  newValue?: string | null;
  createdAt: string;
}

/**
 * Super Admin is an explicit role, not an email-based bypass. The identities
 * below are used only when provisioning Danny Do's canonical account.
 */
export const SUPER_ADMIN_IDENTITIES = ['admin', 'danhdo@gmail.com', 'danny.do@wingslashes.com'] as const;

export function isSuperAdminRole(role?: string | null): boolean {
  return (
    String(role || '')
      .trim()
      .toLowerCase() === 'super_admin'
  );
}

/** Super Admin inherits every ordinary Admin capability. */
export function isAdminOrSuperAdminRole(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return normalizedRole === 'admin' || normalizedRole === 'super_admin' || normalizedRole === 'superadmin';
}

export function isHrRole(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return normalizedRole === 'hr';
}

/** Admin, Super Admin, and HR can manage and view sensitive HR personnel information. */
export function isHrOrAdminRole(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return isAdminOrSuperAdminRole(normalizedRole) || normalizedRole === 'hr';
}

/** Academy Teacher & Head Teacher roles allowed to use and create mOS Calendar events. */
export function isTeacherRole(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return normalizedRole === 'teacher' || normalizedRole === 'ht';
}

/** Management roles (`manager`, `fm`, `cho`, `boss`) allowed to use and create mOS Calendar events. */
export function isManagerGroupRole(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return ['manager', 'fm', 'cho', 'boss'].includes(normalizedRole);
}

/** Roles allowed to create and manage their own/hosted mOS Calendar events by role default. */
export function canCreateCalendarEvents(role?: string | null): boolean {
  return (
    isAdminOrSuperAdminRole(role) ||
    isTeacherRole(role) ||
    isManagerGroupRole(role) ||
    normalizeCvFeatherRole(role) === 'CVL'
  );
}

export const CALENDAR_CREATE_DENIED_MESSAGE =
  'Chỉ CVL, Giáo viên, Quản lý, Admin hoặc Thư ký được ủy quyền mới có quyền tạo lịch hẹn.';

/** Roles allowed to allocate, recall, and audit Booker customer assignments. */
export function canManageCustomerAllocation(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return isAdminOrSuperAdminRole(normalizedRole) || normalizedRole === 'manager';
}

/**
 * Booker is retained as a legacy alias while staff accounts are migrated to
 * the canonical `telesales` role.
 */
export function isTelesalesRole(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return normalizedRole === 'telesales' || normalizedRole === 'booker';
}

export const CSKH_TEAM_CODES = ['BK_CS', 'BK_CONTROL'] as const;

export function isCskhRole(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return ['cs', 'cskh', 'coca', 'control'].includes(normalizedRole);
}

/**
 * LoCa is an operational customer-care workspace. Telesales can work only
 * with the customer scope enforced by the API; configuration remains guarded
 * by its own write authorization.
 */
export function canAccessLoca(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return (
    isAdminOrSuperAdminRole(normalizedRole) ||
    ['manager', 'oc', 'cc', 'cs', 'control'].includes(normalizedRole) ||
    isTelesalesRole(normalizedRole)
  );
}

export function isCanonicalSuperAdminIdentity(
  identity?: { username?: string | null; email?: string | null } | null
): boolean {
  if (!identity) return false;
  const username = String(identity.username || '')
    .trim()
    .toLowerCase();
  const email = String(identity.email || '')
    .trim()
    .toLowerCase();
  return SUPER_ADMIN_IDENTITIES.some((value) => value === username || value === email);
}

export { normalizeCvFeatherRole } from '../utils/cv-role-aliases.js';
import { normalizeCvFeatherRole } from '../utils/cv-role-aliases.js';

/**
 * Chuyên Viên (CV) and Lash Technician roles.
 * Invariant: CV accounts must be restricted from management dashboard and default to CV reports.
 */
export function isCvRole(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  if (normalizeCvFeatherRole(normalizedRole)) {
    return true;
  }
  return ['cv', 'lt', 'technician', 'ktv', 'cvl', 'cvll', 'cv_plus', 'cv_plus_plus'].includes(normalizedRole);
}

/**
 * Client Consultant (CC) roles at salon lobby.
 */
export function isCcRole(role?: string | null): boolean {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  return normalizedRole === 'cc' || normalizedRole === 'consultant';
}

/**
 * Roles / operational tiers authorized to collect Cash or POS and immediately finalize
 * an `/ios-app` checkout to `Completed` without waiting for Legacy Cashier settlement.
 * Tech tiers (`CVL`, `CVLL`, `CV`) collecting Cash/POS > 0đ stop at `PENDING_COUNTER_SETTLEMENT`
 * UNLESS they hold an `ACTIVE` Personal Cash Float wallet (`hasActiveCashFloatWallet: true`).
 */
export function canDirectlySettleCounterPayment(
  roleOrTier?: string | null,
  options?: { hasActiveCashFloatWallet?: boolean }
): boolean {
  const raw = String(roleOrTier || '').trim();
  if (!raw) return false;
  if (isCcRole(raw) || isAdminOrSuperAdminRole(raw)) return true;
  const lower = raw.toLowerCase();
  if (lower === 'cashier' || lower === 'reception') return true;
  if (
    options?.hasActiveCashFloatWallet &&
    (lower === 'cvl' || lower === 'cvll' || lower === 'cv_plus' || lower === 'cv_plus_plus')
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether the staff member belongs to the active Client Consultant (CC) team.
 */
export function hasCcTeamMembership(teamCodes?: readonly string[] | null): boolean {
  if (!Array.isArray(teamCodes) || teamCodes.length === 0) return false;
  return teamCodes.some(
    (code) =>
      String(code || '')
        .trim()
        .toUpperCase() === 'CC'
  );
}

/**
 * Strict access guard for `/ios-app` (Tư vấn & Checkout KH):
 * Invariant: Only Admin / Super Admin, CV🪶 (CVL), 🪶CV🪶 (CVLL), CC role,
 * active members of the CC team (`crm_team_members` -> `CC`),
 * OR CV currently in an active CVL Training Mentorship window (`isTrainingMentee === true`) are allowed.
 * Standard CV ('cv', 'technician', 'lt', 'ktv') without CC team membership or active Training mentorship are strictly blocked.
 */
export function canAccessIosConsultationApp(
  role?: string | null,
  teamCodes?: readonly string[] | null,
  isTrainingMentee?: boolean
): boolean {
  if (isTrainingMentee === true) return true;
  if (hasCcTeamMembership(teamCodes)) return true;
  const raw = String(role || '').trim();
  if (!raw) return false;
  if (isAdminOrSuperAdminRole(raw)) return true;
  const featherTier = normalizeCvFeatherRole(raw);
  if (featherTier === 'CVL' || featherTier === 'CVLL') return true;
  const lower = raw.toLowerCase();
  if (['cvl', 'cvll', 'cv_plus', 'cv_plus_plus'].includes(lower)) return true;
  if (isCcRole(raw)) return true;
  return false;
}

/**
 * Access guard for FM 7★ Salary Simulator (`/dashboard/fm-simulator`, `/fm-simulator`, and Career Path FM tab):
 * Allowed for Admin / Super Admin, CC, CVL (CV🪶), CVLL (🪶CV🪶), active CC team members, plus FM / CHO / Boss.
 * Standard CV / KTV / Telesales remain restricted, and P&L remains strictly Admin-only.
 */
export function canAccessFmSimulator(role?: string | null, teamCodes?: readonly string[] | null): boolean {
  if (canAccessIosConsultationApp(role, teamCodes)) return true;
  const lower = String(role || '')
    .trim()
    .toLowerCase();
  return ['fm', 'cho', 'boss'].includes(lower);
}

/**
 * Access guard for BK Telesales Booking Review & AI Coaching (`/dashboard/telesale-review`):
 * Allowed for Admin / Super Admin and BK Telesales staff (by role or `BK_TELESALES` team membership).
 * Explicitly denied for CV, CC, CSKH, and other unrelated roles.
 */
export function canAccessBkReview(role?: string | null, teamCodes?: readonly string[] | null): boolean {
  if (isAdminOrSuperAdminRole(role)) return true;
  if (isCvRole(role)) return false;
  const lower = String(role || '')
    .trim()
    .toLowerCase();
  if (lower === 'telesales' || lower === 'telesales executive' || lower === 'booker') {
    return true;
  }
  if (Array.isArray(teamCodes)) {
    return teamCodes.some((code) => {
      const normalized = String(code || '')
        .trim()
        .toUpperCase();
      return normalized === 'BK_TELESALES' || normalized === 'TELESALES';
    });
  }
  return false;
}

/**
 * Strict visibility guard for customer historical tip data (MOS-FEAT-267):
 * Only Floor Manager (`fm`), `cho`, and `admin` / `super_admin` may view a customer's
 * historical tip summary, tip transactions, or tip amounts in customer history/detail views.
 * CV, CVL, CVLL, CC, Booker/Telesales, CS, Manager, and all other roles are strictly blocked
 * to preserve an unbiased customer service experience.
 */
export function canViewCustomerTipHistory(role?: string | null): boolean {
  if (!role) return false;
  if (isAdminOrSuperAdminRole(role)) return true;
  const lower = String(role).trim().toLowerCase();
  return lower === 'fm' || lower === 'cho';
}

/** Checks if a staff role is Floor Manager (`fm` / `floor_manager`). */
export function isFmRole(role?: string | null): boolean {
  const lower = String(role || '')
    .trim()
    .toLowerCase();
  return lower === 'fm' || lower === 'floor_manager';
}

/**
 * Branch Cash Float & Sweep management guard (`CASH-001` v1.2):
 * Allowed for Admin / Super Admin (global) and Floor Manager (`fm` / `floor_manager`, scoped to own branch).
 * Strictly denied for CC, CVL, CVLL, CV, Telesales.
 */
export function canManageBranchCashFloat(role?: string | null): boolean {
  return isAdminOrSuperAdminRole(role) || isFmRole(role);
}

export const OMICALL_PEER_LEARNING_TEAM_CODES = ['BK', 'BK_TELESALES', 'BK_CS', 'BK_CONTROL'] as const;

export function hasTelesalesOrCskhTeamMembership(teamCodes?: readonly string[] | null): boolean {
  if (!Array.isArray(teamCodes) || teamCodes.length === 0) return false;
  return teamCodes.some((code) =>
    OMICALL_PEER_LEARNING_TEAM_CODES.includes(
      String(code || '')
        .trim()
        .toUpperCase() as (typeof OMICALL_PEER_LEARNING_TEAM_CODES)[number]
    )
  );
}

export function isOmicallQaReviewerRole(role?: string | null): boolean {
  if (isAdminOrSuperAdminRole(role)) return true;
  const lower = String(role || '')
    .trim()
    .toLowerCase();
  return ['manager', 'qa', 'qc', 'qa_qc'].includes(lower);
}

/**
 * Allows Admin/Manager/QA plus Telesales and CSKH staff (by role or active team membership)
 * to access OmiCall recordings and listen to each other's customer calls for peer learning.
 * CV accounts remain strictly isolated.
 */
export function canAccessOmicallPeerLearning(role?: string | null, teamCodes?: readonly string[] | null): boolean {
  if (isAdminOrSuperAdminRole(role)) return true;
  if (isCvRole(role)) return false;
  if (isOmicallQaReviewerRole(role)) return true;
  return isTelesalesRole(role) || isCskhRole(role) || hasTelesalesOrCskhTeamMembership(teamCodes);
}

export type LockedIosOperationalRole = 'CVL' | 'CVLL' | 'CC' | 'CV' | 'STORE' | 'INVENTORY';

/**
 * Resolves the effective operational role inside `/ios-app`:
 * - Non-admin accounts are strictly locked to their actual account tier (`CVL`, `CVLL`, or `CC`) and cannot spoof `?role=` query params.
 * - Staff added to the active `CC` team (e.g., Manager + CC team) operate as `'CC'` inside `/ios-app`.
 * - Only Admin / Super Admin may switch freely via `requestedRoleParam` for inspection/testing.
 */
export function resolveLockedIosRoleForUser(
  userRole?: string | null,
  requestedRoleParam?: string | null,
  teamCodes?: readonly string[] | null,
  isTrainingMentee?: boolean
): LockedIosOperationalRole {
  const raw = String(userRole || '').trim();
  const validRequested = String(requestedRoleParam || '')
    .trim()
    .toUpperCase();
  const allowedParamRoles: readonly LockedIosOperationalRole[] = ['CVL', 'CVLL', 'CC', 'CV', 'STORE', 'INVENTORY'];

  if (isAdminOrSuperAdminRole(raw)) {
    if (allowedParamRoles.includes(validRequested as LockedIosOperationalRole)) {
      return validRequested as LockedIosOperationalRole;
    }
    return 'CVL';
  }

  const featherTier = normalizeCvFeatherRole(raw);
  const lower = raw.toLowerCase();
  if (featherTier === 'CVLL' || lower === 'cvll' || lower === 'cv_plus_plus') {
    return 'CVLL';
  }
  if (featherTier === 'CVL' || lower === 'cvl' || lower === 'cv_plus') {
    return 'CVL';
  }
  if (isCcRole(raw) || hasCcTeamMembership(teamCodes)) {
    return 'CC';
  }
  if (isTrainingMentee === true) {
    return 'CVL';
  }
  return 'CVL';
}

/**
 * Resolves a staff member's canonical salon storeId for `/ios-app`:
 * - Store ID `4` (Head Office) and missing/invalid IDs fall back to `6` (Đề Thám).
 * - Only positive salon store IDs (e.g., `6` = Đề Thám, `16` = Estella Place) are returned.
 */
export function resolveAssignedSalonStoreId(storeId?: number | string | null): number {
  const numeric = Number(storeId || 0);
  if (Number.isFinite(numeric) && numeric > 0 && numeric !== 4) {
    return numeric;
  }
  return 6;
}

/**
 * Returns whether the current `/ios-app` user is permitted to switch between branches (DT / EP):
 * - Strictly restricted to Admin / Super Admin AND only when not operating in a Chuyên Viên view (CVL, CVLL, CV).
 * - Non-admin accounts (including CVL in Simulation Sandbox Mode) are locked to their assigned branch.
 */
export function canSwitchIosBranch(params: { isAdmin: boolean; iosRole?: string | null }): boolean {
  if (!params.isAdmin) return false;
  const normalized = String(params.iosRole || '')
    .trim()
    .toUpperCase();
  return normalized !== 'CVL' && normalized !== 'CVLL' && normalized !== 'CV';
}

/** Landing route used when a role has no preferred workspace or it is hidden. Open to every signed-in staff. */
export const UNIVERSAL_LANDING_ROUTE = '/dashboard/chat';

const OPERATIONS_CENTER_ROLES = ['admin', 'super_admin', 'superadmin', 'manager', 'boss', 'cho', 'fm'];

/**
 * Preferred post-login workspace per role (used only when there is no `?next=` redirect).
 * Returns `null` for roles without a preferred workspace.
 * - Management roles keep the Operations Center (/dashboard).
 * - Everyone else lands on the tool they actually work in.
 * Menu Access may still hide the preferred route; see `resolveLandingRoute` for the fallback chain.
 */
export function getPreferredLandingRoute(role?: string | null): string | null {
  const normalizedRole = String(role || '')
    .trim()
    .toLowerCase();
  if (!normalizedRole) return null;
  if (isCvRole(normalizedRole)) return '/dashboard/cv';
  if (OPERATIONS_CENTER_ROLES.includes(normalizedRole)) return '/dashboard';
  if (isTelesalesRole(normalizedRole)) return '/dashboard/telesale-target';
  if (isCcRole(normalizedRole)) return '/ios-app';
  if (['cs', 'coca', 'control'].includes(normalizedRole)) return '/dashboard/cskh';
  if (['oc', 'ls'].includes(normalizedRole)) return '/dashboard/today';
  if (['qa', 'qc', 'qa_qc'].includes(normalizedRole)) return '/dashboard/qa-shop';
  if (normalizedRole === 'hr') return '/dashboard/staff';
  if (normalizedRole === 'accountant') return '/dashboard/finance/cash-flow';
  return null;
}

/**
 * Returns the default landing route based on staff role (ignores Menu Access).
 * Roles without a preferred workspace land on the universal mOS Chat page.
 * Prefer `resolveLandingRoute` when menu visibility is available.
 */
export function getDefaultRouteForRole(role?: string | null): string {
  return getPreferredLandingRoute(role) ?? UNIVERSAL_LANDING_ROUTE;
}

export interface Staff {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  // HR System Extensions
  email?: string | null;
  phone?: string | null;
  extraPhones?: string[];
  joinedAt?: string | null;
  birthDate?: string | null;
  gender?: string | null;
  address?: string | null;
  emergencyContact?: string | null;
  emergencyPhone?: string | null;
  avatarUrl?: string | null;
  notes?: string | null;
  legacyStaffId?: number | null;
  clientStoreId?: number | null;
  lastLoginAt?: string | null;
  lastActiveAt?: string | null;
  lastOnboardingEmailSentAt?: string | null;
  omicallAutoInit?: boolean | null;
  baseSalary?: number | null;
  hourlyWage?: number | null;
  payBasis?: import('./holiday-work.js').HolidayPayBasis | null;
  seniorityOffset?: number | null;
  // Employment & Legal Info (HR Extensions - MOS-FEAT-26)
  staffCode?: string | null;
  employmentStatus?: EmploymentStatus;
  contractStatus?: ContractStatus;
  contractStartDate?: string | null;
  contractEndDate?: string | null;
  nationalId?: string | null;
  socialInsuranceNo?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  offDays?: string[] | null;
  off_days?: string[] | null;
  offDaysList?: string[] | null;
  // Department & OmiCall Access Controls
  isGrowthMember?: boolean;
  canAccessOmiCall?: boolean;
  omicallEnabled?: boolean;
  omicallHotlineMode?: string;
  omicallAccessMode?: 'DEDICATED' | 'SHARED_POOL';
  omicallPoolGroup?: 'TELESALES_POOL' | 'CSKH' | 'ADMIN' | null;
  /** Active CRM team codes (e.g. ['CC'], ['CV']) resolved from crm_team_members */
  teamCodes?: string[] | null;
  /** True when the staff member is currently an active Mentee in CVL Training Mentorship (CC-006) */
  isTrainingMentee?: boolean;
  /** Display name of the active CVL Training Mentor, if any */
  trainingMentorName?: string | null;
}

export interface SendOnboardingEmailRequest {
  emailOverride?: string;
}

export interface BulkSendOnboardingEmailRequest {
  staffIds: number[];
}

export interface SendOnboardingEmailResponse {
  success: boolean;
  message: string;
  sentTo: string;
  isMock?: boolean;
  lastOnboardingEmailSentAt?: string;
}

export interface BulkSendOnboardingEmailResponse {
  success: boolean;
  message: string;
  totalRequested: number;
  sentCount: number;
  failedCount: number;
  details: {
    staffId: number;
    displayName: string;
    email: string;
    success: boolean;
    error?: string;
  }[];
}

export interface LoginRequest {
  username?: string;
  password?: string;
}

export interface LoginResponse {
  token: string;
  user: Staff;
  resolvedOmicallAutoInit?: boolean;
  impersonation?: {
    auditId: number;
    expiresAt: string;
  };
}

export interface ImpersonationTargetItem {
  id: number;
  username: string;
  displayName: string;
  role: string;
  email?: string | null;
  staffCode?: string | null;
  avatarUrl?: string | null;
  storeCode?: string | null;
  storeName?: string | null;
}

export interface AuthState {
  token: string | null;
  user: Staff | null;
}

export interface Role {
  key: string;
  name: string;
  color: string;
  viewKPI: boolean;
  viewTeamKPI: boolean;
  manageStaff: boolean;
  omicallAutoInit: boolean;
  isSystem: boolean;
  description?: string;
  createdAt: string;
}
