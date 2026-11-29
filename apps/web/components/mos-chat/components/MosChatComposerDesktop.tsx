'use client';

import React from 'react';
import type { GlobalToken } from 'antd';
import { Eye } from 'lucide-react';
import type {
  MosChatConversation,
  MosChatMessage,
  MosChatImageAttachment,
  MosChatCustomerCard,
  SafeAny,
} from '@mos-lab/shared';
import { AI_COPILOT_CONV_ID } from '../constants/chat-constants';
import { handleSmartListEnterKey } from '../MosChatRichEditorModal';
import { syncTextareaHeightSmart } from './MosChatComposer';
import { MosChatComposerToolbar } from './MosChatComposerToolbar';

export interface MosChatComposerDesktopProps {
  token: GlobalToken;
  isDark: boolean;
  activeConversation: MosChatConversation | null;
  canUseAiCopilot: boolean;
  isStrictDannySuperAdmin: boolean;
  surfaceRaised: string;
  borderStrong: string;
  formatBarOpenMain: boolean;
  setFormatBarOpenMain: React.Dispatch<React.SetStateAction<boolean>>;
  isPreviewModeMain: boolean;
  setIsPreviewModeMain: React.Dispatch<React.SetStateAction<boolean>>;
  openStickerPopoverKey: string | null;
  setOpenStickerPopoverKey: React.Dispatch<React.SetStateAction<string | null>>;
  localHasText: boolean;
  setLocalHasText: React.Dispatch<React.SetStateAction<boolean>>;
  effectiveHasText: boolean;
  prevLenRef: React.MutableRefObject<number>;
  composerTextRef: React.RefObject<string>;
  updateComposerText: (val: string) => void;
  setComposerText: React.Dispatch<React.SetStateAction<string>>;
  setComposerCursorPos: (v: React.SetStateAction<number>) => void;
  composerInputRef: React.RefObject<HTMLTextAreaElement | null>;
  stagedAttachments: MosChatImageAttachment[];
  hasPendingUpload?: boolean;
  stagedCustomerCard?: MosChatCustomerCard | null;
  isUrgentSend: boolean;
  setIsUrgentSend: React.Dispatch<React.SetStateAction<boolean>>;
  replyingToMessage?: MosChatMessage | null;
  setReplyingToMessage?:
    React.Dispatch<React.SetStateAction<MosChatMessage | null>> | ((msg: MosChatMessage | null) => void);
  handleSendMain: () => void;
  triggerFilePicker: (scope: 'main') => void;
  handleSendQuickCustomerCard?: () => void;
  handleOpenCustomerPicker?: () => void;
  openTaskModalFromMessage: (msg: MosChatMessage | null) => void;
  checkForMentionTrigger: (text: string, cursor: number, scope: 'main') => void;
  handleClipboardPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>, scope: 'main') => void;
  handleMentionKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>, scope: 'main') => boolean;
  handleApplyFormat: (format: SafeAny, scope: 'main') => void;
  renderMentionAutocompleteDropdown: (scope: 'main') => React.ReactNode;
  renderAppleNotesFormatToolbar: (
    scope: 'main',
    mode?: 'inline',
    overrides?: { isPreview?: boolean; onTogglePreview?: () => void; onClose?: () => void }
  ) => React.ReactNode;
  renderComposerEmojiPickerContent: (scope: 'main') => React.ReactNode;
  renderRichTextMessage: (text: string, isBubble: boolean) => React.ReactNode;
  setDriveLinkModalOpen: (open: boolean) => void;
  uploadTargetRef: React.MutableRefObject<SafeAny>;
  setTriggerWorkflowModalOpen: (open: boolean) => void;
  setInitialWorkflowCode: (code: string) => void;
  setRichEditorModalState: (state: SafeAny) => void;
  isComposingRef: React.MutableRefObject<boolean>;
  lastCompositionEndMsRef: React.MutableRefObject<number>;
}

