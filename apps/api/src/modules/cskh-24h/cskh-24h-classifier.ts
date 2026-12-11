import type {
  Cskh24hCallSource,
  Cskh24hDrilldownFilter,
  Cskh24hIssueBreakdownItem,
  Cskh24hIssueCategory,
  Cskh24hMonthlyRow,
  Cskh24hStaffRow,
  Cskh24hSummary,
  Cskh24hTeamBreakdown,
  Cskh24hTeamFilter,
  Cskh24hTeamGroup,
  Cskh24hVisitRecord,
} from '@mos-lab/shared';

export interface StaffTeamMeta {
  staffId: number;
  staffName: string;
  role: string;
  isActive: boolean;
  activeTeamCodes: string[];
  allTeamCodes: string[];
}

export interface RawLashVisit {
  orderId: number;
  customerId: number;
  customerName: string;
  customerPhone: string;
  visitDate: string;
  storeId: number;
  storeName: string;
  serviceCategory: 'NEW' | 'REFILL';
  serviceNames: string;
  technicianName: string | null;
}

export interface RawContactEvent {
  customerId: number;
  eventDate: string;
  channel: 'OMICALL' | 'CRM_LOG' | 'LOCA_TOUCHPOINT' | 'MESSAGE_ONLY';
  answered: boolean;
  staffId: number | null;
  note: string | null;
  csatScore: number | null;
}

export interface RawFollowupOrder {
  orderId: number;
  customerId: number;
  createdDate: string;
  bookingDate: string;
}

export interface RawIssueTicket {
  orderId: number;
  kind: 'WARRANTY_6D' | 'CRM_CS_TICKET';
}

export interface RawLegacyIssueNote {
  customerId: number;
  noteDate: string;
}

export interface RawSurveyRating {
  orderId: number;
  overallRating: number;
}

const CSKH_TEAM_CODES = new Set(['BK_CS', 'BK_CONTROL']);
const CSKH_ROLES = new Set(['cs', 'cskh', 'coca', 'control']);
const TELESALES_TEAM_CODES = new Set(['BK_TELESALES', 'BK']);
const TELESALES_ROLES = new Set(['telesales', 'ls']);

const ISSUE_LABELS: Record<Cskh24hIssueCategory, string> = {
  SHEDDING: 'Rụng mi nhiều / nhanh',
  DISCOMFORT: 'Cộm / Ngứa / Cay / Đỏ mắt',
  FORM_QUALITY: 'Form / Độ cong / Lệch / Thưa',
  WARRANTY_COMPLAINT: 'Yêu cầu bảo hành / Khiếu nại',
  CSAT_LOW: 'Điểm hài lòng ≤ 3',
  WARRANTY_TICKET: 'Ticket bảo hành ≤ 6 ngày',
  LEGACY_ISSUE_NOTE: 'Ghi chú lỗi (Legacy)',
};

export function classifyStaffTeamGroup(staff: {
  role?: string | null;
  activeTeamCodes?: string[];
  allTeamCodes?: string[];
}): Cskh24hTeamGroup {
  const role = (staff.role || '').trim().toLowerCase();
  const active = (staff.activeTeamCodes || []).map((c) => c.trim().toUpperCase());
  const all = (staff.allTeamCodes || []).map((c) => c.trim().toUpperCase());
  const codes = active.length > 0 ? active : all;

  if (codes.some((c) => CSKH_TEAM_CODES.has(c)) || CSKH_ROLES.has(role)) {
    return 'CSKH';
  }
  if (codes.some((c) => TELESALES_TEAM_CODES.has(c)) || TELESALES_ROLES.has(role)) {
    return 'TELESALES';
  }
  if (all.some((c) => CSKH_TEAM_CODES.has(c))) {
    return 'CSKH';
  }
  if (all.some((c) => TELESALES_TEAM_CODES.has(c))) {
    return 'TELESALES';
  }
  return 'OTHER';
}

