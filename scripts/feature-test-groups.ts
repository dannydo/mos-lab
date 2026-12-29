// Paths outside a feature's page, plugin and component directories.
// A directory owns its descendants. Keep cross-domain libraries explicit.
export const extraScopes: Record<string, string[]> = {
  calls: ['apps/web/components/CallLogModal.test.tsx', 'apps/web/lib/call-events.test.ts'],
  customers: [
    'apps/web/components/__tests__/CustomerDetailDrawerMobile.test.tsx',
    'packages/shared/src/types/customer/customer-ownership.test.ts',
    'apps/api/src/scripts/backfill-allocation-ledger.test.ts',
  ],
  'schedule-calendar': [
    'apps/web/components/__tests__/RescheduleBookingModal.test.tsx',
    'apps/web/lib/booking-events.test.ts',
  ],
  calendar: ['packages/shared/src/utils/calendar-export.test.ts'],
  catalog: ['packages/shared/src/catalog/combo-expiry.test.ts'],
  bk: ['apps/web/components/salary-explainer/adapters/bk-salary.adapter.test.ts'],
  'ios-app': ['packages/shared/src/types/ios-app', 'packages/shared/src/utils/ios-birthday.test.ts'],
  'mos-bible': ['packages/shared/src/business-rules/mos-bible'],
  'career-path': ['packages/shared/src/types/career-progression'],
  'academy-leads': ['apps/web/lib/academy-workshop-live.test.ts'],
  'bug-reports': [
    'apps/web/lib/__tests__/bug-report-launcher.test.ts',
    'apps/web/lib/__tests__/bug-diagnostics.test.ts',
  ],
  'payroll-adjustment-lab': ['apps/api/src/safe-dev/payroll-adjustment-lab.test.ts'],
  omicall: ['apps/web/context/omicall', 'apps/web/context/__tests__/OmiCallContextFallback.test.tsx'],
  ai: [
    'apps/web/components/mai',
    'apps/web/components/voice-assistant',
    'apps/web/lib/__tests__/ai-assistant-launcher.test.ts',
  ],
  auth: [
    'apps/api/src/middlewares/auth.test.ts',
    'apps/web/lib/__tests__/impersonation.test.ts',
    'packages/shared/src/utils/phone.test.ts',
  ],
  telemetry: [
    'apps/web/lib/telemetry',
    'apps/api/src/plugins/slow-query-logger.test.ts',
    'apps/api/src/utils/logger-filter.test.ts',
  ],
  'dashboard-shell': [
    'apps/web/components/layout',
    'apps/web/components/avatar',
    'apps/web/components/theme',
    'apps/web/context/__tests__/ThemeContext.test.tsx',
    'apps/web/hooks/__tests__/useResponsiveTier.test.tsx',
    'apps/web/lib/__tests__/resolve-landing-route.test.ts',
    'apps/web/lib/__tests__/tab-notification.test.ts',
  ],
  'design-system': ['apps/web/components/ui', 'apps/web/components/icons'],
  platform: [
    'apps/api/src/plugins/cache.test.ts',
    'apps/api/src/safe-dev/runtime.test.ts',
    'apps/api/src/scripts/lib/apply-legacy-indexes.test.ts',
    'apps/web/lib/__tests__/api-base-url.test.ts',
    'apps/web/lib/api/swr-cache.test.ts',
    'apps/web/lib/date-utils.test.ts',
    'apps/web/lib/format-utils.test.ts',
    'apps/web/lib/utils/search.test.ts',
    'packages/shared/src/utils/google-workspace-link.test.ts',
  ],
};
