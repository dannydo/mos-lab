import type { Cskh24hIssueCategory, Cskh24hTeamGroup } from '@mos-lab/shared';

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

export const ISSUE_LABELS: Record<Cskh24hIssueCategory, string> = {
  SHEDDING: 'Rụng mi nhiều / nhanh',
  DISCOMFORT: 'Cộm / Ngứa / Cay / Đỏ mắt',
  FORM_QUALITY: 'Form / Độ cong / Lệch / Thưa',
  WARRANTY_COMPLAINT: 'Yêu cầu bảo hành / Khiếu nại',
  CSAT_LOW: 'Điểm hài lòng ≤ 3',
  WARRANTY_TICKET: 'Ticket bảo hành ≤ 6 ngày',
  LEGACY_ISSUE_NOTE: 'Ghi chú lỗi (Legacy)',
};

/**
 * Classifies staff team membership into CSKH, TELESALES, or OTHER.
 */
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
