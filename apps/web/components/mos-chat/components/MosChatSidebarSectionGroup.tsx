'use client';

import React, { useState } from 'react';
import { Tooltip, Popover } from 'antd';
import {
  FolderKanban,
  Plus,
  Mail,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  MoreVertical,
  Check,
  ArrowUp,
  ArrowDown,
  FolderPlus,
  Pencil,
  Trash2,
} from 'lucide-react';
import type {
  MosChatConversation,
  MosChatMessage,
  MosChatUserSidebarPrefs,
  MosChatChannelNotificationOverride,
  SafeAny,
} from '@mos-lab/shared';
import {
  formatCompactBadgeCount,
  selectVisibleSectionItems,
  type MosChatSidebarDensity,
} from '../utils/sidebar-display-helpers';
import type { MosChatSidebarSection } from './MosChatSidebar';
import { MosChatSidebarConvRow } from './MosChatSidebarConvRow';

export interface MosChatSidebarSectionGroupProps {
  sec: MosChatSidebarSection;
  secIdx: number;
  totalSections: number;
  sidebarDensity: MosChatSidebarDensity;
  searchQuery: string;
  activeConversation: MosChatConversation | null;
  currentUser: SafeAny;
  userPrefs: MosChatUserSidebarPrefs;
  isDark: boolean;
  token: SafeAny;
  surfaceBg: string;
  borderColor: string;
  accentColor: string;
  openSectionMenuId: string | null;
  setOpenSectionMenuId: React.Dispatch<React.SetStateAction<string | null>>;
  openConvMenuId: string | null;
  setOpenConvMenuId: React.Dispatch<React.SetStateAction<string | null>>;
  draggingSidebarConv: { convId: string; sectionId: string } | null;
  setDraggingSidebarConv: React.Dispatch<React.SetStateAction<{ convId: string; sectionId: string } | null>>;
  dragOverSidebarConvId: string | null;
  setDragOverSidebarConvId: React.Dispatch<React.SetStateAction<string | null>>;
  onOpenSidebarCustomizeModal: (tab: 'sections' | 'conversations') => void;
  onOpenNewRoomModal: (type?: 'space' | 'dm') => void;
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
}

