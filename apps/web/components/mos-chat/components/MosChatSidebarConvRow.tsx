'use client';

import React from 'react';
import { Tooltip, Popover } from 'antd';
import { Hash, Pin, BellOff, MailOpen, Mail, MoreVertical, Zap, MessageSquareReply } from 'lucide-react';
import type {
  MosChatConversation,
  MosChatMessage,
  MosChatUserSidebarPrefs,
  MosChatChannelNotificationOverride,
  SafeAny,
} from '@mos-lab/shared';
import { AI_COPILOT_CONV_ID, isSpaceEmoji } from '../constants/chat-constants';
import { MosChatGoogleDriveIcon } from './MosChatGoogleDriveIcon';
import {
  formatCompactBadgeCount,
  formatSidebarPreviewText,
  renderSidebarDisplayName,
  type MosChatSidebarDensity,
} from '../utils/sidebar-display-helpers';
import type { MosChatSidebarSection } from './MosChatSidebar';
import { MosChatSidebarConvMenu } from './MosChatSidebarConvMenu';

export interface MosChatSidebarConvRowProps {
  conv: MosChatConversation;
  sec: MosChatSidebarSection;
  itemIdx: number;
  sidebarDensity?: MosChatSidebarDensity;
  pinnedCountInSec: number;
  unpinnedCountInSec: number;
  showPinnedSubHeader: boolean;
  showUnpinnedSubHeader: boolean;
  isSelected: boolean;
  isActiveConvId: boolean;
  isPinned: boolean;
  isMuted: boolean;
  effUnread: number;
  isConvMenuOpen: boolean;
  isDraggingThis: boolean;
  isDragTarget: boolean;
  draggingSidebarConv: { convId: string; sectionId: string } | null;
  setDraggingSidebarConv: React.Dispatch<React.SetStateAction<{ convId: string; sectionId: string } | null>>;
  dragOverSidebarConvId: string | null;
  setDragOverSidebarConvId: React.Dispatch<React.SetStateAction<string | null>>;
  setOpenConvMenuId: React.Dispatch<React.SetStateAction<string | null>>;
  currentUser: SafeAny;
  userPrefs: MosChatUserSidebarPrefs;
  isDark: boolean;
  token: SafeAny;
  surfaceBg: string;
  borderColor: string;
  accentColor: string;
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
  handleLeaveOrJoinSpace: (conv: MosChatConversation) => Promise<void>;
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
  setQuickCreateSectionTargetConvId: (id: string | null) => void;
  setQuickCreateSectionName: (name: string) => void;
  setQuickCreateSectionModalOpen: (open: boolean) => void;
}

