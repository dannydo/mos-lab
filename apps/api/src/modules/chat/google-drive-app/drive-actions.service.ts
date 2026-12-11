import type { FastifyInstance } from 'fastify';
import type { MosChatGoogleDriveEventCard, MosChatGoogleDriveRole, MosChatMessage, SafeAny } from '@mos-lab/shared';
import { withChatMutationLock } from '../chat-repository.service.js';
import { loadChatState, saveConversations } from '../chat-state-store.js';
import { chatRealtimeHub } from '../chat-realtime.hub.js';
import { getValidAccessToken } from './drive-oauth.service.js';

export class GoogleDriveActionError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function updateDriveEventMessageInChat(params: {
  fastify: FastifyInstance;
  staffId: number;
  conversationId: string;
  messageId: string;
  mutate: (card: MosChatGoogleDriveEventCard) => MosChatGoogleDriveEventCard;
}): Promise<MosChatMessage | null> {
  let updatedMessage: MosChatMessage | null = null;
  let updatedConversation: SafeAny = null;

  await withChatMutationLock(async () => {
    const state = await loadChatState(params.fastify);
    const conv = state.conversations.find((c) => c.id === params.conversationId);
    if (!conv) return;
    const msg = conv.messages.find((m) => m.id === params.messageId);
    if (!msg || !msg.driveEvent) return;

    msg.driveEvent = params.mutate(msg.driveEvent);
    updatedMessage = msg;
    updatedConversation = conv;

    await saveConversations(params.fastify, state.conversations, {
      touchedConversation: conv,
      touchedMessage: msg,
    });
  });

  if (updatedMessage && updatedConversation) {
    chatRealtimeHub.publish({
      type: 'MESSAGE_UPDATED',
      conversationId: params.conversationId,
      actorStaffId: params.staffId,
      targetStaffIds: [params.staffId],
      payload: {
        conversation: updatedConversation,
        message: updatedMessage,
      },
    });
  }

  return updatedMessage;
}

