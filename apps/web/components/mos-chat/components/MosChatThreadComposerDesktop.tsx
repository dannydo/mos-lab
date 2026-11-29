'use client';

import React from 'react';
import { Eye } from 'lucide-react';
import type { MosChatConversation, MosChatCustomerCard, MosChatMessage, SafeAny } from '@mos-lab/shared';
import { syncTextareaHeightSmart } from './MosChatComposer';
import { MosChatComposerToolbar } from './MosChatComposerToolbar';

export interface MosChatThreadComposerDesktopProps {
  activeThreadMessage: MosChatMessage;
  activeConversation: MosChatConversation | null;
  AI_COPILOT_CONV_ID: string;
  isDark: boolean;
  token: SafeAny;
  surfaceRaised: string;
  draggingRootMsgId: string | null;
  isDraggingOverThread: boolean;
  setIsDraggingOverThread: (val: boolean) => void;
  isDraggingOver: boolean;
  setIsDraggingOver: (val: boolean) => void;
  handleProcessImageFiles: (
    files: FileList | File[],
    source: SafeAny,
    scope?: SafeAny,
    convId?: string
  ) => Promise<void>;
  formatBarOpenThread: boolean;
  setFormatBarOpenThread: React.Dispatch<React.SetStateAction<boolean>>;
  isPreviewModeThread: boolean;
  setIsPreviewModeThread: React.Dispatch<React.SetStateAction<boolean>>;
  openStickerPopoverKey: string | null;
  setOpenStickerPopoverKey: (key: string | null) => void;
  localThreadHasText: boolean;
  setLocalThreadHasText: React.Dispatch<React.SetStateAction<boolean>>;
  threadAttachments: SafeAny[];
  hasPendingUpload?: boolean;
  stagedCustomerCard?: MosChatCustomerCard | null;
  replyingToReply: { id: string; senderName: string; text: string } | null;
  setReplyingToReply: React.Dispatch<React.SetStateAction<{ id: string; senderName: string; text: string } | null>>;
  isUrgent: boolean;
  setIsUrgent: React.Dispatch<React.SetStateAction<boolean>>;
  effectiveThreadTextRef: React.MutableRefObject<string>;
  threadInputRef: React.RefObject<HTMLTextAreaElement | null>;
  setThreadInput: React.Dispatch<React.SetStateAction<string>>;
  setThreadCursorPos: (pos: number) => void;
  applyThreadTextUpdate: (updater: string | ((prev: string) => string)) => void;
  handleThreadSubmit: () => void;
  triggerFilePicker: (scope: 'main' | 'thread') => void;
  setDriveLinkModalOpen?: (open: boolean) => void;
  uploadTargetRef?: React.MutableRefObject<SafeAny>;
  handleOpenCustomerPicker?: (scope?: 'main' | 'thread') => void;
  openTaskModalFromMessage?: (msg: MosChatMessage | null, reply?: SafeAny) => void;
  canUseAiCopilot: boolean;
  isStrictDannySuperAdmin: boolean;
  setTriggerWorkflowModalOpen?: (open: boolean) => void;
  setInitialWorkflowCode?: (code: string) => void;
  setRichEditorModalState: (state: SafeAny) => void;
  renderAppleNotesFormatToolbar: (
    scope: SafeAny,
    variant?: SafeAny,
    overrides?: { isPreview?: boolean; onTogglePreview?: () => void; onClose?: () => void }
  ) => React.ReactNode;
  renderComposerEmojiPickerContent: (scope?: SafeAny) => React.ReactNode;
  renderRichTextMessage: (
    text?: string,
    isMine?: boolean,
    opts?: { onQuoteClick?: (senderName: string, quotedContent: string) => void }
  ) => React.ReactNode;
  checkForMentionTrigger: (text: string, cursorPos: number, scope: SafeAny) => void;
  handleMentionKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>, scope: SafeAny) => boolean;
  handleApplyFormat: (formatType: SafeAny, scope: SafeAny, extraValue?: string) => void;
  handleSmartListEnterKey: (
    text: string,
    selectionStart: number,
    selectionEnd: number
  ) => { handled: boolean; nextText: string; nextCursor: number };
  isComposingRef: React.MutableRefObject<boolean>;
  lastCompositionEndMsRef: React.MutableRefObject<number>;
}

