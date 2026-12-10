import crypto from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  isSuperAdminRole,
  type MosChatConversation,
  type MosChatImageAttachment,
  type MosChatMessage,
  type MosChatUserSidebarPrefs,
  type UploadMosChatImageRequest,
  type UserRole,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../../middlewares/auth.js';
import { resolveDmParticipantIds, resolveUserPrefKey } from '../../chat/chat-access.service.js';
import { decodeAndValidateChatFile, mosChatMediaRoot } from '../../chat/chat-file.service.js';
import { formatTimeLabel, getInitials, getRoleDisplayLabel } from '../../chat/chat-format.service.js';
import { chatRealtimeHub } from '../../chat/chat-realtime.hub.js';
import { withChatMutationLock } from '../../chat/chat-repository.service.js';
import { loadStaffDirectoryCached } from '../../chat/chat-staff-directory.service.js';
import { buildDefaultUserSidebarPrefs } from '../../chat/chat-state-defaults.js';
import { loadChatState, saveConversations, saveUserSidebarPrefs } from '../../chat/chat-state-store.js';
import { dispatchChatMessageWebPush } from '../../chat/chat-web-push.service.js';

export interface AgBridgeChatNotifyInput {
  targetStaffId: number;
  senderStaffId?: number;
  text: string;
  attachments?: UploadMosChatImageRequest[];
}

export interface AgBridgeChatNotifyResult {
  ok: boolean;
  statusCode: number;
  message?: string;
  conversationId?: string;
  messageId?: string;
  attachmentCount?: number;
  attachmentUrls?: string[];
}

const MAX_BRIDGE_ATTACHMENTS = 10;

async function persistBridgeAttachments(
  inputs: UploadMosChatImageRequest[] | undefined
): Promise<MosChatImageAttachment[]> {
  if (!Array.isArray(inputs) || inputs.length === 0) return [];
  const slice = inputs.slice(0, MAX_BRIDGE_ATTACHMENTS);
  const rootDir = mosChatMediaRoot();
  await mkdir(rootDir, { recursive: true, mode: 0o700 });

  const saved: MosChatImageAttachment[] = [];
  for (const item of slice) {
    const { buffer, finalMimeType, ext } = await decodeAndValidateChatFile(item);
    const fileUuid = crypto.randomUUID();
    const fileName = `${fileUuid}.${ext}`;
    const targetPath = resolve(rootDir, fileName);
    if (!targetPath.startsWith(`${rootDir}${sep}`)) {
      throw new Error('Đường dẫn tệp đính kèm không hợp lệ.');
    }
    await writeFile(targetPath, buffer, { flag: 'wx', mode: 0o600 });

    const rawName = String(item.fileName || `image.${ext}`).trim();
    const safeName = rawName.replace(/\.(heic|heif)$/i, `.${ext}`).slice(0, 150);
    const isVideo = finalMimeType.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext);

    saved.push({
      id: `att-${fileUuid.slice(0, 8)}`,
      url: `/api/chat/media/${fileName}`,
      name: safeName,
      mimeType: finalMimeType,
      sizeBytes: buffer.length,
      width: item.width ? Number(item.width) : undefined,
      height: item.height ? Number(item.height) : undefined,
      durationSec: item.durationSec ? Number(item.durationSec) : undefined,
      posterUrl: item.posterUrl ? String(item.posterUrl).trim() : undefined,
      isVideo: isVideo ? true : undefined,
      source: item.source || 'upload',
      fileExt: ext,
    });
  }

  return saved;
}

