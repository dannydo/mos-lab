import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  isSuperAdminRole,
  type ApproveMosCalendarEventRequest,
  type MosCalendarEventDto,
  type MosCalendarRsvpStatus,
  type MosChatMessage,
  type SafeAny,
  type UserRole,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';
import { formatTimeLabel, getInitials, getRoleDisplayLabel } from '../chat/chat-format.service.js';
import { chatRealtimeHub } from '../chat/chat-realtime.hub.js';
import { withChatMutationLock } from '../chat/chat-repository.service.js';
import { loadStaffDirectoryCached } from '../chat/chat-staff-directory.service.js';
import { loadChatState, saveConversations } from '../chat/chat-state-store.js';
import { resolveTargetChatConversations } from '../chat/chat-target-resolver.js';
import { sendWebPushToStaffIds } from '../chat/chat-web-push.service.js';
import { invalidateNotificationsCache } from '../notifications/routes.js';
import { loadStaffAvatarMapSafe, mapPrismaCalendarEventToDto, RSVP_LABELS } from './calendar-helpers.service.js';
import { getActiveDelegation } from './calendar-permissions.service.js';
import {
  broadcastCalendarRealtimeUpsert,
  formatVnRangeLabel,
  notifyCalendarEventRecipients,
  postOrUpdateCalendarEventChatCard,
  toCalendarCardSummary,
} from './calendar-notify.service.js';

export type SecretaryDmCardMode =
  'PROPOSED' | 'BOOKED' | 'UPDATED' | 'CANCELLED' | 'APPROVED' | 'REJECTED' | 'RSVP_ON_BEHALF';

function buildSecretaryDmMessageText(
  event: MosCalendarEventDto,
  mode: SecretaryDmCardMode,
  note?: string | null
): string {
  const rangeLabel = formatVnRangeLabel(event);
  const suffix = note ? ` — Ghi chú: ${note}` : '';
  switch (mode) {
    case 'PROPOSED':
      return `⏳ Thư ký đề xuất lịch chờ duyệt: ${event.title} (${rangeLabel})${suffix}`;
    case 'BOOKED':
      return `📅 Thư ký đã đặt chốt lịch: ${event.title} (${rangeLabel})${suffix}`;
    case 'APPROVED':
      return `✅ Đã duyệt chốt lịch: ${event.title} (${rangeLabel})${suffix}`;
    case 'REJECTED':
      return `🔁 Cần đổi giờ / Từ chối đề xuất: ${event.title} (${rangeLabel})${suffix}`;
    case 'CANCELLED':
      return `❌ Đã hủy lịch: ${event.title} (${rangeLabel})${suffix}`;
    case 'RSVP_ON_BEHALF':
      return `🗳️ Thư ký phản hồi lịch thay mặt: ${event.title} (${rangeLabel})${suffix}`;
    default:
      return `✏️ Cập nhật lịch: ${event.title} (${rangeLabel})${suffix}`;
  }
}

