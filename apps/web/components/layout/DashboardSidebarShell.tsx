'use client';

import React, { Suspense } from 'react';
import { Button, Drawer, Layout, theme } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { X } from 'lucide-react';
import { HeaderIconButton } from '../ui/HeaderIconButton';
import dayjs from 'dayjs';
import type { SafeAny } from '@mos-lab/shared';
import { SeasonalAccentStyleContext } from '../../context/SeasonalAccentContext';
import SidebarNav from './SidebarNav';

const { Sider } = Layout;

export interface DashboardSidebarShellProps {
  isMobileTier: boolean;
  collapsed: boolean;
  persistentNavWidth: number;
  isMobileNavigationOpen: boolean;
  onCloseMobileNavigation: () => void;
  onToggleSidebar: () => void;
  onRequestExpandSidebar?: () => void;
  themeMode: 'light' | 'dark';
  user: SafeAny;
  mosChatUnreadCount: number;
  bugAttentionCount?: number;
  isMosChatOpen?: boolean;
  deployedAt: string | null;
  onOpenChat: () => void;
}

export const DashboardSidebarShell: React.FC<DashboardSidebarShellProps> = ({
  isMobileTier,
  collapsed,
  persistentNavWidth,
  isMobileNavigationOpen,
  onCloseMobileNavigation,
  onToggleSidebar,
  onRequestExpandSidebar,
  themeMode,
  user,
  mosChatUnreadCount,
  bugAttentionCount = 0,
  isMosChatOpen = false,
  deployedAt,
  onOpenChat,
}) => {
  const { token } = theme.useToken();
  const seasonalStyle = React.useContext(SeasonalAccentStyleContext);

  const renderSidebarContent = (navCollapsed: boolean) => (
    <>
      <h1 className="sr-only">WINGS LASHES Management System</h1>
      <div
        className="relative flex items-center justify-center transition-all duration-200"
        style={{
          height: navCollapsed ? '44px' : '52px',
          background: token.colorBgContainer,
          borderBottom: `1px solid ${token.colorBorderSecondary}`,
          color: 'var(--mos-accent-text)',
          fontSize: navCollapsed ? '13px' : '17px',
          fontWeight: 'bold',
          letterSpacing: '1px',
        }}
      >
        {navCollapsed ? 'WL' : 'WINGS LASHES'}
        {isMobileTier && (
          <div className="absolute right-1">
            <HeaderIconButton
              action="close-navigation"
              label="Đóng điều hướng"
              icon={X}
              onClick={onCloseMobileNavigation}
            />
          </div>
        )}
      </div>
      <Suspense fallback={null}>
        <div className="sidebar-nav-scroll-region">
          <SidebarNav
            collapsed={navCollapsed}
            themeMode={themeMode}
            token={token}
            userRole={user?.role}
            teamCodes={user?.teamCodes}
            isTrainingMentee={Boolean(user?.isTrainingMentee)}
            userId={user?.id}
            userIdentity={{ username: user?.username, email: user?.email }}
            unreadChatCount={mosChatUnreadCount}
            bugAttentionCount={bugAttentionCount}
            isMosChatOpen={isMosChatOpen}
            onRequestExpandSidebar={onRequestExpandSidebar}
            onOpenChat={onOpenChat}
            onNavigate={onCloseMobileNavigation}
          />
        </div>
      </Suspense>
      {deployedAt && (
        <div
          title={`Updated: ${dayjs(deployedAt).format('DD/MM/YYYY · HH:mm')}`}
          style={{
            flexShrink: 0,
            padding: navCollapsed ? '10px 0' : '10px 12px',
            textAlign: navCollapsed ? 'center' : 'left',
            color: token.colorTextSecondary,
            borderTop: `1px solid ${token.colorBorderSecondary}`,
            fontSize: '11px',
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
        >
          {navCollapsed ? '●' : `Updated: ${dayjs(deployedAt).format('DD/MM · HH:mm')}`}
        </div>
      )}
    </>
  );

  return (
    <>
      {isMobileTier ? (
        <Drawer
          className="dashboard-mobile-nav"
          rootStyle={seasonalStyle}
          closable={false}
          open={isMobileNavigationOpen}
          onClose={onCloseMobileNavigation}
          placement="left"
          width="min(86vw, 344px)"
          styles={{
            body: {
              backgroundColor: token.colorBgContainer,
              backgroundImage: 'var(--mos-seasonal-sidebar-gradient, none)',
            },
          }}
        >
          {renderSidebarContent(false)}
        </Drawer>
      ) : (
        <Sider
          className="dashboard-sider"
          trigger={null}
          collapsible
          collapsed={collapsed}
          collapsedWidth={56}
          width={persistentNavWidth}
          suppressHydrationWarning
          style={{
            backgroundColor: 'var(--mos-surface, ' + token.colorBgContainer + ')',
            backgroundImage: 'var(--mos-seasonal-sidebar-gradient, none)',
            borderRightColor: 'var(--mos-seasonal-border, var(--mos-surface-border))',
            borderRightStyle: 'solid',
            borderRightWidth: 1,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {renderSidebarContent(collapsed)}
        </Sider>
      )}

      <div className="sidebar-toggle-container">
        <Button
          aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
          title={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
          onClick={onToggleSidebar}
          icon={
            collapsed ? <RightOutlined style={{ fontSize: '10px' }} /> : <LeftOutlined style={{ fontSize: '10px' }} />
          }
          className="sidebar-toggle-btn"
          style={{
            position: 'absolute',
            top: '10px',
            left: collapsed ? '40px' : `${persistentNavWidth - 16}px`,
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            background: token.colorBgElevated,
            border: `1px solid ${token.colorBorder}`,
            color: 'var(--mos-accent-text)',
            boxShadow: 'var(--mos-shadow)',
            cursor: 'pointer',
            transition: 'left 0.2s ease, opacity 0.2s ease, background 0.2s, transform 0.2s ease',
            zIndex: 1010,
            opacity: collapsed ? 1 : 0.72,
            pointerEvents: 'auto',
          }}
        />
      </div>
    </>
  );
};