export async function sendAgBridgeSuperAdminDm(
  fastify: FastifyInstance,
  input: AgBridgeChatNotifyInput
): Promise<AgBridgeChatNotifyResult> {
  const cleanText = String(input?.text || '').trim();
  const targetStaffId = Number(input?.targetStaffId || 0);
  if (!cleanText || !Number.isInteger(targetStaffId) || targetStaffId <= 0) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Thiếu targetStaffId hợp lệ hoặc nội dung tin nhắn.',
    };
  }

  const requestedSenderId = input?.senderStaffId ? Number(input.senderStaffId) : 0;
  const senderStaff = requestedSenderId
    ? await fastify.prisma.crm.crmStaff.findUnique({
        where: { id: requestedSenderId },
        select: { id: true, username: true, displayName: true, role: true, isActive: true, avatarUrl: true },
      })
    : await fastify.prisma.crm.crmStaff.findFirst({
        where: { role: 'super_admin', isActive: true },
        orderBy: { id: 'asc' },
        select: { id: true, username: true, displayName: true, role: true, isActive: true, avatarUrl: true },
      });

  if (!senderStaff || !senderStaff.isActive || !isSuperAdminRole(senderStaff.role)) {
    return {
      ok: false,
      statusCode: 403,
      message: 'Sender phải là tài khoản Super Admin đang hoạt động.',
    };
  }

  const targetStaff = await fastify.prisma.crm.crmStaff.findUnique({
    where: { id: targetStaffId },
    select: { id: true, username: true, displayName: true, role: true, isActive: true, avatarUrl: true },
  });
  if (!targetStaff || !targetStaff.isActive) {
    return {
      ok: false,
      statusCode: 404,
      message: 'Không tìm thấy nhân sự nhận tin nhắn đang hoạt động.',
    };
  }

  let savedAttachments: MosChatImageAttachment[] = [];
  try {
    savedAttachments = await persistBridgeAttachments(input?.attachments);
  } catch (err) {
    return {
      ok: false,
      statusCode: 400,
      message: err instanceof Error ? err.message : 'Tệp đính kèm không hợp lệ.',
    };
  }

  return withChatMutationLock(async () => {
    const [{ conversations, userPrefsByUserKey, accessConfig }, staffDirectory] = await Promise.all([
      loadChatState(fastify),
      loadStaffDirectoryCached(fastify),
    ]);

    const senderId = Number(senderStaff.id);
    const senderName = senderStaff.displayName || senderStaff.username || 'Danny Do';
    const roleInfo = getRoleDisplayLabel(senderStaff.role);
    const now = new Date();
    const nowIso = now.toISOString();

    let conv: MosChatConversation | undefined;
    if (targetStaffId === senderId) {
      const selfId = `dm-self-${senderId}`;
      conv = conversations.find((c) => c.id === selfId);
      if (!conv) {
        conv = {
          id: selfId,
          type: 'dm',
          name: `${senderName} (Ghi chú cho tôi)`,
          subtitle: 'Ghi chú cá nhân',
          roleTag: 'Cá nhân',
          color: '#6366f1',
          avatar: senderStaff.avatarUrl || getInitials(senderName, senderStaff.username),
          isSelf: true,
          participantStaffId: senderId,
          memberIds: [senderId],
          memberCount: 1,
          unreadCount: 0,
          updatedAt: nowIso,
          messages: [],
        };
        conversations.unshift(conv);
      }
    } else {
      conv = conversations.find((c) => {
        if (c.type !== 'dm' || c.isSelf) return false;
        const participants = resolveDmParticipantIds(c, staffDirectory);
        return participants.includes(senderId) && participants.includes(targetStaffId);
      });

      if (!conv) {
        const pairIds = [Math.min(senderId, targetStaffId), Math.max(senderId, targetStaffId)];
        const convId = `dm-pair-${pairIds[0]}-${pairIds[1]}`;
        const peerRole = getRoleDisplayLabel(targetStaff.role || 'cc');
        const peerName = targetStaff.displayName || targetStaff.username || `Nhân sự #${targetStaffId}`;
        conv = {
          id: convId,
          type: 'dm',
          name: peerName,
          subtitle: peerRole.label || 'Trò chuyện trực tiếp 1-1',
          roleTag: peerRole.label || '1-1',
          color: peerRole.color || '#10b981',
          avatar: targetStaff.avatarUrl || getInitials(peerName, targetStaff.username),
          memberCount: 2,
          participantStaffId: targetStaffId,
          memberIds: pairIds,
          unreadCount: 0,
          updatedAt: nowIso,
          messages: [],
        };
        conversations.unshift(conv);
      }
    }

    const newMessage: MosChatMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      conversationId: conv.id,
      senderId,
      senderName,
      senderRole: roleInfo.label,
      senderAvatar: senderStaff.avatarUrl || getInitials(senderName, senderStaff.username),
      roleColor: roleInfo.color,
      text: cleanText,
      timeLabel: formatTimeLabel(now),
      createdAt: nowIso,
      reactions: {},
      customerCard: null,
      attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
      thread: [],
    };

    conv.messages.push(newMessage);
    conv.updatedAt = nowIso;

    await saveConversations(fastify, conversations, {
      touchedConversation: conv,
      touchedMessage: newMessage,
    });

    const senderPayload: JwtUserPayload = {
      id: senderId,
      username: senderStaff.username,
      displayName: senderName,
      role: senderStaff.role as UserRole,
    };

    const userPrefKey = resolveUserPrefKey(senderPayload, staffDirectory);
    const currentSenderPrefs = userPrefsByUserKey[userPrefKey] || buildDefaultUserSidebarPrefs();
    const updatedSenderPrefs: MosChatUserSidebarPrefs = {
      ...currentSenderPrefs,
      manualUnreadIds: (currentSenderPrefs.manualUnreadIds || []).filter((id) => id !== conv!.id),
      readMessageCountByConv: {
        ...(currentSenderPrefs.readMessageCountByConv || {}),
        [conv.id]: conv.messages.length,
      },
      readAtByConv: {
        ...(currentSenderPrefs.readAtByConv || {}),
        [conv.id]: nowIso,
      },
      lastReadMessageIdByConv: {
        ...(currentSenderPrefs.lastReadMessageIdByConv || {}),
        [conv.id]: newMessage.id,
      },
    };
    await saveUserSidebarPrefs(fastify, userPrefKey, updatedSenderPrefs);

    chatRealtimeHub.publish({
      type: 'MESSAGE_CREATED',
      conversationId: conv.id,
      actorStaffId: senderId,
      payload: {
        conversationId: conv.id,
        message: newMessage,
      },
    });

    void dispatchChatMessageWebPush(fastify, {
      conv,
      senderUser: senderPayload,
      senderStaffId: senderId,
      senderName,
      messageId: newMessage.id,
      text: newMessage.text,
      customerCardName: null,
      attachmentCount: savedAttachments.length,
      staffDirectory,
      accessConfig,
      userPrefsByUserKey,
    });

    return {
      ok: true,
      statusCode: 200,
      conversationId: conv.id,
      messageId: newMessage.id,
      attachmentCount: savedAttachments.length,
      attachmentUrls: savedAttachments.map((a) => a.url),
    };
  });
}