export const MosChatSidebarSectionGroup: React.FC<MosChatSidebarSectionGroupProps> = ({
  sec,
  secIdx,
  totalSections,
  sidebarDensity,
  searchQuery,
  activeConversation,
  currentUser,
  userPrefs,
  isDark,
  token,
  surfaceBg,
  borderColor,
  accentColor,
  openSectionMenuId,
  setOpenSectionMenuId,
  openConvMenuId,
  setOpenConvMenuId,
  draggingSidebarConv,
  setDraggingSidebarConv,
  dragOverSidebarConvId,
  setDragOverSidebarConvId,
  onOpenSidebarCustomizeModal,
  onOpenNewRoomModal,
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
}) => {
  const [isExpandedMore, setIsExpandedMore] = useState(false);
  const isSectionMenuOpen = openSectionMenuId === sec.id;
  const pinnedSetForSec = new Set(userPrefs.pinnedIds || []);
  const { visibleItems, hiddenCount, canToggleExpand } = selectVisibleSectionItems({
    sectionId: sec.id,
    items: sec.items,
    activeConversationId: activeConversation?.id,
    pinnedIds: userPrefs.pinnedIds || [],
    isExpanded: isExpandedMore,
    isSearching: searchQuery.trim().length > 0,
    unreadOnly: sec.unreadOnly,
    getEffectiveUnreadCount,
  });
  const pinnedCountInSec = visibleItems.filter((c) => pinnedSetForSec.has(c.id)).length;
  const unpinnedCountInSec = visibleItems.length - pinnedCountInSec;

  const sectionMenuContent = (
    <div
      data-no-chat-autofocus="true"
      onClick={(e) => e.stopPropagation()}
      className="w-56 py-1 select-none text-[12px]"
    >
      <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
        Tuỳ chỉnh mục · {sec.title}
      </div>
      <button
        type="button"
        onClick={() => {
          toggleUnreadOnlySection(sec.id);
          setOpenSectionMenuId(null);
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer text-left"
        style={{ color: token.colorText }}
      >
        <span className="inline-flex items-center gap-2">
          <Mail size={13} className="text-amber-500" />
          <span>Chỉ hiện tin chưa đọc</span>
        </span>
        {sec.unreadOnly && <Check size={13} className="text-emerald-500" />}
      </button>

      <button
        type="button"
        disabled={secIdx === 0}
        onClick={() => {
          handleMoveSectionOrder(sec.id, 'up');
          setOpenSectionMenuId(null);
        }}
        className="w-full px-2.5 py-1.5 flex items-center gap-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer text-left disabled:opacity-40 disabled:cursor-not-allowed"
        style={{ color: token.colorText }}
      >
        <ArrowUp size={13} />
        <span>Di chuyển mục lên trên</span>
      </button>

      <button
        type="button"
        disabled={secIdx === totalSections - 1}
        onClick={() => {
          handleMoveSectionOrder(sec.id, 'down');
          setOpenSectionMenuId(null);
        }}
        className="w-full px-2.5 py-1.5 flex items-center gap-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer text-left disabled:opacity-40 disabled:cursor-not-allowed"
        style={{ color: token.colorText }}
      >
        <ArrowDown size={13} />
        <span>Di chuyển mục xuống dưới</span>
      </button>

      <div className="my-1" style={{ borderTop: `1px solid ${borderColor}` }} />

      <button
        type="button"
        onClick={() => {
          setOpenSectionMenuId(null);
          setQuickCreateSectionTargetConvId(null);
          setQuickCreateSectionName('');
          setQuickCreateSectionModalOpen(true);
        }}
        className="w-full px-2.5 py-1.5 flex items-center gap-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer text-left"
        style={{ color: token.colorText }}
      >
        <FolderPlus size={13} className="text-sky-400" />
        <span>Tạo mục tuỳ chỉnh mới...</span>
      </button>

      {sec.isCustom && (
        <>
          <button
            type="button"
            onClick={() => {
              setOpenSectionMenuId(null);
              setEditingSectionId(sec.id);
              setEditingSectionName(sec.title);
              onOpenSidebarCustomizeModal('sections');
            }}
            className="w-full px-2.5 py-1.5 flex items-center gap-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer text-left"
            style={{ color: token.colorText }}
          >
            <Pencil size={13} />
            <span>Đổi tên mục...</span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleDeleteCustomSection(sec.id);
              setOpenSectionMenuId(null);
            }}
            className="w-full px-2.5 py-1.5 flex items-center gap-2 rounded-md hover:bg-rose-500/10 cursor-pointer text-left text-rose-500"
          >
            <Trash2 size={13} />
            <span>Xoá mục tuỳ chỉnh</span>
          </button>
        </>
      )}

      <div className="my-1" style={{ borderTop: `1px solid ${borderColor}` }} />

      <button
        type="button"
        onClick={() => {
          setOpenSectionMenuId(null);
          onOpenSidebarCustomizeModal('sections');
        }}
        className="w-full px-2.5 py-1.5 flex items-center gap-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer text-left font-semibold"
        style={{ color: '#d4a84b' }}
      >
        <FolderKanban size={13} />
        <span>Quản lý tất cả mục & Đã ẩn...</span>
      </button>
    </div>
  );

  return (
    <div className="mb-1">
      {/* Section Header */}
      <div
        className="group/sec sticky top-0 z-10 flex items-center justify-between h-7 px-2 rounded-md text-[11px] font-semibold uppercase tracking-[0.06em] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
        style={{ background: surfaceBg, color: sec.isCustom ? accentColor : token.colorTextTertiary }}
      >
        <button
          type="button"
          onClick={() => toggleCollapseSection(sec.id)}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
          style={{ color: 'inherit' }}
        >
          {sec.collapsed ? (
            <ChevronRight size={13} className="shrink-0" />
          ) : (
            <ChevronDown size={13} className="shrink-0" />
          )}
          <span className="truncate">{sec.title}</span>
          {sec.unreadOnly && (
            <span className="inline-flex items-center justify-center leading-none px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-amber-500/20 text-amber-500 dark:text-amber-400 shrink-0 normal-case">
              Chưa đọc
            </span>
          )}
          {sec.collapsed && sec.unreadCount > 0 ? (
            <span className="inline-flex items-center justify-center leading-none min-w-[18px] h-[18px] px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-semibold tabular-nums shrink-0">
              {formatCompactBadgeCount(sec.unreadCount)}
            </span>
          ) : sec.collapsed && sec.totalCount > 0 ? (
            <span className="text-[11px] tabular-nums shrink-0 opacity-75">({sec.totalCount})</span>
          ) : null}
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <Popover
            open={isSectionMenuOpen}
            onOpenChange={(v) => setOpenSectionMenuId(v ? sec.id : null)}
            trigger="click"
            placement="bottomRight"
            zIndex={1150}
            content={sectionMenuContent}
          >
            <Tooltip title={`Tuỳ chỉnh mục ${sec.title}`}>
              <button
                type="button"
                aria-label={`Tuỳ chỉnh mục ${sec.title}`}
                onClick={(e) => e.stopPropagation()}
                className="w-6 h-6 rounded-md inline-flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer opacity-65 group-hover/sec:opacity-100 transition-opacity"
              >
                <MoreVertical size={13} />
              </button>
            </Tooltip>
          </Popover>

          <Tooltip
            title={
              sec.id === 'dm'
                ? 'Bắt đầu Chat 1-1 mới'
                : sec.id === 'spaces'
                  ? 'Tạo Space nhóm mới'
                  : `Thêm cuộc trò chuyện vào ${sec.title}`
            }
          >
            <button
              type="button"
              aria-label={
                sec.id === 'dm'
                  ? 'Bắt đầu Chat 1-1 mới'
                  : sec.id === 'spaces'
                    ? 'Tạo Space nhóm mới'
                    : `Thêm cuộc trò chuyện vào ${sec.title}`
              }
              onClick={(e) => {
                e.stopPropagation();
                if (sec.id === 'dm') {
                  onOpenNewRoomModal('dm');
                } else if (sec.id === 'spaces') {
                  onOpenNewRoomModal('space');
                } else {
                  onOpenSidebarCustomizeModal('conversations');
                }
              }}
              className="w-6 h-6 rounded-md inline-flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer opacity-75 group-hover/sec:opacity-100 transition-opacity"
            >
              <Plus size={14} />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Section Items */}
      {!sec.collapsed &&
        (visibleItems.length === 0 ? (
          <div className="px-2.5 py-2 text-[12px] italic" style={{ color: token.colorTextTertiary }}>
            {sec.unreadOnly
              ? 'Không có tin nhắn chưa đọc trong mục này'
              : sec.isCustom
                ? 'Mục trống · Nhấn ⋮ trên cuộc trò chuyện để chuyển vào đây'
                : 'Chưa có cuộc trò chuyện'}
          </div>
        ) : (
          <>
            {visibleItems.map((conv, itemIdx) => {
              const isPinned = pinnedSetForSec.has(conv.id);
              const prevItem = itemIdx > 0 ? visibleItems[itemIdx - 1] : null;
              const showPinnedSubHeader = isPinned && (!prevItem || !pinnedSetForSec.has(prevItem.id));
              const showUnpinnedSubHeader =
                pinnedCountInSec > 0 && !isPinned && (!prevItem || pinnedSetForSec.has(prevItem.id));
              const isMuted = (userPrefs.mutedIds || []).includes(conv.id);
              const effUnread = getEffectiveUnreadCount(conv);
              const isDragTarget =
                dragOverSidebarConvId === conv.id &&
                draggingSidebarConv?.sectionId === sec.id &&
                draggingSidebarConv?.convId !== conv.id;

              return (
                <MosChatSidebarConvRow
                  key={conv.id}
                  conv={conv}
                  sec={sec}
                  itemIdx={itemIdx}
                  sidebarDensity={sidebarDensity}
                  pinnedCountInSec={pinnedCountInSec}
                  unpinnedCountInSec={unpinnedCountInSec}
                  showPinnedSubHeader={showPinnedSubHeader}
                  showUnpinnedSubHeader={showUnpinnedSubHeader}
                  isSelected={conv.id === activeConversation?.id}
                  isActiveConvId={conv.id === activeConversation?.id}
                  isPinned={isPinned}
                  isMuted={isMuted}
                  effUnread={effUnread}
                  isConvMenuOpen={openConvMenuId === conv.id}
                  isDraggingThis={draggingSidebarConv?.convId === conv.id}
                  isDragTarget={isDragTarget}
                  draggingSidebarConv={draggingSidebarConv}
                  setDraggingSidebarConv={setDraggingSidebarConv}
                  dragOverSidebarConvId={dragOverSidebarConvId}
                  setDragOverSidebarConvId={setDragOverSidebarConvId}
                  setOpenConvMenuId={setOpenConvMenuId}
                  currentUser={currentUser}
                  userPrefs={userPrefs}
                  isDark={isDark}
                  token={token}
                  surfaceBg={surfaceBg}
                  borderColor={borderColor}
                  accentColor={accentColor}
                  selectConversation={selectConversation}
                  togglePinConversation={togglePinConversation}
                  toggleManualUnreadConversation={toggleManualUnreadConversation}
                  toggleMuteConversation={toggleMuteConversation}
                  onChangeChannelNotificationOverride={onChangeChannelNotificationOverride}
                  moveConversationToSection={moveConversationToSection}
                  moveConversationOrderInSection={moveConversationOrderInSection}
                  reorderConversationByDragDrop={reorderConversationByDragDrop}
                  handleLeaveOrJoinSpace={handleLeaveOrJoinSpace}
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
                  setQuickCreateSectionTargetConvId={setQuickCreateSectionTargetConvId}
                  setQuickCreateSectionName={setQuickCreateSectionName}
                  setQuickCreateSectionModalOpen={setQuickCreateSectionModalOpen}
                />
              );
            })}

            {canToggleExpand && (
              <button
                type="button"
                onClick={() => setIsExpandedMore((prev) => !prev)}
                className="w-full h-8 px-2.5 mt-0.5 rounded-lg flex items-center gap-2 text-[12px] font-medium cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
                style={{ color: token.colorTextSecondary }}
              >
                {hiddenCount > 0 ? (
                  <>
                    <ChevronDown size={13} className="shrink-0" />
                    <span>Xem thêm {hiddenCount} cuộc trò chuyện</span>
                  </>
                ) : (
                  <>
                    <ChevronUp size={13} className="shrink-0" />
                    <span>Thu gọn</span>
                  </>
                )}
              </button>
            )}
          </>
        ))}
    </div>
  );
};
