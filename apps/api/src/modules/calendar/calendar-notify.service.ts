import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  buildCalendarIcsContent,
  toVnDateParts,
  type MosCalendarEventCardSummary,
  type MosCalendarEventDto,
  type MosChatMessage,
} from '@mos-lab/shared';
import { mailService } from '../../services/mail.service.js';
import { formatTimeLabel, getInitials, getRoleDisplayLabel } from '../chat/chat-format.service.js';
import { chatRealtimeHub } from '../chat/chat-realtime.hub.js';
import { withChatMutationLock } from '../chat/chat-repository.service.js';
import { loadChatState, saveConversations } from '../chat/chat-state-store.js';
import { sendWebPushToStaffIds } from '../chat/chat-web-push.service.js';
import { invalidateNotificationsCache } from '../notifications/routes.js';
import { getActiveSecretariesByExecutiveIds } from './calendar-permissions.service.js';

export function toCalendarCardSummary(event: MosCalendarEventDto): MosCalendarEventCardSummary {
  return {
    eventId: event.id,
    title: event.title,
    description: event.description ?? null,
    startAt: event.startAt,
    endAt: event.endAt,
    allDay: event.allDay,
    timezone: event.timezone,
    color: event.color,
    category: event.category,
    locationType: event.locationType,
    locationLabel: event.locationLabel ?? null,
    meetingUrl: event.meetingUrl ?? null,
    conversationId: event.conversationId ?? null,
    conversationName: event.conversationName ?? null,
    sourceMessageId: event.sourceMessageId ?? null,
    isPrivate: event.isPrivate,
    status: event.status,
    recurrenceFreq: event.recurrenceFreq,
    recurrenceInterval: event.recurrenceInterval,
    recurrenceByDay: event.recurrenceByDay ?? null,
    creatorStaffId: event.creatorStaffId,
    creatorName: event.creatorName,
    onBehalfOfStaffId: event.onBehalfOfStaffId ?? null,
    onBehalfOfName: event.onBehalfOfName ?? null,
    approvalStatus: event.approvalStatus ?? 'NONE',
    approvalNote: event.approvalNote ?? null,
    externalGuests: event.externalGuests || [],
    attendees: event.attendees,
    rsvpSummary: event.rsvpSummary,
  };
}