export const MosChatSidebarConvRow: React.FC<MosChatSidebarConvRowProps> = React.memo(
  ({
    conv,
    sec,
    itemIdx,
    sidebarDensity = 'comfortable',
    pinnedCountInSec,
    unpinnedCountInSec,
    showPinnedSubHeader,
    showUnpinnedSubHeader,
    isSelected,
    isActiveConvId,
    isPinned,
    isMuted,
    effUnread,
    isConvMenuOpen,
    isDraggingThis,
    isDragTarget,
    draggingSidebarConv,
    setDraggingSidebarConv,
    dragOverSidebarConvId,
    setDragOverSidebarConvId,
    setOpenConvMenuId,
    currentUser,
    userPrefs,
    isDark,
    token,
    surfaceBg,
    borderColor,
    accentColor,
    selectConversation,
    togglePinConversation,
    toggleManualUnreadConversation,
    toggleMuteConversation,
    onChangeChannelNotificationOverride,
    moveConversationToSection,
    moveConversationOrderInSection,
    reorderConversationByDragDrop,
    handleLeaveOrJoinSpace,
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
    setQuickCreateSectionTargetConvId,
    setQuickCreateSectionName,
    setQuickCreateSectionModalOpen,
  }) => {
    const isAiConv = conv.id === AI_COPILOT_CONV_ID;
    const isGoogleDriveApp = conv.type === 'app' && conv.appId === 'google_drive';
    const isSelfConv = Boolean(conv.isSelf || conv.id.startsWith('dm-self-'));
    const isSpace = conv.type === 'space';
    const isCompact = sidebarDensity === 'compact';
    const lastMsg = conv.messages[conv.messages.length - 1];
    const rawPreview =
      formatChatPreviewWithStickers(lastMsg?.text) ||
      (lastMsg?.attachments?.length ? `Hình ảnh (${lastMsg.attachments.length})` : conv.subtitle);
    const previewText = formatSidebarPreviewText(rawPreview);

    const nameColor = isAiConv
      ? isDark
        ? '#c4b5fd'
        : '#6d28d9'
      : isSelfConv
        ? isDark
          ? '#a5b4fc'
          : '#4338ca'
        : effUnread > 0 || isSelected
          ? token.colorText
          : isDark
            ? 'rgba(226, 232, 240, 0.84)'
            : 'rgba(15, 23, 42, 0.82)';

    const rowBg = isDragTarget
      ? 'rgba(245, 158, 11, 0.16)'
      : isSelected
        ? isAiConv
          ? 'rgba(139, 92, 246, 0.14)'
          : isDark
            ? 'rgba(255, 255, 255, 0.08)'
            : 'rgba(15, 23, 42, 0.06)'
        : 'transparent';

    const badgesNode = (
      <>
        {conv.hasUnreadBuzz && effUnread > 0 && (
          <Tooltip title="Có tin nhắn KHẨN CẤP (BUZZ) chưa đọc">
            <span className="inline-flex items-center gap-0.5 justify-center px-1.5 h-[18px] rounded-full bg-amber-500 text-slate-950 text-[10px] font-black animate-pulse shadow-sm shrink-0">
              <Zap size={9.5} className="fill-slate-950" />
              BUZZ
            </span>
          </Tooltip>
        )}
        {(conv.unreadThreadCount || 0) > 0 && !isActiveConvId && (
          <Tooltip title={`${conv.unreadThreadCount} câu trả lời mới trong luồng phụ (Sub-thread)`}>
            <span className="inline-flex items-center gap-0.5 justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-indigo-500/20 text-indigo-500 dark:text-indigo-400 text-[11px] font-semibold tabular-nums shrink-0">
              <MessageSquareReply size={10} />
              {formatCompactBadgeCount(conv.unreadThreadCount || 0)}
            </span>
          </Tooltip>
        )}
        {effUnread > 0 && (
          <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-semibold leading-none tabular-nums shrink-0">
            {formatCompactBadgeCount(effUnread)}
          </span>
        )}
      </>
    );

    return (
      <React.Fragment>
        {showPinnedSubHeader && (
          <div
            title="Kéo thả để sắp xếp thứ tự ghim"
            className="px-2 pt-1 pb-1 flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-amber-500 dark:text-amber-400 select-none"
          >
            <Pin size={10} className="fill-current shrink-0" />
            <span>Đã ghim · {pinnedCountInSec}</span>
          </div>
        )}
        {showUnpinnedSubHeader && (
          <div
            className="px-2 pt-2 pb-1 mt-1 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.05em] select-none"
            style={{ borderTop: `1px solid ${borderColor}`, color: token.colorTextTertiary }}
          >
            <span>
              {sec.id === 'spaces' ? `Tất cả Spaces (${unpinnedCountInSec})` : `Khác (${unpinnedCountInSec})`}
            </span>
          </div>
        )}
        <div
          draggable
          onDragStart={(e) => {
            setDraggingSidebarConv({ convId: conv.id, sectionId: sec.id });
            e.dataTransfer.effectAllowed = 'move';
            try {
              e.dataTransfer.setData('text/plain', conv.id);
            } catch {
              // ignore
            }
          }}
          onDragOver={(e) => {
            if (draggingSidebarConv && draggingSidebarConv.sectionId === sec.id) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dragOverSidebarConvId !== conv.id) {
                setDragOverSidebarConvId(conv.id);
              }
            }
          }}
          onDragLeave={() => {
            if (dragOverSidebarConvId === conv.id) {
              setDragOverSidebarConvId(null);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (
              draggingSidebarConv &&
              draggingSidebarConv.sectionId === sec.id &&
              draggingSidebarConv.convId !== conv.id
            ) {
              reorderConversationByDragDrop(draggingSidebarConv.convId, conv.id, sec.id, sec.items);
            }
            setDraggingSidebarConv(null);
            setDragOverSidebarConvId(null);
          }}
          onDragEnd={() => {
            setDraggingSidebarConv(null);
            setDragOverSidebarConvId(null);
          }}
          onClick={() => selectConversation(conv.id)}
          className={`group/conv relative flex items-center rounded-lg cursor-pointer mb-0.5 transition-colors ${
            isCompact ? 'min-h-[34px] px-2 py-1 gap-2' : 'min-h-[48px] px-2.5 py-1.5 gap-2.5'
          } ${!isSelected && !isDragTarget ? 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]' : ''}`}
          style={{
            background: rowBg,
            border: isDragTarget ? '1px dashed #f59e0b' : '1px solid transparent',
            opacity: isDraggingThis ? 0.5 : isMuted && !isSelected ? 0.68 : 1,
          }}
        >
          {isSelected && (
            <span
              aria-hidden="true"
              className="absolute left-0.5 top-1.5 bottom-1.5 w-[3px] rounded-full"
              style={{ background: isAiConv ? '#8b5cf6' : accentColor }}
            />
          )}

          {isGoogleDriveApp ? (
            <div
              className={`${
                isCompact ? 'w-[22px] h-[22px] rounded-md' : 'w-[34px] h-[34px] rounded-lg'
              } flex items-center justify-center shrink-0 border`}
              style={{
                background: isDark ? 'rgba(15, 157, 88, 0.14)' : 'rgba(15, 157, 88, 0.08)',
                borderColor: isDark ? 'rgba(52, 211, 153, 0.3)' : 'rgba(15, 157, 88, 0.25)',
              }}
            >
              <MosChatGoogleDriveIcon size={isCompact ? 13 : 18} />
            </div>
          ) : isSpace ? (
            <div
              className={`${
                isCompact ? 'w-[22px] h-[22px] rounded-md text-[12px]' : 'w-[34px] h-[34px] rounded-lg text-[16px]'
              } flex items-center justify-center shrink-0`}
              style={{ background: `${conv.color}22`, color: conv.color }}
            >
              {conv.avatar && isSpaceEmoji(conv.avatar) ? (
                <span className="select-none leading-none">{conv.avatar}</span>
              ) : (
                <Hash size={isCompact ? 13 : 16} />
              )}
            </div>
          ) : (
            renderUserAvatarNode({
              staffId: isSelfConv ? currentUser?.id || 'me' : conv.participantStaffId,
              name: conv.name,
              rawAvatar: conv.avatar,
              bgColor: conv.color || '#ec4899',
              sizeClass: isCompact ? 'w-[22px] h-[22px]' : 'w-[34px] h-[34px]',
              roundedClass: 'rounded-full',
              textSizeClass: isCompact ? 'text-[9.5px]' : 'text-[11px]',
              isOnline: isConversationParticipantOnline(conv),
              isAiBot: isAiConv,
              isSelfBookmark: isSelfConv,
            })
          )}

          <div className="flex-1 min-w-0">
            {isCompact ? (
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className={`text-[12.5px] leading-[1.3] truncate ${effUnread > 0 || isSelected ? 'font-semibold' : 'font-medium'}`}
                    style={{ color: nameColor }}
                  >
                    {renderSidebarDisplayName(conv.name)}
                  </span>
                  {isAiConv && (
                    <span
                      className="inline-flex items-center justify-center leading-none px-1.5 py-0.5 rounded-full text-[9px] font-semibold shrink-0"
                      style={{ background: 'rgba(139, 92, 246, 0.18)', color: '#a78bfa' }}
                    >
                      AI
                    </span>
                  )}
                  {isSelfConv && (
                    <span className="inline-flex items-center justify-center leading-none px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-indigo-500/20 text-indigo-500 dark:text-indigo-400 shrink-0">
                      Bạn
                    </span>
                  )}
                  {isPinned && <Pin size={10.5} className="text-amber-500 dark:text-amber-400 fill-current shrink-0" />}
                  {isMuted && <BellOff size={10.5} className="shrink-0" style={{ color: token.colorTextTertiary }} />}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {effUnread > 0 || (conv.unreadThreadCount || 0) > 0 ? (
                    badgesNode
                  ) : (
                    <span className="text-[10.5px] tabular-nums shrink-0" style={{ color: token.colorTextTertiary }}>
                      {lastMsg?.timeLabel || ''}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1 min-w-0">
                    <span
                      className={`text-[13px] leading-[1.35] truncate ${effUnread > 0 || isSelected ? 'font-semibold' : 'font-medium'}`}
                      style={{ color: nameColor }}
                    >
                      {renderSidebarDisplayName(conv.name)}
                    </span>
                    {isSelfConv && (
                      <span className="inline-flex items-center justify-center leading-none px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-indigo-500/20 text-indigo-500 dark:text-indigo-400 shrink-0">
                        Bạn
                      </span>
                    )}
                    {isPinned && (
                      <Tooltip title="Đã ghim cá nhân · Nhấn để bỏ ghim">
                        <button
                          type="button"
                          aria-label="Bỏ ghim"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePinConversation(conv.id);
                          }}
                          className="inline-flex items-center justify-center w-4 h-4 rounded hover:bg-amber-500/20 cursor-pointer shrink-0"
                        >
                          <Pin size={11} className="text-amber-500 dark:text-amber-400 fill-current shrink-0" />
                        </button>
                      </Tooltip>
                    )}
                    {isMuted && (
                      <Tooltip title="Đang tắt thông báo">
                        <BellOff size={11} className="shrink-0" style={{ color: token.colorTextTertiary }} />
                      </Tooltip>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isAiConv ? (
                      <span
                        className="inline-flex items-center justify-center leading-none px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold"
                        style={{ background: 'rgba(139, 92, 246, 0.16)', color: '#a78bfa' }}
                      >
                        AI
                      </span>
                    ) : (
                      <span className="text-[11px] tabular-nums shrink-0" style={{ color: token.colorTextTertiary }}>
                        {lastMsg?.timeLabel || ''}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 mt-0.5">
                  <div className="flex items-center gap-1 min-w-0 flex-1">
                    {lastMsg &&
                      !isAiConv &&
                      !isSelfConv &&
                      isMessageFromCurrentUser(lastMsg) &&
                      (() => {
                        const { seenBy, unseenBy } = getMessageReadBreakdown(conv, lastMsg);
                        return renderReadStatusCheckmark(seenBy, unseenBy, {
                          compact: true,
                          scopeLabel: 'Trạng thái tin nhắn cuối',
                        });
                      })()}
                    <span
                      className={`text-[12px] leading-[1.35] truncate ${effUnread > 0 ? 'font-medium' : 'font-normal'}`}
                      style={{ color: effUnread > 0 ? token.colorText : token.colorTextSecondary }}
                    >
                      {previewText}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">{badgesNode}</div>
                </div>
              </>
            )}
          </div>

          {/* Non-Jumping Floating Hover Action Cluster */}
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${isConvMenuOpen ? 'flex' : 'hidden group-hover/conv:flex'} absolute right-1.5 top-1/2 -translate-y-1/2 z-10 items-center gap-0.5 px-1 py-0.5 rounded-lg shadow-sm`}
            style={{
              background: surfaceBg,
              border: `1px solid ${borderColor}`,
            }}
          >
            <Tooltip
              title={isPinned ? 'Bỏ ghim khỏi đầu danh sách cá nhân' : 'Ghim lên đầu danh sách cá nhân (lưu tự động)'}
            >
              <button
                type="button"
                aria-label={isPinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
                onClick={() => togglePinConversation(conv.id)}
                className="w-6 h-6 rounded-md inline-flex items-center justify-center hover:bg-amber-500/20 cursor-pointer"
                style={{
                  color: isPinned ? '#f59e0b' : token.colorTextSecondary,
                  background: isPinned ? 'rgba(245, 158, 11, 0.15)' : undefined,
                }}
              >
                <Pin size={12} className={isPinned ? 'fill-amber-400' : ''} />
              </button>
            </Tooltip>

            <Tooltip title={effUnread > 0 ? 'Đánh dấu đã đọc' : 'Đánh dấu chưa đọc'}>
              <button
                type="button"
                aria-label={effUnread > 0 ? 'Đánh dấu đã đọc' : 'Đánh dấu chưa đọc'}
                onClick={() => toggleManualUnreadConversation(conv)}
                className="w-6 h-6 rounded-md inline-flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"
                style={{ color: effUnread > 0 ? '#f43f5e' : token.colorTextSecondary }}
              >
                {effUnread > 0 ? <MailOpen size={12} /> : <Mail size={12} />}
              </button>
            </Tooltip>

            <Popover
              open={isConvMenuOpen}
              onOpenChange={(v) => setOpenConvMenuId(v ? conv.id : null)}
              trigger="click"
              placement="bottomRight"
              zIndex={1150}
              content={
                <MosChatSidebarConvMenu
                  conv={conv}
                  sec={sec}
                  itemIdx={itemIdx}
                  isAiConv={isAiConv}
                  isSpace={isSpace}
                  isPinned={isPinned}
                  isMuted={isMuted}
                  effUnread={effUnread}
                  userPrefs={userPrefs}
                  token={token}
                  borderColor={borderColor}
                  closeMenu={() => setOpenConvMenuId(null)}
                  togglePinConversation={togglePinConversation}
                  toggleManualUnreadConversation={toggleManualUnreadConversation}
                  toggleMuteConversation={toggleMuteConversation}
                  onChangeChannelNotificationOverride={onChangeChannelNotificationOverride}
                  moveConversationToSection={moveConversationToSection}
                  moveConversationOrderInSection={moveConversationOrderInSection}
                  setQuickCreateSectionTargetConvId={setQuickCreateSectionTargetConvId}
                  setQuickCreateSectionName={setQuickCreateSectionName}
                  setQuickCreateSectionModalOpen={setQuickCreateSectionModalOpen}
                  setDockedConvIds={setDockedConvIds}
                  toggleHideConversation={toggleHideConversation}
                  setActiveConvId={setActiveConvId}
                  setSpaceConfigModalOpen={setSpaceConfigModalOpen}
                  handleLeaveOrJoinSpace={handleLeaveOrJoinSpace}
                />
              }
            >
              <Tooltip title="Tuỳ chọn cuộc trò chuyện (Ghim / Chuyển mục / Tắt thông báo / Ẩn)">
                <button
                  type="button"
                  aria-label="Tuỳ chọn cuộc trò chuyện"
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"
                  style={{ color: token.colorTextSecondary }}
                >
                  <MoreVertical size={13} />
                </button>
              </Tooltip>
            </Popover>
          </div>
        </div>
      </React.Fragment>
    );
  }
);

MosChatSidebarConvRow.displayName = 'MosChatSidebarConvRow';
