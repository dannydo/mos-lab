import type { FastifyInstance } from 'fastify';
import { toVnDateParts, type MosCalendarReminderAlertPayload } from '@mos-lab/shared';
import { chatRealtimeHub } from '../chat/chat-realtime.hub.js';
import { sendWebPushToStaffIds } from '../chat/chat-web-push.service.js';
import { invalidateNotificationsCache } from '../notifications/routes.js';
import { expandEventsForRange, mapPrismaCalendarEventToDto } from './calendar.service.js';

const SCHEDULER_INTERVAL_MS = 30_000;
const LOOKAHEAD_MS = 25 * 60 * 60 * 1000; // Covers up to 1440-minute (1 day) reminders

function formatTimeHmVn(iso: string): string {
  const p = toVnDateParts(iso);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

function formatMinutesLabel(minutes: number): string {
  if (minutes === 0) return 'Đến giờ ngay bây giờ';
  if (minutes >= 1440) {
    const days = Math.round(minutes / 1440);
    return `Còn ${days} ngày`;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    return `Còn ${minutes / 60} giờ`;
  }
  return `Còn ${minutes} phút`;
}

export async function runCalendarReminderTick(
  fastify: FastifyInstance,
  now: Date = new Date()
): Promise<{ triggeredCount: number }> {
  const crm = fastify.prisma?.crm;
  if (!crm?.crmCalendarEvent || !crm?.crmCalendarReminderLog) {
    return { triggeredCount: 0 };
  }

  const nowMs = now.getTime();
  const windowEnd = new Date(nowMs + LOOKAHEAD_MS);

  const candidateRows = await crm.crmCalendarEvent.findMany({
    where: {
      status: 'CONFIRMED',
      OR: [
        {
          recurrenceFreq: 'NONE',
          startAt: { gte: new Date(nowMs - 5 * 60 * 1000), lte: windowEnd },
        },
        {
          recurrenceFreq: { not: 'NONE' },
          startAt: { lte: windowEnd },
          OR: [{ recurrenceUntil: null }, { recurrenceUntil: { gte: now } }],
        },
      ],
    },
    include: { attendees: true },
  });

  if (candidateRows.length === 0) {
    return { triggeredCount: 0 };
  }

  const dtos = candidateRows.map(mapPrismaCalendarEventToDto);
  const occurrences = expandEventsForRange(
    dtos,
    new Date(nowMs - 5 * 60 * 1000).toISOString(),
    windowEnd.toISOString()
  );

  let triggeredCount = 0;

  for (const occ of occurrences) {
    const occStartMs = new Date(occ.startAt).getTime();
    const diffMs = occStartMs - nowMs;
    const recipientIds = occ.attendees.filter((a) => a.rsvpStatus !== 'DECLINED').map((a) => a.staffId);
    if (recipientIds.length === 0) continue;

    for (const minutesBefore of occ.reminderMinutes || [30, 10]) {
      const triggerAtMs = occStartMs - minutesBefore * 60 * 1000;
      // Fire within a 90-second catch-up window after the exact trigger moment
      if (nowMs < triggerAtMs || nowMs - triggerAtMs > 90_000 || diffMs < -60_000) {
        continue;
      }

      try {
        await crm.crmCalendarReminderLog.create({
          data: {
            eventId: occ.seriesMasterId || occ.id,
            occurrenceDate: occ.occurrenceDate,
            minutesBefore,
            recipientCount: recipientIds.length,
          },
        });
      } catch {
        // Unique constraint guarantees idempotency across workers/ticks
        continue;
      }

      triggeredCount += 1;
      const hmLabel = `${formatTimeHmVn(occ.startAt)}–${formatTimeHmVn(occ.endAt)}`;
      const remainingLabel = formatMinutesLabel(minutesBefore);

      const alertPayload: MosCalendarReminderAlertPayload = {
        eventId: occ.id,
        occurrenceDate: occ.occurrenceDate,
        minutesBefore,
        title: occ.title,
        startAt: occ.startAt,
        endAt: occ.endAt,
        locationType: occ.locationType,
        locationLabel: occ.locationLabel ?? null,
        meetingUrl: occ.meetingUrl ?? null,
        conversationId: occ.conversationId ?? null,
        conversationName: occ.conversationName ?? null,
        creatorName: occ.creatorName,
      };

      chatRealtimeHub.publish({
        type: 'CALENDAR_REMINDER_ALERT',
        conversationId: occ.conversationId ?? null,
        actorStaffId: occ.creatorStaffId,
        targetStaffIds: recipientIds,
        payload: { ...alertPayload },
      });

      for (const staffId of recipientIds) {
        invalidateNotificationsCache(staffId);
      }

      void sendWebPushToStaffIds(fastify, recipientIds.map(String), {
        title: `⏰ ${remainingLabel}: ${occ.title}`,
        body: `${hmLabel}${occ.locationLabel ? ` · ${occ.locationLabel}` : ''}`,
        icon: '/apple-touch-icon.png',
        badge: '/icon-192.png',
        tag: `mos-cal-rem-${occ.id}-${occ.occurrenceDate}-${minutesBefore}`,
        renotify: true,
        requireInteraction: true,
        vibrate: [250, 100, 250],
        data: {
          type: 'CHAT_MENTION',
          url: `/dashboard/calendar?eventId=${encodeURIComponent(occ.id)}`,
          conversationId: occ.conversationId ?? undefined,
        },
      }).catch((err) => {
        fastify.log?.warn?.({ err }, 'Calendar reminder web push warning');
      });
    }
  }

  return { triggeredCount };
}

export function startCalendarReminderScheduler(fastify: FastifyInstance): void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    runCalendarReminderTick(fastify)
      .catch((err) => {
        fastify.log.warn({ err }, 'Calendar reminder scheduler tick error');
      })
      .finally(() => {
        running = false;
      });
  }, SCHEDULER_INTERVAL_MS);

  timer.unref?.();

  fastify.addHook('onClose', async () => {
    clearInterval(timer);
  });
}
