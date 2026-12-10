import type {
  MosCalendarAttendeeDto,
  MosCalendarEventCardSummary,
  MosCalendarEventDto,
  MosCalendarOccurrenceDto,
  MosCalendarRecurrenceFreq,
  MosCalendarRsvpSummary,
} from '../types/mos-calendar.js';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const ICS_BYDAY_TO_JS_DAY: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

const JS_DAY_TO_ICS_BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

export function toVnDateParts(dateInput: Date | string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number;
  ymd: string;
} {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const shifted = new Date(date.getTime() + VN_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const dayOfWeek = shifted.getUTCDay();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dayOfWeek,
    ymd: `${year}-${pad(month)}-${pad(day)}`,
  };
}

export function fromVnDateParts(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): Date {
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second) - VN_OFFSET_MS;
  return new Date(utcMs);
}

export function formatVnYmdCompact(dateInput: Date | string): string {
  return toVnDateParts(dateInput).ymd.replace(/-/g, '');
}

export function formatVnIcsLocalDateTime(dateInput: Date | string): string {
  const p = toVnDateParts(dateInput);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}${pad(p.month)}${pad(p.day)}T${pad(p.hour)}${pad(p.minute)}${pad(p.second)}`;
}

export function formatUtcIcsDateTime(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

export function isCalendarHttpUrl(value?: string | null): boolean {
  const trimmed = String(value || '').trim();
  if (!trimmed) return false;
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed);
}

export function resolvePhysicalLocationMapUrl(
  locationLabel?: string | null,
  meetingUrl?: string | null
): string | null {
  if (isCalendarHttpUrl(meetingUrl)) {
    return String(meetingUrl).trim();
  }
  if (isCalendarHttpUrl(locationLabel)) {
    return String(locationLabel).trim();
  }
  const cleanLabel = String(locationLabel || '').trim();
  if (!cleanLabel) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanLabel)}`;
}

export function computeCalendarRsvpSummary(attendees: readonly MosCalendarAttendeeDto[]): MosCalendarRsvpSummary {
  let accepted = 0;
  let maybe = 0;
  let declined = 0;
  let pending = 0;
  for (const att of attendees) {
    if (att.rsvpStatus === 'ACCEPTED') accepted += 1;
    else if (att.rsvpStatus === 'MAYBE') maybe += 1;
    else if (att.rsvpStatus === 'DECLINED') declined += 1;
    else pending += 1;
  }
  return {
    total: attendees.length,
    accepted,
    maybe,
    declined,
    pending,
  };
}

export function buildGoogleCalendarAddUrl(
  event: Pick<
    MosCalendarEventDto | MosCalendarEventCardSummary,
    | 'title'
    | 'description'
    | 'startAt'
    | 'endAt'
    | 'allDay'
    | 'locationType'
    | 'locationLabel'
    | 'meetingUrl'
    | 'recurrenceFreq'
    | 'recurrenceInterval'
    | 'recurrenceByDay'
  >
): string {
  const queryEntries: Array<[string, string]> = [
    ['action', 'TEMPLATE'],
    ['text', event.title || 'Lịch hẹn mOS'],
    ['ctz', 'Asia/Ho_Chi_Minh'],
  ];

  if (event.allDay) {
    const startCompact = formatVnYmdCompact(event.startAt);
    const endDate = new Date(new Date(event.endAt).getTime() + DAY_MS);
    const endCompact = formatVnYmdCompact(endDate);
    queryEntries.push(['dates', `${startCompact}/${endCompact}`]);
  } else {
    queryEntries.push(['dates', `${formatUtcIcsDateTime(event.startAt)}/${formatUtcIcsDateTime(event.endAt)}`]);
  }

  const detailsParts: string[] = [];
  if (event.description) detailsParts.push(event.description);
  if (event.meetingUrl) {
    const urlPrefix = event.locationType === 'PHYSICAL_LOCATION' ? 'Bản đồ' : 'Link họp';
    detailsParts.push(`${urlPrefix}: ${event.meetingUrl}`);
  }
  if (detailsParts.length > 0) {
    queryEntries.push(['details', detailsParts.join('\n\n')]);
  }

  const locationText = event.locationLabel || event.meetingUrl || '';
  if (locationText) {
    queryEntries.push(['location', locationText]);
  }

  const rrule = buildRruleString(event);
  if (rrule) {
    queryEntries.push(['recur', `RRULE:${rrule}`]);
  }

  const qs = queryEntries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `https://calendar.google.com/calendar/render?${qs}`;
}