export async function postOrUpdateSecretaryDmCalendarCard(
  fastify: FastifyInstance,
  event: MosCalendarEventDto,
  params: {
    secretaryStaffId: number;
    executiveStaffId: number;
    actorStaffId?: number;
    mode: SecretaryDmCardMode;
    note?: string | null;
  }
): Promise<{ convId: string; msgId: string } | null> {
  const { secretaryStaffId, executiveStaffId, mode, note } = params;
  if (!secretaryStaffId || !executiveStaffId || secretaryStaffId === executiveStaffId) {
    return null;
  }

  const actorId = params.actorStaffId || secretaryStaffId;
  const recipientId = actorId === executiveStaffId ? secretaryStaffId : executiveStaffId;
  const now = new Date();
  const nowIso = now.toISOString();
  const cardSummary = toCalendarCardSummary(event);
  const cardText = buildSecretaryDmMessageText(event, mode, note);

  try {
    const result = await withChatMutationLock(async () => {
      const [{ conversations }, staffDirectory] = await Promise.all([
        loadChatState(fastify),
        loadStaffDirectoryCached(fastify),
      ]);

      const actorStaff = staffDirectory.find((s) => Number(s.id) === actorId);
      const fakeActorUser: JwtUserPayload = {
        id: actorId,
        username: actorStaff?.username || `staff-${actorId}`,
        displayName: actorStaff?.displayName || event.creatorName || `Staff #${actorId}`,
        role: (actorStaff?.role || 'manager') as UserRole,
      };

      let conv = event.secretaryDmConvId ? conversations.find((c) => c.id === event.secretaryDmConvId) : undefined;

      if (!conv) {
        const resolved = resolveTargetChatConversations({
          conversations,
          user: fakeActorUser,
          staffDirectory,
          targetConversationIds: [],
          targetStaffIds: [recipientId],
          nowIso,
        });
        conv = resolved[0]?.conv;
      }

      if (!conv) return null;

      if (event.secretaryDmMsgId) {
        const existingMsg = conv.messages.find((m) => m.id === event.secretaryDmMsgId);
        if (existingMsg) {
          existingMsg.text = cardText;
          existingMsg.calendarEventId = event.id;
          existingMsg.calendarEvent = cardSummary;
          existingMsg.editedAt = nowIso;
          conv.updatedAt = nowIso;

          await saveConversations(fastify, conversations, {
            touchedConversation: conv,
            touchedMessage: existingMsg,
          });

          chatRealtimeHub.publish({
            type: 'MESSAGE_UPDATED',
            conversationId: conv.id,
            actorStaffId: actorId,
            payload: {
              conversationId: conv.id,
              message: existingMsg,
            },
          });
          return { convId: conv.id, msgId: existingMsg.id };
        }
      }

      const roleInfo = getRoleDisplayLabel(actorStaff?.role || 'staff');
      const newMessage: MosChatMessage = {
        id: `msg-cal-sec-${crypto.randomUUID().slice(0, 8)}`,
        conversationId: conv.id,
        senderId: actorId,
        senderName: actorStaff?.displayName || event.creatorName,
        senderRole: roleInfo.label,
        senderAvatar:
          actorStaff?.avatarUrl || getInitials(actorStaff?.displayName || event.creatorName, actorStaff?.username),
        roleColor: roleInfo.color,
        text: cardText,
        timeLabel: formatTimeLabel(now),
        createdAt: nowIso,
        reactions: {},
        thread: [],
        calendarEventId: event.id,
        calendarEvent: cardSummary,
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
        actorStaffId: actorId,
        payload: {
          conversationId: conv.id,
          message: newMessage,
        },
      });

      if (fastify.prisma?.crm?.crmCalendarEvent) {
        await fastify.prisma.crm.crmCalendarEvent
          .update({
            where: { id: event.id },
            data: {
              secretaryDmConvId: conv.id,
              secretaryDmMsgId: newMessage.id,
            },
          })
          .catch(() => {});
      }

      return { convId: conv.id, msgId: newMessage.id };
    });

    if (result) {
      invalidateNotificationsCache(recipientId);
      const rangeLabel = formatVnRangeLabel(event);
      const pushTitle =
        mode === 'PROPOSED'
          ? `⏳ Thư ký đề xuất lịch: ${event.title}`
          : mode === 'APPROVED'
            ? `✅ Đã duyệt lịch: ${event.title}`
            : mode === 'REJECTED'
              ? `🔁 Cần đổi giờ: ${event.title}`
              : mode === 'BOOKED'
                ? `📅 Thư ký đã chốt lịch: ${event.title}`
                : `📋 Cập nhật lịch Thư ký: ${event.title}`;

      void sendWebPushToStaffIds(fastify, [String(recipientId)], {
        title: pushTitle,
        body: `${rangeLabel}${note ? ` · ${note}` : ''}`,
        icon: '/apple-touch-icon.png',
        badge: '/icon-192.png',
        tag: `mos-cal-dm-${event.id}-${mode}`,
        renotify: true,
        requireInteraction: mode === 'PROPOSED',
        data: {
          type: 'CHAT_MENTION',
          url: `/chat?convId=${encodeURIComponent(result.convId)}&msgId=${encodeURIComponent(result.msgId)}`,
          conversationId: result.convId,
        },
      }).catch(() => {});
    }

    return result;
  } catch (err) {
    fastify.log?.warn?.(err, 'postOrUpdateSecretaryDmCalendarCard skipped on non-fatal chat sync error:');
    return null;
  }
}

