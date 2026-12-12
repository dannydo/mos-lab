'use client';

import '../suppress-warnings';
import '../../components/layout/dashboard-shell.css';
import '../../components/layout/dashboard-antd-overrides.css';
import React, { useEffect, useState } from 'react';
import { Layout, theme } from 'antd';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import dayjs from 'dayjs';
import { isAdminOrSuperAdminRole, isCvRole } from '@mos-lab/shared';
import { useTheme } from '../../context/ThemeContext';
import { SeasonalAccentProvider } from '../../context/SeasonalAccentContext';
import { OmiCallProvider } from '../../context/OmiCallContext';
import { MaiAgentContextProvider } from '../../context/MaiAgentContext';
import { useResponsiveTier } from '../../hooks/useResponsiveTier';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { DashboardSidebarShell } from '../../components/layout/DashboardSidebarShell';
import { DashboardHeaderBar } from '../../components/layout/DashboardHeaderBar';
import { DashboardOmiCallOverlays } from '../../components/layout/DashboardOmiCallOverlays';
import { useDashboardAuthAndGuard } from '../../components/layout/useDashboardAuthAndGuard';
import { useDashboardChatShell } from '../../components/layout/useDashboardChatShell';
import { useDashboardHeaderPolling } from '../../components/layout/useDashboardHeaderPolling';
import {
  getBugReportBadgeServerSnapshot,
  getBugReportBadgeSummary,
  subscribeBugReportBadgeSummary,
} from '../../lib/bug-diagnostics';

const TelesalesDashboardModal = dynamic(() => import('../../components/TelesalesDashboardModal'), { ssr: false });
const DailyCallsDrawer = dynamic(() => import('../../components/DailyCallsDrawer'), { ssr: false });
const QuickSearchModal = dynamic(() => import('../../components/layout/QuickSearchModal'), { ssr: false });
const CustomerDetailDrawer = dynamic(() => import('../../components/CustomerDetailDrawer'), { ssr: false });
const PendingAllocationModal = dynamic(
  () => import('../../components/allocation/PendingAllocationModal').then((m) => m.PendingAllocationModal),
  { ssr: false }
);
const CvScheduleDrawer = dynamic(
  () => import('./schedule-calendar/components/CvScheduleDrawer').then((m) => m.CvScheduleDrawer),
  { ssr: false }
);
const BookingWizardDrawer = dynamic(() => import('../../components/BookingWizardDrawer'), { ssr: false });
const AvatarPromptModal = dynamic(() => import('../../components/avatar/AvatarPromptModal'), { ssr: false });
const MosGoogleChatPortal = dynamic(() => import('../../components/mos-chat/MosGoogleChatPortal'), { ssr: false });
const GlobalMaiSidebar = dynamic(
  () => import('../../components/mai/GlobalMaiSidebar').then((m) => m.GlobalMaiSidebar),
  { ssr: false }
);

const { Content } = Layout;

function useHasEverOpened(open: boolean): boolean {
  const [hasOpened, setHasOpened] = useState(open);
  useEffect(() => {
    if (open) setHasOpened(true);
  }, [open]);
  return hasOpened || open;
}

