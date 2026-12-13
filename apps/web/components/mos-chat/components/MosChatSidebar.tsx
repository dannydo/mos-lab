'use client';

import React, { useState } from 'react';
import { Tooltip } from 'antd';
import { FolderKanban } from 'lucide-react';
import type {
  MosChatConversation,
  MosChatMessage,
  MosChatTaskItem,
  MosChatUserSidebarPrefs,
  MosChatChannelNotificationOverride,
  MosChatAccessConfig,
  MosChatPresenceStatus,
  SafeAny,
} from '@mos-lab/shared';
import type { MosChatActiveSubtab } from '../types/mos-chat-types';
import { SIDEBAR_WIDTH_DEFAULT, type MosChatSidebarDensity } from '../utils/sidebar-display-helpers';
import { MosChatSidebarHeader } from './MosChatSidebarHeader';
import { MosChatSidebarSectionGroup } from './MosChatSidebarSectionGroup';

export interface MosChatSidebarSection {
  id: string;
  title: string;
  isCustom: boolean;
  items: MosChatConversation[];
  totalCount: number;
  unreadCount: number;
  collapsed: boolean;
  unreadOnly: boolean;
}

export interface MosChatSidebarProps {
  standalone?: boolean;
  isMobile: boolean;
  mobileActiveView: 'inbox' | 'conversation' | 'thread';
  setMobileActiveView: (v: 'inbox' | 'conversation' | 'thread') => void;
  sidebarWidth: number;
  setSidebarWidth: (w: number) => void;
  isResizingTarget: 'sidebar' | 'panel' | 'thread' | null;
  setIsResizingTarget: (t: 'sidebar' | 'panel' | 'thread' | null) => void;
  hoverResizeHandle: 'sidebar' | 'panel' | 'thread' | null;
  setHoverResizeHandle: React.Dispatch<React.SetStateAction<'sidebar' | 'panel' | 'thread' | null>>;
  sidebarWidthRef: React.MutableRefObject<number>;
  persistPersonalLayout: (patch: Record<string, unknown>) => void;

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

  sidebarSections: MosChatSidebarSection[];
  visibleConversations: MosChatConversation[];
  activeConversation: MosChatConversation | null;
  uniqueTasks: MosChatTaskItem[];

  selectConversation: (id: string) => void;
  togglePinConversation: (id: string) => void;
  toggleManualUnreadConversation: (conv: MosChatConversation) => void;
  toggleMuteConversation: (id: string) => void;
  onChangeChannelNotificationOverride?: (convId: string, mode: MosChatChannelNotificationOverride) => void;
  moveConversationToSection: (convId: string, sectionId: string) => void;
  moveConversationOrderInSection: (
    convId: string,
    sectionId: string,
    dir: 'up' | 'down',
    items: MosChatConversation[]
  ) => void;
  reorderConversationByDragDrop: (
    dragId: string,
    targetId: string,
    sectionId: string,
    items: MosChatConversation[]
  ) => void;
  toggleCollapseSection: (secId: string) => void;
  toggleUnreadOnlySection: (secId: string) => void;
  handleMoveSectionOrder: (secId: string, dir: 'up' | 'down') => void;
  handleDeleteCustomSection: (secId: string) => void;
  handleLeaveOrJoinSpace: (conv: MosChatConversation) => Promise<void>;

  getEffectiveUnreadCount: (conv: MosChatConversation) => number;
  formatChatPreviewWithStickers: (text?: string) => string;
  isConversationParticipantOnline: (conv: MosChatConversation) => boolean;
  isMessageFromCurrentUser: (msg: MosChatMessage) => boolean;
  getMessageReadBreakdown: (
    conv: MosChatConversation,
    msg: MosChatMessage
  ) => { seenBy: SafeAny[]; unseenBy: SafeAny[] };
  renderReadStatusCheckmark: (
    seenBy: SafeAny[],
    unseenBy: SafeAny[],
    opts: { compact: boolean; scopeLabel: string }
  ) => React.ReactNode;
  renderUserAvatarNode: (opts: SafeAny) => React.ReactNode;

  setDockedConvIds: React.Dispatch<React.SetStateAction<string[]>>;
  toggleHideConversation: (conv: MosChatConversation) => void;
  setActiveConvId: (id: string) => void;
  setSpaceConfigModalOpen: (open: boolean) => void;
  setEditingSectionId: (id: string | null) => void;
  setEditingSectionName: (name: string) => void;
  setQuickCreateSectionTargetConvId: (id: string | null) => void;
  setQuickCreateSectionName: (name: string) => void;
  setQuickCreateSectionModalOpen: (open: boolean) => void;

  isDark: boolean;
  token: SafeAny;
  surfaceBg: string;
  surfaceRaised: string;
  borderColor: string;
  accentColor: string;
}

