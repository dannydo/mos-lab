import type { FastifyInstance } from 'fastify';
import { toVnDateParts, type MosNotificationItem } from '@mos-lab/shared';
import { expandEventsForRange, mapPrismaCalendarEventToDto } from '../../calendar/calendar.service.js';

export async function collectCalendarNotifications(
  fastify: FastifyInstance,
  staffId: number,
  items: MosNotificationItem[],
  _readIdsSet: Set<string>
): Promise<void> {
  const crm = fastify.prisma?.crm;
  if (!crm?.crmCalendarEvent) return;

  try {
    const now = new Date();
    const nowMs = now.getTime();
    const lookbackStart = new Date(nowMs - 48 * 60 * 60 * 1000);
    const horizonEnd = new Date(nowMs + 14 * 24 * 60 * 60 * 1000);

    const rows = await crm.crmCalendarEvent.findMany({
      where: {
        attendees: { some: { staffId } },
        OR: [
          {
            recurrenceFreq: 'NONE',
            endAt: { gte: lookbackStart },
            startAt: { lte: horizonEnd },
          },
          {
            recurrenceFreq: { not: 'NONE' },
            startAt: { lte: horizonEnd },
            OR: [{ recurrenceUntil: null }, { recurrenceUntil: { gte: now } }],
          },
        ],
      },
      include: { attendees: true },
      orderBy: { startAt: 'asc' },
    });

    if (rows.length === 0) return;
    const dtos = rows.map(mapPrismaCalendarEventToDto);
    const pad = (n: number) => String(n).padStart(2, '0');

    // 1. Cancelled events in the last 48h
    for (const ev of dtos) {
      if (ev.status !== 'CANCELLED') continue;
      if (new Date(ev.updatedAt).getTime() < lookbackStart.getTime()) continue;
      const p = toVnDateParts(ev.startAt);
      items.push({
        id: `cal-cancel-${ev.id}-${ev.sequence}`,
        title: `Lịch đã hủy: ${ev.title}`,
        summary: `Lịch vào ${pad(p.hour)}:${pad(p.minute)} ngày ${pad(p.day)}/${pad(p.month)} đã được ${ev.creatorName} hủy`,
        category: 'calendar_event',
        priority: 'normal',
        action: {
          type: 'navigate_url',
          payload: { url: `/dashboard/calendar?eventId=${encodeURIComponent(ev.id)}` },
        },
        createdAt: ev.updatedAt,
        actor: { id: ev.creatorStaffId, name: ev.creatorName },
        badgeText: 'Đã hủy',
        isActionable: false,
      });
    }

    // 2. Upcoming & imminent occurrences
    const occurrences = expandEventsForRange(dtos, now.toISOString(), horizonEnd.toISOString());
    for (const occ of occurrences) {
      const myAttendee = occ.attendees.find((a) => a.staffId === staffId);
      if (!myAttendee) continue;
      const occStartMs = new Date(occ.startAt).getTime();
      const minsUntil = Math.round((occStartMs - nowMs) / 60_000);
      const p = toVnDateParts(occ.startAt);
      const timeLabel = `${pad(p.hour)}:${pad(p.minute)} ngày ${pad(p.day)}/${pad(p.month)}`;

      if (minsUntil >= -5 && minsUntil <= 60 && myAttendee.rsvpStatus !== 'DECLINED') {
        items.push({
          id: `cal-soon-${occ.id}-${occ.occurrenceDate}`,
          title: `Sắp diễn ra (${Math.max(0, minsUntil)}p): ${occ.title}`,
          summary: `${timeLabel}${occ.locationLabel ? ` · ${occ.locationLabel}` : ''}`,
          category: 'calendar_event',
          priority: 'urgent',
          action: {
            type: 'navigate_url',
            payload: { url: `/dashboard/calendar?eventId=${encodeURIComponent(occ.id)}` },
          },
          createdAt: new Date(Math.min(nowMs, occStartMs - 60 * 60 * 1000)).toISOString(),
          actor: { id: occ.creatorStaffId, name: occ.creatorName },
          badgeText: 'Sắp diễn ra',
          isActionable: true,
        });
      } else if (myAttendee.rsvpStatus === 'PENDING' && occStartMs > nowMs) {
        items.push({
          id: `cal-invite-${occ.id}`,
          title: `Lời mời lịch hẹn: ${occ.title}`,
          summary: `${occ.creatorName} mời bạn lúc ${timeLabel}${occ.conversationName ? ` · #${occ.conversationName}` : ''}`,
          category: 'calendar_event',
          priority: 'high',
          action: {
            type: 'navigate_url',
            payload: { url: `/dashboard/calendar?eventId=${encodeURIComponent(occ.id)}` },
          },
          createdAt: occ.updatedAt,
          actor: { id: occ.creatorStaffId, name: occ.creatorName },
          badgeText: 'Chờ RSVP',
          isActionable: true,
        });
      }
    }
  } catch (err) {
    fastify.log?.warn?.({ err }, 'collectCalendarNotifications error');
  }
}