export function buildRruleString(event: {
  recurrenceFreq?: MosCalendarRecurrenceFreq;
  recurrenceInterval?: number;
  recurrenceByDay?: string | null;
  recurrenceUntil?: string | null;
  startAt?: string;
}): string | null {
  const freq = event.recurrenceFreq || 'NONE';
  if (freq === 'NONE') return null;

  const parts: string[] = [`FREQ=${freq}`];
  const interval = Number(event.recurrenceInterval || 1);
  if (Number.isFinite(interval) && interval > 1) {
    parts.push(`INTERVAL=${Math.floor(interval)}`);
  }
  if (freq === 'WEEKLY') {
    const byDay =
      event.recurrenceByDay?.trim() ||
      (event.startAt ? JS_DAY_TO_ICS_BYDAY[toVnDateParts(event.startAt).dayOfWeek] : undefined);
    if (byDay) {
      parts.push(`BYDAY=${byDay}`);
    }
  }
  if (event.recurrenceUntil) {
    parts.push(`UNTIL=${formatUtcIcsDateTime(event.recurrenceUntil)}`);
  }
  return parts.join(';');
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function foldIcsLine(line: string): string {
  if (line.length <= 74) return line;
  const chunks: string[] = [line.slice(0, 74)];
  let idx = 74;
  while (idx < line.length) {
    chunks.push(' ' + line.slice(idx, idx + 73));
    idx += 73;
  }
  return chunks.join('\r\n');
}

export function buildCalendarIcsContent(
  event: MosCalendarEventDto,
  options?: { method?: 'PUBLISH' | 'REQUEST' | 'CANCEL'; sequence?: number }
): string {
  const method = options?.method || (event.status === 'CANCELLED' ? 'CANCEL' : 'REQUEST');
  const seq = options?.sequence ?? event.sequence ?? 0;
  const uid = `${event.id}@mos-lab.wingslashes.com`;
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'PRODID:-//Wings Lashes//mOS Calendar//VI',
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Ho_Chi_Minh',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0700',
    'TZOFFSETTO:+0700',
    'TZNAME:+07',
    'DTSTART:19700101T000000',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatUtcIcsDateTime(new Date())}`,
    `SEQUENCE:${seq}`,
    `STATUS:${event.status === 'CANCELLED' ? 'CANCELLED' : event.status === 'PROPOSED' ? 'TENTATIVE' : 'CONFIRMED'}`,
  ];

  if (event.allDay) {
    const startCompact = formatVnYmdCompact(event.startAt);
    const endCompact = formatVnYmdCompact(new Date(new Date(event.endAt).getTime() + DAY_MS));
    lines.push(`DTSTART;VALUE=DATE:${startCompact}`);
    lines.push(`DTEND;VALUE=DATE:${endCompact}`);
  } else {
    lines.push(`DTSTART;TZID=Asia/Ho_Chi_Minh:${formatVnIcsLocalDateTime(event.startAt)}`);
    lines.push(`DTEND;TZID=Asia/Ho_Chi_Minh:${formatVnIcsLocalDateTime(event.endAt)}`);
  }

  lines.push(`SUMMARY:${escapeIcsText(event.title || 'Lịch hẹn mOS')}`);

  const descParts: string[] = [];
  if (event.description) descParts.push(event.description);
  if (event.meetingUrl) {
    const urlPrefix = event.locationType === 'PHYSICAL_LOCATION' ? 'Bản đồ' : 'Link họp';
    descParts.push(`${urlPrefix}: ${event.meetingUrl}`);
  }
  if (event.conversationName) descParts.push(`Nhóm mOS Chat: ${event.conversationName}`);
  if (descParts.length > 0) {
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
  }

  const location = event.locationLabel || event.meetingUrl;
  if (location) {
    lines.push(`LOCATION:${escapeIcsText(location)}`);
  }

  const rrule = buildRruleString(event);
  if (rrule && method !== 'CANCEL') {
    lines.push(`RRULE:${rrule}`);
  }

  const organizer = event.attendees.find((a) => a.isOrganizer);
  if (organizer?.staffEmail) {
    lines.push(`ORGANIZER;CN=${escapeIcsText(organizer.staffName)}:mailto:${organizer.staffEmail}`);
  }

  for (const att of event.attendees) {
    if (!att.staffEmail) continue;
    const partstat =
      att.rsvpStatus === 'ACCEPTED'
        ? 'ACCEPTED'
        : att.rsvpStatus === 'DECLINED'
          ? 'DECLINED'
          : att.rsvpStatus === 'MAYBE'
            ? 'TENTATIVE'
            : 'NEEDS-ACTION';
    lines.push(`ATTENDEE;CN=${escapeIcsText(att.staffName)};PARTSTAT=${partstat};RSVP=TRUE:mailto:${att.staffEmail}`);
  }

  for (const guest of event.externalGuests || []) {
    const email = String(guest.email || '').trim();
    if (!email || !email.includes('@')) continue;
    const guestLabel = guest.organization ? `${guest.name} (${guest.organization})` : guest.name;
    lines.push(`ATTENDEE;CN=${escapeIcsText(guestLabel)};PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${email}`);
  }

  if (method !== 'CANCEL') {
    for (const mins of event.reminderMinutes || []) {
      if (!Number.isFinite(mins) || mins < 0) continue;
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcsText(`Nhắc lịch: ${event.title}`)}`);
      lines.push(`TRIGGER:-PT${Math.floor(mins)}M`);
      lines.push('END:VALARM');
    }
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