export const MosChatComposerDesktop: React.FC<MosChatComposerDesktopProps> = ({
  token,
  isDark,
  activeConversation,
  canUseAiCopilot,
  isStrictDannySuperAdmin,
  surfaceRaised,
  borderStrong,
  formatBarOpenMain,
  setFormatBarOpenMain,
  isPreviewModeMain,
  setIsPreviewModeMain,
  openStickerPopoverKey,
  setOpenStickerPopoverKey,
  localHasText,
  setLocalHasText,
  effectiveHasText,
  prevLenRef,
  composerTextRef,
  updateComposerText,
  setComposerText,
  setComposerCursorPos,
  composerInputRef,
  stagedAttachments,
  hasPendingUpload = false,
  stagedCustomerCard,
  isUrgentSend,
  setIsUrgentSend,
  replyingToMessage,
  setReplyingToMessage,
  handleSendMain,
  triggerFilePicker,
  handleSendQuickCustomerCard,
  handleOpenCustomerPicker,
  openTaskModalFromMessage,
  checkForMentionTrigger,
  handleClipboardPaste,
  handleMentionKeyDown,
  handleApplyFormat,
  renderMentionAutocompleteDropdown,
  renderAppleNotesFormatToolbar,
  renderComposerEmojiPickerContent,
  renderRichTextMessage,
  setDriveLinkModalOpen,
  uploadTargetRef,
  setTriggerWorkflowModalOpen,
  setInitialWorkflowCode,
  setRichEditorModalState,
  isComposingRef,
  lastCompositionEndMsRef,
}) => {
  const handleInsertMention = () => {
    setComposerText((prev) => {
      const next = `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}@`;
      setTimeout(() => {
        composerInputRef.current?.focus();
        const len = next.length;
        composerInputRef.current?.setSelectionRange(len, len);
        checkForMentionTrigger(next, len, 'main');
      }, 20);
      return next;
    });
  };

  const handleInsertMaiMention = () => {
    setComposerText((prev) => (/(?:^|\s)@\s*mai\b/i.test(prev) ? prev : `@MAI ${prev}`));
    composerInputRef.current?.focus();
  };

  return (
    <div className="space-y-1.5">
      <div
        className="relative rounded-2xl px-3 pt-2 pb-1.5 flex flex-col transition-all shadow-sm focus-within:shadow-md focus-within:border-[#d4a84b]/60"
        style={{
          background: surfaceRaised,
          border: `1px solid ${borderStrong}`,
        }}
      >
        {renderMentionAutocompleteDropdown('main')}

        {/* Inline Compact Format Toolbar */}
        {formatBarOpenMain &&
          renderAppleNotesFormatToolbar('main', 'inline', {
            isPreview: isPreviewModeMain,
            onTogglePreview: () => setIsPreviewModeMain((prev) => !prev),
            onClose: () => setFormatBarOpenMain(false),
          })}

        {/* Top: Live Preview or 100% Full-Width Textarea */}
        {isPreviewModeMain ? (
          <div
            className="w-full min-h-[58px] max-h-[220px] overflow-y-auto px-1 py-1 rounded-lg select-text mb-1"
            style={{ color: token.colorText }}
          >
            <div className="flex items-center justify-between pb-1 mb-2 border-b border-amber-500/20 text-[11px] font-bold text-amber-500">
              <div className="flex items-center gap-1.5">
                <Eye size={13} />
                <span>Đang xem trước trực quan (WYSIWYG)</span>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewModeMain(false)}
                className="text-[11px] px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 font-medium transition-colors cursor-pointer"
              >
                Quay lại chỉnh sửa
              </button>
            </div>
            {composerTextRef.current.trim() ? (
              <div className="prose max-w-none text-[13.5px]">
                {renderRichTextMessage(composerTextRef.current, false)}
              </div>
            ) : (
              <div className="text-zinc-500 text-[12px] italic py-2">
                Chưa có nội dung để xem trước... Nhập văn bản để xem hiển thị định dạng.
              </div>
            )}
          </div>
        ) : (
          <textarea
            ref={composerInputRef}
            rows={1}
            defaultValue={composerTextRef.current}
            onChange={(e) => {
              const val = e.target.value;
              const cur = e.target.selectionStart ?? val.length;
              const nextHasText = val.trim().length > 0;
              if (nextHasText !== localHasText) {
                setLocalHasText(nextHasText);
              }
              updateComposerText(val);
              setComposerCursorPos(cur);
              syncTextareaHeightSmart(e.target, 180, prevLenRef, 46);
              checkForMentionTrigger(val, cur, 'main');
            }}
            onClick={(e) => {
              const target = e.target as HTMLTextAreaElement;
              const cur = target.selectionStart ?? target.value.length;
              setComposerCursorPos(cur);
              checkForMentionTrigger(target.value, cur, 'main');
            }}
            onKeyUp={(e) => {
              const target = e.target as HTMLTextAreaElement;
              const cur = target.selectionStart ?? target.value.length;
              setComposerCursorPos(cur);
              if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'Delete'].includes(e.key)) {
                checkForMentionTrigger(target.value, cur, 'main');
              }
            }}
            onPaste={(e) => handleClipboardPaste(e, 'main')}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={() => {
              lastCompositionEndMsRef.current = Date.now();
              setTimeout(() => {
                isComposingRef.current = false;
              }, 50);
            }}
            onKeyDown={(e) => {
              if (handleMentionKeyDown(e, 'main')) return;
              if (e.key === 'Escape' && replyingToMessage) {
                e.preventDefault();
                setReplyingToMessage?.(null);
                return;
              }
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
                e.preventDefault();
                handleApplyFormat('bold', 'main');
                return;
              }
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                handleApplyFormat('italic', 'main');
                return;
              }
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'u') {
                e.preventDefault();
                handleApplyFormat('underline', 'main');
                return;
              }
              if (e.key === 'Enter' && e.shiftKey) {
                const el = e.currentTarget;
                const currentText = el.value;
                const smart = handleSmartListEnterKey(
                  currentText,
                  el.selectionStart ?? currentText.length,
                  el.selectionEnd ?? currentText.length
                );
                if (smart.handled) {
                  e.preventDefault();
                  updateComposerText(smart.nextText);
                  setComposerCursorPos(smart.nextCursor);
                  setTimeout(() => {
                    el.focus();
                    el.setSelectionRange(smart.nextCursor, smart.nextCursor);
                  }, 0);
                  return;
                }
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                if (
                  e.nativeEvent.isComposing ||
                  isComposingRef.current ||
                  e.keyCode === 229 ||
                  Date.now() - lastCompositionEndMsRef.current < 60
                ) {
                  return;
                }
                e.preventDefault();
                handleSendMain();
              }
            }}
            placeholder={activeConversation?.id === AI_COPILOT_CONV_ID ? 'Nhắn tin cho @MAI...' : 'Nhắn tin...'}
            className="w-full bg-transparent border-0 outline-none focus:outline-none focus-visible:outline-none text-[13.5px] resize-none leading-relaxed px-0.5 py-1 min-h-[40px]"
            style={{ color: token.colorText, maxHeight: 180, outline: 'none', boxShadow: 'none' }}
          />
        )}

        <MosChatComposerToolbar
          scope="main"
          isDark={isDark}
          token={token}
          canUseAiCopilot={canUseAiCopilot}
          isStrictDannySuperAdmin={isStrictDannySuperAdmin}
          isAiPrivateConv={activeConversation?.id === AI_COPILOT_CONV_ID}
          formatBarOpen={formatBarOpenMain}
          onToggleFormatBar={() => setFormatBarOpenMain((prev) => !prev)}
          openStickerPopoverKey={openStickerPopoverKey}
          setOpenStickerPopoverKey={setOpenStickerPopoverKey}
          renderEmojiPickerContent={() => renderComposerEmojiPickerContent('main')}
          onTriggerFilePicker={() => triggerFilePicker('main')}
          onInsertMention={handleInsertMention}
          onInsertMaiMention={handleInsertMaiMention}
          isUrgent={isUrgentSend}
          onToggleUrgent={() => setIsUrgentSend((prev) => !prev)}
          hasStagedCustomerCard={Boolean(stagedCustomerCard)}
          onOpenDriveLink={() => {
            uploadTargetRef.current = { scope: 'main' };
            setDriveLinkModalOpen(true);
          }}
          onOpenCustomerPicker={handleOpenCustomerPicker || handleSendQuickCustomerCard}
          onOpenRichEditor={(initialMode) => {
            setRichEditorModalState({
              open: true,
              scope: 'main',
              title: 'Soạn thảo phong phú (CKEditor)',
              initialMode,
            });
          }}
          onOpenTaskModal={() => openTaskModalFromMessage(null)}
          onTriggerWorkflow={() => {
            setInitialWorkflowCode('WF_CASH_ADVANCE');
            setTriggerWorkflowModalOpen(true);
          }}
          canSend={Boolean(effectiveHasText || stagedAttachments.length > 0 || stagedCustomerCard)}
          hasPendingUpload={hasPendingUpload}
          onSend={handleSendMain}
        />
      </div>
    </div>
  );
};
