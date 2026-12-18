'use client';

import React from 'react';
import { Tooltip } from 'antd';
import {
  ShieldCheck,
  FolderKanban,
  Plus,
  X,
  Search,
  Inbox,
  Mail,
  Hash,
  AlarmClock,
  ChevronDown,
  Rows2,
  Rows3,
} from 'lucide-react';
import type {
  MosChatConversation,
  MosChatTaskItem,
  MosChatUserSidebarPrefs,
  MosChatAccessConfig,
  MosChatPresenceStatus,
  SafeAny,
} from '@mos-lab/shared';
import type { MosChatActiveSubtab } from '../types/mos-chat-types';
import { formatCompactBadgeCount, type MosChatSidebarDensity } from '../utils/sidebar-display-helpers';
import MosAppLauncher from '../../layout/MosAppLauncher';

export interface MosChatSidebarHeaderProps {
  standalone?: boolean;
  isMobile: boolean;
  setMobileActiveView: (v: 'inbox' | 'conversation' | 'thread') => void;
  presence: MosChatPresenceStatus;
  setPresence: React.Dispatch<React.SetStateAction<MosChatPresenceStatus>>;
  currentUser: SafeAny;
  isDannyAccount: boolean;
  accessConfig: MosChatAccessConfig;
  userPrefs: MosChatUserSidebarPrefs;
  onOpenAccessConfigModal: () => void;
  onOpenSidebarCustomizeModal: (tab: 'sections' | 'conversations') => void;
  onOpenNewRoomModal: (type?: 'space' | 'dm') => void;
  onClose?: () => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  sidebarFilter: 'all' | 'unread' | 'spaces';
  setSidebarFilter: (f: 'all' | 'unread' | 'spaces') => void;
  activeSubtab: MosChatActiveSubtab;
  setActiveSubtab: (t: MosChatActiveSubtab) => void;
  sidebarDensity?: MosChatSidebarDensity;
  onChangeSidebarDensity?: (density: MosChatSidebarDensity) => void;
  visibleConversations: MosChatConversation[];
  uniqueTasks: MosChatTaskItem[];
  getEffectiveUnreadCount: (conv: MosChatConversation) => number;
  renderUserAvatarNode: (opts: SafeAny) => React.ReactNode;
  isDark?: boolean;
  token: SafeAny;
  surfaceBg: string;
  surfaceRaised: string;
  borderColor: string;
  accentColor?: string;
}