export function expandCalendarOccurrences(
  event: MosCalendarEventDto,
  rangeStartIso: string,
  rangeEndIso: string,
  exceptionsByMasterAndDate?: Map<string, MosCalendarEventDto>
): MosCalendarOccurrenceDto[] {
  const rangeStartMs = new Date(rangeStartIso).getTime();
  const rangeEndMs = new Date(rangeEndIso).getTime();
  if (!Number.isFinite(rangeStartMs) || !Number.isFinite(rangeEndMs)) return [];

  const eventStartMs = new Date(event.startAt).getTime();
  const eventEndMs = new Date(event.endAt).getTime();
  const durationMs = Math.max(15 * 60 * 1000, eventEndMs - eventStartMs);

  // Non-recurring event (or single exception override row)
  if (!event.recurrenceFreq || event.recurrenceFreq === 'NONE') {
    if (event.status === 'CANCELLED') return [];
    if (eventEndMs < rangeStartMs || eventStartMs > rangeEndMs) return [];
    const occurrenceDate = event.recurrenceExceptionDate || toVnDateParts(event.startAt).ymd;
    return [
      {
        ...event,
        occurrenceKey: `${event.id}:${occurrenceDate}`,
        occurrenceDate,
        isRecurringInstance: Boolean(event.recurrenceParentId),
        seriesMasterId: event.recurrenceParentId || event.id,
      },
    ];
  }

  if (event.status === 'CANCELLED') return [];

  const untilMs = event.recurrenceUntil ? new Date(event.recurrenceUntil).getTime() : rangeEndMs;
  const effectiveEndMs = Math.min(rangeEndMs, untilMs);
  if (eventStartMs > effectiveEndMs) return [];

  const interval = Math.max(1, Math.floor(event.recurrenceInterval || 1));
  const startParts = toVnDateParts(event.startAt);
  const byDays = (event.recurrenceByDay || '')
    .split(',')
    .map((d) => ICS_BYDAY_TO_JS_DAY[d.trim().toUpperCase()])
    .filter((d): d is number => d !== undefined);
  const targetDays = byDays.length > 0 ? new Set(byDays) : new Set([startParts.dayOfWeek]);

  const occurrences: MosCalendarOccurrenceDto[] = [];
  const maxIterations = 400;
  let guard = 0;

  const pushIfInRange = (occStart: Date) => {
    const occStartMs = occStart.getTime();
    const occEndMs = occStartMs + durationMs;
    if (occStartMs < eventStartMs || occStartMs > effectiveEndMs) return;
    if (occEndMs < rangeStartMs || occStartMs > rangeEndMs) return;

    const occDate = toVnDateParts(occStart).ymd;
    const override = exceptionsByMasterAndDate?.get(`${event.id}:${occDate}`);
    if (override) {
      if (override.status !== 'CANCELLED') {
        occurrences.push({
          ...override,
          occurrenceKey: `${event.id}:${occDate}`,
          occurrenceDate: occDate,
          isRecurringInstance: true,
          seriesMasterId: event.id,
        });
      }
      return;
    }

    occurrences.push({
      ...event,
      startAt: occStart.toISOString(),
      endAt: new Date(occEndMs).toISOString(),
      occurrenceKey: `${event.id}:${occDate}`,
      occurrenceDate: occDate,
      isRecurringInstance: true,
      seriesMasterId: event.id,
    });
  };

  if (event.recurrenceFreq === 'DAILY') {
    let cursor = new Date(eventStartMs);
    if (cursor.getTime() + durationMs < rangeStartMs) {
      const stepMs = interval * DAY_MS;
      const diffSteps = Math.floor((rangeStartMs - durationMs - cursor.getTime()) / stepMs);
      if (diffSteps > 0) {
        cursor = new Date(cursor.getTime() + diffSteps * stepMs);
      }
    }
    while (cursor.getTime() <= effectiveEndMs && guard < maxIterations) {
      guard += 1;
      pushIfInRange(cursor);
      cursor = new Date(cursor.getTime() + interval * DAY_MS);
    }
  } else if (event.recurrenceFreq === 'WEEKLY') {
    // Walk day-by-day from the Monday of start week or range start week
    const anchorParts = toVnDateParts(new Date(Math.max(eventStartMs, rangeStartMs - 7 * DAY_MS)));
    const startMidnight = fromVnDateParts(startParts.year, startParts.month, startParts.day);
    let cursorDay = fromVnDateParts(anchorParts.year, anchorParts.month, anchorParts.day);
    if (cursorDay.getTime() < startMidnight.getTime()) {
      cursorDay = startMidnight;
    }
    while (cursorDay.getTime() <= effectiveEndMs + DAY_MS && guard < maxIterations) {
      guard += 1;
      const dayParts = toVnDateParts(cursorDay);
      const weeksSinceStart = Math.floor((cursorDay.getTime() - startMidnight.getTime()) / (7 * DAY_MS));
      if (weeksSinceStart >= 0 && weeksSinceStart % interval === 0 && targetDays.has(dayParts.dayOfWeek)) {
        const occStart = fromVnDateParts(
          dayParts.year,
          dayParts.month,
          dayParts.day,
          startParts.hour,
          startParts.minute,
          startParts.second
        );
        pushIfInRange(occStart);
      }
      cursorDay = new Date(cursorDay.getTime() + DAY_MS);
    }
  } else if (event.recurrenceFreq === 'MONTHLY') {
    let monthOffset = 0;
    while (guard < maxIterations) {
      guard += 1;
      const totalMonths = startParts.month - 1 + monthOffset * interval;
      const targetYear = startParts.year + Math.floor(totalMonths / 12);
      const targetMonth = (totalMonths % 12) + 1;
      const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
      const targetDay = Math.min(startParts.day, daysInTargetMonth);
      const occStart = fromVnDateParts(
        targetYear,
        targetMonth,
        targetDay,
        startParts.hour,
        startParts.minute,
        startParts.second
      );
      if (occStart.getTime() > effectiveEndMs) break;
      pushIfInRange(occStart);
      monthOffset += 1;
    }
  }

  return occurrences;
}