export async function handleAccessDecision(params: {
  fastify: FastifyInstance;
  staffId: number;
  eventIndexId: number;
  decision: 'SHARE' | 'DECLINE';
  role?: MosChatGoogleDriveRole;
  notify?: boolean;
  message?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ driveEvent: MosChatGoogleDriveEventCard; message: MosChatMessage | null }> {
  const { fastify, staffId, eventIndexId, decision, fetchImpl = fetch } = params;
  const crm = (fastify as SafeAny)?.prisma?.crm;
  if (!crm?.crmChatGoogleDriveEventIndex) {
    throw new GoogleDriveActionError('Hệ thống cơ sở dữ liệu chưa sẵn sàng.', 503);
  }

  const eventRow = await crm.crmChatGoogleDriveEventIndex.findUnique({
    where: { id: eventIndexId },
  });
  if (!eventRow || Number(eventRow.staffId) !== staffId) {
    throw new GoogleDriveActionError('Không tìm thấy yêu cầu Google Drive này.', 404);
  }
  if (eventRow.eventType !== 'ACCESS_REQUEST') {
    throw new GoogleDriveActionError('Thao tác này chỉ áp dụng cho yêu cầu xin quyền truy cập.', 400);
  }

  const now = new Date();
  const nowIso = now.toISOString();

  if (decision === 'SHARE') {
    const targetRole: MosChatGoogleDriveRole =
      params.role || (eventRow.requestedRole as MosChatGoogleDriveRole) || 'reader';
    const requesterEmail = String(eventRow.requesterEmail || '').trim();
    if (!requesterEmail) {
      throw new GoogleDriveActionError('Thiếu email của người yêu cầu quyền truy cập.', 400);
    }

    const account = await crm.crmChatGoogleDriveAccount.findUnique({
      where: { id: eventRow.accountId },
    });
    if (!account || Number(account.staffId) !== staffId) {
      throw new GoogleDriveActionError('Không tìm thấy tài khoản Google tương ứng.', 404);
    }

    const accessToken = await getValidAccessToken(fastify, account, fetchImpl);
    const sendNotificationEmail = params.notify !== false;
    const url = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(eventRow.fileId)}/permissions`);
    url.searchParams.set('supportsAllDrives', 'true');
    url.searchParams.set('sendNotificationEmail', sendNotificationEmail ? 'true' : 'false');
    if (sendNotificationEmail && params.message?.trim()) {
      url.searchParams.set('emailMessage', params.message.trim().slice(0, 1000));
    }

    const res = await fetchImpl(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'user',
        role: targetRole,
        emailAddress: requesterEmail,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as SafeAny;
      const errMsg = errBody?.error?.message || `Google Drive từ chối cấp quyền (HTTP ${res.status})`;
      throw new GoogleDriveActionError(errMsg, res.status >= 400 && res.status < 500 ? 400 : 502);
    }

    await crm.crmChatGoogleDriveEventIndex.update({
      where: { id: eventRow.id },
      data: {
        actionStatus: 'APPROVED',
        actedAt: now,
        actedRole: targetRole,
        actedNote: params.message?.trim() || null,
      },
    });

    const updatedMsg = await updateDriveEventMessageInChat({
      fastify,
      staffId,
      conversationId: eventRow.conversationId,
      messageId: eventRow.messageId,
      mutate: (card) => ({
        ...card,
        accessRequest: {
          requestedRole:
            card.accessRequest?.requestedRole || (eventRow.requestedRole as MosChatGoogleDriveRole) || 'reader',
          status: 'APPROVED',
          grantedRole: targetRole,
          notifySent: sendNotificationEmail,
          messageSent: params.message?.trim() || null,
          actedAt: nowIso,
        },
      }),
    });

    const fallbackCard = updatedMsg?.driveEvent;
    if (!fallbackCard) {
      throw new GoogleDriveActionError('Đã cấp quyền trên Drive nhưng không cập nhật được thẻ chat.', 500);
    }
    return { driveEvent: fallbackCard, message: updatedMsg };
  }

  // DECLINE: Local state update only (avoids requesting sensitive gmail.send scope)
  await crm.crmChatGoogleDriveEventIndex.update({
    where: { id: eventRow.id },
    data: {
      actionStatus: 'DECLINED',
      actedAt: now,
      actedNote: params.message?.trim() || null,
    },
  });

  const updatedMsg = await updateDriveEventMessageInChat({
    fastify,
    staffId,
    conversationId: eventRow.conversationId,
    messageId: eventRow.messageId,
    mutate: (card) => ({
      ...card,
      accessRequest: {
        requestedRole:
          card.accessRequest?.requestedRole || (eventRow.requestedRole as MosChatGoogleDriveRole) || 'reader',
        status: 'DECLINED',
        messageSent: params.message?.trim() || null,
        actedAt: nowIso,
      },
    }),
  });

  if (!updatedMsg?.driveEvent) {
    throw new GoogleDriveActionError('Không tìm thấy thẻ chat để cập nhật trạng thái.', 404);
  }
  return { driveEvent: updatedMsg.driveEvent, message: updatedMsg };
}

export async function handleCommentReply(params: {
  fastify: FastifyInstance;
  staffId: number;
  eventIndexId: number;
  content: string;
  resolve?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{ driveEvent: MosChatGoogleDriveEventCard; message: MosChatMessage | null }> {
  const { fastify, staffId, eventIndexId, content, resolve, fetchImpl = fetch } = params;
  const trimmed = String(content || '').trim();
  if (!trimmed && !resolve) {
    throw new GoogleDriveActionError('Nội dung trả lời bình luận không được để trống.', 400);
  }

  const crm = (fastify as SafeAny)?.prisma?.crm;
  if (!crm?.crmChatGoogleDriveEventIndex) {
    throw new GoogleDriveActionError('Hệ thống cơ sở dữ liệu chưa sẵn sàng.', 503);
  }

  const eventRow = await crm.crmChatGoogleDriveEventIndex.findUnique({
    where: { id: eventIndexId },
  });
  if (!eventRow || Number(eventRow.staffId) !== staffId) {
    throw new GoogleDriveActionError('Không tìm thấy sự kiện bình luận Google Drive.', 404);
  }
  if (eventRow.eventType !== 'COMMENT_MENTION' || !eventRow.commentId) {
    throw new GoogleDriveActionError('Bình luận này không có Comment ID để phản hồi trực tiếp.', 400);
  }

  const account = await crm.crmChatGoogleDriveAccount.findUnique({
    where: { id: eventRow.accountId },
  });
  if (!account || Number(account.staffId) !== staffId) {
    throw new GoogleDriveActionError('Không tìm thấy tài khoản Google tương ứng.', 404);
  }

  const accessToken = await getValidAccessToken(fastify, account, fetchImpl);
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    eventRow.fileId
  )}/comments/${encodeURIComponent(eventRow.commentId)}/replies?fields=id,content,createdTime,author(displayName,emailAddress)`;

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...(trimmed ? { content: trimmed } : {}),
      ...(resolve ? { action: 'resolve' } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as SafeAny;
    throw new GoogleDriveActionError(
      errBody?.error?.message || `Không thể gửi phản hồi lên Google Drive (HTTP ${res.status})`,
      400
    );
  }

  const createdReply = (await res.json().catch(() => ({}))) as SafeAny;
  const now = new Date();
  await crm.crmChatGoogleDriveEventIndex.update({
    where: { id: eventRow.id },
    data: {
      actionStatus: resolve ? 'RESOLVED' : 'REPLIED',
      actedAt: now,
      actedNote: trimmed || 'Resolved',
    },
  });

  const updatedMsg = await updateDriveEventMessageInChat({
    fastify,
    staffId,
    conversationId: eventRow.conversationId,
    messageId: eventRow.messageId,
    mutate: (card) => {
      const existingReplies = card.comment?.replies || [];
      const nextReplies = trimmed
        ? [
            ...existingReplies,
            {
              id: createdReply.id ? String(createdReply.id) : null,
              authorName: createdReply.author?.displayName || account.displayName || account.googleEmail,
              authorEmail: createdReply.author?.emailAddress || account.googleEmail,
              content: trimmed,
              createdAt: createdReply.createdTime || now.toISOString(),
            },
          ]
        : existingReplies;

      return {
        ...card,
        comment: {
          commentId: card.comment?.commentId || eventRow.commentId,
          quotedText: card.comment?.quotedText ?? null,
          body: card.comment?.body || '',
          isActionItem: card.comment?.isActionItem,
          resolved: Boolean(resolve) || Boolean(card.comment?.resolved),
          replies: nextReplies,
        },
      };
    },
  });

  if (!updatedMsg?.driveEvent) {
    throw new GoogleDriveActionError('Đã gửi phản hồi nhưng không cập nhật được thẻ chat.', 500);
  }
  return { driveEvent: updatedMsg.driveEvent, message: updatedMsg };
}