function stripVietnameseTones(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/**
 * Detects CRM call logs where staff selected ANSWERED only to record that they sent a text message
 * (e.g. "nt pc", "nhắn tin zalo", "ib khách") rather than completing an actual voice conversation.
 */
export function isMessageOnlyCallNote(note: string | null | undefined): boolean {
  if (!note) return false;
  const trimmed = note.trim().toLowerCase();
  if (!trimmed) return false;
  const ascii = stripVietnameseTones(trimmed);

  const hasMessageCue =
    /(?:^|[\s,.;:/-])(nt|nhan tin|da nt|ib|inbox|zalo|pc|pancake|mess|messenger)(?:$|[\s,.;:/-])/i.test(ascii);
  if (!hasMessageCue) return false;

  const hasVoiceCue =
    /(?:^|\b)(nghe may|bat may|bok may|alo|noi chuyen|goi dien|tro chuyen|khach bao|chi bao|phan hoi|feedback|bao hanh|binh thuong|mi ok|on a|cam on)(?:$|\b)/i.test(
      ascii
    );
  return !hasVoiceCue;
}

/**
 * Classifies customer issues from CSKH 24h call/touchpoint notes with explicit positive/negated guards
 * so routine reminders ("báo chị bảo hành trong 3 ngày") or healthy checks ("mi ok, không cộm") never false-positive.
 */
export function classifyCallNoteIssues(note: string | null | undefined): Cskh24hIssueCategory[] {
  if (!note) return [];
  const lower = note.trim().toLowerCase().normalize('NFC');
  if (!lower) return [];

  // Strip negated or policy-reminder phrases before matching issue keywords
  const sanitized = lower
    .replace(
      /\b(không|kh|ko|k|chưa|ít|hết|chẳng)\s+(bị\s+)?(rụng|cộm|ngứa|cay|đỏ|sưng|đau|rát|lệch|thưa|bết|xoắn|vấn đề|hài lòng)\b/gi,
      ' '
    )
    .replace(/(có\s+)?(báo|nhắc|dặn|hẹn)\s+(chị|khách|em|bạn)?\s*bảo hành(\s+trong)?(\s+\d+\s*ngày)?/gi, ' ')
    .replace(/chính sách bảo hành/gi, ' ')
    .replace(/không có vấn đề/gi, ' ');

  const categories = new Set<Cskh24hIssueCategory>();

  if (
    /(rụng\s*(nhiều|nhanh|dữ|quá|hết|sạch|1\s*bên|bên|mi)|bị\s*rụng|dụng\s*mi|hơi\s*rụng|mau\s*rụng)/i.test(sanitized)
  ) {
    categories.add('SHEDDING');
  }

  if (
    /(cộm|ngứa|cay\s*mắt|bị\s*cay|đỏ\s*mắt|sưng|kích\s*ứng|chảy\s*nước\s*mắt|đau\s*mắt|rát|châm\s*chích|khó\s*chịu)/i.test(
      sanitized
    )
  ) {
    categories.add('DISCOMFORT');
  }

  if (
    /(bị\s*lệch|lệch\s*mi|không\s*đều|quá\s*dài|quá\s*dày|quá\s*thưa|bị\s*thưa|không\s*ưng|chưa\s*ưng|không\s*thích|bị\s*bết|dính\s*mi|xoắn\s*mi|xấu\s*quá|bị\s*xấu)/i.test(
      sanitized
    )
  ) {
    categories.add('FORM_QUALITY');
  }

  if (
    /(qua\s*bảo\s*hành|đến\s*bảo\s*hành|ghé\s*bảo\s*hành|lên\s*bảo\s*hành|xin\s*bảo\s*hành|cần\s*bảo\s*hành|đặt\s*bảo\s*hành|dặm\s*lại\s*bảo\s*hành|khiếu\s*nại|phản\s*ánh|không\s*hài\s*lòng|bực\s*mình|thái\s*độ|tệ\s*quá)/i.test(
      sanitized
    )
  ) {
    categories.add('WARRANTY_COMPLAINT');
  }

  return [...categories];
}

function diffDaysYmd(laterYmd: string, earlierYmd: string): number {
  const a = Date.parse(`${laterYmd}T00:00:00Z`);
  const b = Date.parse(`${earlierYmd}T00:00:00Z`);
  return Math.round((a - b) / 86_400_000);
}

function addDaysYmd(ymd: string, days: number): string {
  const dt = new Date(`${ymd}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  return `${m}/${y}`;
}

function roundPct(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.round((num / den) * 1000) / 10;
}

function createEmptyTeamBreakdown(): Cskh24hTeamBreakdown {
  return {
    calledD1: 0,
    calledD2ToD3: 0,
    calledWithin72h: 0,
    answeredWithin72h: 0,
    omicallCalls: 0,
    rebookedSameDayAsCall: 0,
    issuesDetected: 0,
  };
}

function createEmptySummary(): Cskh24hSummary {
  return {
    totalVisits: 0,
    newLashVisits: 0,
    refillLashVisits: 0,
    calledD1: 0,
    calledD1Rate: 0,
    calledD2ToD3: 0,
    calledWithin72h: 0,
    calledWithin72hRate: 0,
    messageOnlyWithin72h: 0,
    notCalledCount: 0,
    omicallVerifiedVisits: 0,
    crmLogVisits: 0,
    locaTouchpointVisits: 0,
    answeredD1: 0,
    answeredWithin72h: 0,
    answerRateOfCalled: 0,
    answerRateOfTotal: 0,
    rebookedSameDayAsCall: 0,
    rebookRateOfAnswered: 0,
    rebookRateOfTotal: 0,
    rebookedOnD1: 0,
    rebookedAtShopD0: 0,
    rebookAtShopD0Rate: 0,
    issuesTotal: 0,
    issueRateOfTotal: 0,
    issueRateOfAnswered: 0,
    issuesFromCalls: 0,
    issuesFromWarrantyTicket6d: 0,
    issuesFromLegacyNote: 0,
    teams: {
      TELESALES: createEmptyTeamBreakdown(),
      CSKH: createEmptyTeamBreakdown(),
      OTHER: createEmptyTeamBreakdown(),
    },
  };
}

function finalizeRates(s: Cskh24hSummary): Cskh24hSummary {
  return {
    ...s,
    calledD1Rate: roundPct(s.calledD1, s.totalVisits),
    calledWithin72hRate: roundPct(s.calledWithin72h, s.totalVisits),
    answerRateOfCalled: roundPct(s.answeredWithin72h, s.calledWithin72h),
    answerRateOfTotal: roundPct(s.answeredWithin72h, s.totalVisits),
    rebookRateOfAnswered: roundPct(s.rebookedSameDayAsCall, s.answeredWithin72h),
    rebookRateOfTotal: roundPct(s.rebookedSameDayAsCall, s.totalVisits),
    rebookAtShopD0Rate: roundPct(s.rebookedAtShopD0, s.totalVisits),
    issueRateOfTotal: roundPct(s.issuesTotal, s.totalVisits),
    issueRateOfAnswered: roundPct(s.issuesTotal, s.answeredWithin72h),
  };
}

function sourceRank(src: Cskh24hCallSource): number {
  if (src === 'OMICALL') return 4;
  if (src === 'CRM_LOG') return 3;
  if (src === 'LOCA_TOUCHPOINT') return 2;
  if (src === 'MESSAGE_ONLY') return 1;
  return 0;
}

export function matchesDrilldownFilter(v: Cskh24hVisitRecord, filter?: Cskh24hDrilldownFilter): boolean {
  if (!filter || filter === 'ALL') return true;
  switch (filter) {
    case 'NOT_CALLED':
      return !v.calledWithin72h && !v.messageOnlyWithin72h;
    case 'CALLED_D1':
      return v.calledD1;
    case 'CALLED_D2_D3':
      return v.calledD2ToD3;
    case 'CALLED_72H':
      return v.calledWithin72h;
    case 'MESSAGE_ONLY':
      return v.messageOnlyWithin72h;
    case 'ANSWERED':
      return v.answeredWithin72h;
    case 'REBOOKED_CALL_DAY':
      return v.rebookedSameDayAsCall;
    case 'REBOOKED_D0':
      return v.rebookedAtShopD0;
    case 'HAS_ISSUE':
      return v.hasAnyIssue;
    case 'HAS_CALL_ISSUE':
      return v.hasCallIssue;
    case 'HAS_WARRANTY_6D':
      return v.hasWarrantyTicket6d;
    default:
      return true;
  }
}

export interface AggregateInput {
  visits: RawLashVisit[];
  contacts: RawContactEvent[];
  followupOrders: RawFollowupOrder[];
  issueTickets: RawIssueTicket[];
  legacyIssueNotes: RawLegacyIssueNote[];
  surveyRatings: RawSurveyRating[];
  staffMap: Map<number, StaffTeamMeta>;
  teamFilter?: Cskh24hTeamFilter;
}

export function aggregateCskh24hVisits(input: AggregateInput): {
  summary: Cskh24hSummary;
  monthly: Cskh24hMonthlyRow[];
  staffStats: Cskh24hStaffRow[];
  issueBreakdown: Cskh24hIssueBreakdownItem[];
  visitRecords: Cskh24hVisitRecord[];
} {
  const { visits, contacts, followupOrders, issueTickets, legacyIssueNotes, surveyRatings, staffMap, teamFilter } =
    input;

  // Group auxiliary records by customerId or orderId for O(1) lookup
  const contactsByCustomer = new Map<number, RawContactEvent[]>();
  for (const c of contacts) {
    const list = contactsByCustomer.get(c.customerId) || [];
    list.push(c);
    contactsByCustomer.set(c.customerId, list);
  }

  const ordersByCustomer = new Map<number, RawFollowupOrder[]>();
  for (const fo of followupOrders) {
    const list = ordersByCustomer.get(fo.customerId) || [];
    list.push(fo);
    ordersByCustomer.set(fo.customerId, list);
  }

  const ticketsByOrder = new Map<number, Set<'WARRANTY_6D' | 'CRM_CS_TICKET'>>();
  for (const t of issueTickets) {
    const set = ticketsByOrder.get(t.orderId) || new Set();
    set.add(t.kind);
    ticketsByOrder.set(t.orderId, set);
  }

  const issueNotesByCustomer = new Map<number, string[]>();
  for (const n of legacyIssueNotes) {
    const list = issueNotesByCustomer.get(n.customerId) || [];
    list.push(n.noteDate);
    issueNotesByCustomer.set(n.customerId, list);
  }

  const lowSurveyOrderSet = new Set<number>();
  for (const sr of surveyRatings) {
    if (sr.overallRating <= 3) lowSurveyOrderSet.add(sr.orderId);
  }

  const resolveTeam = (staffId: number | null): Cskh24hTeamGroup => {
    if (!staffId) return 'OTHER';
    const meta = staffMap.get(staffId);
    if (!meta) return 'OTHER';
    return classifyStaffTeamGroup(meta);
  };

  const summary = createEmptySummary();
  const monthlyMap = new Map<string, Cskh24hSummary>();
  const staffAggMap = new Map<number, Cskh24hStaffRow>();
  const issueCatCounts = new Map<Cskh24hIssueCategory, number>();
  const visitRecords: Cskh24hVisitRecord[] = [];

  for (const visit of visits) {
    const custContacts = (contactsByCustomer.get(visit.customerId) || []).filter((c) => {
      const diff = diffDaysYmd(c.eventDate, visit.visitDate);
      return diff >= 1 && diff <= 3;
    });

    // Separate voice calls vs message-only events
    const voiceCalls = custContacts.filter((c) => c.channel !== 'MESSAGE_ONLY');
    const messageOnlyEvents = custContacts.filter((c) => c.channel === 'MESSAGE_ONLY');

    // If teamFilter is active, check whether this visit belongs to that team's calls
    const effectiveVoiceCalls =
      teamFilter && teamFilter !== 'ALL' ? voiceCalls.filter((c) => resolveTeam(c.staffId) === teamFilter) : voiceCalls;

    if (teamFilter && teamFilter !== 'ALL' && effectiveVoiceCalls.length === 0) {
      continue;
    }

    const activeVoice = teamFilter && teamFilter !== 'ALL' ? effectiveVoiceCalls : voiceCalls;
    const calledD1 = activeVoice.some((c) => diffDaysYmd(c.eventDate, visit.visitDate) === 1);
    const calledD2ToD3 = !calledD1 && activeVoice.some((c) => diffDaysYmd(c.eventDate, visit.visitDate) >= 2);
    const calledWithin72h = calledD1 || calledD2ToD3;
    const messageOnlyWithin72h =
      !calledWithin72h && messageOnlyEvents.length > 0 && (!teamFilter || teamFilter === 'ALL');

    const answeredCalls = activeVoice.filter((c) => c.answered);
    const answeredD1 = answeredCalls.some((c) => diffDaysYmd(c.eventDate, visit.visitDate) === 1);
    const answeredWithin72h = answeredCalls.length > 0;

    // Best verification source across D+1..D+3
    let bestSource: Cskh24hCallSource = messageOnlyWithin72h ? 'MESSAGE_ONLY' : 'NONE';
    for (const c of activeVoice) {
      if (sourceRank(c.channel) > sourceRank(bestSource)) {
        bestSource = c.channel;
      }
    }

    // Primary call attribution (prefer answered call, earliest date, OmiCall over CRM log)
    const sortedCalls = [...activeVoice].sort((a, b) => {
      if (a.answered !== b.answered) return a.answered ? -1 : 1;
      if (a.eventDate !== b.eventDate) return a.eventDate.localeCompare(b.eventDate);
      return sourceRank(b.channel) - sourceRank(a.channel);
    });
    const primaryCall = sortedCalls[0] || null;
    const primaryCallerStaffId = primaryCall?.staffId ?? null;
    const primaryCallerMeta = primaryCallerStaffId ? staffMap.get(primaryCallerStaffId) : undefined;
    const primaryCallerName =
      primaryCallerMeta?.staffName || (primaryCallerStaffId ? `NV #${primaryCallerStaffId}` : null);
    const primaryCallerTeam = primaryCallerStaffId ? resolveTeam(primaryCallerStaffId) : null;
    const primaryCallDate = primaryCall?.eventDate || null;
    const primaryDayDiff = primaryCallDate ? diffDaysYmd(primaryCallDate, visit.visitDate) : null;

    // Rebooking checks
    const voiceCallDates = new Set(activeVoice.map((c) => c.eventDate));
    const d1Date = addDaysYmd(visit.visitDate, 1);
    const followups = (ordersByCustomer.get(visit.customerId) || []).filter(
      (o) => o.orderId !== visit.orderId && o.bookingDate > visit.visitDate
    );

    const sameDayAsCallMatch = followups.find((o) => voiceCallDates.has(o.createdDate)) || null;
    const d1Match = followups.find((o) => o.createdDate === d1Date) || null;
    const d0Match = followups.find((o) => o.createdDate === visit.visitDate) || null;

    const rebookedSameDayAsCall = Boolean(calledWithin72h && sameDayAsCallMatch);
    const rebookedOnD1 = Boolean(d1Match);
    const rebookedAtShopD0 = Boolean(d0Match);
    const nextOrder = sameDayAsCallMatch || d1Match || d0Match || followups[0] || null;

    // 3-layer Issue Detection
    const issueSet = new Set<Cskh24hIssueCategory>();
    let minCsat: number | null = null;
    for (const c of custContacts) {
      for (const cat of classifyCallNoteIssues(c.note)) {
        issueSet.add(cat);
      }
      if (c.answered && c.csatScore !== null && c.csatScore > 0) {
        minCsat = minCsat === null ? c.csatScore : Math.min(minCsat, c.csatScore);
        if (c.csatScore <= 3) issueSet.add('CSAT_LOW');
      }
    }
    if (lowSurveyOrderSet.has(visit.orderId)) {
      issueSet.add('CSAT_LOW');
    }

    const hasCallIssue = issueSet.size > 0;
    const ticketSet = ticketsByOrder.get(visit.orderId);
    const hasWarrantyTicket6d = Boolean(ticketSet && (ticketSet.has('WARRANTY_6D') || ticketSet.has('CRM_CS_TICKET')));
    if (hasWarrantyTicket6d) issueSet.add('WARRANTY_TICKET');

    const custIssueNoteDates = issueNotesByCustomer.get(visit.customerId) || [];
    const hasLegacyIssueNote = custIssueNoteDates.some((nd) => {
      const diff = diffDaysYmd(nd, visit.visitDate);
      return diff >= 0 && diff <= 7;
    });
    if (hasLegacyIssueNote) issueSet.add('LEGACY_ISSUE_NOTE');

    const hasAnyIssue = hasCallIssue || hasWarrantyTicket6d || hasLegacyIssueNote;
    const issueCategories = [...issueSet];
    for (const cat of issueCategories) {
      issueCatCounts.set(cat, (issueCatCounts.get(cat) || 0) + 1);
    }

    // Call notes preview (deduplicated non-empty notes in D+1..D+3)
    const uniqueNotes = [...new Set(custContacts.map((c) => (c.note || '').trim()).filter(Boolean))];
    const callNotesPreview = uniqueNotes.length > 0 ? uniqueNotes.slice(0, 3).join(' | ').slice(0, 260) : null;

    const month = visit.visitDate.slice(0, 7);
    const record: Cskh24hVisitRecord = {
      orderId: visit.orderId,
      customerId: visit.customerId,
      customerName: visit.customerName,
      customerPhone: visit.customerPhone,
      visitDate: visit.visitDate,
      month,
      storeId: visit.storeId,
      storeName: visit.storeName,
      serviceCategory: visit.serviceCategory,
      serviceNames: visit.serviceNames,
      technicianName: visit.technicianName,
      calledD1,
      calledD2ToD3,
      calledWithin72h,
      messageOnlyWithin72h,
      answeredD1,
      answeredWithin72h,
      callVerificationSource: bestSource,
      primaryCallDate,
      primaryDayDiff,
      primaryCallerStaffId,
      primaryCallerName,
      primaryCallerTeam,
      rebookedSameDayAsCall,
      rebookedOnD1,
      rebookedAtShopD0,
      nextBookingDate: nextOrder?.bookingDate ?? null,
      nextBookingOrderId: nextOrder?.orderId ?? null,
      hasAnyIssue,
      hasCallIssue,
      hasWarrantyTicket6d,
      hasLegacyIssueNote,
      issueCategories,
      callNotesPreview,
      omicallCsatScore: minCsat,
    };
    visitRecords.push(record);

    // Accumulate Summary + Monthly
    if (!monthlyMap.has(month)) {
      monthlyMap.set(month, createEmptySummary());
    }
    const mBucket = monthlyMap.get(month)!;
    for (const bucket of [summary, mBucket]) {
      bucket.totalVisits += 1;
      if (visit.serviceCategory === 'NEW') bucket.newLashVisits += 1;
      else bucket.refillLashVisits += 1;

      if (calledD1) bucket.calledD1 += 1;
      if (calledD2ToD3) bucket.calledD2ToD3 += 1;
      if (calledWithin72h) bucket.calledWithin72h += 1;
      if (messageOnlyWithin72h) bucket.messageOnlyWithin72h += 1;
      if (!calledWithin72h && !messageOnlyWithin72h) bucket.notCalledCount += 1;

      if (bestSource === 'OMICALL') bucket.omicallVerifiedVisits += 1;
      else if (bestSource === 'CRM_LOG') bucket.crmLogVisits += 1;
      else if (bestSource === 'LOCA_TOUCHPOINT') bucket.locaTouchpointVisits += 1;

      if (answeredD1) bucket.answeredD1 += 1;
      if (answeredWithin72h) bucket.answeredWithin72h += 1;
      if (rebookedSameDayAsCall) bucket.rebookedSameDayAsCall += 1;
      if (rebookedOnD1) bucket.rebookedOnD1 += 1;
      if (rebookedAtShopD0) bucket.rebookedAtShopD0 += 1;

      if (hasAnyIssue) bucket.issuesTotal += 1;
      if (hasCallIssue) bucket.issuesFromCalls += 1;
      if (hasWarrantyTicket6d) bucket.issuesFromWarrantyTicket6d += 1;
      if (hasLegacyIssueNote) bucket.issuesFromLegacyNote += 1;

      if (calledWithin72h && primaryCallerTeam) {
        const tb = bucket.teams[primaryCallerTeam];
        if (calledD1) tb.calledD1 += 1;
        if (calledD2ToD3) tb.calledD2ToD3 += 1;
        tb.calledWithin72h += 1;
        if (answeredWithin72h) tb.answeredWithin72h += 1;
        if (bestSource === 'OMICALL') tb.omicallCalls += 1;
        if (rebookedSameDayAsCall) tb.rebookedSameDayAsCall += 1;
        if (hasAnyIssue) tb.issuesDetected += 1;
      }
    }

    // Staff attribution (visit-level primary caller + message-only attribution)
    const attrStaffId = primaryCallerStaffId || (messageOnlyWithin72h ? (messageOnlyEvents[0]?.staffId ?? null) : null);
    if (attrStaffId) {
      if (!staffAggMap.has(attrStaffId)) {
        const meta = staffMap.get(attrStaffId);
        staffAggMap.set(attrStaffId, {
          staffId: attrStaffId,
          staffName: meta?.staffName || `NV #${attrStaffId}`,
          role: meta?.role || 'unknown',
          teamGroup: resolveTeam(attrStaffId),
          teamCodes: meta?.activeTeamCodes.length ? meta.activeTeamCodes : meta?.allTeamCodes || [],
          isActive: meta?.isActive ?? false,
          calledD1: 0,
          calledD2ToD3: 0,
          calledWithin72h: 0,
          omicallVerified: 0,
          answeredWithin72h: 0,
          answerRate: 0,
          rebookedSameDayAsCall: 0,
          rebookRateOfAnswered: 0,
          issuesDetected: 0,
          messageOnlyCount: 0,
        });
      }
      const sr = staffAggMap.get(attrStaffId)!;
      if (calledD1) sr.calledD1 += 1;
      if (calledD2ToD3) sr.calledD2ToD3 += 1;
      if (calledWithin72h) {
        sr.calledWithin72h += 1;
        if (bestSource === 'OMICALL') sr.omicallVerified += 1;
        if (answeredWithin72h) sr.answeredWithin72h += 1;
        if (rebookedSameDayAsCall) sr.rebookedSameDayAsCall += 1;
        if (hasCallIssue) sr.issuesDetected += 1;
      } else if (messageOnlyWithin72h) {
        sr.messageOnlyCount += 1;
      }
    }
  }

  const monthly: Cskh24hMonthlyRow[] = [...monthlyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, bucket]) => ({
      month,
      monthLabel: formatMonthLabel(month),
      ...finalizeRates(bucket),
    }));

  const staffStats: Cskh24hStaffRow[] = [...staffAggMap.values()]
    .map((s) => ({
      ...s,
      answerRate: roundPct(s.answeredWithin72h, s.calledWithin72h),
      rebookRateOfAnswered: roundPct(s.rebookedSameDayAsCall, s.answeredWithin72h),
    }))
    .sort((a, b) => b.calledWithin72h - a.calledWithin72h || b.answeredWithin72h - a.answeredWithin72h);

  const issueDenom = Math.max(summary.issuesTotal, 1);
  const issueBreakdown: Cskh24hIssueBreakdownItem[] = (Object.keys(ISSUE_LABELS) as Cskh24hIssueCategory[])
    .map((category) => {
      const count = issueCatCounts.get(category) || 0;
      return {
        category,
        label: ISSUE_LABELS[category],
        count,
        sharePercent: summary.issuesTotal > 0 ? roundPct(count, issueDenom) : 0,
      };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);

  return {
    summary: finalizeRates(summary),
    monthly,
    staffStats,
    issueBreakdown,
    visitRecords,
  };
}
