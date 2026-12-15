import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isCvRole,
  getDefaultRouteForRole,
  isTelesalesRole,
  isCskhRole,
  canAccessIosConsultationApp,
  canDirectlySettleCounterPayment,
  canManageBranchCashFloat,
  canSwitchIosBranch,
  canViewCustomerTipHistory,
  resolveAssignedSalonStoreId,
  resolveLockedIosRoleForUser,
} from './auth.js';
import {
  resolveMenuKeysForApiPath,
  isCvAllowedPath,
  isNonAdminAllowedDashboardPath,
  resolveLandingRoute,
} from './menu-access.js';
import { canAccessTelesaleTargetExplicitly, isExplicitTelesaleTargetViewer } from './telesale-target.js';
import { canManageCompanyAssets, canRunFleetRemoteOps, canTriggerFleetJobType } from './company-assets.js';

describe('Auth Role Invariants & Routing Tests', () => {
  it('should correctly identify CV roles', () => {
    // Valid CV roles
    assert.equal(isCvRole('cv'), true);
    assert.equal(isCvRole('lt'), true);
    assert.equal(isCvRole('technician'), true);
    assert.equal(isCvRole('ktv'), true);
    assert.equal(isCvRole('CV'), true);
    assert.equal(isCvRole('LT'), true);
    assert.equal(isCvRole('Technician'), true);
    assert.equal(isCvRole(' technician '), true);

    // Non-CV roles
    assert.equal(isCvRole('admin'), false);
    assert.equal(isCvRole('super_admin'), false);
    assert.equal(isCvRole('manager'), false);
    assert.equal(isCvRole('telesales'), false);
    assert.equal(isCvRole('booker'), false);
    assert.equal(isCvRole('cc'), false);
    assert.equal(isCvRole('cs'), false);
    assert.equal(isCvRole('qa_qc'), false);
    assert.equal(isCvRole(null), false);
    assert.equal(isCvRole(undefined), false);
    assert.equal(isCvRole(''), false);
  });

  it('should correctly identify Telesales & Booker roles', () => {
    assert.equal(isTelesalesRole('telesales'), true);
    assert.equal(isTelesalesRole('booker'), true);
    assert.equal(isTelesalesRole('TELESALES'), true);
    assert.equal(isTelesalesRole('BOOKER'), true);
    assert.equal(isTelesalesRole('cv'), false);
    assert.equal(isTelesalesRole('admin'), false);
  });

  it('should correctly identify CSKH roles (cs, cskh, coca, control)', () => {
    assert.equal(isCskhRole('cs'), true);
    assert.equal(isCskhRole('cskh'), true);
    assert.equal(isCskhRole('coca'), true);
    assert.equal(isCskhRole('control'), true);
    assert.equal(isCskhRole(' CSKH '), true);
    assert.equal(isCskhRole('telesales'), false);
    assert.equal(isCskhRole('cv'), false);
    assert.equal(isCskhRole(null), false);
  });

  it('should resolve menu keys accurately for /nyc and /saved-filters API paths', () => {
    const nycKeys = resolveMenuKeysForApiPath('/api/nyc/config');
    assert.ok(nycKeys.includes('nyc-main'));
    assert.ok(nycKeys.includes('nyc-campaigns-mgmt'));

    const savedFilterKeys = resolveMenuKeysForApiPath('/api/saved-filters');
    assert.ok(savedFilterKeys.includes('nyc-main'));
    assert.ok(savedFilterKeys.includes('customers-all'));
  });

  it('should land each role in its own workspace (Operations Center only for management)', () => {
    const expected: Record<string, string> = {
      cv: '/dashboard/cv',
      lt: '/dashboard/cv',
      technician: '/dashboard/cv',
      ktv: '/dashboard/cv',
      cvl: '/dashboard/cv',
      cvll: '/dashboard/cv',
      admin: '/dashboard',
      super_admin: '/dashboard',
      manager: '/dashboard',
      boss: '/dashboard',
      cho: '/dashboard',
      fm: '/dashboard',
      telesales: '/dashboard/telesale-target',
      booker: '/dashboard/telesale-target',
      cc: '/ios-app',
      consultant: '/ios-app',
      cs: '/dashboard/cskh',
      coca: '/dashboard/cskh',
      control: '/dashboard/cskh',
      oc: '/dashboard/today',
      ls: '/dashboard/today',
      qa: '/dashboard/qa-shop',
      qc: '/dashboard/qa-shop',
      qa_qc: '/dashboard/qa-shop',
      hr: '/dashboard/staff',
      accountant: '/dashboard/finance/cash-flow',
    };
    for (const [role, route] of Object.entries(expected)) {
      assert.equal(getDefaultRouteForRole(role), route, role);
    }
    assert.equal(getDefaultRouteForRole(' TELESALES '), '/dashboard/telesale-target');
    // Unknown / missing roles never fall into the Operations Center
    assert.equal(getDefaultRouteForRole('new_role'), '/dashboard/chat');
    assert.equal(getDefaultRouteForRole(null), '/dashboard/chat');
    assert.equal(getDefaultRouteForRole(undefined), '/dashboard/chat');
  });

  it('resolveLandingRoute respects Menu Access and falls back safely', () => {
    // Visibility not loaded / admin -> preferred route as-is
    assert.equal(resolveLandingRoute({ role: 'telesales' }), '/dashboard/telesale-target');
    assert.equal(resolveLandingRoute({ role: 'admin', menuVisibility: { dashboard: false } }), '/dashboard');
    // Preferred route visible
    assert.equal(
      resolveLandingRoute({ role: 'cs', menuVisibility: { 'cs-hub': true, today: true } }),
      '/dashboard/cskh'
    );
    // Preferred route hidden -> first allowed menu entry (menu order)
    assert.equal(
      resolveLandingRoute({ role: 'cs', menuVisibility: { 'cs-hub': false, today: true, kpi: true } }),
      '/dashboard/today'
    );
    // Unknown role -> first allowed menu entry
    assert.equal(resolveLandingRoute({ role: 'new_role', menuVisibility: { kpi: true } }), '/dashboard/kpi');
    // Nothing allowed -> universal chat
    assert.equal(resolveLandingRoute({ role: 'hr', menuVisibility: { today: false } }), '/dashboard/chat');
    assert.equal(resolveLandingRoute({ role: 'new_role' }), '/dashboard/chat');
    // CC always gets /ios-app regardless of menu visibility
    assert.equal(resolveLandingRoute({ role: 'cc', menuVisibility: { today: true } }), '/ios-app');
  });

  it('should strictly lock /ios-app access to only CVL, CVLL, CC, and Admin/SuperAdmin', () => {
    // Allowed roles
    assert.equal(canAccessIosConsultationApp('admin'), true);
    assert.equal(canAccessIosConsultationApp('super_admin'), true);
    assert.equal(canAccessIosConsultationApp('cvl'), true);
    assert.equal(canAccessIosConsultationApp('CV🪶'), true);
    assert.equal(canAccessIosConsultationApp('cvll'), true);
    assert.equal(canAccessIosConsultationApp('🪶CV🪶'), true);
    assert.equal(canAccessIosConsultationApp('cc'), true);
    assert.equal(canAccessIosConsultationApp('consultant'), true);

    // Strictly blocked roles (including standard CV, Manager, FM, CHO, BOSS, Telesales, CS)
    assert.equal(canAccessIosConsultationApp('cv'), false);
    assert.equal(canAccessIosConsultationApp('technician'), false);
    assert.equal(canAccessIosConsultationApp('lt'), false);
    assert.equal(canAccessIosConsultationApp('ktv'), false);
    assert.equal(canAccessIosConsultationApp('manager'), false);
    assert.equal(canAccessIosConsultationApp('fm'), false);
    assert.equal(canAccessIosConsultationApp('cho'), false);
    assert.equal(canAccessIosConsultationApp('boss'), false);
    assert.equal(canAccessIosConsultationApp('telesales'), false);
    assert.equal(canAccessIosConsultationApp('cs'), false);
    assert.equal(canAccessIosConsultationApp('qa_qc'), false);

    // Allowed via active CC team membership (e.g. Manager added to CC team)
    assert.equal(canAccessIosConsultationApp('manager', ['CC']), true);
    assert.equal(canAccessIosConsultationApp('manager', ['cc']), true);
    assert.equal(canAccessIosConsultationApp('manager', ['GROWTH']), false);
    assert.equal(resolveLockedIosRoleForUser('manager', 'CVL', ['CC']), 'CC');
    assert.equal(resolveLockedIosRoleForUser('manager', undefined, ['CC']), 'CC');

    // Lock role param to account role for non-admins
    assert.equal(resolveLockedIosRoleForUser('cvl', 'CVLL'), 'CVL');
    assert.equal(resolveLockedIosRoleForUser('cvl', 'CC'), 'CVL');
    assert.equal(resolveLockedIosRoleForUser('cvll', 'CC'), 'CVLL');
    assert.equal(resolveLockedIosRoleForUser('cc', 'CVL'), 'CC');
    assert.equal(resolveLockedIosRoleForUser('admin', 'CVLL'), 'CVLL');
    assert.equal(resolveLockedIosRoleForUser('super_admin', 'CC'), 'CC');

    // Counter settlement permission: CC / Admin / Cashier settle Cash/POS straight to Completed; CVL / CVLL stop at counter
    assert.equal(canDirectlySettleCounterPayment('CC'), true);
    assert.equal(canDirectlySettleCounterPayment('cc'), true);
    assert.equal(canDirectlySettleCounterPayment('consultant'), true);
    assert.equal(canDirectlySettleCounterPayment('ADMIN'), true);
    assert.equal(canDirectlySettleCounterPayment('super_admin'), true);
    assert.equal(canDirectlySettleCounterPayment('cashier'), true);
    assert.equal(canDirectlySettleCounterPayment('reception'), true);
    assert.equal(canDirectlySettleCounterPayment('CVL'), false);
    assert.equal(canDirectlySettleCounterPayment('CVLL'), false);
    assert.equal(canDirectlySettleCounterPayment('CVL', { hasActiveCashFloatWallet: true }), true);
    assert.equal(canDirectlySettleCounterPayment('CVLL', { hasActiveCashFloatWallet: true }), true);
    assert.equal(canDirectlySettleCounterPayment('CV', { hasActiveCashFloatWallet: true }), false);
    assert.equal(canDirectlySettleCounterPayment('CV'), false);
    assert.equal(canDirectlySettleCounterPayment(null), false);
  });

  it('should enforce Zero-Trust Admin-Only default on unregistered APIs and paths', () => {
    assert.deepEqual(resolveMenuKeysForApiPath('/api/brand-new-unregistered-feature'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cskh-24h/report'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cskh-24h/visits'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.equal(
      isNonAdminAllowedDashboardPath(
        '/dashboard/cskh-24h',
        { 'cs-hub': true, cs: true, bk: true, dashboard: true },
        'cs'
      ),
      false
    );
    assert.equal(
      isNonAdminAllowedDashboardPath('/dashboard/cskh-24h', { 'cs-hub': true, cs: true }, 'telesales'),
      false
    );
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/cskh-24h', {}, 'admin'), true);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/cskh-24h', {}, 'super_admin'), true);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cash-float/my/wallet'), ['__SESSION_ALLOWED__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cash-float/admin/overview'), ['__SESSION_ALLOWED__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cash-float/admin/settings'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cash-float/admin/scheduler/run'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/daily-reconciliation/day'), ['finance-daily-reconciliation']);
    assert.equal(
      isNonAdminAllowedDashboardPath('/dashboard/finance/daily-reconciliation', { dashboard: true }, 'fm'),
      false
    );
    assert.equal(
      isNonAdminAllowedDashboardPath(
        '/dashboard/finance/daily-reconciliation',
        { dashboard: true, 'finance-daily-reconciliation': true },
        'fm'
      ),
      true
    );
    assert.equal(canManageBranchCashFloat('fm'), true);
    assert.equal(canManageBranchCashFloat('admin'), true);
    assert.equal(canManageBranchCashFloat('cc'), false);
    assert.equal(canManageBranchCashFloat('cvl'), false);
    // Standard CV / LT without training mentorship stays blocked, while active Training Mentee gets /ios-app & cash float
    assert.equal(canAccessIosConsultationApp('lt', [], false), false);
    assert.equal(canAccessIosConsultationApp('lt', [], true), true);
    assert.equal(resolveLockedIosRoleForUser('lt', undefined, [], true), 'CVL');
    assert.equal(isCvAllowedPath('/ios-app', undefined, 'lt', [], false), false);
    assert.equal(isCvAllowedPath('/ios-app', undefined, 'lt', [], true), true);
    assert.equal(isCvAllowedPath('/dashboard/my-cash-float', undefined, 'lt', [], false), false);
    assert.equal(isCvAllowedPath('/dashboard/my-cash-float', undefined, 'lt', [], true), true);
    assert.equal(isNonAdminAllowedDashboardPath('/ios-app', { cv: true }, 'lt', [], true), true);

    assert.equal(isCvAllowedPath('/ios-app', undefined, 'cv'), false);
    assert.equal(isCvAllowedPath('/ios-app', undefined, 'cvl'), true);
    assert.equal(isCvAllowedPath('/ios-app', undefined, 'cvll'), true);
    assert.equal(isCvAllowedPath('/dashboard/lobby-consulting', undefined, 'cv'), false);
    assert.equal(isCvAllowedPath('/dashboard/lobby-consulting', undefined, 'cvl'), true);
    assert.equal(isCvAllowedPath('/dashboard/lobby-consulting', undefined, 'cvll'), true);
    assert.equal(isCvAllowedPath('/dashboard/lobby-consulting', undefined, 'lt', [], true), true);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/lobby-consulting', { dashboard: true }, 'cc'), true);
    assert.equal(
      isNonAdminAllowedDashboardPath('/dashboard/lobby-consulting', { dashboard: true }, 'telesales'),
      false
    );
    assert.equal(isNonAdminAllowedDashboardPath('/lobby-consulting', { dashboard: true }, 'cvl'), true);
    assert.equal(isNonAdminAllowedDashboardPath('/lobby-consulting', { dashboard: true }, 'cv'), false);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/my-cash-float', { dashboard: true }, 'cc'), true);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/my-cash-float', { dashboard: true }, 'cvl'), true);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/my-cash-float', { dashboard: true }, 'cv'), false);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/my-cash-float', { dashboard: true }, 'telesales'), false);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/finance/cash-float', { dashboard: true }, 'fm'), true);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/finance/cash-float', { dashboard: true }, 'cc'), false);
    assert.equal(
      isNonAdminAllowedDashboardPath('/dashboard/brand-new-unregistered-page', { dashboard: true }, 'cc'),
      false
    );
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/cc', { cc: true }, 'cc'), true);

    // Dynamic campaign detail operational workspaces vs admin campaign management:
    // Telesales with 'nyc-main' or 'my-customers' is allowed into individual campaign workspaces
    assert.equal(
      isNonAdminAllowedDashboardPath(
        '/dashboard/nyc/campaigns/hoi-sinh-mi',
        { 'nyc-main': true, 'nyc-campaigns-mgmt': false },
        'telesales'
      ),
      true
    );
    // Telesales without 'nyc-campaigns-mgmt' is strictly blocked from the campaign management config page
    assert.equal(
      isNonAdminAllowedDashboardPath(
        '/dashboard/nyc/campaigns',
        { 'nyc-main': true, 'nyc-campaigns-mgmt': false },
        'telesales'
      ),
      false
    );
    // Standard CV is blocked from all campaigns
    assert.equal(
      isNonAdminAllowedDashboardPath('/dashboard/nyc/campaigns/hoi-sinh-mi', { cv: true, 'career-path': true }, 'cv'),
      false
    );
  });

  it('locks non-admin iOS branch switching & normalizes Head Office storeId=4 to Đề Thám (6) (MOS-BUG-237)', () => {
    assert.equal(resolveAssignedSalonStoreId(6), 6);
    assert.equal(resolveAssignedSalonStoreId(16), 16);
    assert.equal(resolveAssignedSalonStoreId(4), 6);
    assert.equal(resolveAssignedSalonStoreId(0), 6);
    assert.equal(resolveAssignedSalonStoreId(null), 6);

    assert.equal(canSwitchIosBranch({ isAdmin: false, iosRole: 'CVL' }), false);
    assert.equal(canSwitchIosBranch({ isAdmin: false, iosRole: 'CVLL' }), false);
    assert.equal(canSwitchIosBranch({ isAdmin: false, iosRole: 'CC' }), false);
    assert.equal(canSwitchIosBranch({ isAdmin: true, iosRole: 'CVL' }), false);
    assert.equal(canSwitchIosBranch({ isAdmin: true, iosRole: 'CVLL' }), false);
    assert.equal(canSwitchIosBranch({ isAdmin: true, iosRole: 'CV' }), false);
    assert.equal(canSwitchIosBranch({ isAdmin: true, iosRole: 'CC' }), true);
    assert.equal(canSwitchIosBranch({ isAdmin: true, iosRole: 'STORE' }), true);
  });

  it('restricts customer tip history visibility strictly to FM, CHO, and Admin/SuperAdmin (MOS-FEAT-267)', () => {
    // Allowed roles
    assert.equal(canViewCustomerTipHistory('fm'), true);
    assert.equal(canViewCustomerTipHistory('FM'), true);
    assert.equal(canViewCustomerTipHistory('cho'), true);
    assert.equal(canViewCustomerTipHistory('CHO'), true);
    assert.equal(canViewCustomerTipHistory('admin'), true);
    assert.equal(canViewCustomerTipHistory('super_admin'), true);
    assert.equal(canViewCustomerTipHistory('superadmin'), true);

    // Blocked roles (CV, CVL, CVLL, CC, Telesales/Booker, CS, Manager, Boss, HR, QA, empty)
    assert.equal(canViewCustomerTipHistory('cv'), false);
    assert.equal(canViewCustomerTipHistory('cvl'), false);
    assert.equal(canViewCustomerTipHistory('CV🪶'), false);
    assert.equal(canViewCustomerTipHistory('cvll'), false);
    assert.equal(canViewCustomerTipHistory('🪶CV🪶'), false);
    assert.equal(canViewCustomerTipHistory('technician'), false);
    assert.equal(canViewCustomerTipHistory('cc'), false);
    assert.equal(canViewCustomerTipHistory('consultant'), false);
    assert.equal(canViewCustomerTipHistory('telesales'), false);
    assert.equal(canViewCustomerTipHistory('booker'), false);
    assert.equal(canViewCustomerTipHistory('cs'), false);
    assert.equal(canViewCustomerTipHistory('control'), false);
    assert.equal(canViewCustomerTipHistory('manager'), false);
    assert.equal(canViewCustomerTipHistory('boss'), false);
    assert.equal(canViewCustomerTipHistory('hr'), false);
    assert.equal(canViewCustomerTipHistory(null), false);
    assert.equal(canViewCustomerTipHistory(undefined), false);
    assert.equal(canViewCustomerTipHistory(''), false);

    // Customer detail read routes allow Today/Schedule/Customers menu scopes
    const detailKeys = resolveMenuKeysForApiPath('/api/customers/33732/summary');
    assert.equal(detailKeys.includes('today'), true);
    assert.equal(detailKeys.includes('customers-all'), true);

    // Ownership lookup shares customer search menu permissions
    const ownershipLookupKeys = resolveMenuKeysForApiPath('/api/customers/ownership-lookup');
    assert.equal(ownershipLookupKeys.includes('my-customers'), true);
    assert.equal(ownershipLookupKeys.includes('customers-all'), true);
    assert.equal(ownershipLookupKeys.includes('telesale-target'), true);
  });

  it('allows explicit Telesale Target viewer Đẫm Ti on /dashboard/telesale-target without leaking related routes', () => {
    assert.equal(isExplicitTelesaleTargetViewer({ username: 'tamnguyen05011992@gmail.com' }), true);
    assert.equal(isExplicitTelesaleTargetViewer({ email: 'TAMNGUYEN05011992@GMAIL.COM' }), true);
    assert.equal(isExplicitTelesaleTargetViewer({ username: 'vy.dao@wingslashes.com' }), false);
    assert.equal(isExplicitTelesaleTargetViewer(null), false);

    assert.equal(canAccessTelesaleTargetExplicitly({ role: 'admin', username: 'other@wingslashes.com' }), true);
    assert.equal(canAccessTelesaleTargetExplicitly({ role: 'manager', username: 'tamnguyen05011992@gmail.com' }), true);
    assert.equal(canAccessTelesaleTargetExplicitly({ role: 'manager', username: 'vy.dao@wingslashes.com' }), false);

    assert.equal(
      isNonAdminAllowedDashboardPath(
        '/dashboard/telesale-target',
        { 'telesale-target': false, 'telesale-review': false },
        'manager',
        [],
        false,
        { username: 'tamnguyen05011992@gmail.com' }
      ),
      true
    );
    assert.equal(
      isNonAdminAllowedDashboardPath('/dashboard/telesale-target', { 'telesale-target': false }, 'manager', [], false, {
        username: 'vy.dao@wingslashes.com',
      }),
      false
    );
    assert.equal(
      isNonAdminAllowedDashboardPath(
        '/dashboard/telesale-review',
        { 'telesale-target': false, 'telesale-review': false },
        'manager',
        [],
        false,
        { username: 'tamnguyen05011992@gmail.com' }
      ),
      false
    );
    assert.equal(
      isNonAdminAllowedDashboardPath(
        '/dashboard/telesale-competency',
        { 'telesale-competency': false },
        'manager',
        [],
        false,
        { username: 'tamnguyen05011992@gmail.com' }
      ),
      false
    );
  });

  it('locks Customer Care 24h (/dashboard/customer-care-24h & /api/customer-care-24h/*) strictly to Admin/SuperAdmin (UI-010)', () => {
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/customer-care-24h', {}, 'admin'), true);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/customer-care-24h', {}, 'super_admin'), true);
    for (const role of ['cs', 'cskh', 'manager', 'telesales', 'cc', 'cv']) {
      assert.equal(
        isNonAdminAllowedDashboardPath(
          '/dashboard/customer-care-24h',
          { 'customer-care-24h': true, 'cs-hub': true, dashboard: true },
          role
        ),
        false,
        `Expected /dashboard/customer-care-24h to be blocked for role ${role}`
      );
    }
    assert.deepEqual(resolveMenuKeysForApiPath('/api/customer-care-24h/dashboard'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/customer-care-24h/workstation/next'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/customer-care-24h/settings'), ['__ADMIN_ONLY_DEFAULT__']);
  });

  it('enforces 2-tier permissions for Company Assets & Office Fleet (/dashboard/company-assets & /api/company-assets)', () => {
    assert.equal(canManageCompanyAssets('admin'), true);
    assert.equal(canManageCompanyAssets('super_admin'), true);
    assert.equal(canManageCompanyAssets('hr'), true);
    for (const role of ['telesales', 'cc', 'cs', 'manager', 'cv', 'technician']) {
      assert.equal(canManageCompanyAssets(role), false);
    }

    assert.equal(canRunFleetRemoteOps('admin'), true);
    assert.equal(canRunFleetRemoteOps('super_admin'), true);
    assert.equal(canRunFleetRemoteOps('hr'), false);

    assert.equal(canTriggerFleetJobType('hr', 'SYNC_STAFF'), true);
    assert.equal(canTriggerFleetJobType('hr', 'LOCK_SCREEN'), false);
    assert.equal(canTriggerFleetJobType('hr', 'RESET_PASSWORD'), false);
    assert.equal(canTriggerFleetJobType('hr', 'WEEKLY_UPDATE'), false);
    assert.equal(canTriggerFleetJobType('admin', 'LOCK_SCREEN'), true);

    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/company-assets', {}, 'admin'), true);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/company-assets', {}, 'super_admin'), true);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/company-assets', {}, 'hr'), true);
    assert.equal(isNonAdminAllowedDashboardPath('/dashboard/company-assets', { 'company-assets': true }, 'hr'), true);
    for (const role of ['cv', 'technician', 'telesales', 'cc', 'cs']) {
      assert.equal(
        isNonAdminAllowedDashboardPath('/dashboard/company-assets', {}, role),
        false,
        `Expected /dashboard/company-assets blocked for ${role}`
      );
    }
    assert.deepEqual(resolveMenuKeysForApiPath('/api/company-assets/summary'), ['company-assets']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/company-assets/jobs'), ['company-assets']);
  });
});
