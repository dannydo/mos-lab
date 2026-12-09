import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { MosChatConversation, MosChatMessage, MosChatThreadReply, SafeAny } from '@mos-lab/shared';
import { chatRealtimeHub } from '../chat-realtime.hub.js';
import { loadChatState, saveConversations } from '../chat-state-store.js';
import { withChatMutationLock } from './repo-schema-and-lock.js';

const BOT_DEDUP_WINDOW_MS = 120_000;

function sanitizeAndFormatBotText(rawText: string, recipientName?: string): string {
  let cleanText = (rawText || '')
    .replace(/<action[\s\S]*?<\/action>/gi, '')
    .replace(/<\/?action[^>]*>/gi, '')
    .trim();

  if (recipientName && !cleanText.includes(`@${recipientName}`)) {
    cleanText = `Chào @${recipientName}, ${cleanText}`;
  }
  return cleanText;
}

function stripBotGreeting(text: string): string {
  return text.trim().replace(/^Chào\s+@[^,]+,\s*/i, '');
}

function isPrematureBotText(text: string, createdAt: string, nowMs: number): boolean {
  return (
    text.includes('Người dùng hiện tại') ||
    text.includes('Hiện kết nối MAI đang bận') ||
    (text.length < 100 && Math.abs(nowMs - new Date(createdAt).getTime()) < BOT_DEDUP_WINDOW_MS)
  );
}

function isDuplicateBotEntry(entryText: string, entryCreatedAt: string, cleanText: string, nowMs: number): boolean {
  const sameText =
    entryText === cleanText ||
    entryText.trim() === cleanText.trim() ||
    stripBotGreeting(entryText) === stripBotGreeting(cleanText);
  return sameText && Math.abs(nowMs - new Date(entryCreatedAt).getTime()) < BOT_DEDUP_WINDOW_MS;
}

function applyBotUpdatesToEntry<
  T extends { text: string; aiThinking?: string | null; aiAction?: SafeAny; aiActions?: SafeAny },
>(
  entry: T,
  cleanText: string,
  message: { thinking?: string | null; suggestedAction?: SafeAny; suggestedActions?: SafeAny[] }
): void {
  entry.text = cleanText;
  entry.aiThinking = message.thinking || entry.aiThinking || null;
  entry.aiAction = message.suggestedAction || entry.aiAction || null;
  entry.aiActions =
    message.suggestedActions || (message.suggestedAction ? [message.suggestedAction] : entry.aiActions || null);
}

function resolveSseTargetStaffIds(conv: MosChatConversation): Array<number | string> | undefined {
  if (conv.type === 'dm' || conv.id.startsWith('dm-')) {
    const ids = new Set<number | string>();
    if (conv.participantStaffId != null) ids.add(conv.participantStaffId);
    for (const member of conv.memberIds || []) {
      if (member != null && String(member).trim()) ids.add(member);
    }
    const pairMatch = conv.id.match(/^dm-pair-(\d+)-(\d+)$/);
    if (pairMatch) {
      ids.add(Number(pairMatch[1]));
      ids.add(Number(pairMatch[2]));
    }
    return ids.size > 0 ? Array.from(ids) : undefined;
  }

  if (Array.isArray(conv.memberIds) && conv.memberIds.length > 0) {
    return conv.memberIds;
  }
  return undefined;
}

function buildFallbackSpaceConversation(conversationId: string, nowIso: string): MosChatConversation {
  const slug = conversationId.replace(/^space-/, '');
  const isCore = slug.includes('core');
  return {
    id: conversationId,
    type: 'space',
    name: slug,
    subtitle: isCore ? 'Không gian phối hợp Ban Điều Hành & Đội Ngũ Cốt Lõi' : `Không gian trao đổi ${slug}`,
    roleTag: isCore ? 'Core Team' : 'Space',
    color: isCore ? '#722ed1' : '#10b981',
    memberCount: 5,
    unreadCount: 0,
    updatedAt: nowIso,
    messages: [],
  };
}

