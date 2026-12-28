'use client';

import React, { Suspense, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Dropdown, Layout, Tag, theme, type MenuProps } from 'antd';
import {
  BarChart3,
  CalendarPlus,
  Clock3,
  EllipsisVertical,
  ExternalLink,
  LogOut,
  Menu,
  MessageSquare,
  PanelRightOpen,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import type { ResponsiveTier, SafeAny } from '@mos-lab/shared';
import { isAdminOrSuperAdminRole } from '@mos-lab/shared';
import { useMaiAgentActions, useMaiAgentState } from '../../context/MaiAgentContext';
import { AskMaiHeaderButton } from '../mai/AskMaiHeaderButton';
import HeaderLeftToolbar from './HeaderLeftToolbar';
import { HeaderOnlineStaff } from './HeaderOnlineStaff';
import HeaderRoleQuickSwitch from './HeaderRoleQuickSwitch';
import MosAppLauncher from './MosAppLauncher';
import UserProfileDropdown from './UserProfileDropdown';
import { HeaderNotificationCenter } from '../notification-center/HeaderNotificationCenter';
import { useHeaderCashFloatAction } from './useHeaderCashFloatAction';
import { HeaderActionIndicator } from '../ui/HeaderActionIndicator';
import { HeaderIconButton } from '../ui/HeaderIconButton';
import { ChatDeepLinkWatcher, type MosChatNavOptions } from './useDashboardChatShell';
import type { DashboardOnlineMember } from './useDashboardHeaderPolling';

const { Header } = Layout;

export interface DashboardHeaderBarProps {
  themeMode: 'light' | 'dark';
  onToggleTheme: () => void;
  desktopDensity: 'compact' | 'standard' | 'comfortable';
  setDesktopDensity: (density: 'compact' | 'standard' | 'comfortable') => void;
  responsiveTier: ResponsiveTier;
  user: SafeAny;
  isCvAccount: boolean;
  isImpersonating: boolean;
  routeVisibility: Record<string, boolean>;
  onlineMembers: DashboardOnlineMember[];
  workingCvCount: number;
  pendingAllocationCount: number;
  dailyCallsCount: number;
  effectiveCanAccessMosChat: boolean;
  chatDisplayMode: 'embedded' | 'tab';
  isMosChatOpen: boolean;
  mosChatUnreadCount: number;
  mosChatTaskCount: number;
  isProfileSheetOpen: boolean;
  onProfileSheetOpenChange: (open: boolean) => void;
  onToggleSidebar: () => void;
  onOpenQuickSearch: () => void;
  onOpenCvDrawer: () => void;
  onOpenBookingWizard: () => void;
  onOpenPendingAllocation: () => void;
  onOpenDailyCalls: () => void;
  onOpenTelesalesMember: (memberId: string) => void;
  onExitImpersonation: () => Promise<void>;
  onLogout: () => void;
  onAvatarUpdated: (newAvatarUrl: string) => void;
  onOpenChatWithMode: (modeOverride?: 'embedded' | 'tab', navOptions?: MosChatNavOptions) => void;
  onSetChatDisplayMode: (mode: 'embedded' | 'tab') => void;
  onToggleEmbeddedChat: () => void;
}

export const DashboardHeaderBar: React.FC<DashboardHeaderBarProps> = ({
  themeMode,
  onToggleTheme,
  desktopDensity,
  setDesktopDensity,
  responsiveTier,
  user,
  isCvAccount,
  isImpersonating,
  routeVisibility,
  onlineMembers,
  workingCvCount,
  pendingAllocationCount,
  dailyCallsCount,
  effectiveCanAccessMosChat,
  chatDisplayMode,
  isMosChatOpen,
  mosChatUnreadCount,
  mosChatTaskCount,
  isProfileSheetOpen,
  onProfileSheetOpenChange,
  onToggleSidebar,
  onOpenQuickSearch,
  onOpenCvDrawer,
  onOpenBookingWizard,
  onOpenPendingAllocation,
  onOpenDailyCalls,
  onOpenTelesalesMember,
  onExitImpersonation,
  onLogout,
  onAvatarUpdated,
  onOpenChatWithMode,
  onSetChatDisplayMode,
  onToggleEmbeddedChat,
}) => {
  const { token } = theme.useToken();
  const router = useRouter();
  const isMobileTier = responsiveTier === 'mobile';
  const compactActions = isMobileTier || responsiveTier === 'tablet';
  const [utilitiesOpen, setUtilitiesOpen] = useState(false);
  const cashFloatAction = useHeaderCashFloatAction(user);
  const maiState = useMaiAgentState();
  const maiActions = useMaiAgentActions();
  const showAskMai = maiState
    ? maiState.canAccess
    : process.env.NEXT_PUBLIC_ENABLE_GLOBAL_MAI_SIDEBAR !== 'false' && isAdminOrSuperAdminRole(user?.role);

  const onlineMenuItems: MenuProps['items'] = onlineMembers.length
    ? onlineMembers.map((member) => ({
        key: member.id || member.initials,
        label: member.name,
        onClick: () => onOpenTelesalesMember(member.id || member.initials),
      }))
    : [{ key: 'empty', label: 'Chưa thấy ai online', disabled: true }];
  const cashFloatNeedsAttention = cashFloatAction?.status === 'warning' || cashFloatAction?.status === 'error';
  const utilityMenu: MenuProps = {
    onClick: () => setUtilitiesOpen(false),
    triggerSubMenuAction: compactActions ? 'click' : 'hover',
    items: [
      ...(cashFloatAction
        ? [
            {
              key: 'cash-float',
              icon: <Wallet size={16} aria-hidden />,
              label: <span className="tabular-nums">{cashFloatAction.label}</span>,
              danger: cashFloatAction.status === 'error',
              onClick: () => router.push(cashFloatAction.href),
            },
          ]
        : []),
      ...(compactActions && !isCvAccount
        ? [
            {
              key: 'cv-schedule',
              icon: <Users size={16} aria-hidden />,
              label: (
                <span className="flex items-center justify-between gap-3">
                  <span>Lịch CV & Hàng chờ tua</span>
                  {workingCvCount > 0 && (
                    <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-500 leading-none">
                      {workingCvCount}
                    </span>
                  )}
                </span>
              ),
              onClick: onOpenCvDrawer,
            },
            {
              key: 'book-appointment',
              icon: <CalendarPlus size={16} aria-hidden />,
              label: 'Đặt lịch hẹn',
              onClick: onOpenBookingWizard,
            },
          ]
        : []),
      ...(compactActions && !isCvAccount
        ? [
            {
              key: 'online-members',
              icon: <Users size={16} aria-hidden />,
              label: 'Ai đang online',
              children: onlineMenuItems,
            },
          ]
        : []),
      ...(!isCvAccount && pendingAllocationCount > 0
        ? [
            {
              key: 'pending-allocation',
              icon: <Clock3 size={16} aria-hidden />,
              label: (
                <span className="flex items-center justify-between gap-3">
                  <span>Đợt data chờ xác nhận</span>
                  <span className="inline-flex items-center rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-amber-500 leading-none">
                    {pendingAllocationCount}
                  </span>
                </span>
              ),
              onClick: onOpenPendingAllocation,
            },
          ]
        : []),
      ...(!isCvAccount
        ? [
            {
              key: 'telesales-dashboard',
              icon: <BarChart3 size={16} aria-hidden />,
              label: 'KPI Đội Telesales',
              onClick: () => onOpenTelesalesMember('DD'),
            },
          ]
        : []),
      ...(isImpersonating
        ? [
            {
              key: 'exit-impersonation',
              icon: <LogOut size={16} aria-hidden />,
              danger: true,
              label: 'Thoát giả lập',
              onClick: onExitImpersonation,
            },
          ]
        : []),
    ],
  };

  const utilitiesTrigger = Boolean(utilityMenu.items?.length) && (
    <Dropdown
      autoFocus
      menu={utilityMenu}
      open={utilitiesOpen}
      placement={isMobileTier ? 'bottomRight' : 'bottomLeft'}
      trigger={['click']}
      onOpenChange={setUtilitiesOpen}
    >
      <HeaderActionIndicator
        variant="status"
        active={(!isCvAccount && pendingAllocationCount > 0) || cashFloatNeedsAttention}
        color={token.colorWarning}
      >
        <HeaderIconButton
          action="utilities"
          label={
            !isCvAccount && pendingAllocationCount > 0
              ? `Menu tiện ích, ${pendingAllocationCount} đợt data chờ xác nhận`
              : cashFloatNeedsAttention
                ? 'Menu tiện ích, quỹ cần xử lý'
                : 'Menu tiện ích'
          }
          icon={EllipsisVertical}
          desktopLabel={!compactActions ? 'Vận hành' : undefined}
          aria-haspopup="menu"
          aria-expanded={utilitiesOpen}
          title="Tiện ích vận hành"
          showTooltip={false}
        />
      </HeaderActionIndicator>
    </Dropdown>
  );

  return (
    <Header
      className="dashboard-header"
      style={{
        backgroundColor: token.colorBgContainer,
        backgroundImage: 'var(--mos-seasonal-header-gradient, none)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottomColor: 'var(--mos-seasonal-border, var(--mos-surface-border))',
        borderBottomStyle: 'solid',
        borderBottomWidth: 1,
      }}
    >
      <div className="dashboard-header-left">
        {isMobileTier && (
          <HeaderIconButton action="navigation" label="Mở điều hướng" icon={Menu} onClick={onToggleSidebar} />
        )}
        <MosAppLauncher
          className="dashboard-header-launcher"
          currentApp="general"
          userRole={user?.role}
          teamCodes={user?.teamCodes}
          isTrainingMentee={Boolean(user?.isTrainingMentee)}
          displayName={user?.displayName}
          unreadChatCount={mosChatUnreadCount}
          menuVisibility={routeVisibility}
          onOpenChat={() => onOpenChatWithMode()}
          onOpenProfile={() => onProfileSheetOpenChange(true)}
        />
        {!isCvAccount && (
          <HeaderIconButton
            action="quick-search"
            label="Tìm nhanh KH hoặc SĐT"
            icon={Search}
            onClick={onOpenQuickSearch}
          />
        )}
        {!isMobileTier && (
          <div role="group" aria-label="Vận hành" className="dashboard-header-work">
            <HeaderRoleQuickSwitch
              userRole={user?.role}
              teamCodes={user?.teamCodes}
              isTrainingMentee={Boolean(user?.isTrainingMentee)}
              unreadChatCount={mosChatUnreadCount}
              menuVisibility={routeVisibility}
              showConsultationAction={false}
            />

            {!compactActions && !isCvAccount && (
              <>
                <HeaderLeftToolbar onOpenCvDrawer={onOpenCvDrawer} workingCvCount={workingCvCount} />
                <HeaderIconButton
                  action="book-appointment"
                  label="Đặt lịch hẹn"
                  desktopLabel="Đặt lịch"
                  icon={CalendarPlus}
                  onClick={onOpenBookingWizard}
                />
              </>
            )}
            {utilitiesTrigger}
          </div>
        )}
      </div>
      <div className="dashboard-header-right">
        {isMobileTier && utilitiesTrigger}
        {isImpersonating && !compactActions && (
          <Tag
            className="dashboard-header-impersonation"
            title={user?.displayName}
            color="warning"
            style={{
              marginInlineEnd: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '4px 12px',
              borderRadius: '6px',
              border: '1px solid #D4A84B',
              background: themeMode === 'dark' ? '#2b2111' : '#fffbe6',
            }}
          >
            <span
              className="truncate"
              style={{ color: themeMode === 'dark' ? '#ffd666' : '#d46b08', fontSize: '13px' }}
            >
              Đang giả lập: <strong>{user?.displayName}</strong>
            </span>
            <Button
              type="primary"
              danger
              size="small"
              onClick={onExitImpersonation}
              style={{
                height: '22px',
                display: 'flex',
                alignItems: 'center',
                fontSize: '11px',
                padding: '0 8px',
              }}
            >
              Thoát
            </Button>
          </Tag>
        )}

        <Suspense fallback={null}>
          <ChatDeepLinkWatcher
            onOpenChat={({ conversationId, messageId, aiSessionId }) => {
              onOpenChatWithMode(undefined, { conversationId, messageId, aiSessionId });
            }}
          />
        </Suspense>

        {!compactActions && !isCvAccount && (
          <HeaderOnlineStaff members={onlineMembers} menuItems={onlineMenuItems} onOpenMember={onOpenTelesalesMember} />
        )}

        <div className="dashboard-header-account">
          <HeaderNotificationCenter
            themeMode={themeMode}
            onOpenChat={(convId, msgId, payload) => {
              onOpenChatWithMode(undefined, {
                conversationId: convId,
                messageId: msgId,
                openTab: (payload?.openTab as 'chat' | 'tasks' | 'pinned') || undefined,
                taskId: (payload?.taskId as string) || undefined,
              });
            }}
          />

          {effectiveCanAccessMosChat && (
            <Dropdown
              trigger={['contextMenu']}
              placement="bottomRight"
              menu={{
                items: [
                  {
                    key: 'open-embedded',
                    label: 'Mở cửa sổ nhúng (Trượt phải)',
                    icon: <PanelRightOpen size={16} />,
                    onClick: () => {
                      onSetChatDisplayMode('embedded');
                      onOpenChatWithMode('embedded');
                    },
                  },
                  {
                    key: 'open-tab',
                    label: 'Mở tab trình duyệt mới (/chat)',
                    icon: <ExternalLink size={16} />,
                    onClick: () => {
                      onSetChatDisplayMode('tab');
                      onOpenChatWithMode('tab');
                    },
                  },
                  { type: 'divider' },
                  {
                    key: 'current-mode',
                    disabled: true,
                    label: (
                      <span className="text-xs text-slate-400">
                        Mặc định: {chatDisplayMode === 'embedded' ? 'Cửa sổ nhúng' : 'Tab mới'} (Click phải để đổi)
                      </span>
                    ),
                  },
                ],
              }}
            >
              <div>
                <HeaderActionIndicator variant="count" count={mosChatUnreadCount}>
                  <HeaderIconButton
                    action="mos-chat"
                    label={
                      mosChatUnreadCount > 0
                        ? `mOS Google Chat (${chatDisplayMode === 'embedded' ? 'Nhúng' : 'Tab'} · ⌘J) · ${mosChatUnreadCount} tin chưa đọc · ${mosChatTaskCount} nhắc hẹn`
                        : `mOS Google Chat (${chatDisplayMode === 'embedded' ? 'Nhúng' : 'Tab'} · ⌘J)`
                    }
                    icon={MessageSquare}
                    tone={isMosChatOpen ? 'accent' : 'quiet'}
                    aria-pressed={isMosChatOpen}
                    onClick={() => {
                      if (chatDisplayMode === 'embedded') {
                        onToggleEmbeddedChat();
                      } else {
                        onOpenChatWithMode('tab');
                      }
                    }}
                  />
                </HeaderActionIndicator>
              </div>
            </Dropdown>
          )}

          <UserProfileDropdown
            user={user}
            isImpersonating={isImpersonating}
            onExitImpersonation={onExitImpersonation}
            desktopDensity={desktopDensity}
            setDesktopDensity={setDesktopDensity}
            onOpenTelesalesDashboard={() => onOpenTelesalesMember('DD')}
            onLogout={onLogout}
            onAvatarUpdated={onAvatarUpdated}
            themeMode={themeMode}
            onToggleTheme={onToggleTheme}
            dailyCallsCount={dailyCallsCount}
            onOpenDailyCalls={onOpenDailyCalls}
            primaryAction={
              showAskMai ? (
                <AskMaiHeaderButton
                  className="w-full"
                  isOpen={Boolean(maiState?.isOpen)}
                  themeMode={themeMode}
                  onClick={() => {
                    onProfileSheetOpenChange(false);
                    maiActions.openSidebar();
                  }}
                />
              ) : undefined
            }
            externalOpen={isProfileSheetOpen}
            onExternalOpenChange={onProfileSheetOpenChange}
          />
        </div>
      </div>
    </Header>
  );
};