export const MosChatSidebar: React.FC<MosChatSidebarProps> = React.memo(
  ({
    standalone = false,
    isMobile,
    mobileActiveView,
    setMobileActiveView,
    sidebarWidth,
    setSidebarWidth,
    isResizingTarget,
    setIsResizingTarget,
    hoverResizeHandle,
    setHoverResizeHandle,
    sidebarWidthRef,
    persistPersonalLayout,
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
    sidebarSections,
    visibleConversations,
    activeConversation,
    uniqueTasks,
    selectConversation,
    togglePinConversation,
    toggleManualUnreadConversation,
    toggleMuteConversation,
    onChangeChannelNotificationOverride,
    moveConversationToSection,
    moveConversationOrderInSection,
    reorderConversationByDragDrop,
    toggleCollapseSection,
    toggleUnreadOnlySection,
    handleMoveSectionOrder,
    handleDeleteCustomSection,
    handleLeaveOrJoinSpace,
    getEffectiveUnreadCount,
    formatChatPreviewWithStickers,
    isConversationParticipantOnline,
    isMessageFromCurrentUser,
    getMessageReadBreakdown,
    renderReadStatusCheckmark,
    renderUserAvatarNode,
    setDockedConvIds,
    toggleHideConversation,
    setActiveConvId,
    setSpaceConfigModalOpen,
    setEditingSectionId,
    setEditingSectionName,
    setQuickCreateSectionTargetConvId,
    setQuickCreateSectionName,
    setQuickCreateSectionModalOpen,
    isDark,
    token,
    surfaceBg,
    surfaceRaised,
    borderColor,
    accentColor,
  }) => {
    const [openSectionMenuId, setOpenSectionMenuId] = useState<string | null>(null);
    const [openConvMenuId, setOpenConvMenuId] = useState<string | null>(null);
    const [draggingSidebarConv, setDraggingSidebarConv] = useState<{ convId: string; sectionId: string } | null>(null);
    const [dragOverSidebarConvId, setDragOverSidebarConvId] = useState<string | null>(null);

    return (
      <aside
        aria-label="Danh sách hội thoại mOS Chat"
        className="mos-chat-sidebar-root"
        style={{
          position: 'relative',
          width: isMobile ? '100%' : sidebarWidth,
          borderRight: isMobile
            ? 'none'
            : `1px solid ${
                isResizingTarget === 'sidebar' || hoverResizeHandle === 'sidebar' ? accentColor : borderColor
              }`,
          display: isMobile && mobileActiveView !== 'inbox' ? 'none' : 'flex',
          flexDirection: 'column',
          background: surfaceBg,
          flexShrink: 0,
        }}
      >
        <MosChatSidebarHeader
          standalone={standalone}
          isMobile={isMobile}
          setMobileActiveView={setMobileActiveView}
          presence={presence}
          setPresence={setPresence}
          currentUser={currentUser}
          isDannyAccount={isDannyAccount}
          accessConfig={accessConfig}
          userPrefs={userPrefs}
          onOpenAccessConfigModal={onOpenAccessConfigModal}
          onOpenSidebarCustomizeModal={onOpenSidebarCustomizeModal}
          onOpenNewRoomModal={onOpenNewRoomModal}
          onClose={onClose}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          sidebarFilter={sidebarFilter}
          setSidebarFilter={setSidebarFilter}
          activeSubtab={activeSubtab}
          setActiveSubtab={setActiveSubtab}
          sidebarDensity={sidebarDensity}
          onChangeSidebarDensity={onChangeSidebarDensity}
          visibleConversations={visibleConversations}
          uniqueTasks={uniqueTasks}
          getEffectiveUnreadCount={getEffectiveUnreadCount}
          renderUserAvatarNode={renderUserAvatarNode}
          isDark={isDark}
          token={token}
          surfaceBg={surfaceBg}
          surfaceRaised={surfaceRaised}
          borderColor={borderColor}
          accentColor={accentColor}
        />

        {/* Scrollable List of Custom Sections, DIRECT MESSAGES & SPACES */}
        <div className="mos-chat-sidebar-scroll flex-1 overflow-y-auto px-2 py-2 space-y-2.5">
          {sidebarSections.map((sec, secIdx) => (
            <MosChatSidebarSectionGroup
              key={sec.id}
              sec={sec}
              secIdx={secIdx}
              totalSections={sidebarSections.length}
              sidebarDensity={sidebarDensity}
              searchQuery={searchQuery}
              activeConversation={activeConversation}
              currentUser={currentUser}
              userPrefs={userPrefs}
              isDark={isDark}
              token={token}
              surfaceBg={surfaceBg}
              borderColor={borderColor}
              accentColor={accentColor}
              openSectionMenuId={openSectionMenuId}
              setOpenSectionMenuId={setOpenSectionMenuId}
              openConvMenuId={openConvMenuId}
              setOpenConvMenuId={setOpenConvMenuId}
              draggingSidebarConv={draggingSidebarConv}
              setDraggingSidebarConv={setDraggingSidebarConv}
              dragOverSidebarConvId={dragOverSidebarConvId}
              setDragOverSidebarConvId={setDragOverSidebarConvId}
              onOpenSidebarCustomizeModal={onOpenSidebarCustomizeModal}
              onOpenNewRoomModal={onOpenNewRoomModal}
              selectConversation={selectConversation}
              togglePinConversation={togglePinConversation}
              toggleManualUnreadConversation={toggleManualUnreadConversation}
              toggleMuteConversation={toggleMuteConversation}
              onChangeChannelNotificationOverride={onChangeChannelNotificationOverride}
              moveConversationToSection={moveConversationToSection}
              moveConversationOrderInSection={moveConversationOrderInSection}
              reorderConversationByDragDrop={reorderConversationByDragDrop}
              toggleCollapseSection={toggleCollapseSection}
              toggleUnreadOnlySection={toggleUnreadOnlySection}
              handleMoveSectionOrder={handleMoveSectionOrder}
              handleDeleteCustomSection={handleDeleteCustomSection}
              handleLeaveOrJoinSpace={handleLeaveOrJoinSpace}
              getEffectiveUnreadCount={getEffectiveUnreadCount}
              formatChatPreviewWithStickers={formatChatPreviewWithStickers}
              isConversationParticipantOnline={isConversationParticipantOnline}
              isMessageFromCurrentUser={isMessageFromCurrentUser}
              getMessageReadBreakdown={getMessageReadBreakdown}
              renderReadStatusCheckmark={renderReadStatusCheckmark}
              renderUserAvatarNode={renderUserAvatarNode}
              setDockedConvIds={setDockedConvIds}
              toggleHideConversation={toggleHideConversation}
              setActiveConvId={setActiveConvId}
              setSpaceConfigModalOpen={setSpaceConfigModalOpen}
              setEditingSectionId={setEditingSectionId}
              setEditingSectionName={setEditingSectionName}
              setQuickCreateSectionTargetConvId={setQuickCreateSectionTargetConvId}
              setQuickCreateSectionName={setQuickCreateSectionName}
              setQuickCreateSectionModalOpen={setQuickCreateSectionModalOpen}
            />
          ))}

          {/* Hidden Conversations / Quick Customize Footer */}
          <div
            className="pt-2 px-1 flex items-center justify-between gap-1"
            style={{ borderTop: `1px solid ${borderColor}` }}
          >
            <button
              type="button"
              onClick={() => {
                onOpenSidebarCustomizeModal((userPrefs.hiddenIds?.length || 0) > 0 ? 'conversations' : 'sections');
              }}
              className="w-full min-h-[34px] py-1.5 px-2.5 rounded-lg flex items-center justify-between gap-2 text-[12px] font-medium cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
              style={{ color: token.colorTextSecondary }}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <FolderKanban size={14} className="text-amber-500 shrink-0" />
                <span className="truncate">Tuỳ chỉnh mục & danh sách</span>
              </span>
              {(userPrefs.hiddenIds?.length || 0) > 0 && (
                <span className="inline-flex items-center justify-center leading-none px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-500 dark:text-amber-400 tabular-nums shrink-0">
                  {userPrefs.hiddenIds.length} đang ẩn
                </span>
              )}
            </button>
          </div>
        </div>

        {/* SIDEBAR DIVIDER RESIZE HANDLE */}
        {!isMobile && (
          <Tooltip
            title={`Kéo để thay đổi độ rộng cột danh sách (Nhấp đúp để đặt lại ${SIDEBAR_WIDTH_DEFAULT}px)`}
            placement="right"
            mouseEnterDelay={0.5}
          >
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Kéo để thay đổi chiều rộng cột danh sách"
              data-no-chat-autofocus="true"
              onMouseEnter={() => setHoverResizeHandle('sidebar')}
              onMouseLeave={() => setHoverResizeHandle((prev) => (prev === 'sidebar' ? null : prev))}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsResizingTarget('sidebar');
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                sidebarWidthRef.current = SIDEBAR_WIDTH_DEFAULT;
                setSidebarWidth(SIDEBAR_WIDTH_DEFAULT);
                persistPersonalLayout({ sidebarWidth: SIDEBAR_WIDTH_DEFAULT });
              }}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                right: -4,
                width: 8,
                cursor: 'col-resize',
                zIndex: 25,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                className="rounded-full transition-all"
                style={{
                  width: isResizingTarget === 'sidebar' || hoverResizeHandle === 'sidebar' ? 3 : 0,
                  height: isResizingTarget === 'sidebar' || hoverResizeHandle === 'sidebar' ? 40 : 0,
                  background: accentColor,
                  opacity: isResizingTarget === 'sidebar' || hoverResizeHandle === 'sidebar' ? 0.9 : 0,
                }}
              />
              {isResizingTarget === 'sidebar' && (
                <div
                  className="px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums shadow-lg pointer-events-none"
                  style={{
                    position: 'absolute',
                    left: 10,
                    background: surfaceRaised,
                    color: accentColor,
                    border: `1px solid ${borderColor}`,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {sidebarWidth}px
                </div>
              )}
            </div>
          </Tooltip>
        )}
      </aside>
    );
  }
);

MosChatSidebar.displayName = 'MosChatSidebar';
