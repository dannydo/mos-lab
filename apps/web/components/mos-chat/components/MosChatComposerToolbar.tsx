'use client';

import React, { useState } from 'react';
import { Popover, Tooltip } from 'antd';
import type { GlobalToken } from 'antd';
import {
  Activity,
  AlarmClockPlus,
  AtSign,
  Bot,
  FilePenLine,
  HardDrive,
  Paperclip,
  Plus,
  SendHorizontal,
  SmilePlus,
  UserRoundPlus,
  Zap,
} from 'lucide-react';
import { MaiDebugControlPill } from './MaiDebugControlPill';

export interface MosChatComposerToolbarProps {
  scope: 'main' | 'thread';
  isDark: boolean;
  token: GlobalToken;
  canUseAiCopilot: boolean;
  isStrictDannySuperAdmin: boolean;
  isAiPrivateConv: boolean;
  formatBarOpen: boolean;
  onToggleFormatBar: () => void;
  openStickerPopoverKey: string | null;
  setOpenStickerPopoverKey: (key: string | null) => void;
  renderEmojiPickerContent: () => React.ReactNode;
  onTriggerFilePicker: () => void;
  onInsertMention: () => void;
  onInsertMaiMention: () => void;
  isUrgent: boolean;
  onToggleUrgent: () => void;
  hasStagedCustomerCard: boolean;
  onOpenDriveLink: () => void;
  onOpenCustomerPicker?: () => void;
  onOpenRichEditor: (initialMode: 'compact' | 'split') => void;
  onOpenTaskModal?: () => void;
  onTriggerWorkflow?: () => void;
  canSend: boolean;
  hasPendingUpload: boolean;
  onSend: () => void;
}

interface UtilityActionItem {
  key: string;
  label: string;
  ariaLabel: string;
  icon: React.ReactNode;
  active?: boolean;
  onClick: () => void;
}

/**
 * Shared Apple-style minimal desktop composer toolbar (monochrome icon-only + tooltip)
 * used identically by Main Thread (`scope="main"`) and Subthread (`scope="thread"`).
 */
