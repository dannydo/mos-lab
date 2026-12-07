import {
  fromVnDateParts,
  removeVietnameseTones,
  toVnDateParts,
  type MosChatStaffMember,
  type ParseMosCalendarMessageResponse,
} from '@mos-lab/shared';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ParseCalendarMessageInput {
  text: string;
  referenceDateIso?: string | null;
  senderStaffId?: number | null;
  senderName?: string | null;
  conversationMemberIds?: Array<number | string>;
  memberNicknames?: Record<string, string>;
  staffDirectory: MosChatStaffMember[];
}

const WEEKDAY_REGEX = /\b(th[uứ]\s*[2-7]|t[2-7]|ch[uủ]\s*nh[aậ]t|cn)\b/gi;
const EXPLICIT_DATE_REGEX = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/;
const TIME_RANGE_REGEX =
  /\b(\d{1,2})(?:[:hg](\d{1,2})?)?\s*(s[aá]ng|tr[uư]a|chi[eề]u|t[oố]i|am|pm)?\s*(?:-|–|—|[đd][eế]n|to)\s*(\d{1,2})(?:[:hg](\d{1,2})?)?\s*(s[aá]ng|tr[uư]a|chi[eề]u|t[oố]i|am|pm)?\b/i;
const SINGLE_TIME_REGEX =
  /\b(\d{1,2})(?:[:hg](\d{1,2})|\s*(?:gi[oờ]|g|h))\s*(?:(\d{1,2}))?\s*(s[aá]ng|tr[uư]a|chi[eề]u|t[oố]i|am|pm)?\b/i;

function adjustHourByPeriod(hour: number, period?: string | null): number {
  const p = removeVietnameseTones(period || '');
  if (!p) return hour;
  if (p === 'sang' || p === 'am') {
    return hour === 12 ? 0 : hour;
  }
  if (p === 'trua') {
    return hour >= 1 && hour <= 10 ? hour + 12 : hour;
  }
  if (p === 'chieu' || p === 'toi' || p === 'pm') {
    return hour >= 1 && hour < 12 ? hour + 12 : hour;
  }
  return hour;
}

function parseWeekdayNumber(token: string): number | null {
  const norm = removeVietnameseTones(token).replace(/\s+/g, '');
  if (norm === 'chunhat' || norm === 'cn') return 0; // JS Sunday = 0
  const m = norm.match(/^(?:thu|t)([2-7])$/);
  if (!m) return null;
  const num = Number(m[1]);
  // VN Thứ 2 = JS 1 ... Thứ 7 = JS 6
  return num - 1;
}