export function formatVnRangeLabel(event: MosCalendarEventDto): string {
  const s = toVnDateParts(event.startAt);
  const e = toVnDateParts(event.endAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dayLabel = `${dayNames[s.dayOfWeek]} ${pad(s.day)}/${pad(s.month)}`;
  if (event.allDay) {
    return `${dayLabel} · Cả ngày`;
  }
  return `${dayLabel} · ${pad(s.hour)}:${pad(s.minute)}–${pad(e.hour)}:${pad(e.minute)}`;
}

export async function postOrUpdateCalendarEventChatCard(
  fastify: FastifyInstance,
  event: MosCalendarEventDto,
  mode: 'CREATE' | 'UPDATE' | 'CANCEL' | 'RSVP'
): Promise<string | null> {
  if (event.isPrivate || event.status === 'PROPOSED' || !event.conversationId) {
    return event.chatMessageId ?? null;
  }

  return withChatMutationLock(async () => {
    const { conversations } = await loadChatState(fastify);
    const conv = conversations.find((c) => c.id === event.conversationId);
    if (!conv) return event.chatMessageId ?? null;

    const cardSummary = toCalendarCardSummary(event);
    const rangeLabel = formatVnRangeLabel(event);
    const statusPrefix = event.status === 'CANCELLED' ? '❌ Đã hủy lịch: ' : '📅 Lịch hẹn: ';
    const cardText = `${statusPrefix}${event.title} (${rangeLabel})`;
    const now = new Date();

    if (event.chatMessageId) {
      const existing = conv.messages.find((m) => m.id === event.chatMessageId);
      if (existing) {
        existing.text = cardText;
        existing.calendarEventId = event.id;
        existing.calendarEvent = cardSummary;
        if (mode === 'UPDATE' || mode === 'CANCEL') {
          existing.editedAt = now.toISOString();
        }
        conv.updatedAt = now.toISOString();

        await saveConversations(fastify, conversations, {
          touchedConversation: conv,
          touchedMessage: existing,
        });

        chatRealtimeHub.publish({
          type: 'MESSAGE_UPDATED',
          conversationId: conv.id,
          actorStaffId: event.creatorStaffId,
          payload: {
            conversationId: conv.id,
            message: existing,
          },
        });
        return existing.id;
      }
    }

    if (mode === 'RSVP') {
      return event.chatMessageId ?? null;
    }

    const creatorStaff = await fastify.prisma.crm.crmStaff
      .findUnique({
        where: { id: event.creatorStaffId },
        select: { displayName: true, username: true, role: true, avatarUrl: true },
      })
      .catch(() => null);

    const roleInfo = getRoleDisplayLabel(creatorStaff?.role || 'admin');
    const newMessage: MosChatMessage = {
      id: `msg-cal-${crypto.randomUUID().slice(0, 8)}`,
      conversationId: conv.id,
      senderId: event.creatorStaffId,
      senderName: creatorStaff?.displayName || event.creatorName,
      senderRole: roleInfo.label,
      senderAvatar: creatorStaff?.avatarUrl || getInitials(event.creatorName, creatorStaff?.username),
      roleColor: roleInfo.color,
      text: cardText,
      timeLabel: formatTimeLabel(now),
      createdAt: now.toISOString(),
      replyToId: event.sourceMessageId || undefined,
      reactions: {},
      thread: [],
      calendarEventId: event.id,
      calendarEvent: cardSummary,
    };

    conv.messages.push(newMessage);
    conv.updatedAt = now.toISOString();

    await saveConversations(fastify, conversations, {
      touchedConversation: conv,
      touchedMessage: newMessage,
    });

    chatRealtimeHub.publish({
      type: 'MESSAGE_CREATED',
      conversationId: conv.id,
      actorStaffId: event.creatorStaffId,
      payload: {
        conversationId: conv.id,
        message: newMessage,
      },
    });

    if (fastify.prisma.crm.crmCalendarEvent) {
      await fastify.prisma.crm.crmCalendarEvent
        .update({
          where: { id: event.id },
          data: { chatMessageId: newMessage.id },
        })
        .catch(() => {});
    }

    return newMessage.id;
  });
}

export function broadcastCalendarRealtimeUpsert(event: MosCalendarEventDto, actorStaffId?: number): void {
  const targetIds = Array.from(
    new Set([
      event.creatorStaffId,
      ...(event.onBehalfOfStaffId ? [event.onBehalfOfStaffId] : []),
      ...event.attendees.map((a) => a.staffId),
    ])
  );
  chatRealtimeHub.publish({
    type: 'CALENDAR_EVENT_UPSERT',
    conversationId: event.conversationId ?? null,
    actorStaffId: actorStaffId ?? event.creatorStaffId,
    targetStaffIds: event.isPrivate || event.status === 'PROPOSED' ? targetIds : undefined,
    payload: {
      event,
      cardSummary: toCalendarCardSummary(event),
    },
  });
}

export async function notifyCalendarEventRecipients(
  fastify: FastifyInstance,
  event: MosCalendarEventDto,
  params: {
    actorStaffId: number;
    actorName: string;
    action: 'CREATED' | 'UPDATED' | 'CANCELLED' | 'RSVP_CHANGED';
    targetStaffIds?: number[];
    conflictedStaffIds?: number[];
    rsvpStatusLabel?: string;
  }
): Promise<void> {
  const rawTargets =
    params.targetStaffIds && params.targetStaffIds.length > 0
      ? params.targetStaffIds
      : event.attendees.map((a) => a.staffId);

  const recipientIds = Array.from(new Set(rawTargets)).filter(
    (id) => Number.isFinite(id) && id > 0 && id !== params.actorStaffId
  );

  for (const id of rawTargets) {
    if (Number.isFinite(id) && id > 0) {
      invalidateNotificationsCache(id);
    }
  }

  if (recipientIds.length === 0) return;

  const conflictedSet = new Set(
    (params.conflictedStaffIds || []).map(Number).filter((id) => Number.isFinite(id) && id > 0)
  );
  const rangeLabel = formatVnRangeLabel(event);
  let title = `📅 Lịch mới: ${event.title}`;
  let body = `${params.actorName} đã mời bạn · ${rangeLabel}`;

  if (params.action === 'UPDATED') {
    title = `✏️ Cập nhật lịch: ${event.title}`;
    body = `${params.actorName} vừa cập nhật thời gian/chi tiết · ${rangeLabel}`;
  } else if (params.action === 'CANCELLED') {
    title = `❌ Đã hủy lịch: ${event.title}`;
    body = `${params.actorName} đã hủy lịch hẹn (${rangeLabel})`;
  } else if (params.action === 'RSVP_CHANGED') {
    title = `🗳️ Phản hồi lịch: ${event.title}`;
    body = `${params.actorName} chọn "${params.rsvpStatusLabel || 'Đã phản hồi'}"`;
  }

  const targetUrl = `/dashboard/calendar?eventId=${encodeURIComponent(event.id)}`;
  const canHighlightConflict = params.action === 'CREATED' || params.action === 'UPDATED';
  const conflictedRecipients = canHighlightConflict ? recipientIds.filter((id) => conflictedSet.has(id)) : [];
  const normalRecipients = canHighlightConflict ? recipientIds.filter((id) => !conflictedSet.has(id)) : recipientIds;

  const pushPromises: Promise<unknown>[] = [];
  if (normalRecipients.length > 0) {
    pushPromises.push(
      sendWebPushToStaffIds(fastify, normalRecipients.map(String), {
        title,
        body,
        icon: '/apple-touch-icon.png',
        badge: '/icon-192.png',
        tag: `mos-cal-${event.id}-${params.action}`,
        renotify: true,
        requireInteraction: params.action === 'CREATED',
        vibrate: [200, 100, 200],
        data: {
          type: 'CHAT_MENTION',
          url: targetUrl,
          conversationId: event.conversationId ?? undefined,
        },
      }).catch((err) => {
        fastify.log?.warn?.({ err }, 'Calendar web push error');
      })
    );
  }
  if (conflictedRecipients.length > 0) {
    pushPromises.push(
      sendWebPushToStaffIds(fastify, conflictedRecipients.map(String), {
        title: `⚠️ Trùng lịch · ${title}`,
        body: `${body} · Trùng với lịch sẵn có của bạn`,
        icon: '/apple-touch-icon.png',
        badge: '/icon-192.png',
        tag: `mos-cal-${event.id}-${params.action}-conflict`,
        renotify: true,
        requireInteraction: true,
        vibrate: [200, 100, 200],
        data: {
          type: 'CHAT_MENTION',
          url: targetUrl,
          conversationId: event.conversationId ?? undefined,
        },
      }).catch((err) => {
        fastify.log?.warn?.({ err }, 'Calendar conflict web push error');
      })
    );
  }
  await Promise.all(pushPromises);

  // Notify active secretaries of invited executives for non-private CONFIRMED/UPDATED/CANCELLED events
  if (!event.isPrivate && event.status !== 'PROPOSED' && params.action !== 'RSVP_CHANGED') {
    try {
      const execIds = Array.from(
        new Set([
          ...(event.onBehalfOfStaffId ? [event.onBehalfOfStaffId] : []),
          ...event.attendees.map((a) => a.staffId),
        ])
      );
      const secByExec = await getActiveSecretariesByExecutiveIds(fastify, execIds);
      const secTargets = new Set<number>();
      for (const [, secIds] of secByExec) {
        for (const secId of secIds) {
          if (secId !== params.actorStaffId && !recipientIds.includes(secId)) {
            secTargets.add(secId);
          }
        }
      }
      if (secTargets.size > 0) {
        const execNames = Array.from(secByExec.keys())
          .map((eid) => event.attendees.find((a) => a.staffId === eid)?.staffName || event.onBehalfOfName || 'Sếp')
          .slice(0, 2)
          .join(', ');
        await sendWebPushToStaffIds(fastify, Array.from(secTargets).map(String), {
          title: `📋 Lịch mới cho ${execNames}: ${event.title}`,
          body: `${params.actorName} vừa cập nhật lịch · ${rangeLabel}`,
          icon: '/apple-touch-icon.png',
          badge: '/icon-192.png',
          tag: `mos-cal-sec-${event.id}-${params.action}`,
          renotify: true,
          data: {
            type: 'CHAT_MENTION',
            url: targetUrl,
          },
        }).catch(() => {});
      }
    } catch {
      // ignore secretary push lookup failure
    }
  }

  if (
    event.sendEmailInvite &&
    event.status !== 'PROPOSED' &&
    (params.action === 'CREATED' || params.action === 'UPDATED' || params.action === 'CANCELLED')
  ) {
    const method = params.action === 'CANCELLED' ? 'CANCEL' : 'REQUEST';
    const icsContent = buildCalendarIcsContent(event, { method, sequence: event.sequence });
    const baseSubject =
      params.action === 'CANCELLED'
        ? `[mOS Calendar] Đã hủy: ${event.title}`
        : params.action === 'UPDATED'
          ? `[mOS Calendar] Cập nhật: ${event.title} (${rangeLabel})`
          : `[mOS Calendar] Lời mời: ${event.title} (${rangeLabel})`;

    const emailTargets: Array<{ staffId: number | null; staffEmail: string; staffName: string }> = event.attendees
      .filter((a) => recipientIds.includes(a.staffId) && a.staffEmail && a.staffEmail.includes('@'))
      .map((a) => ({ staffId: a.staffId, staffEmail: a.staffEmail as string, staffName: a.staffName }));

    for (const guest of event.externalGuests || []) {
      const gEmail = String(guest.email || '').trim();
      if (gEmail && gEmail.includes('@')) {
        emailTargets.push({ staffId: null, staffEmail: gEmail, staffName: guest.name });
      }
    }

    await Promise.allSettled(
      emailTargets.map((att) => {
        const isConflicted = att.staffId !== null && canHighlightConflict && conflictedSet.has(att.staffId);
        const emailSubject = isConflicted ? `⚠️ [Trùng lịch] ${baseSubject}` : baseSubject;
        const conflictBannerHtml = isConflicted
          ? `<div style="margin: 0 0 12px; padding: 10px 12px; border-radius: 8px; background: #fff1f2; border: 1px solid #fda4af; color: #9f1239; font-weight: 600;">⚠️ Lưu ý: Khung giờ này đang trùng với một lịch hẹn khác của bạn trên mOS Calendar. Bạn có thể mở lịch để Từ chối hoặc đề xuất giờ khác.</div>`
          : '';
        return mailService.sendCalendarInviteEmail({
          to: att.staffEmail,
          recipientName: att.staffName,
          subject: emailSubject,
          icsContent,
          method,
          fileName: `mos-event-${event.id}.ics`,
          html: `
            <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5;">
              ${conflictBannerHtml}
              <h2 style="margin: 0 0 8px;">${event.status === 'CANCELLED' ? '❌ Đã hủy lịch hẹn' : '📅 Lời mời lịch hẹn mOS'}</h2>
              <p>Chào <strong>${att.staffName}</strong>,</p>
              <p><strong>Sự kiện:</strong> ${event.title}<br/>
              <strong>Thời gian:</strong> ${rangeLabel} (Asia/Ho_Chi_Minh)<br/>
              ${event.locationLabel ? `<strong>Địa điểm:</strong> ${event.locationLabel}<br/>` : ''}
              ${event.meetingUrl ? `<strong>${event.locationType === 'PHYSICAL_LOCATION' ? 'Bản đồ' : 'Link họp'}:</strong> <a href="${event.meetingUrl}">${event.meetingUrl}</a><br/>` : ''}
              <strong>Người tạo:</strong> ${event.creatorName}${event.onBehalfOfName ? ` (Thay mặt ${event.onBehalfOfName})` : ''}</p>
              ${event.description ? `<p>${event.description.replace(/\n/g, '<br/>')}</p>` : ''}
              <p style="font-size: 12px; color: #6b7280;">File lịch .ics được đính kèm để bạn thêm nhanh vào Google Calendar hoặc Apple Calendar.</p>
            </div>
          `,
        });
      })
    );
  }
}