export async function respondToCalendarProposal(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  eventId: string,
  body: ApproveMosCalendarEventRequest
): Promise<MosCalendarEventDto> {
  const existingRow = await fastify.prisma.crm.crmCalendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });
  if (!existingRow) {
    throw Object.assign(new Error('Không tìm thấy lịch hẹn'), { statusCode: 404 });
  }
  if (!existingRow.onBehalfOfStaffId) {
    throw Object.assign(new Error('Lịch hẹn này không phải lịch đề xuất qua Thư ký.'), { statusCode: 400 });
  }

  const actorStaffId = Number(user.id);
  const execStaffId = Number(existingRow.onBehalfOfStaffId);
  if (actorStaffId !== execStaffId && !isSuperAdminRole(user.role)) {
    throw Object.assign(new Error('Chỉ người được ủy quyền (Sếp) mới có quyền duyệt đề xuất lịch này.'), {
      statusCode: 403,
    });
  }

  const cleanNote = body.note?.trim() || null;
  const isApprove = body.decision === 'APPROVE';

  const updatedRow = await fastify.prisma.crm.crmCalendarEvent.update({
    where: { id: eventId },
    data: {
      status: isApprove ? 'CONFIRMED' : 'CANCELLED',
      approvalStatus: isApprove ? 'APPROVED' : 'REJECTED',
      approvalNote: cleanNote,
      approvedAt: isApprove ? new Date() : null,
      sequence: { increment: 1 },
    },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });

  if (isApprove) {
    await fastify.prisma.crm.crmCalendarAttendee
      .updateMany({
        where: { eventId, staffId: execStaffId },
        data: { rsvpStatus: 'ACCEPTED', respondedAt: new Date() },
      })
      .catch(() => {});
  }

  const refreshed = await fastify.prisma.crm.crmCalendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });

  const avatarMap = await loadStaffAvatarMapSafe(fastify);
  const dto = mapPrismaCalendarEventToDto(refreshed || updatedRow, avatarMap);

  await postOrUpdateSecretaryDmCalendarCard(fastify, dto, {
    secretaryStaffId: dto.creatorStaffId,
    executiveStaffId: execStaffId,
    actorStaffId,
    mode: isApprove ? 'APPROVED' : 'REJECTED',
    note: cleanNote,
  });

  if (isApprove) {
    const chatMsgId = await postOrUpdateCalendarEventChatCard(fastify, dto, 'CREATE');
    if (chatMsgId) dto.chatMessageId = chatMsgId;
    broadcastCalendarRealtimeUpsert(dto, actorStaffId);
    void notifyCalendarEventRecipients(fastify, dto, {
      actorStaffId,
      actorName: dto.onBehalfOfName || user.username || 'Danny Do',
      action: 'CREATED',
    });
  } else {
    broadcastCalendarRealtimeUpsert(dto, actorStaffId);
  }

  return dto;
}