function resolveTargetDate(
  text: string,
  refDate: Date,
  startHour: number,
  startMinute: number
): { year: number; month: number; day: number; confidenceBoost: number } {
  const refParts = toVnDateParts(refDate);
  const normText = removeVietnameseTones(text);

  // 1. Explicit dd/mm(/yyyy)
  const dateMatch = text.match(EXPLICIT_DATE_REGEX);
  if (dateMatch) {
    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    let year = dateMatch[3] ? Number(dateMatch[3]) : refParts.year;
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day, confidenceBoost: 2 };
    }
  }

  // 2. Relative day words
  if (/\bhom nay\b/.test(normText)) {
    return { year: refParts.year, month: refParts.month, day: refParts.day, confidenceBoost: 2 };
  }
  if (/\bngay mai\b|\bmai\b/.test(normText)) {
    const tomorrow = toVnDateParts(new Date(refDate.getTime() + DAY_MS));
    return { year: tomorrow.year, month: tomorrow.month, day: tomorrow.day, confidenceBoost: 2 };
  }
  if (/\bngay mot\b|\bmot\b/.test(normText)) {
    const dayAfter = toVnDateParts(new Date(refDate.getTime() + 2 * DAY_MS));
    return { year: dayAfter.year, month: dayAfter.month, day: dayAfter.day, confidenceBoost: 2 };
  }

  // 3. Weekday ("Thứ 3", "T3", "Chủ nhật", "CN")
  const weekdayMatches = text.match(WEEKDAY_REGEX);
  if (weekdayMatches && weekdayMatches.length > 0) {
    for (const token of weekdayMatches) {
      const targetJsDay = parseWeekdayNumber(token);
      if (targetJsDay === null) continue;
      let deltaDays = (targetJsDay - refParts.dayOfWeek + 7) % 7;
      const mentionsNextWeek = /\btuan sau\b|\btuan toi\b/.test(normText);
      if (deltaDays === 0) {
        const candidateStart = fromVnDateParts(refParts.year, refParts.month, refParts.day, startHour, startMinute);
        if (mentionsNextWeek || candidateStart.getTime() <= refDate.getTime()) {
          deltaDays = 7;
        }
      } else if (mentionsNextWeek && deltaDays < 7 && refParts.dayOfWeek !== 0) {
        deltaDays += 7;
      }
      const target = toVnDateParts(
        new Date(fromVnDateParts(refParts.year, refParts.month, refParts.day).getTime() + deltaDays * DAY_MS)
      );
      return { year: target.year, month: target.month, day: target.day, confidenceBoost: 2 };
    }
  }

  // Default: today if future hour, else tomorrow
  const todayCandidate = fromVnDateParts(refParts.year, refParts.month, refParts.day, startHour, startMinute);
  if (todayCandidate.getTime() > refDate.getTime()) {
    return { year: refParts.year, month: refParts.month, day: refParts.day, confidenceBoost: 0 };
  }
  const tomorrow = toVnDateParts(new Date(refDate.getTime() + DAY_MS));
  return { year: tomorrow.year, month: tomorrow.month, day: tomorrow.day, confidenceBoost: 0 };
}

function resolveTimeRange(text: string): {
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  hasExplicitTime: boolean;
} {
  const rangeMatch = text.match(TIME_RANGE_REGEX);
  if (rangeMatch && /[:hg]|gi[oờ]|s[aá]ng|tr[uư]a|chi[eề]u|t[oố]i|am|pm/i.test(rangeMatch[0])) {
    const rawH1 = Number(rangeMatch[1]);
    const rawM1 = Number(rangeMatch[2] || 0);
    const period1 = rangeMatch[3];
    const rawH2 = Number(rangeMatch[4]);
    const rawM2 = Number(rangeMatch[5] || 0);
    const period2 = rangeMatch[6] || period1;

    const h1 = adjustHourByPeriod(rawH1, period1 || (rawH2 < rawH1 ? 'sang' : period2));
    let h2 = adjustHourByPeriod(rawH2, period2);
    if (h2 < h1 && h2 < 12) h2 += 12;
    if (h1 >= 0 && h1 <= 23 && h2 >= 0 && h2 <= 23 && rawM1 < 60 && rawM2 < 60) {
      return { startHour: h1, startMinute: rawM1, endHour: h2, endMinute: rawM2, hasExplicitTime: true };
    }
  }

  const singleMatch = text.match(SINGLE_TIME_REGEX);
  if (singleMatch) {
    const rawH = Number(singleMatch[1]);
    const rawM = Number(singleMatch[2] || singleMatch[3] || 0);
    const period = singleMatch[4];
    const hasDelimiter = /[:hg]|gi[oờ]|s[aá]ng|tr[uư]a|chi[eề]u|t[oố]i|am|pm/i.test(singleMatch[0]);
    if (hasDelimiter && rawH >= 0 && rawH <= 23 && rawM >= 0 && rawM < 60) {
      const startHour = adjustHourByPeriod(rawH, period);
      const totalEndMins = startHour * 60 + rawM + 60;
      const endHour = Math.min(23, Math.floor(totalEndMins / 60));
      const endMinute = totalEndMins >= 24 * 60 ? 59 : totalEndMins % 60;
      return { startHour, startMinute: rawM, endHour, endMinute, hasExplicitTime: true };
    }
  }

  return { startHour: 9, startMinute: 0, endHour: 10, endMinute: 0, hasExplicitTime: false };
}

