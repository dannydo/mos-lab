import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { MosChatConversation, MosChatMessage } from '@mos-lab/shared';
import { formatTimeLabel, getInitials, getRoleDisplayLabel } from '../chat/chat-format.service.js';
import { chatRealtimeHub } from '../chat/chat-realtime.hub.js';
import { withChatMutationLock } from '../chat/chat-repository.service.js';
import { loadStaffDirectoryCached } from '../chat/chat-staff-directory.service.js';
import { loadChatState, saveConversations } from '../chat/chat-state-store.js';

export async function sendCashFloatChatDm(
  fastify: FastifyInstance,
  targetStaffId: number,
  text: string
): Promise<boolean> {
  const cleanText = String(text || '').trim();
  if (!cleanText || targetStaffId <= 0) return false;

  try {
    return await withChatMutationLock(async () => {
      const [{ conversations }, staffDirectory] = await Promise.all([
        loadChatState(fastify),
        loadStaffDirectoryCached(fastify),
      ]);

      const targetStaff = staffDirectory.find((s) => Number(s.id) === Number(targetStaffId));
      const senderStaffId = 1;
      const now = new Date();
      const nowIso = now.toISOString();

      let conv: MosChatConversation | undefined;
      if (Number(targetStaffId) === senderStaffId) {
        const selfId = `dm-self-${senderStaffId}`;
        conv = conversations.find((c) => c.id === selfId);
        if (!conv) {
          conv = {
            id: selfId,
            type: 'dm',
            name: `${targetStaff?.displayName || 'Danny Do'} (Ghi chú cho tôi)`,
            subtitle: 'Thông báo hệ thống mOS',
            roleTag: 'Cá nhân',
            color: '#6366f1',
            avatar: 'ME',
            isSelf: true,
            participantStaffId: senderStaffId,
            memberIds: [senderStaffId],
            memberCount: 1,
            unreadCount: 0,
            updatedAt: nowIso,
            messages: [],
          };
          conversations.unshift(conv);
        }
      } else {
        const pairIds = [Math.min(senderStaffId, targetStaffId), Math.max(senderStaffId, targetStaffId)];
        const convId = `dm-pair-${pairIds[0]}-${pairIds[1]}`;
        conv = conversations.find((c) => c.id === convId);
        if (!conv) {
          const peerRole = getRoleDisplayLabel(targetStaff?.role || 'cc');
          const peerName = targetStaff?.displayName || `Nhân sự #${targetStaffId}`;
          conv = {
            id: convId,
            type: 'dm',
            name: peerName,
            subtitle: peerRole.label || 'Trò chuyện trực tiếp 1-1',
            roleTag: peerRole.label || '1-1',
            color: peerRole.color || '#10b981',
            avatar: targetStaff?.avatarUrl || getInitials(peerName, targetStaff?.username),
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
        senderId: 'wings-ai-copilot',
        senderName: '🤖 MAI · Quỹ Tiền Mặt',
        senderRole: 'mOS AI',
        senderAvatar: 'MAI',
        roleColor: '#8b5cf6',
        text: cleanText,
        timeLabel: formatTimeLabel(now),
        createdAt: nowIso,
        reactions: {},
        customerCard: null,
        thread: [],
        isAiBot: true,
      };

      conv.messages.push(newMessage);
      conv.updatedAt = nowIso;
      await saveConversations(fastify, conversations, {
        touchedConversation: conv,
        touchedMessage: newMessage,
      });

      chatRealtimeHub.publish({
        type: 'MESSAGE_CREATED',
        conversationId: conv.id,
        actorStaffId: senderStaffId,
        payload: {
          conversationId: conv.id,
          message: newMessage,
        },
      });
      return true;
    });
  } catch (err) {
    fastify.log?.warn?.({ err, targetStaffId }, '[cash-float] Failed to dispatch mOS Chat DM');
    return false;
  }
}

export async function sendCashFloatSpaceBroadcast(
  fastify: FastifyInstance,
  params: { spaceId?: string | null; text: string }
): Promise<boolean> {
  const cleanText = String(params.text || '').trim();
  if (!cleanText) return false;
  try {
    return await withChatMutationLock(async () => {
      const { conversations } = await loadChatState(fastify);
      const preferredId = String(params.spaceId || '').trim();
      const targetSpace =
        (preferredId ? conversations.find((c) => c.id === preferredId && c.type === 'space') : undefined) ||
        conversations.find((c) => c.type === 'space' && c.name.toLowerCase().includes('nộp quỹ'));
      if (!targetSpace) return false;

      const now = new Date();
      const nowIso = now.toISOString();
      const newMessage: MosChatMessage = {
        id: `msg-${crypto.randomUUID().slice(0, 8)}`,
        conversationId: targetSpace.id,
        senderId: 'wings-ai-copilot',
        senderName: '🤖 MAI · Quỹ Tiền Mặt',
        senderRole: 'mOS AI',
        senderAvatar: 'MAI',
        roleColor: '#8b5cf6',
        text: cleanText,
        timeLabel: formatTimeLabel(now),
        createdAt: nowIso,
        reactions: {},
        customerCard: null,
        thread: [],
        isAiBot: true,
      };
      targetSpace.messages.push(newMessage);
      targetSpace.updatedAt = nowIso;
      await saveConversations(fastify, conversations, {
        touchedConversation: targetSpace,
        touchedMessage: newMessage,
      });
      chatRealtimeHub.publish({
        type: 'MESSAGE_CREATED',
        conversationId: targetSpace.id,
        actorStaffId: 1,
        payload: { conversationId: targetSpace.id, message: newMessage },
      });
      return true;
    });
  } catch (err) {
    fastify.log?.warn?.({ err }, '[cash-float] Failed to dispatch mOS Chat space broadcast');
    return false;
  }
}

export async function listCashFloatChatSpaces(fastify: FastifyInstance): Promise<Array<{ id: string; name: string }>> {
  try {
    const { conversations } = await loadChatState(fastify);
    return conversations.filter((c) => c.type === 'space').map((c) => ({ id: c.id, name: c.name }));
  } catch {
    return [];
  }
}

export async function notifyApproversProofUploaded(
  fastify: FastifyInstance,
  params: { text: string; proofChatSpaceId?: string | null }
): Promise<void> {
  await Promise.all([
    sendCashFloatSpaceBroadcast(fastify, { spaceId: params.proofChatSpaceId, text: params.text }),
    (async () => {
      try {
        const approvers = await fastify.prisma.crm.crmStaff.findMany({
          where: { isActive: true, role: { in: ['super_admin', 'admin', 'fm', 'floor_manager'] } },
          select: { id: true },
        });
        for (const admin of approvers) {
          await sendCashFloatChatDm(fastify, admin.id, params.text);
        }
      } catch (err) {
        fastify.log?.warn?.({ err }, '[cash-float] Failed to DM approvers for uploaded proof');
      }
    })(),
  ]);
}

export async function notifyManagersCashFloatOverdue(fastify: FastifyInstance, text: string): Promise<number> {
  try {
    const managers = await fastify.prisma.crm.crmStaff.findMany({
      where: {
        isActive: true,
        role: { in: ['super_admin', 'admin', 'manager'] },
      },
      select: { id: true },
    });
    let sent = 0;
    for (const mgr of managers) {
      const ok = await sendCashFloatChatDm(fastify, mgr.id, text);
      if (ok) sent += 1;
    }
    return sent;
  } catch (err) {
    fastify.log?.warn?.({ err }, '[cash-float] Failed to notify managers of overdue sweep');
    return 0;
  }
}