export async function updateAttendeeRsvpForUser(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  eventId: string,
  rsvpStatus: MosCalendarRsvpStatus,
  rsvpNote?: string | null,
  onBehalfOfStaffId?: number | null
): Promise<MosCalendarEventDto> {
  const actorStaffId = Number(user.id);
  const targetStaffId = onBehalfOfStaffId && Number(onBehalfOfStaffId) > 0 ? Number(onBehalfOfStaffId) : actorStaffId;
  const isDelegatedRsvp = targetStaffId !== actorStaffId;

  const existingRow = await fastify.prisma.crm.crmCalendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: true },
  });
  if (!existingRow) {
    throw Object.assign(new Error('Không tìm thấy lịch hẹn'), { statusCode: 404 });
  }

  if (isDelegatedRsvp && !isAdminOrSuperAdminRole(user.role)) {
    const delegation = await getActiveDelegation(fastify, actorStaffId, targetStaffId);
    if (!delegation || !delegation.canRsvp) {
      throw Object.assign(new Error('Bạn không có quyền phản hồi lịch thay mặt nhân sự này.'), { statusCode: 403 });
    }
    if (existingRow.isPrivate && !delegation.canViewPrivateDetails) {
      throw Object.assign(new Error('Không thể thao tác trên lịch riêng tư của Sếp.'), { statusCode: 403 });
    }
  }

  const isInvited = existingRow.attendees.some((a: SafeAny) => Number(a.staffId) === targetStaffId);
  if (!isInvited && !isAdminOrSuperAdminRole(user.role)) {
    throw Object.assign(new Error('Người tham dự không có trong danh sách lịch hẹn này'), { statusCode: 403 });
  }

  if (isInvited) {
    await fastify.prisma.crm.crmCalendarAttendee.update({
      where: { eventId_staffId: { eventId, staffId: targetStaffId } },
      data: {
        rsvpStatus,
        rsvpNote: rsvpNote !== undefined ? rsvpNote : null,
        respondedAt: new Date(),
      },
    });
  } else {
    const staffRow = await fastify.prisma.crm.crmStaff.findUnique({
      where: { id: targetStaffId },
      select: { displayName: true, username: true, role: true, avatarUrl: true, email: true },
    });
    await fastify.prisma.crm.crmCalendarAttendee.create({
      data: {
        eventId,
        staffId: targetStaffId,
        staffName: staffRow?.displayName || `Staff #${targetStaffId}`,
        staffRole: staffRow?.role || 'staff',
        staffAvatar: staffRow?.avatarUrl ?? null,
        staffEmail: staffRow?.email ?? null,
        rsvpStatus,
        rsvpNote: rsvpNote ?? null,
        respondedAt: new Date(),
        isOrganizer: false,
        attendeeRole: 'INVITED',
      },
    });
  }

  const refreshed = await fastify.prisma.crm.crmCalendarEvent.findUnique({
    where: { id: eventId },
    include: { attendees: { orderBy: [{ isOrganizer: 'desc' }, { id: 'asc' }] } },
  });
  const avatarMap = await loadStaffAvatarMapSafe(fastify);
  const dto = mapPrismaCalendarEventToDto(refreshed, avatarMap);
  await postOrUpdateCalendarEventChatCard(fastify, dto, 'RSVP');
  broadcastCalendarRealtimeUpsert(dto, actorStaffId);

  const targetAtt = dto.attendees.find((a) => a.staffId === targetStaffId);
  const actorRow = isDelegatedRsvp
    ? await fastify.prisma.crm.crmStaff.findUnique({
        where: { id: actorStaffId },
        select: { displayName: true, username: true },
      })
    : null;
  const actorDisplay = isDelegatedRsvp
    ? `${actorRow?.displayName || user.username || 'Thư ký'} (thay mặt ${targetAtt?.staffName || 'Sếp'})`
    : targetAtt?.staffName || user.username || 'Thành viên';

  const hostIds = dto.attendees.filter((a) => a.attendeeRole === 'HOST' || a.isOrganizer).map((a) => a.staffId);
  void notifyCalendarEventRecipients(fastify, dto, {
    actorStaffId,
    actorName: actorDisplay,
    action: 'RSVP_CHANGED',
    targetStaffIds: hostIds.length > 0 ? hostIds : [dto.creatorStaffId],
    rsvpStatusLabel: RSVP_LABELS[rsvpStatus] || rsvpStatus,
  });

  if (isDelegatedRsvp) {
    await postOrUpdateSecretaryDmCalendarCard(fastify, dto, {
      secretaryStaffId: actorStaffId,
      executiveStaffId: targetStaffId,
      actorStaffId,
      mode: 'RSVP_ON_BEHALF',
      note: `${RSVP_LABELS[rsvpStatus] || rsvpStatus}${rsvpNote ? ` (${rsvpNote})` : ''}`,
    });
  }

  return dto;
}
