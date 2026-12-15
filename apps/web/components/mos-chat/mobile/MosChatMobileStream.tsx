'use client';

import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import {
  ArrowDown,
  MessageSquare,
  Sparkles,
  Hash,
  Lock,
  Loader2,
  Pin,
  PinOff,
  ChevronRight,
  CornerDownRight,
} from 'lucide-react';
import dayjs from 'dayjs';
import type { MosCalendarRsvpStatus, MosChatMessage } from '@mos-lab/shared';
import { useMosChat } from '../context/MosChatContext';
import { useTheme } from '../../../context/ThemeContext';
import { AI_COPILOT_CONV_ID, isSpaceEmoji } from '../constants/chat-constants';
import { MosChatMobileMessageItem } from './MosChatMobileMessageItem';
import { MosChatAvatar } from '../MosChatAvatar';

export interface MosChatMobileStreamProps {
  onOpenThread: (msg: MosChatMessage) => void;
  onOpenGallery?: (message: MosChatMessage, attachmentIndex: number) => void;
  onOpenPinnedTab?: () => void;
  onOpenCalendarDetail?: (eventId: string) => void;
  onRsvpCalendarEvent?: (
    eventId: string,
    status: MosCalendarRsvpStatus,
    note?: string | null,
    onBehalfOfStaffId?: number | null
  ) => Promise<void> | void;
  onApproveCalendarProposal?: (
    eventId: string,
    decision: 'APPROVE' | 'REJECT',
    note?: string | null
  ) => Promise<boolean> | void;
}