export const MosChatComposerToolbar: React.FC<MosChatComposerToolbarProps> = ({
  scope,
  isDark,
  token,
  canUseAiCopilot,
  isStrictDannySuperAdmin,
  isAiPrivateConv,
  formatBarOpen,
  onToggleFormatBar,
  openStickerPopoverKey,
  setOpenStickerPopoverKey,
  renderEmojiPickerContent,
  onTriggerFilePicker,
  onInsertMention,
  onInsertMaiMention,
  isUrgent,
  onToggleUrgent,
  hasStagedCustomerCard,
  onOpenDriveLink,
  onOpenCustomerPicker,
  onOpenRichEditor,
  onOpenTaskModal,
  onTriggerWorkflow,
  canSend,
  hasPendingUpload,
  onSend,
}) => {
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const isThread = scope === 'thread';
  const stickerKey = isThread ? 'composer:thread' : 'composer:main:desktop';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.1)';
  const iconHoverClass =
    'hover:bg-black/[0.06] dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer';
  const showAiCluster = isStrictDannySuperAdmin || (canUseAiCopilot && !isAiPrivateConv);

  const utilitySections: { title: string; items: UtilityActionItem[] }[] = [
    {
      title: 'Đính kèm',
      items: [
        {
          key: 'drive',
          label: 'Link Google Drive',
          ariaLabel: isThread ? 'Đính kèm hình từ link Google Drive vào luồng' : 'Đính kèm hình từ link Google Drive',
          icon: <HardDrive size={14} className="text-sky-400" />,
          onClick: onOpenDriveLink,
        },
        ...(onOpenCustomerPicker
          ? [
              {
                key: 'customer',
                label: 'Thẻ Khách hàng',
                ariaLabel: isThread ? 'Đính kèm thẻ Khách hàng vào luồng' : 'Đính kèm thẻ Khách hàng',
                icon: <UserRoundPlus size={14} className="text-amber-400" />,
                active: hasStagedCustomerCard,
                onClick: onOpenCustomerPicker,
              },
            ]
          : []),
      ],
    },
    {
      title: 'Soạn thảo',
      items: [
        {
          key: 'compact-editor',
          label: 'Bản gọn (Gõ nhanh)',
          ariaLabel: isThread ? 'Mở trình soạn thảo Bản gọn trong luồng' : 'Mở trình soạn thảo Bản gọn Type nhanh',
          icon: <Zap size={14} className="text-pink-400" />,
          onClick: () => onOpenRichEditor('compact'),
        },
        {
          key: 'ckeditor',
          label: 'Soạn thảo CKEditor',
          ariaLabel: isThread
            ? 'Mở trình soạn thảo phong phú CKEditor trong luồng'
            : 'Mở trình soạn thảo phong phú CKEditor',
          icon: <FilePenLine size={14} className="text-amber-500" />,
          onClick: () => onOpenRichEditor('split'),
        },
      ],
    },
    {
      title: 'Công việc',
      items: [
        ...(onOpenTaskModal
          ? [
              {
                key: 'task',
                label: 'Giao Task & Nhắc hẹn',
                ariaLabel: isThread ? 'Giao Task & Cài nhắc hẹn mới từ tin nhắn luồng' : 'Giao Task & Cài nhắc hẹn mới',
                icon: <AlarmClockPlus size={14} style={{ color: '#d4a84b' }} />,
                onClick: onOpenTaskModal,
              },
            ]
          : []),
        ...(isStrictDannySuperAdmin && !isAiPrivateConv && onTriggerWorkflow
          ? [
              {
                key: 'workflow',
                label: 'Khởi tạo Quy trình Sống',
                ariaLabel: isThread ? 'Khởi tạo Quy trình Sống trong luồng' : 'Khởi tạo Quy trình Sống',
                icon: <Activity size={14} className="text-blue-400" />,
                onClick: onTriggerWorkflow,
              },
            ]
          : []),
      ],
    },
  ].filter((sec) => sec.items.length > 0);

  const morePopoverContent = (
    <div className="w-[216px] py-1 select-none" style={{ color: token.colorText }}>
      {utilitySections.map((section, idx) => (
        <div
          key={section.title}
          className={idx > 0 ? 'mt-1.5 pt-1.5 border-t' : undefined}
          style={idx > 0 ? { borderColor: token.colorBorderSecondary } : undefined}
        >
          <div
            className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: token.colorTextTertiary }}
          >
            {section.title}
          </div>
          <div className="space-y-0.5">
            {section.items.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-label={item.ariaLabel}
                onClick={() => {
                  setMoreMenuOpen(false);
                  item.onClick();
                }}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-[12px] font-medium cursor-pointer transition-colors ${
                  item.active
                    ? isDark
                      ? 'bg-amber-500/15'
                      : 'bg-amber-500/10'
                    : 'hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <span className="inline-flex items-center justify-center shrink-0">{item.icon}</span>
                <span className="truncate flex-1">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  const sendActive = canSend && !hasPendingUpload;
  const sendTooltip = hasPendingUpload ? 'Video đang được tải lên...' : 'Gửi (Enter · Shift+Enter xuống dòng)';

  return (
    <div
      className="flex items-center justify-between gap-1.5 pt-1.5 mt-1 border-t"
      style={{ borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)' }}
    >
      <div className="flex items-center gap-0.5 min-w-0 flex-nowrap">
        {/* [+] Grouped Utilities Popover */}
        <Tooltip title={moreMenuOpen ? undefined : 'Thêm tiện ích'}>
          <Popover
            trigger="click"
            placement="topLeft"
            zIndex={1500}
            destroyOnHidden
            open={moreMenuOpen}
            onOpenChange={setMoreMenuOpen}
            content={morePopoverContent}
          >
            <button
              type="button"
              aria-label={isThread ? 'Thêm tiện ích luồng' : 'Thêm tiện ích soạn thảo'}
              aria-expanded={moreMenuOpen}
              className={`relative w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${iconHoverClass}`}
              style={{
                background: moreMenuOpen ? (isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)') : undefined,
                color: hasStagedCustomerCard ? '#d4a84b' : token.colorTextSecondary,
              }}
            >
              <Plus size={15} />
              {hasStagedCustomerCard && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 absolute top-1 right-1" />
              )}
            </button>
          </Popover>
        </Tooltip>

        {/* [📎] Unified File / Image / Video Picker */}
        <Tooltip title="Đính kèm ảnh, video & tệp tin (⌘V dán ảnh)">
          <button
            type="button"
            aria-label={isThread ? 'Đính kèm tệp, ảnh hoặc video vào luồng' : 'Đính kèm tệp, ảnh hoặc video'}
            onClick={onTriggerFilePicker}
            className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${iconHoverClass}`}
            style={{ color: token.colorTextSecondary }}
          >
            <Paperclip size={15} />
          </button>
        </Tooltip>

        {/* [😊] Emoji & Sticker Picker */}
        <Tooltip title={openStickerPopoverKey === stickerKey ? undefined : 'Biểu tượng cảm xúc & Sticker'}>
          <Popover
            trigger="click"
            placement="topLeft"
            zIndex={1500}
            destroyOnHidden
            open={openStickerPopoverKey === stickerKey}
            onOpenChange={(vis) => setOpenStickerPopoverKey(vis ? stickerKey : null)}
            content={renderEmojiPickerContent()}
          >
            <button
              type="button"
              aria-label={isThread ? 'Gửi Sticker động hoặc Emoji vào luồng' : 'Chèn biểu tượng cảm xúc Wings'}
              className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${iconHoverClass}`}
              style={{ color: token.colorTextSecondary }}
            >
              <SmilePlus size={15} />
            </button>
          </Popover>
        </Tooltip>

        {/* [@] Mention Colleague */}
        <Tooltip title="Nhắc tên (@)">
          <button
            type="button"
            aria-label={isThread ? 'Nhắc tên đồng nghiệp trong luồng' : 'Nhắc tên đồng nghiệp'}
            onClick={onInsertMention}
            className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${iconHoverClass}`}
            style={{ color: token.colorTextSecondary }}
          >
            <AtSign size={15} />
          </button>
        </Tooltip>

        {/* [Aa] Inline Format Bar Toggle */}
        <Tooltip title="Định dạng chữ">
          <button
            type="button"
            aria-label={isThread ? 'Định dạng chữ Apple Notes trong luồng' : 'Định dạng chữ Apple Notes'}
            aria-pressed={formatBarOpen}
            onClick={onToggleFormatBar}
            className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${iconHoverClass}`}
            style={{
              background: formatBarOpen
                ? isDark
                  ? 'rgba(244, 114, 182, 0.16)'
                  : 'rgba(236, 72, 153, 0.12)'
                : undefined,
              color: formatBarOpen ? (isDark ? '#f472b6' : '#db2777') : token.colorTextSecondary,
            }}
          >
            <span className="font-serif font-semibold text-[12px] leading-none tracking-tight">Aa</span>
          </button>
        </Tooltip>

        <span className="h-3.5 w-px mx-1 shrink-0" style={{ background: dividerColor }} />

        {/* [⚡] Urgent Buzz Toggle — always icon-only */}
        <Tooltip title={isUrgent ? 'Khẩn cấp (Buzz): ĐANG BẬT — Nhấp để tắt' : 'Chế độ khẩn cấp (Buzz)'}>
          <button
            type="button"
            aria-label={isThread ? 'Chế độ khẩn cấp trong luồng' : 'Chế độ khẩn cấp'}
            aria-pressed={isUrgent}
            onClick={onToggleUrgent}
            className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${
              isUrgent
                ? 'bg-amber-500 text-slate-950 shadow-sm cursor-pointer active:scale-95 transition-all'
                : iconHoverClass
            }`}
            style={isUrgent ? undefined : { color: token.colorTextSecondary }}
          >
            <Zap size={15} />
          </button>
        </Tooltip>

        {/* Unified @MAI AI Cluster — icon-only */}
        {showAiCluster && (
          <>
            <span className="h-3.5 w-px mx-1 shrink-0" style={{ background: dividerColor }} />
            {isStrictDannySuperAdmin ? (
              <MaiDebugControlPill
                unified
                compact={isThread}
                isStrictDannySuperAdmin={true}
                isDark={isDark}
                isAiPrivateConv={isAiPrivateConv}
                showMaiButton={canUseAiCopilot && !isAiPrivateConv}
                onInsertMaiMention={onInsertMaiMention}
                onEnsureMaiMention={onInsertMaiMention}
              />
            ) : (
              <Tooltip title="Gọi @MAI phân tích & trả lời">
                <button
                  type="button"
                  aria-label={isThread ? 'Gọi @MAI trong luồng' : 'Gọi @MAI trong nhóm'}
                  onClick={onInsertMaiMention}
                  className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 hover:text-purple-400 ${iconHoverClass}`}
                  style={{ color: token.colorTextSecondary }}
                >
                  <Bot size={15} />
                </button>
              </Tooltip>
            )}
          </>
        )}
      </div>

      {/* Right: Circular Send Button */}
      <div className="flex items-center shrink-0 ml-auto pl-1">
        <Tooltip title={sendTooltip}>
          <button
            type="button"
            aria-label={isThread ? 'Gửi vào luồng' : 'Gửi tin nhắn'}
            onClick={onSend}
            disabled={isThread ? !sendActive : hasPendingUpload}
            className="w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer shadow-sm active:scale-95 transition-all disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              background: sendActive ? '#d4a84b' : isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
              color: sendActive ? '#000' : token.colorTextQuaternary,
            }}
          >
            <SendHorizontal size={14} />
          </button>
        </Tooltip>
      </div>
    </div>
  );
};