function mapRelationalRowToReply(row: SafeAny): MosChatThreadReply {
  const meta = (row.metadataJson || {}) as SafeAny;
  const isDeleted = Boolean(row.isDeleted || meta.isDeleted);
  return {
    ...meta,
    id: row.id,
    senderId: meta.senderId ?? row.senderId,
    senderName: row.senderName,
    senderRole: row.senderRole,
    senderAvatar: row.senderAvatar,
    roleColor: row.roleColor ?? meta.roleColor,
    text: row.text,
    timeLabel: row.timeLabel,
    createdAt: meta.createdAt || (row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString()),
    isDeleted,
    missionId: row.missionId ?? meta.missionId ?? null,
  };
}

function mapRelationalRowToMessage(row: SafeAny, thread: MosChatThreadReply[]): MosChatMessage {
  const meta = (row.metadataJson || {}) as SafeAny;
  const isDeleted = Boolean(row.isDeleted || meta.isDeleted);
  return {
    ...meta,
    id: row.id,
    conversationId: row.conversationId,
    senderId: meta.senderId ?? row.senderId,
    senderName: row.senderName,
    senderRole: row.senderRole,
    senderAvatar: row.senderAvatar,
    roleColor: row.roleColor ?? meta.roleColor,
    text: row.text,
    timeLabel: row.timeLabel,
    createdAt: meta.createdAt || (row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString()),
    pinned: Boolean(row.pinned),
    isDeleted,
    taskId: row.taskId ?? meta.taskId ?? null,
    missionId: row.missionId ?? meta.missionId ?? null,
    missionKey: row.missionKey ?? meta.missionKey ?? null,
    workflowInstanceId: row.workflowInstanceId ?? meta.workflowInstanceId ?? null,
    thread,
  };
}

async function hydrateConversationFromRelationalDb(
  crm: SafeAny,
  conversationId: string
): Promise<MosChatConversation | null> {
  if (typeof crm?.crmChatConversation?.findUnique !== 'function') return null;
  const row = await crm.crmChatConversation.findUnique({ where: { id: conversationId } }).catch(() => null);
  if (!row) return null;

  const payload = (row.payloadJson || {}) as SafeAny;
  return {
    ...payload,
    id: row.id,
    type: (row.type as 'dm' | 'space') || 'space',
    name: row.name,
    subtitle: row.subtitle ?? payload.subtitle,
    roleTag: row.roleTag ?? payload.roleTag,
    color: row.color || payload.color || '#1a73e8',
    avatar: row.avatar ?? payload.avatar,
    participantStaffId: row.participantStaffId ?? payload.participantStaffId,
    isSelf: Boolean(row.isSelf ?? payload.isSelf),
    memberIds: Array.isArray(row.memberIdsJson) ? row.memberIdsJson : payload.memberIds,
    memberNicknames: (row.memberNicknamesJson as Record<string, string>) || payload.memberNicknames || {},
    unreadCount: payload.unreadCount || 0,
    messages: [],
    updatedAt: payload.updatedAt || (row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString()),
  };
}

async function hydrateParentMessageFromRelationalDb(
  crm: SafeAny,
  conversationId: string,
  parentMessageId: string
): Promise<MosChatMessage | null> {
  if (typeof crm?.crmChatMessage?.findFirst !== 'function') return null;
  const row = await crm.crmChatMessage
    .findFirst({
      where: {
        id: parentMessageId,
        conversationId,
      },
    })
    .catch(() => null);
  if (!row) return null;

  const replyRows =
    typeof crm?.crmChatMessage?.findMany === 'function'
      ? await crm.crmChatMessage
          .findMany({
            where: {
              conversationId,
              parentMessageId,
            },
            orderBy: { createdAt: 'asc' },
          })
          .catch(() => [])
      : [];

  const thread = Array.isArray(replyRows) ? replyRows.map(mapRelationalRowToReply) : [];
  return mapRelationalRowToMessage(row, thread);
}

/**
 * Append an AI bot message directly into a chat conversation via `loadChatState` + `saveConversations`
 * and publish a realtime SSE `MESSAGE_CREATED` event.
 */