function matchStaffByTextMentions(
  text: string,
  staffDirectory: MosChatStaffMember[],
  conversationMemberIds?: Array<number | string>,
  memberNicknames?: Record<string, string>
): { matchedIds: number[]; matchedLabels: string[]; unmatchedMentions: string[] } {
  const matchedSet = new Set<number>();
  const matchedLabels: string[] = [];
  const unmatchedMentions: string[] = [];

  const memberIdSet = new Set(
    (conversationMemberIds || []).map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
  );

  // Rank conversation members first when resolving ambiguous short names
  const rankedStaff = [...staffDirectory].sort((a, b) => {
    const aMember = memberIdSet.has(Number(a.id)) ? 0 : 1;
    const bMember = memberIdSet.has(Number(b.id)) ? 0 : 1;
    return aMember - bMember;
  });

  const normText = removeVietnameseTones(text);

  // 1. Match explicit @mentions (supports multi-word like "@Danny Do")
  const atMatches = text.match(/@([\p{L}\p{N}._-]+(?:\s+[\p{L}\p{N}._-]+){0,3})/gu) || [];
  for (const rawMention of atMatches) {
    const clean = removeVietnameseTones(rawMention.slice(1));
    if (!clean || clean === 'all' || clean === 'ai' || clean === 'mai') continue;

    // Try longest prefix of words (e.g. "@Danny Do em" -> match "Danny Do")
    const words = clean.split(/\s+/);
    let foundStaff: MosChatStaffMember | undefined;
    for (let len = words.length; len >= 1; len -= 1) {
      const candidate = words.slice(0, len).join(' ');
      foundStaff = rankedStaff.find((s) => {
        const dn = removeVietnameseTones(s.displayName);
        const un = removeVietnameseTones(s.username);
        const nn = removeVietnameseTones(memberNicknames?.[String(s.id)] || '');
        return dn === candidate || un === candidate || (nn && nn === candidate);
      });
      if (foundStaff) break;
    }

    if (foundStaff) {
      if (!matchedSet.has(foundStaff.id)) {
        matchedSet.add(foundStaff.id);
        matchedLabels.push(foundStaff.displayName);
      }
    } else {
      unmatchedMentions.push(rawMention.trim());
    }
  }

  // 2. Match Vietnamese honorific + name ("chị Hân", "anh Khải", "em Linh", "bạn Vy")
  const wb = '(?=$|[\\s,;:.!?])';
  const nameWord = `(?!ch[iị]${wb}|anh${wb}|em${wb}|b[aạ]n${wb}|c[oô]${wb}|b[eé]${wb}|v[oớ]i${wb}|c[uù]ng${wb}|v[aà]${wb}|đ[aă]ng${wb}|h[oọ]p${wb}|l[uú]c${wb}|ng[aà]y${wb}|th[uứ]${wb})[\\p{L}]{2,}`;
  const honorificRegex = new RegExp(
    `(?<=^|[\\s,;:(])(?:ch[iị]|anh|em|b[aạ]n|c[oô]|b[eé]|c[uù]ng|v[oớ]i)\\s+(${nameWord}(?:\\s+${nameWord})?)`,
    'giu'
  );
  let match: RegExpExecArray | null;
  while ((match = honorificRegex.exec(text)) !== null) {
    const rawName = removeVietnameseTones(match[1] || '');
    if (!rawName || ['oi', 'nhe', 'nha', 'a', 'em', 'voi', 'dang'].includes(rawName)) continue;

    const firstWord = rawName.split(/\s+/)[0] || rawName;
    const tryNames = rawName.includes(' ') ? [rawName, firstWord] : [rawName];
    let matched: MosChatStaffMember | undefined;
    for (const q of tryNames) {
      matched = rankedStaff.find((s) => {
        const dn = removeVietnameseTones(s.displayName);
        const nn = removeVietnameseTones(memberNicknames?.[String(s.id)] || '');
        const dnParts = dn.split(/\s+/);
        const lastWord = dnParts[dnParts.length - 1];
        return dn === q || dn.endsWith(` ${q}`) || lastWord === q || (nn && (nn === q || nn.includes(q)));
      });
      if (matched) break;
    }

    if (matched) {
      if (!matchedSet.has(matched.id)) {
        matchedSet.add(matched.id);
        matchedLabels.push(matched.displayName);
      }
    } else if (rawName.length >= 2) {
      unmatchedMentions.push(match[0].trim());
    }
  }

  // 3. Also check if any nickname in conversation appears standalone in text
  if (memberNicknames) {
    for (const [staffIdStr, nickname] of Object.entries(memberNicknames)) {
      const nickNorm = removeVietnameseTones(nickname);
      const staffIdNum = Number(staffIdStr);
      if (nickNorm.length >= 2 && Number.isFinite(staffIdNum) && normText.includes(nickNorm)) {
        const found = staffDirectory.find((s) => s.id === staffIdNum);
        if (found && !matchedSet.has(found.id)) {
          matchedSet.add(found.id);
          matchedLabels.push(found.displayName);
        }
      }
    }
  }

  return {
    matchedIds: Array.from(matchedSet),
    matchedLabels,
    unmatchedMentions,
  };
}