export const MosChatMobileStream: React.FC<MosChatMobileStreamProps> = ({
  onOpenThread,
  onOpenGallery,
  onOpenPinnedTab,
  onOpenCalendarDetail,
  onRsvpCalendarEvent,
  onApproveCalendarProposal,
}) => {
  const { themeMode = 'dark' } = useTheme();
  const isDark = themeMode === 'dark';
  const { messages, activeConversation, activeConvId, isAiThinking, pinnedMessages, togglePinMessage, staffDirectory } =
    useMosChat();
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [showScrollBottom, setShowScrollBottom] = useState<boolean>(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState<number>(0);
  const [pinnedBannerIndex, setPinnedBannerIndex] = useState<number>(0);
  const prevMessagesLengthRef = useRef<number>(messages.length);
  const prevConvIdRef = useRef<string | null>(null);
  const initialScrollDoneForConvRef = useRef<Record<string, boolean>>({});

  const currentPinnedMsg = useMemo(() => {
    if (!pinnedMessages || pinnedMessages.length === 0) return null;
    return pinnedMessages[pinnedBannerIndex % pinnedMessages.length];
  }, [pinnedMessages, pinnedBannerIndex]);

  const handleScrollToMessage = (msgId: string) => {
    const el = document.getElementById(`mos-chat-msg-${msgId}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-amber-400', 'bg-amber-500/10');
      setTimeout(() => {
        el.classList.remove('ring-2', 'ring-amber-400', 'bg-amber-500/10');
      }, 2500);
    }
  };

  // Group messages by day
  const groupedMessages = useMemo(() => {
    const groups: { date: string; items: MosChatMessage[] }[] = [];
    messages.forEach((msg) => {
      const dayStr = dayjs(msg.createdAt).format('YYYY-MM-DD');
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.date === dayStr) {
        lastGroup.items.push(msg);
      } else {
        groups.push({ date: dayStr, items: [msg] });
      }
    });
    return groups;
  }, [messages]);

  // Handle scroll detection
  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isUp = distanceFromBottom > 120;
    setShowScrollBottom(isUp);
    if (!isUp) {
      setUnreadBelowCount(0);
    }
  };

  // Robust scroll to bottom helper (sets scrollTop & calls scrollIntoView)
  const isMountedRef = useRef<boolean>(true);
  const scrollTimersRef = useRef<number[]>([]);
  const scrollRafRef = useRef<number | null>(null);

  const clearScheduledScrollTimers = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    scrollTimersRef.current.forEach((id) => window.clearTimeout(id));
    scrollTimersRef.current = [];
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearScheduledScrollTimers();
    };
  }, [clearScheduledScrollTimers]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    if (!isMountedRef.current || typeof window === 'undefined') return;
    const el = containerRef.current;
    if (el) {
      if (typeof el.scrollTo === 'function') {
        try {
          el.scrollTo({ top: el.scrollHeight, behavior });
        } catch {
          // Safe fallback
        }
      }
      try {
        el.scrollTop = el.scrollHeight;
      } catch {
        // Safe fallback in mock/restricted environments
      }
    }
    if (bottomRef.current && typeof bottomRef.current.scrollIntoView === 'function') {
      try {
        bottomRef.current.scrollIntoView({ behavior, block: 'end' });
      } catch {
        // Safe fallback
      }
    }
    if (isMountedRef.current && typeof window !== 'undefined') {
      setUnreadBelowCount(0);
    }
  }, []);

  // Multi-pass scroll scheduler to handle image rendering & asynchronous DOM reflow
  const scheduleScrollToBottom = useCallback(
    (behavior: ScrollBehavior = 'auto') => {
      clearScheduledScrollTimers();
      const execute = () => scrollToBottom(behavior);
      execute();
      if (typeof window !== 'undefined') {
        scrollRafRef.current = window.requestAnimationFrame(() => {
          if (!isMountedRef.current || typeof window === 'undefined') return;
          execute();
          scrollTimersRef.current = [
            window.setTimeout(execute, 40),
            window.setTimeout(execute, 120),
            window.setTimeout(execute, 260),
            window.setTimeout(execute, 500),
          ];
        });
      }
    },
    [clearScheduledScrollTimers, scrollToBottom]
  );

  // INVARIANT (MOS-BUG-152): Auto scroll to bottom when switching spaces/conversations
  useEffect(() => {
    if (!activeConvId) return;
    const isNewConv = prevConvIdRef.current !== activeConvId;
    prevConvIdRef.current = activeConvId;

    if (isNewConv) {
      initialScrollDoneForConvRef.current[activeConvId] = false;
      prevMessagesLengthRef.current = 0;
      scheduleScrollToBottom('auto');
    }
  }, [activeConvId, scheduleScrollToBottom]);

  // INVARIANT (MOS-BUG-152): Auto scroll on initial space messages load OR new incoming messages
  useEffect(() => {
    if (!activeConvId) return;
    const el = containerRef.current;
    const currentLen = messages.length;
    const prevLen = prevMessagesLengthRef.current;
    const isNewMessage = currentLen > prevLen;
    prevMessagesLengthRef.current = currentLen;

    const isInitialForThisConv = !initialScrollDoneForConvRef.current[activeConvId];

    // When space messages are loaded or first rendered, ALWAYS scroll to bottom to show the latest messages!
    if (isInitialForThisConv && currentLen > 0) {
      initialScrollDoneForConvRef.current[activeConvId] = true;
      scheduleScrollToBottom('auto');
      return;
    }

    if (!isNewMessage || !el) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;

    // If near bottom (within 160px), automatically follow new messages to the bottom
    if (distanceFromBottom < 160) {
      scheduleScrollToBottom('smooth');
    } else {
      // User is reading history higher up, notify with floating unread pill
      setUnreadBelowCount((c) => c + (currentLen - prevLen));
    }
  }, [activeConvId, messages.length, isAiThinking, scheduleScrollToBottom]);

  // Keep scroll at bottom when content dimensions change (e.g. image loads or emoji/stickers expand)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const ro = new ResizeObserver(() => {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      if (distanceFromBottom < 120 || !initialScrollDoneForConvRef.current[activeConvId || '']) {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          scrollToBottom('auto');
        }, 30);
      }
    });

    ro.observe(el);
    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      ro.disconnect();
    };
  }, [activeConvId, scrollToBottom]);

  const isSpace = activeConversation?.type === 'space';

  return (
    <div className="relative flex-1 flex flex-col h-full bg-[var(--background)] text-[var(--mos-text)] overflow-hidden">
      {/* Top Pinned Messages Banner (Google Chat mobile style) */}
      {pinnedMessages.length > 0 && currentPinnedMsg && (
        <div
          className={`shrink-0 px-3 py-2 border-b flex items-center justify-between gap-2 shadow-sm z-20 backdrop-blur-md ${
            isDark
              ? 'bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-[var(--mos-surface)] border-amber-500/30'
              : 'bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-[var(--mos-surface)] border-amber-500/35'
          }`}
        >
          <div
            onClick={() => handleScrollToMessage(currentPinnedMsg.id)}
            className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer active:opacity-75"
            role="button"
            tabIndex={0}
            aria-label={`Đi đến tin nhắn đã ghim: ${currentPinnedMsg.senderName}`}
          >
            <Pin
              className={`w-4 h-4 shrink-0 ${isDark ? 'text-amber-400 fill-amber-400' : 'text-amber-600 fill-amber-600'}`}
            />
            <div className="min-w-0 flex-1 flex items-center gap-1.5 text-xs">
              <span className={`font-bold shrink-0 tabular-nums ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>
                Ghim
                {pinnedMessages.length > 1
                  ? ` (${(pinnedBannerIndex % pinnedMessages.length) + 1}/${pinnedMessages.length})`
                  : ''}
                :
              </span>
              <MosChatAvatar
                size="xs"
                src={currentPinnedMsg.senderAvatar}
                name={currentPinnedMsg.senderName}
                staffId={currentPinnedMsg.senderId}
                staffDirectory={staffDirectory}
              />
              <span className="font-semibold text-[var(--mos-text)] shrink-0">{currentPinnedMsg.senderName}:</span>
              <span className="text-[var(--mos-text-muted)] truncate">
                {currentPinnedMsg.text ||
                  (currentPinnedMsg.customerCard
                    ? `[Khách hàng: ${currentPinnedMsg.customerCard.name}]`
                    : 'Tệp đính kèm')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {pinnedMessages.length > 1 && (
              <button
                type="button"
                onClick={() => setPinnedBannerIndex((prev) => (prev + 1) % pinnedMessages.length)}
                className={`p-1 rounded text-[var(--mos-text-muted)] active:scale-95 transition-transform ${
                  isDark ? 'hover:text-amber-400' : 'hover:text-amber-600'
                }`}
                aria-label="Tin ghim tiếp theo"
                title="Tin ghim tiếp theo"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}

            {onOpenPinnedTab && (
              <button
                type="button"
                onClick={onOpenPinnedTab}
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border active:scale-95 transition-transform tabular-nums ${
                  isDark
                    ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                    : 'bg-amber-500/15 text-amber-700 border-amber-500/40'
                }`}
                aria-label="Xem tất cả tin ghim"
              >
                Tất cả ({pinnedMessages.length})
              </button>
            )}

            <button
              type="button"
              onClick={() => togglePinMessage(currentPinnedMsg.id)}
              className={`p-1 rounded text-[var(--mos-text-muted)] active:scale-95 transition-transform ${
                isDark ? 'hover:text-rose-400' : 'hover:text-rose-600'
              }`}
              aria-label="Bỏ ghim tin nhắn"
              title="Bỏ ghim"
            >
              <PinOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Message Feed */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-2 select-none"
      >
        {/* Welcome Header */}
        {activeConversation?.id === AI_COPILOT_CONV_ID ? (
          <div
            className={`pt-6 pb-4 text-center border-b border-purple-500/30 mb-4 rounded-2xl ${
              isDark
                ? 'bg-gradient-to-b from-purple-950/20 to-transparent'
                : 'bg-gradient-to-b from-purple-500/10 to-transparent'
            }`}
          >
            <div className="w-14 h-14 mx-auto rounded-3xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center text-white mb-2.5 shadow-lg shadow-purple-500/25">
              <Sparkles className="w-7 h-7 animate-pulse text-white" />
            </div>
            <h2 className="text-base font-bold text-[var(--mos-text)] flex items-center justify-center gap-1.5">
              <span>Trợ lý mOS AI (MAI)</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-bold uppercase border ${
                  isDark
                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                    : 'bg-purple-500/15 text-purple-700 border-purple-500/35'
                }`}
              >
                mOS AI
              </span>
            </h2>
            <p className="text-xs text-[var(--mos-text-muted)] mt-1 max-w-xs mx-auto leading-relaxed">
              Kênh 1-1 riêng tư · Mặc định chỉ bạn xem được; bạn có thể chia sẻ từng phiên (người khác chỉ xem).
            </p>
          </div>
        ) : (
          <div className="pt-6 pb-4 text-center border-b border-[var(--mos-surface-border)] mb-4">
            <div className="mx-auto mb-2.5 flex justify-center">
              {isSpace ? (
                <div
                  className={`w-14 h-14 rounded-3xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center shadow-sm ${
                    isDark ? 'text-amber-400' : 'text-amber-600'
                  }`}
                >
                  {activeConversation?.avatar && isSpaceEmoji(activeConversation.avatar) ? (
                    <span className="text-2xl leading-none">{activeConversation.avatar}</span>
                  ) : (
                    <Hash className="w-7 h-7" />
                  )}
                </div>
              ) : (
                <MosChatAvatar
                  size={56}
                  shape="square"
                  src={activeConversation?.avatar}
                  name={activeConversation?.name}
                  staffId={activeConversation?.participantStaffId}
                  staffDirectory={staffDirectory}
                />
              )}
            </div>
            <h2 className="text-base font-bold text-[var(--mos-text)]">
              {isSpace
                ? `Chào mừng bạn đến với #${activeConversation?.name || 'cuộc trò chuyện'}`
                : activeConversation?.name || 'Cuộc trò chuyện'}
            </h2>
            <p className="text-xs text-[var(--mos-text-muted)] mt-1 max-w-xs mx-auto">
              {activeConversation?.subtitle || 'Không gian trao đổi công việc và điều phối vận hành'}
            </p>
          </div>
        )}

        {/* Message Groups */}
        {groupedMessages.map((group) => {
          const dateLabel = (() => {
            const dt = dayjs(group.date);
            const now = dayjs();
            if (dt.isSame(now, 'day')) return 'Hôm nay';
            if (dt.isSame(now.subtract(1, 'day'), 'day')) return 'Hôm qua';
            return dt.format('DD [tháng] MM, YYYY');
          })();

          return (
            <div key={group.date} className="space-y-1">
              {/* Date Divider Pill */}
              <div className="flex items-center justify-center my-3">
                <span className="px-3 py-0.5 rounded-full text-[11px] font-medium bg-[var(--mos-surface-muted)] text-[var(--mos-text-muted)] border border-[var(--mos-surface-border)] shadow-sm">
                  {dateLabel}
                </span>
              </div>

              {/* Messages in date group */}
              {group.items.map((msg, idx) => (
                <MosChatMobileMessageItem
                  key={msg.id}
                  message={msg}
                  prevMessage={idx > 0 ? group.items[idx - 1] : undefined}
                  onOpenThread={onOpenThread}
                  onOpenGallery={onOpenGallery}
                  onOpenCalendarDetail={onOpenCalendarDetail}
                  onRsvpCalendarEvent={onRsvpCalendarEvent}
                  onApproveCalendarProposal={onApproveCalendarProposal}
                />
              ))}
            </div>
          );
        })}

        {/* MAI Copilot Thinking Shimmer Pill */}
        {isAiThinking && (
          <div
            className={`flex items-center gap-2.5 p-3 my-2 mx-1 rounded-2xl border text-xs animate-pulse shadow-lg ${
              isDark
                ? 'bg-gradient-to-r from-purple-950/70 via-indigo-950/60 to-purple-950/70 border-purple-500/40 text-purple-200'
                : 'bg-gradient-to-r from-purple-500/15 via-indigo-500/10 to-purple-500/15 border-purple-500/35 text-purple-900'
            }`}
          >
            <div className="w-6 h-6 rounded-full bg-purple-600 flex items-center justify-center text-white text-xs font-bold shadow-sm shrink-0">
              🤖
            </div>
            <div className="flex-1 min-w-0">
              <span className={`font-semibold ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>MAI Copilot:</span>{' '}
              Đang suy nghĩ và trả lời vào nhóm...
            </div>
            <Loader2
              className={`w-3.5 h-3.5 animate-spin shrink-0 ${isDark ? 'text-purple-400' : 'text-purple-600'}`}
            />
          </div>
        )}

        <div ref={bottomRef} className="h-1" />
      </div>

      {/* Floating Scroll to Bottom Button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          className="absolute right-4 bottom-20 z-20 flex items-center gap-1.5 px-3 py-2 rounded-full bg-[var(--mos-surface-raised)] border border-[var(--mos-surface-border-strong)] text-[var(--mos-text)] shadow-xl backdrop-blur-md active:scale-95 transition-transform"
          aria-label="Cuộn xuống tin nhắn mới"
        >
          <ArrowDown className="w-4 h-4 text-[var(--mos-accent)]" />
          <span className="text-xs font-semibold">Tin mới</span>
          {unreadBelowCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-[10px] font-bold text-white tabular-nums">
              {unreadBelowCount}
            </span>
          )}
        </button>
      )}
    </div>
  );
};