export async function appendBotMessageToChatConversation(
  fastify: FastifyInstance,
  conversationId: string,
  message: {
    text: string;
    thinking?: string | null;
    suggestedAction?: SafeAny;
    suggestedActions?: SafeAny[];
    senderName?: string;
    recipientName?: string;
  }
): Promise<MosChatMessage | null> {
  return withChatMutationLock(async () => {
    const crm = (fastify as SafeAny)?.prisma?.crm;
    if (!crm) return null;

    try {
      const state = await loadChatState(fastify);
      const convs = state.conversations;
      const now = new Date();
      const nowMs = now.getTime();
      const nowIso = now.toISOString();

      let conv = convs.find((c) => c.id === conversationId) || null;
      if (!conv) {
        conv = await hydrateConversationFromRelationalDb(crm, conversationId);
        if (!conv && conversationId.startsWith('space-')) {
          conv = buildFallbackSpaceConversation(conversationId, nowIso);
        }
        if (!conv) return null;
        convs.unshift(conv);
      }

      conv.messages = conv.messages || [];
      const timeLabel = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
      const cleanText = sanitizeAndFormatBotText(message.text, message.recipientName);
      const targetStaffIds = resolveSseTargetStaffIds(conv);

      const existingPrematureBotMsg = conv.messages.find(
        (m) => m.isAiBot && isPrematureBotText(m.text, m.createdAt, nowMs)
      );
      if (existingPrematureBotMsg) {
        applyBotUpdatesToEntry(existingPrematureBotMsg, cleanText, message);
        conv.updatedAt = nowIso;
        await saveConversations(fastify, convs, {
          touchedConversation: conv,
          touchedMessage: existingPrematureBotMsg,
        });
        chatRealtimeHub.publish({
          type: 'MESSAGE_CREATED',
          conversationId: conv.id,
          actorStaffId: 'wings-ai-copilot',
          targetStaffIds,
          payload: {
            conversationId: conv.id,
            message: existingPrematureBotMsg,
          },
        });
        return existingPrematureBotMsg;
      }

      const recentBotMsg = conv.messages
        .slice(-15)
        .find((m) => m.isAiBot && isDuplicateBotEntry(m.text, m.createdAt, cleanText, nowMs));
      if (recentBotMsg) {
        return recentBotMsg;
      }

      try {
        const recentRelational = await crm.crmChatMessage?.findFirst({
          where: {
            conversationId: conv.id,
            parentMessageId: null,
            senderName: { contains: 'MAI' },
            createdAt: { gte: new Date(nowMs - BOT_DEDUP_WINDOW_MS) },
          },
          orderBy: { createdAt: 'desc' },
          select: { id: true, text: true },
        });
        if (recentRelational) {
          const relTrim = stripBotGreeting(recentRelational.text);
          const curTrim = stripBotGreeting(cleanText);
          if (relTrim === curTrim || relTrim.slice(0, 100) === curTrim.slice(0, 100)) {
            const foundInConv = conv.messages.find((m) => m.id === recentRelational.id);
            if (foundInConv) return foundInConv;
          }
        }
      } catch {
        // non-blocking relational dedup check
      }

      const newMsg: MosChatMessage = {
        id: `msg-${randomUUID().slice(0, 8)}`,
        conversationId: conv.id,
        senderId: 'wings-ai-copilot',
        senderName: message.senderName || '🤖 MAI',
        senderRole: 'mOS AI',
        senderAvatar: 'MAI',
        roleColor: '#8b5cf6',
        text: cleanText,
        timeLabel,
        createdAt: nowIso,
        reactions: {},
        customerCard: null,
        thread: [],
        isAiBot: true,
        aiThinking: message.thinking || null,
        aiAction: message.suggestedAction || null,
        aiActions: message.suggestedActions || (message.suggestedAction ? [message.suggestedAction] : null),
      };

      conv.messages.push(newMsg);
      conv.updatedAt = nowIso;

      await saveConversations(fastify, convs, {
        touchedConversation: conv,
        touchedMessage: newMsg,
      });

      chatRealtimeHub.publish({
        type: 'MESSAGE_CREATED',
        conversationId: conv.id,
        actorStaffId: 'wings-ai-copilot',
        targetStaffIds,
        payload: {
          conversationId: conv.id,
          message: newMsg,
        },
      });

      return newMsg;
    } catch (err) {
      fastify.log?.warn?.({ err }, 'Failed to append bot message to chat conversation');
      return null;
    }
  });
}