function extractCleanTitle(text: string, matchedLabels: string[]): string {
  // Prefer the clause containing meeting/event keywords
  const cleaned = text
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, ' ')
    .replace(/@[\p{L}\p{N}._-]+(?:\s+[\p{L}\p{N}._-]+)?/gu, (m) => {
      const norm = removeVietnameseTones(m.slice(1));
      for (const lbl of matchedLabels) {
        if (removeVietnameseTones(lbl).startsWith(norm) || norm.startsWith(removeVietnameseTones(lbl))) {
          return ' ';
        }
      }
      return ' ';
    })
    .replace(TIME_RANGE_REGEX, ' ')
    .replace(SINGLE_TIME_REGEX, ' ')
    .replace(WEEKDAY_REGEX, ' ')
    .replace(EXPLICIT_DATE_REGEX, ' ')
    .replace(/\b(hôm nay|ngày mai|ngày mốt|tuần sau|tuần tới|sáng|trưa|chiều|tối)\b/gi, ' ')
    .replace(/\b(dạ|em với|cùng với|với|anh|chị|em|bạn)\s+[\p{L}]{2,}\b/giu, ' ')
    .replace(/\b(dạ|ạ|nhé|nha|nhờ|giúp|em|mình)\b/gi, ' ')
    .replace(/đăng\s*ký/gi, ' ')
    .replace(/[:;,\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Check if original text clearly contains "họp ..."
  const hopMatch = text.match(/\b(h[oọ]p\s+[^\n\r,;:.!?🕐⏰📅]{2,60})/iu);
  if (hopMatch) {
    const hopClean = hopMatch[1]
      .replace(WEEKDAY_REGEX, '')
      .replace(SINGLE_TIME_REGEX, '')
      .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (hopClean.length >= 4) {
      return hopClean.charAt(0).toUpperCase() + hopClean.slice(1);
    }
  }

  if (cleaned.length >= 3) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1, 100);
  }
  return 'Lịch họp mới';
}