export const MosChatThreadComposerDesktop: React.FC<MosChatThreadComposerDesktopProps> = ({
  activeThreadMessage,
  activeConversation,
  AI_COPILOT_CONV_ID,
  isDark,
  token,
  draggingRootMsgId,
  isDraggingOverThread,
  setIsDraggingOverThread,
  isDraggingOver,
  setIsDraggingOver,
  handleProcessImageFiles,
  formatBarOpenThread,
  setFormatBarOpenThread,
  isPreviewModeThread,
  setIsPreviewModeThread,
  openStickerPopoverKey,
  setOpenStickerPopoverKey,
  localThreadHasText,
  setLocalThreadHasText,
  threadAttachments,
  hasPendingUpload = false,
  stagedCustomerCard,
  replyingToReply,
  setReplyingToReply,
  isUrgent,
  setIsUrgent,
  effectiveThreadTextRef,
  threadInputRef,
  setThreadInput,
  setThreadCursorPos,
  applyThreadTextUpdate,
  handleThreadSubmit,
  triggerFilePicker,
  setDriveLinkModalOpen,
  uploadTargetRef,
  handleOpenCustomerPicker,
  openTaskModalFromMessage,
  canUseAiCopilot,
  isStrictDannySuperAdmin,
  setTriggerWorkflowModalOpen,
  setInitialWorkflowCode,
  setRichEditorModalState,
  renderAppleNotesFormatToolbar,
  renderComposerEmojiPickerContent,
  renderRichTextMessage,
  checkForMentionTrigger,
  handleMentionKeyDown,
  handleApplyFormat,
  handleSmartListEnterKey,
  isComposingRef,
  lastCompositionEndMsRef,
}) => {
  const handleInsertMention = () => {
    applyThreadTextUpdate((prev) => {
      const next = `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}@`;
      setTimeout(() => {
        threadInputRef.current?.focus();
        const len = next.length;
        threadInputRef.current?.setSelectionRange(len, len);
        checkForMentionTrigger(next, len, 'thread');
      }, 20);
      return next;
    });
  };

  const handleInsertMaiMention = () => {
    applyThreadTextUpdate((prev) => (/(?:^|\s)@\s*mai\b/i.test(prev) ? prev : `@MAI ${prev}`));
    setTimeout(() => {
      threadInputRef.current?.focus();
    }, 20);
  };

  return (
    <div>
      {formatBarOpenThread &&
        renderAppleNotesFormatToolbar('thread', 'inline', {
          isPreview: isPreviewModeThread,
          onTogglePreview: () => setIsPreviewModeThread((prev) => !prev),
          onClose: () => setFormatBarOpenThread(false),
        })}

      {isPreviewModeThread ? (
        <div
          className="w-full min-h-[50px] max-h-[160px] overflow-y-auto px-1 py-1 rounded-lg select-text mb-1"
          style={{ color: token.colorText }}
        >
          <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-amber-500/20 text-[10.5px] font-bold text-amber-500">
            <div className="flex items-center gap-1.5">
              <Eye size={12} />
              <span>Đang xem trước phản hồi luồng</span>
            </div>
            <button
              type="button"
              onClick={() => setIsPreviewModeThread(false)}
              className="text-[10.5px] px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 font-medium transition-colors cursor-pointer"
            >
              Quay lại sửa
            </button>
          </div>
          {(effectiveThreadTextRef.current || '').trim() ? (
            <div className="prose max-w-none text-[13px]">
              {renderRichTextMessage(effectiveThreadTextRef.current, false)}
            </div>
          ) : (
            <div className="text-zinc-500 text-[11.5px] italic py-1">Chưa có nội dung để xem trước...</div>
          )}
        </div>
      ) : (
        <textarea
          ref={threadInputRef}
          rows={1}
          defaultValue={effectiveThreadTextRef.current}
          onDragOver={(e) => {
            if (draggingRootMsgId) return;
            const hasFiles =
              Boolean(e.dataTransfer?.types?.includes('Files')) || Boolean(e.dataTransfer?.files?.length);
            if (hasFiles) {
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = 'copy';
              if (!isDraggingOverThread) setIsDraggingOverThread(true);
              if (isDraggingOver) setIsDraggingOver(false);
            }
          }}
          onDrop={(e) => {
            if (draggingRootMsgId) return;
            if (e.dataTransfer?.files?.length) {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingOver(false);
              setIsDraggingOverThread(false);
              void handleProcessImageFiles(e.dataTransfer.files, 'upload', 'thread');
            }
          }}
          onChange={(e) => {
            const next = e.target.value;
            effectiveThreadTextRef.current = next;
            const nextHas = Boolean(next.trim());
            setLocalThreadHasText((old) => (old === nextHas ? old : nextHas));
            syncTextareaHeightSmart(e.target, 140, 36);
            setThreadInput(next);
            const pos = e.target.selectionEnd || 0;
            setThreadCursorPos(pos);
            checkForMentionTrigger(next, pos, 'thread');
          }}
          onSelect={(e) => {
            const el = e.target as HTMLTextAreaElement;
            const pos = el.selectionEnd || 0;
            setThreadCursorPos(pos);
            checkForMentionTrigger(el.value, pos, 'thread');
          }}
          onKeyDown={(e) => {
            if (handleMentionKeyDown(e, 'thread')) return;
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
              e.preventDefault();
              handleApplyFormat('bold', 'thread');
              return;
            }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
              e.preventDefault();
              handleApplyFormat('italic', 'thread');
              return;
            }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'u') {
              e.preventDefault();
              handleApplyFormat('underline', 'thread');
              return;
            }
            if (e.key === 'Enter' && e.shiftKey) {
              const el = e.currentTarget;
              const currentVal = effectiveThreadTextRef.current || el.value || '';
              const smart = handleSmartListEnterKey(currentVal, el.selectionStart || 0, el.selectionEnd || 0);
              if (smart?.handled) {
                e.preventDefault();
                applyThreadTextUpdate(smart.nextText);
                setThreadCursorPos(smart.nextCursor);
                setTimeout(() => {
                  el.focus();
                  el.setSelectionRange(smart.nextCursor, smart.nextCursor);
                }, 0);
                return;
              }
            }
            if (e.key === 'Escape' && replyingToReply) {
              e.preventDefault();
              setReplyingToReply(null);
              return;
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
              handleThreadSubmit();
            }
          }}
          placeholder="Trả lời vào luồng..."
          className="w-full bg-transparent border-0 outline-none focus:outline-none focus-visible:outline-none text-[13px] resize-none leading-relaxed px-0.5 py-1 min-h-[36px]"
          style={{
            color: token.colorText,
            maxHeight: 140,
            outline: 'none',
            boxShadow: 'none',
          }}
        />
      )}

      <MosChatComposerToolbar
        scope="thread"
        isDark={isDark}
        token={token}
        canUseAiCopilot={canUseAiCopilot}
        isStrictDannySuperAdmin={isStrictDannySuperAdmin}
        isAiPrivateConv={activeConversation?.id === AI_COPILOT_CONV_ID}
        formatBarOpen={formatBarOpenThread}
        onToggleFormatBar={() => setFormatBarOpenThread((prev) => !prev)}
        openStickerPopoverKey={openStickerPopoverKey}
        setOpenStickerPopoverKey={setOpenStickerPopoverKey}
        renderEmojiPickerContent={() => renderComposerEmojiPickerContent('thread')}
        onTriggerFilePicker={() => triggerFilePicker('thread')}
        onInsertMention={handleInsertMention}
        onInsertMaiMention={handleInsertMaiMention}
        isUrgent={isUrgent}
        onToggleUrgent={() => setIsUrgent((prev) => !prev)}
        hasStagedCustomerCard={Boolean(stagedCustomerCard)}
        onOpenDriveLink={() => {
          if (uploadTargetRef) uploadTargetRef.current = { scope: 'thread' };
          setDriveLinkModalOpen?.(true);
        }}
        onOpenCustomerPicker={handleOpenCustomerPicker ? () => handleOpenCustomerPicker('thread') : undefined}
        onOpenRichEditor={(initialMode) => {
          setRichEditorModalState({
            open: true,
            scope: 'thread',
            title: 'Soạn thảo phản hồi (CKEditor)',
            initialMode,
          });
        }}
        onOpenTaskModal={openTaskModalFromMessage ? () => openTaskModalFromMessage(activeThreadMessage) : undefined}
        onTriggerWorkflow={
          setTriggerWorkflowModalOpen
            ? () => {
                if (setInitialWorkflowCode) setInitialWorkflowCode('WF_CASH_ADVANCE');
                setTriggerWorkflowModalOpen(true);
              }
            : undefined
        }
        canSend={Boolean(localThreadHasText || threadAttachments.length > 0 || stagedCustomerCard)}
        hasPendingUpload={hasPendingUpload}
        onSend={() => void handleThreadSubmit()}
      />
    </div>
  );
};