/**
 * Append or update an AI bot thread reply directly into a chat conversation's thread
 * via `loadChatState` + `saveConversations` (with `touchedReply`), hydrating older parent messages
 * from `crm_chat_messages` when outside the cached window, and publishing SSE `THREAD_REPLY_CREATED`.
 */
export async function appendBotThreadReplyToChatConversation(
  fastify: FastifyInstance,
  conversationId: string,
  parentMessageId: string,
  message: {
    text: string;
    thinking?: string | null;
    suggestedAction?: SafeAny;
    suggestedActions?: SafeAny[];
    senderName?: string;
    recipientName?: string;
  }
): Promise<MosChatThreadReply | null> {
  return withChatMutationLock(async () => {
    const crm = (fastify as SafeAny)?.prisma?.crm;
    if (!crm) return null;

    try {
      const state = await loadChatState(fastify);
      const convs = state.conversations;
      const now = new Date();
      const nowMs = now.getTime();
      const nowIso = now.toISOString();

      let conv = convs.find((c) => c.id === conversationId) || null;
      if (!conv) {
        conv = await hydrateConversationFromRelationalDb(crm, conversationId);
        if (!conv) return null;
        convs.unshift(conv);
      }

      conv.messages = conv.messages || [];
      let msg = conv.messages.find((m) => m.id === parentMessageId) || null;
      if (!msg) {
        msg = await hydrateParentMessageFromRelationalDb(crm, conversationId, parentMessageId);
        if (!msg) return null;
        conv.messages.push(msg);
        conv.messages.sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
      }

      const timeLabel = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
      const cleanText = sanitizeAndFormatBotText(message.text, message.recipientName);
      const targetStaffIds = resolveSseTargetStaffIds(conv);

      msg.thread = msg.thread || [];

      const prematureReply = msg.thread.find((r) => r.isAiBot && isPrematureBotText(r.text, r.createdAt, nowMs));
      if (prematureReply) {
        applyBotUpdatesToEntry(prematureReply, cleanText, message);
        conv.updatedAt = nowIso;
        await saveConversations(fastify, convs, {
          touchedConversation: conv,
          touchedReply: {
            conversationId: conv.id,
            parentMessageId: msg.id,
            reply: prematureReply,
          },
        });
        chatRealtimeHub.publish({
          type: 'THREAD_REPLY_CREATED',
          conversationId: conv.id,
          actorStaffId: 'wings-ai-copilot',
          targetStaffIds,
          payload: {
            conversationId: conv.id,
            messageId: msg.id,
            reply: prematureReply,
          },
        });
        return prematureReply;
      }

      const duplicate = msg.thread.find((r) => r.isAiBot && isDuplicateBotEntry(r.text, r.createdAt, cleanText, nowMs));
      if (duplicate) return duplicate;

      try {
        const recentRelational = await crm.crmChatMessage?.findFirst({
          where: {
            parentMessageId,
            senderName: { contains: 'MAI' },
            createdAt: { gte: new Date(nowMs - BOT_DEDUP_WINDOW_MS) },
          },
          orderBy: { createdAt: 'desc' },
          select: { id: true, text: true },
        });
        if (recentRelational) {
          const relTrim = stripBotGreeting(recentRelational.text);
          const curTrim = stripBotGreeting(cleanText);
          if (relTrim === curTrim || relTrim.slice(0, 100) === curTrim.slice(0, 100)) {
            const foundInThread = msg.thread.find((r) => r.id === recentRelational.id);
            if (foundInThread) return foundInThread;
          }
        }
      } catch {
        // non-blocking relational dedup check
      }

      const newReply: MosChatThreadReply = {
        id: `th-${randomUUID().slice(0, 8)}`,
        senderId: 'wings-ai-copilot',
        senderName: message.senderName || '🤖 MAI',
        senderRole: 'mOS AI',
        senderAvatar: 'MAI',
        roleColor: '#8b5cf6',
        text: cleanText,
        timeLabel,
        createdAt: nowIso,
        isAiBot: true,
        aiThinking: message.thinking || null,
        aiAction: message.suggestedAction || null,
        aiActions: message.suggestedActions || (message.suggestedAction ? [message.suggestedAction] : null),
      };
      msg.thread.push(newReply);
      conv.updatedAt = nowIso;

      await saveConversations(fastify, convs, {
        touchedConversation: conv,
        touchedReply: {
          conversationId: conv.id,
          parentMessageId: msg.id,
          reply: newReply,
        },
      });

      chatRealtimeHub.publish({
        type: 'THREAD_REPLY_CREATED',
        conversationId: conv.id,
        actorStaffId: 'wings-ai-copilot',
        targetStaffIds,
        payload: {
          conversationId: conv.id,
          messageId: msg.id,
          reply: newReply,
        },
      });

      return newReply;
    } catch (err) {
      fastify.log?.warn?.({ err }, 'Failed to append bot thread reply to chat conversation');
      return null;
    }
  });
}