export function parseVietnameseCalendarMessage(input: ParseCalendarMessageInput): ParseMosCalendarMessageResponse {
  const refDate = input.referenceDateIso ? new Date(input.referenceDateIso) : new Date();
  const safeRefDate = Number.isNaN(refDate.getTime()) ? new Date() : refDate;
  const rawText = String(input.text || '').trim();

  const timeRange = resolveTimeRange(rawText);
  const targetDate = resolveTargetDate(rawText, safeRefDate, timeRange.startHour, timeRange.startMinute);

  const startDate = fromVnDateParts(
    targetDate.year,
    targetDate.month,
    targetDate.day,
    timeRange.startHour,
    timeRange.startMinute,
    0
  );
  const endDate = fromVnDateParts(
    targetDate.year,
    targetDate.month,
    targetDate.day,
    timeRange.endHour,
    timeRange.endMinute,
    0
  );

  const staffMatches = matchStaffByTextMentions(
    rawText,
    input.staffDirectory,
    input.conversationMemberIds,
    input.memberNicknames
  );

  const attendeeSet = new Set<number>(staffMatches.matchedIds);
  if (input.senderStaffId && Number.isFinite(input.senderStaffId) && input.senderStaffId > 0) {
    attendeeSet.add(input.senderStaffId);
  }

  const title = extractCleanTitle(rawText, staffMatches.matchedLabels);
  const score = (timeRange.hasExplicitTime ? 2 : 0) + targetDate.confidenceBoost;
  const confidence: 'HIGH' | 'MEDIUM' | 'LOW' = score >= 3 ? 'HIGH' : score >= 2 ? 'MEDIUM' : 'LOW';

  return {
    success: true,
    title,
    startAt: startDate.toISOString(),
    endAt: endDate.toISOString(),
    allDay: false,
    suggestedAttendeeStaffIds: Array.from(attendeeSet),
    matchedLabels: staffMatches.matchedLabels,
    unmatchedMentions: staffMatches.unmatchedMentions,
    confidence,
    usedAi: false,
  };
}

export async function parseMessageWithOptionalAi(
  input: ParseCalendarMessageInput
): Promise<ParseMosCalendarMessageResponse> {
  const deterministic = parseVietnameseCalendarMessage(input);
  if (deterministic.confidence === 'HIGH' || !process.env.GEMINI_API_KEY) {
    return deterministic;
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    const refParts = toVnDateParts(input.referenceDateIso ? new Date(input.referenceDateIso) : new Date());
    const prompt = [
      `Hôm nay (UTC+7): ${refParts.ymd} (Thứ ${refParts.dayOfWeek === 0 ? 'CN' : refParts.dayOfWeek + 1}).`,
      `Trích xuất lịch hẹn từ tin nhắn sau sang JSON {"title": string, "dateYmd": "YYYY-MM-DD", "startHm": "HH:mm", "endHm": "HH:mm"}.`,
      `Tin nhắn: """${input.text.slice(0, 600)}"""`,
    ].join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
      }
    );

    if (!res.ok) return deterministic;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return deterministic;
    const parsed = JSON.parse(rawJson) as {
      title?: string;
      dateYmd?: string;
      startHm?: string;
      endHm?: string;
    };
    const dm = parsed.dateYmd?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const sm = parsed.startHm?.match(/^(\d{1,2}):(\d{2})$/);
    const em = parsed.endHm?.match(/^(\d{1,2}):(\d{2})$/);
    if (!dm || !sm) return deterministic;

    const startDt = fromVnDateParts(Number(dm[1]), Number(dm[2]), Number(dm[3]), Number(sm[1]), Number(sm[2]), 0);
    const endDt = em
      ? fromVnDateParts(Number(dm[1]), Number(dm[2]), Number(dm[3]), Number(em[1]), Number(em[2]), 0)
      : new Date(startDt.getTime() + 60 * 60 * 1000);

    return {
      ...deterministic,
      title: parsed.title?.trim() || deterministic.title,
      startAt: startDt.toISOString(),
      endAt: (endDt.getTime() > startDt.getTime() ? endDt : new Date(startDt.getTime() + 60 * 60 * 1000)).toISOString(),
      confidence: 'MEDIUM',
      usedAi: true,
    };
  } catch {
    return deterministic;
  }
}