function shouldMountAvatarPrompt(
  user: { id?: number | string; avatarUrl?: string | null; avatar?: string | null } | null
): boolean {
  if (!user?.id || typeof window === 'undefined') return false;
  const rawAvatar = user.avatarUrl || user.avatar;
  const isDefaultOrMissing =
    !rawAvatar ||
    typeof rawAvatar !== 'string' ||
    rawAvatar.trim() === '' ||
    rawAvatar.includes('default-user') ||
    rawAvatar.includes('placeholder') ||
    rawAvatar.includes('default-avatar');
  if (!isDefaultOrMissing) return false;
  try {
    if (window.sessionStorage.getItem(`mos_avatar_prompt_dismissed:${user.id}`) === '1') return false;
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
  try {
    const snoozeUntilStr = window.localStorage.getItem('mos_avatar_snooze_until');
    if (snoozeUntilStr && dayjs().isBefore(dayjs(snoozeUntilStr))) return false;
  } catch {
    // Ignore storage access errors
  }
  return true;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { themeMode, toggleTheme, desktopDensity, setDesktopDensity } = useTheme();
  const { token } = theme.useToken();
  const responsiveTier = useResponsiveTier();
  const isMobileTier = responsiveTier === 'mobile';
  const isTabletTier = responsiveTier === 'tablet';
  const persistentNavWidth =
    responsiveTier === 'uhd'
      ? 248
      : responsiveTier === 'wide'
        ? 240
        : responsiveTier === 'fhd'
          ? 232
          : isTabletTier
            ? 216
            : 224;

  const [collapsed, setCollapsed] = useState(false);
  const [isMobileNavigationOpen, setIsMobileNavigationOpen] = useState(false);
  const [isDashboardVisible, setIsDashboardVisible] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [isDailyCallsOpen, setIsDailyCallsOpen] = useState(false);
  const [isProfileSheetOpen, setIsProfileSheetOpen] = useState(false);
  const [isPendingAllocationOpen, setIsPendingAllocationOpen] = useState(false);
  const [isCvDrawerOpen, setIsCvDrawerOpen] = useState(false);
  const [isBookingWizardOpen, setIsBookingWizardOpen] = useState(false);
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false);
  const [quickSearchCustomerId, setQuickSearchCustomerId] = useState<number | null>(null);
  const [isQuickSearchCustomerDetailOpen, setIsQuickSearchCustomerDetailOpen] = useState(false);
  const [cvDrawerDate, setCvDrawerDate] = useState(() => dayjs());

  const {
    user,
    loading,
    isImpersonating,
    routeVisibility,
    hasAuthenticatedUser,
    isCvAccount,
    handleAvatarUpdated,
    handleLogout,
    handleExitImpersonation,
  } = useDashboardAuthAndGuard(pathname);

  const chatShell = useDashboardChatShell(user?.role);
  const polling = useDashboardHeaderPolling(hasAuthenticatedUser, isCvAccount);

  const hasOpenedTelesales = useHasEverOpened(isDashboardVisible);
  const hasOpenedDailyCalls = useHasEverOpened(isDailyCallsOpen);
  const hasOpenedPendingAllocation = useHasEverOpened(isPendingAllocationOpen);
  const hasOpenedBookingWizard = useHasEverOpened(isBookingWizardOpen);
  const hasOpenedQuickSearch = useHasEverOpened(isQuickSearchOpen);
  const hasOpenedQuickSearchCustomerDetail = useHasEverOpened(isQuickSearchCustomerDetailOpen);
  const hasOpenedCvDrawer = useHasEverOpened(isCvDrawerOpen);
  const hasMountedAvatarPrompt = useHasEverOpened(shouldMountAvatarPrompt(user));

  const bugBadgeSummary = React.useSyncExternalStore(
    subscribeBugReportBadgeSummary,
    getBugReportBadgeSummary,
    getBugReportBadgeServerSnapshot
  );
  const bugAttentionCount = !isCvRole(user?.role)
    ? bugBadgeSummary.actionRequiredCount || bugBadgeSummary.unreadCount
    : 0;

  useEffect(() => {
    if (typeof window !== 'undefined' && !isCvAccount) {
      const params = new URLSearchParams(window.location.search);
      if (params.get('telesalesModal') === 'true' || params.get('telesales_modal') === 'true') {
        setIsDashboardVisible(true);
      }
    }
  }, [isCvAccount]);

  useEffect(() => {
    const saved = localStorage.getItem('mos_sidebar_collapsed');
    setCollapsed(saved ? saved === 'true' : isTabletTier);
  }, [isTabletTier]);

  useEffect(() => {
    setIsMobileNavigationOpen(false);
  }, [pathname]);

  const toggleSidebar = () => {
    if (isMobileTier) {
      setIsMobileNavigationOpen((open) => !open);
      return;
    }
    const nextVal = !collapsed;
    setCollapsed(nextVal);
    localStorage.setItem('mos_sidebar_collapsed', String(nextVal));
  };

  const expandSidebar = () => {
    if (isMobileTier) {
      setIsMobileNavigationOpen(true);
      return;
    }
    if (collapsed) {
      setCollapsed(false);
      localStorage.setItem('mos_sidebar_collapsed', 'false');
    }
  };

  if (loading) {
    return (
      <div
        className="flex h-screen w-screen items-center justify-center"
        style={{ background: token.colorBgLayout, color: token.colorText }}
        suppressHydrationWarning
      >
        Tải thông tin phiên đăng nhập...
      </div>
    );
  }

  return (
    <SeasonalAccentProvider>
      <OmiCallProvider>
        <MaiAgentContextProvider user={user}>
          <Layout className="dashboard-shell" style={{ minHeight: '100dvh' }} suppressHydrationWarning>
          <DashboardSidebarShell
            isMobileTier={isMobileTier}
            collapsed={collapsed}
            persistentNavWidth={persistentNavWidth}
            isMobileNavigationOpen={isMobileNavigationOpen}
            onCloseMobileNavigation={() => setIsMobileNavigationOpen(false)}
            onToggleSidebar={toggleSidebar}
            onRequestExpandSidebar={expandSidebar}
            themeMode={themeMode}
            user={user}
            mosChatUnreadCount={chatShell.mosChatUnreadCount}
            bugAttentionCount={bugAttentionCount}
            isMosChatOpen={chatShell.isMosChatOpen}
            deployedAt={polling.deployedAt}
            onOpenChat={() => chatShell.openChatWithMode()}
          />

          <Layout style={{ background: token.colorBgLayout, minWidth: 0 }}>
            <DashboardHeaderBar
              themeMode={themeMode}
              onToggleTheme={toggleTheme}
              desktopDensity={desktopDensity}
              setDesktopDensity={setDesktopDensity}
              isMobileTier={isMobileTier}
              user={user}
              isCvAccount={isCvAccount}
              isImpersonating={isImpersonating}
              routeVisibility={routeVisibility}
              onlineMembers={polling.onlineMembers}
              workingCvCount={polling.workingCvCount}
              pendingAllocationCount={polling.pendingAllocationCount}
              dailyCallsCount={polling.dailyCallsCount}
              bugAttentionCount={bugAttentionCount}
              effectiveCanAccessMosChat={chatShell.effectiveCanAccessMosChat}
              chatDisplayMode={chatShell.chatDisplayMode}
              isMosChatOpen={chatShell.isMosChatOpen}
              mosChatUnreadCount={chatShell.mosChatUnreadCount}
              mosChatTaskCount={chatShell.mosChatTaskCount}
              isProfileSheetOpen={isProfileSheetOpen}
              onProfileSheetOpenChange={setIsProfileSheetOpen}
              onToggleSidebar={toggleSidebar}
              onOpenQuickSearch={() => setIsQuickSearchOpen(true)}
              onOpenCvDrawer={() => setIsCvDrawerOpen(true)}
              onOpenBookingWizard={() => setIsBookingWizardOpen(true)}
              onOpenPendingAllocation={() => setIsPendingAllocationOpen(true)}
              onOpenDailyCalls={() => setIsDailyCallsOpen(true)}
              onOpenTelesalesMember={(memberId) => {
                setSelectedMemberId(memberId);
                setIsDashboardVisible(true);
              }}
              onExitImpersonation={handleExitImpersonation}
              onLogout={handleLogout}
              onAvatarUpdated={handleAvatarUpdated}
              onOpenChatWithMode={chatShell.openChatWithMode}
              onSetChatDisplayMode={chatShell.setAndPersistChatDisplayMode}
              onToggleEmbeddedChat={chatShell.toggleEmbeddedChat}
            />

            <Content
              className={`dashboard-content${
                pathname === '/dashboard/bug-reports' ||
                pathname?.startsWith('/dashboard/pilot-dark-lashes') ||
                pathname?.startsWith('/dashboard/telesale-target')
                  ? ' dashboard-content--full-width'
                  : ''
              }${
                pathname?.startsWith('/dashboard/telesale-target') ||
                pathname?.startsWith('/dashboard/pilot-dark-lashes')
                  ? ' dashboard-content--war-room'
                  : ''
              }`}
              style={{
                background:
                  pathname?.startsWith('/dashboard/telesale-target') ||
                  pathname?.startsWith('/dashboard/pilot-dark-lashes')
                    ? 'transparent'
                    : token.colorBgContainer,
                color: token.colorText,
              }}
            >
              {children}
            </Content>
          </Layout>

          {hasOpenedTelesales && (
            <TelesalesDashboardModal
              visible={isDashboardVisible}
              onClose={() => setIsDashboardVisible(false)}
              initialMemberId={selectedMemberId}
            />
          )}

          {hasOpenedDailyCalls && (
            <DailyCallsDrawer
              open={isDailyCallsOpen}
              onClose={() => {
                setIsDailyCallsOpen(false);
                polling.fetchDailyCallsCount();
              }}
            />
          )}

          {hasOpenedPendingAllocation && (
            <PendingAllocationModal
              open={isPendingAllocationOpen}
              onClose={() => setIsPendingAllocationOpen(false)}
              onSuccessRefresh={polling.fetchPendingAllocationsCount}
            />
          )}

          {hasOpenedBookingWizard && (
            <BookingWizardDrawer
              open={isBookingWizardOpen}
              onClose={() => setIsBookingWizardOpen(false)}
              onSuccess={() => setIsBookingWizardOpen(false)}
            />
          )}

          {hasOpenedQuickSearch && (
            <QuickSearchModal
              open={isQuickSearchOpen}
              onClose={() => setIsQuickSearchOpen(false)}
              onOpenCustomerDetail={(customer) => {
                setQuickSearchCustomerId(customer.id);
                setIsQuickSearchCustomerDetailOpen(true);
              }}
            />
          )}

          {hasOpenedQuickSearchCustomerDetail && (
            <CustomerDetailDrawer
              open={isQuickSearchCustomerDetailOpen}
              customerId={quickSearchCustomerId}
              onClose={() => setIsQuickSearchCustomerDetailOpen(false)}
            />
          )}
            <GlobalMaiSidebar />
          </Layout>
        </MaiAgentContextProvider>
        <DashboardOmiCallOverlays />
        {hasOpenedCvDrawer && (
          <CvScheduleDrawer
            open={isCvDrawerOpen}
            onClose={() => setIsCvDrawerOpen(false)}
            currentDate={cvDrawerDate}
            onDateChange={(d) => setCvDrawerDate(d)}
          />
        )}
        {hasMountedAvatarPrompt && <AvatarPromptModal currentUser={user} onAvatarUpdated={handleAvatarUpdated} />}
        {chatShell.hasEverOpenedEmbeddedChat && (hasAuthenticatedUser || isAdminOrSuperAdminRole(user?.role)) && (
          <ErrorBoundary fallback={null}>
            <MosGoogleChatPortal
              open={chatShell.isMosChatOpen}
              onOpen={() => chatShell.setIsMosChatOpen(true)}
              onClose={() => chatShell.setIsMosChatOpen(false)}
              onToggle={chatShell.toggleEmbeddedChat}
              currentUser={user}
              onAccessChange={chatShell.setCanAccessMosChat}
              targetNavigation={chatShell.targetChatNavigation}
              onUnreadCountChange={(unread, tasks) => {
                chatShell.setMosChatUnreadCount(unread);
                chatShell.setMosChatTaskCount(tasks);
              }}
            />
          </ErrorBoundary>
        )}
      </OmiCallProvider>
    </SeasonalAccentProvider>
  );
}