/**
 * Deduplicate AI bot messages within conversations and threads created within 120s.
 * Merges reactions and deletes redundant records via `loadChatState` + `saveConversations`.
 */
export async function deduplicateBotMessages(
  fastify: FastifyInstance
): Promise<{ removedCount: number; removedIds: string[] }> {
  return withChatMutationLock(async () => {
    const crm = (fastify as SafeAny)?.prisma?.crm;
    if (!crm) return { removedCount: 0, removedIds: [] };

    try {
      const state = await loadChatState(fastify);
      const convs = state.conversations;
      const removedIds: string[] = [];

      for (const conv of convs) {
        const newMessages: MosChatMessage[] = [];
        for (const m of conv.messages || []) {
          if (m.isAiBot) {
            const prev = newMessages[newMessages.length - 1];
            if (
              prev &&
              prev.isAiBot &&
              (prev.text === m.text || stripBotGreeting(prev.text) === stripBotGreeting(m.text)) &&
              Math.abs(new Date(prev.createdAt).getTime() - new Date(m.createdAt).getTime()) < BOT_DEDUP_WINDOW_MS
            ) {
              if (m.reactions) {
                prev.reactions = prev.reactions || {};
                for (const [emoji, count] of Object.entries(m.reactions)) {
                  prev.reactions[emoji] = Math.max(prev.reactions[emoji] || 0, typeof count === 'number' ? count : 1);
                }
              }
              removedIds.push(m.id);
              continue;
            }
          }

          if (Array.isArray(m.thread) && m.thread.length > 1) {
            const newThread: MosChatThreadReply[] = [];
            for (const r of m.thread) {
              if (r.isAiBot) {
                const prev = newThread[newThread.length - 1];
                if (
                  prev &&
                  prev.isAiBot &&
                  (prev.text === r.text || stripBotGreeting(prev.text) === stripBotGreeting(r.text)) &&
                  Math.abs(new Date(prev.createdAt).getTime() - new Date(r.createdAt).getTime()) < BOT_DEDUP_WINDOW_MS
                ) {
                  if ((r as SafeAny).reactions) {
                    (prev as SafeAny).reactions = (prev as SafeAny).reactions || {};
                    for (const [emoji, count] of Object.entries((r as SafeAny).reactions)) {
                      (prev as SafeAny).reactions[emoji] = Math.max(
                        (prev as SafeAny).reactions[emoji] || 0,
                        typeof count === 'number' ? count : 1
                      );
                    }
                  }
                  removedIds.push(r.id);
                  continue;
                }
              }
              newThread.push(r);
            }
            m.thread = newThread;
          }

          newMessages.push(m);
        }
        conv.messages = newMessages;
      }

      if (removedIds.length > 0) {
        await saveConversations(fastify, convs, {
          deletedMessageIds: removedIds,
        });
      }

      return { removedCount: removedIds.length, removedIds };
    } catch (err) {
      fastify.log?.warn?.({ err }, 'Failed to deduplicate bot messages');
      return { removedCount: 0, removedIds: [] };
    }
  });
}