export const MosChatSidebarHeader: React.FC<MosChatSidebarHeaderProps> = ({
  standalone = false,
  isMobile,
  setMobileActiveView,
  presence,
  setPresence,
  currentUser,
  isDannyAccount,
  accessConfig,
  userPrefs,
  onOpenAccessConfigModal,
  onOpenSidebarCustomizeModal,
  onOpenNewRoomModal,
  onClose,
  searchQuery,
  setSearchQuery,
  sidebarFilter,
  setSidebarFilter,
  activeSubtab,
  setActiveSubtab,
  sidebarDensity = 'comfortable',
  onChangeSidebarDensity,
  visibleConversations,
  uniqueTasks,
  getEffectiveUnreadCount,
  renderUserAvatarNode,
  isDark = true,
  token,
  surfaceBg,
  surfaceRaised,
  borderColor,
  accentColor = '#d4a84b',
}) => {
  const unreadTotal = visibleConversations.reduce((s, c) => {
    if ((userPrefs.mutedIds || []).includes(c.id)) return s;
    return s + getEffectiveUnreadCount(c);
  }, 0);
  const openTasksCount = uniqueTasks.filter((t) => !t.done && !t.archived).length;

  const isAllActive = sidebarFilter === 'all' && activeSubtab !== 'tasks';
  const isUnreadActive = sidebarFilter === 'unread' && activeSubtab !== 'tasks';
  const isSpacesActive = sidebarFilter === 'spaces' && activeSubtab !== 'tasks';
  const isTasksActive = activeSubtab === 'tasks';
  const isCompact = sidebarDensity === 'compact';

  const activeTabShadow = isDark
    ? '0 1px 2px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(255, 255, 255, 0.08)'
    : '0 1px 2px rgba(15, 23, 42, 0.08), inset 0 0 0 1px rgba(15, 23, 42, 0.08)';

  return (
    <div
      className="px-3 pt-2.5 pb-2.5 flex flex-col gap-2"
      style={{
        borderBottom: `1px solid ${borderColor}`,
      }}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <MosAppLauncher
            currentApp="chat"
            userRole={currentUser?.role}
            teamCodes={currentUser?.teamCodes}
            displayName={currentUser?.displayName}
            onAfterNavigate={standalone ? undefined : () => onClose?.()}
            shape="rounded"
          />
          <Tooltip title="Đổi trạng thái: Đang hoạt động / Không làm phiền (Tắt chuông)">
            <button
              type="button"
              onClick={() => setPresence((p) => (p === 'active' ? 'dnd' : 'active'))}
              className="inline-flex items-center gap-1.5 h-8 pl-1.5 pr-2.5 rounded-full text-[12px] font-medium cursor-pointer min-w-0 hover:brightness-105 transition-all"
              style={{
                background: surfaceRaised,
                border: `1px solid ${borderColor}`,
                color: token.colorText,
              }}
            >
              {renderUserAvatarNode({
                staffId: currentUser?.id || 'me',
                name: currentUser?.displayName || currentUser?.username || 'Danny Do',
                username: currentUser?.username,
                rawAvatar: currentUser?.avatarUrl || currentUser?.avatar,
                bgColor: '#d4a84b',
                sizeClass: 'w-5 h-5',
                textSizeClass: 'text-[9.5px]',
              })}
              <span
                className="inline-block w-2 h-2 rounded-full shrink-0"
                style={{ background: presence === 'active' ? '#22c55e' : '#ef4444' }}
              />
              <span className="truncate mos-sidebar-presence-label">
                {presence === 'active' ? 'Đang hoạt động' : 'Không làm phiền'}
              </span>
              <ChevronDown size={13} className="shrink-0 opacity-70" />
            </button>
          </Tooltip>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isDannyAccount && (
            <Tooltip title="Phân quyền Đội nhóm & Cá nhân vào mOS Chat">
              <button
                type="button"
                aria-label="Phân quyền Đội nhóm & Cá nhân vào mOS Chat"
                onClick={onOpenAccessConfigModal}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer shrink-0 transition-colors hover:brightness-110"
                style={{
                  background:
                    accessConfig.allowAllStaff ||
                    accessConfig.allowedGroupKeys.length > 0 ||
                    accessConfig.allowedStaffIds.length > 0
                      ? 'rgba(139, 92, 246, 0.16)'
                      : surfaceRaised,
                  border: `1px solid ${borderColor}`,
                  color: '#a78bfa',
                }}
              >
                <ShieldCheck size={15} />
              </button>
            </Tooltip>
          )}

          <Tooltip title="Tuỳ chỉnh danh sách cá nhân (Mục tuỳ chỉnh / Ghim / Ẩn - Giống Google Chat Workspace)">
            <button
              type="button"
              aria-label="Tuỳ chỉnh danh sách cá nhân"
              onClick={() => onOpenSidebarCustomizeModal('sections')}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer shrink-0 transition-colors hover:brightness-110"
              style={{
                background:
                  (userPrefs.customSections?.length || 0) > 0 ||
                  (userPrefs.pinnedIds?.length || 0) > 0 ||
                  (userPrefs.hiddenIds?.length || 0) > 0
                    ? 'rgba(212, 168, 75, 0.16)'
                    : surfaceRaised,
                border: `1px solid ${borderColor}`,
                color:
                  (userPrefs.customSections?.length || 0) > 0 ||
                  (userPrefs.pinnedIds?.length || 0) > 0 ||
                  (userPrefs.hiddenIds?.length || 0) > 0
                    ? accentColor
                    : token.colorTextSecondary,
              }}
            >
              <FolderKanban size={15} />
            </button>
          </Tooltip>

          <Tooltip title="Tạo cuộc trò chuyện hoặc Space mới">
            <button
              type="button"
              aria-label="Tạo cuộc trò chuyện hoặc Space mới"
              onClick={() => onOpenNewRoomModal()}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer shrink-0 transition-colors hover:brightness-110"
              style={{
                background: surfaceRaised,
                border: `1px solid ${borderColor}`,
                color: token.colorTextSecondary,
              }}
            >
              <Plus size={16} />
            </button>
          </Tooltip>

          {isMobile && (
            <button
              type="button"
              aria-label="Đóng mOS Chat"
              onClick={onClose}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer shrink-0 transition-colors"
              style={{
                background: surfaceRaised,
                border: `1px solid ${borderColor}`,
                color: token.colorTextSecondary,
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Search Input + Density Toggle */}
      <div className="flex items-center gap-1.5">
        <div
          className="flex-1 min-w-0 flex items-center gap-2 px-2.5 h-8 rounded-lg transition-colors focus-within:ring-1 focus-within:ring-amber-400/50"
          style={{ background: surfaceRaised, border: `1px solid ${borderColor}` }}
        >
          <Search size={14} className="shrink-0" style={{ color: token.colorTextTertiary }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm đồng nghiệp, #Space..."
            className="w-full min-w-0 bg-transparent border-0 outline-none text-[12.5px]"
            style={{ color: token.colorText }}
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              aria-label="Xoá tìm kiếm"
              onClick={() => setSearchQuery('')}
              className="w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: token.colorTextTertiary }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {onChangeSidebarDensity && (
          <Tooltip
            title={
              isCompact
                ? 'Đang ở chế độ Thu gọn (Compact) · Nhấn để chuyển Thoáng (Comfortable)'
                : 'Đang ở chế độ Thoáng (Comfortable) · Nhấn để chuyển Thu gọn (Compact)'
            }
          >
            <button
              type="button"
              aria-label="Chuyển chế độ hiển thị danh sách"
              aria-pressed={isCompact}
              onClick={() => onChangeSidebarDensity(isCompact ? 'comfortable' : 'compact')}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer shrink-0 transition-colors hover:brightness-110"
              style={{
                background: isCompact ? 'rgba(212, 168, 75, 0.16)' : surfaceRaised,
                border: `1px solid ${borderColor}`,
                color: isCompact ? accentColor : token.colorTextSecondary,
              }}
            >
              {isCompact ? <Rows2 size={15} /> : <Rows3 size={15} />}
            </button>
          </Tooltip>
        )}
      </div>

      {/* Segmented Filter Bar */}
      <div
        role="group"
        aria-label="Bộ lọc hội thoại"
        className="grid grid-cols-4 gap-1 p-1 rounded-lg"
        style={{ background: surfaceRaised, border: `1px solid ${borderColor}` }}
      >
        <Tooltip title="Tất cả hội thoại">
          <button
            type="button"
            aria-pressed={isAllActive}
            aria-label="Tất cả hội thoại"
            onClick={() => {
              setSidebarFilter('all');
              setActiveSubtab('chat');
              if (isMobile) {
                setMobileActiveView('inbox');
              }
            }}
            className="h-7 rounded-md inline-flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer transition-all"
            style={{
              background: isAllActive ? surfaceBg : 'transparent',
              color: isAllActive ? accentColor : token.colorTextSecondary,
              boxShadow: isAllActive ? activeTabShadow : 'none',
            }}
          >
            <Inbox size={14} />
          </button>
        </Tooltip>

        <Tooltip title="Tin nhắn chưa đọc">
          <button
            type="button"
            aria-pressed={isUnreadActive}
            aria-label="Tin nhắn chưa đọc"
            onClick={() => {
              setSidebarFilter('unread');
              setActiveSubtab('chat');
              if (isMobile) {
                setMobileActiveView('inbox');
              }
            }}
            className="h-7 rounded-md inline-flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer tabular-nums transition-all"
            style={{
              background: isUnreadActive ? surfaceBg : 'transparent',
              color: isUnreadActive ? accentColor : token.colorTextSecondary,
              boxShadow: isUnreadActive ? activeTabShadow : 'none',
            }}
          >
            <Mail size={14} />
            {unreadTotal > 0 && <span>{formatCompactBadgeCount(unreadTotal)}</span>}
          </button>
        </Tooltip>

        <Tooltip title="Nhóm & Phòng ban (#Spaces)">
          <button
            type="button"
            aria-pressed={isSpacesActive}
            aria-label="Nhóm & Phòng ban (#Spaces)"
            onClick={() => {
              setSidebarFilter('spaces');
              setActiveSubtab('chat');
              if (isMobile) {
                setMobileActiveView('inbox');
              }
            }}
            className="h-7 rounded-md inline-flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer transition-all"
            style={{
              background: isSpacesActive ? surfaceBg : 'transparent',
              color: isSpacesActive ? accentColor : token.colorTextSecondary,
              boxShadow: isSpacesActive ? activeTabShadow : 'none',
            }}
          >
            <Hash size={14} />
          </button>
        </Tooltip>

        <Tooltip title="Kho Công việc & Nhắc hẹn (Tasks)">
          <button
            type="button"
            aria-pressed={isTasksActive}
            aria-label="Kho Công việc & Nhắc hẹn (Tasks)"
            onClick={() => {
              setActiveSubtab('tasks');
              if (isMobile) {
                setMobileActiveView('conversation');
              }
            }}
            className="h-7 rounded-md inline-flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer tabular-nums transition-all"
            style={{
              background: isTasksActive ? surfaceBg : 'transparent',
              color: isTasksActive ? accentColor : token.colorTextSecondary,
              boxShadow: isTasksActive ? activeTabShadow : 'none',
            }}
          >
            <AlarmClock size={14} />
            {openTasksCount > 0 && <span>{formatCompactBadgeCount(openTasksCount)}</span>}
          </button>
        </Tooltip>
      </div>
    </div>
  );
};
