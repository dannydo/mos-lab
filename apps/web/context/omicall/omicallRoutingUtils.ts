import { OMICALL_TEAM_CALL_HOTLINES } from '@mos-lab/shared';

export interface OmiCallHotline {
  number: string;
  label?: string;
  provider?: string;
}

export interface OmiCallErrorInfo {
  code?: string;
  blockedProvider?: string;
  message: string;
  phone?: string;
  at: number;
}

export interface VietnamCarrierInfo {
  key: 'viettel' | 'mobifone' | 'vinaphone' | 'vietnamobile' | 'landline' | 'other';
  label: string;
  color: string;
}

const VIETTEL_PREFIXES = new Set(['086', '096', '097', '098', '032', '033', '034', '035', '036', '037', '038', '039']);
const MOBIFONE_PREFIXES = new Set(['089', '090', '093', '070', '076', '077', '078', '079']);
const VINAPHONE_PREFIXES = new Set(['088', '091', '094', '081', '082', '083', '084', '085']);
const VIETNAMOBILE_PREFIXES = new Set(['092', '056', '058']);

/**
 * Normalizes a Vietnamese phone number to local `0...` form for carrier detection and dialing.
 */
export function normalizeVietnamPhone(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length >= 10) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

/**
 * Detects the Vietnamese telecom carrier from a phone number prefix.
 */
export function detectVietnamCarrier(phone: string): VietnamCarrierInfo {
  const normalized = normalizeVietnamPhone(phone);
  if (!normalized || normalized.length < 3) {
    return { key: 'other', label: 'Chưa xác định', color: '#71717a' };
  }

  const prefix3 = normalized.slice(0, 3);
  if (VIETTEL_PREFIXES.has(prefix3)) {
    return { key: 'viettel', label: 'Viettel', color: '#ef4444' };
  }
  if (MOBIFONE_PREFIXES.has(prefix3)) {
    return { key: 'mobifone', label: 'MobiFone', color: '#3b82f6' };
  }
  if (VINAPHONE_PREFIXES.has(prefix3)) {
    return { key: 'vinaphone', label: 'VinaPhone', color: '#06b6d4' };
  }
  if (VIETNAMOBILE_PREFIXES.has(prefix3)) {
    return { key: 'vietnamobile', label: 'Vietnamobile', color: '#f97316' };
  }
  if (normalized.startsWith('02')) {
    return { key: 'landline', label: 'Cố định', color: '#8b5cf6' };
  }
  return { key: 'other', label: 'Mạng khác', color: '#71717a' };
}

const TEAM_CALL_NUMBER_SET = new Set<string>(OMICALL_TEAM_CALL_HOTLINES.map((h) => h.number));

/**
 * Resolves friendly Team Call label (`Team Call 1` / `Team Call 2`) for the two primary outbound numbers.
 */
export function resolveTeamCallHotlineLabel(number?: string | null): string | null {
  const clean = String(number || '').trim();
  const matched = OMICALL_TEAM_CALL_HOTLINES.find((h) => h.number === clean);
  return matched ? matched.label : null;
}

/**
 * Picks the outbound caller ID for Team Call rotation or pinned Team Call 1/2 mode.
 */
export function pickNextTeamCallHotline(
  mode: string,
  lastUsedNumber?: string | null
): { number: string; label: string } {
  if (mode === '0967525290') {
    return { number: '0967525290', label: 'Team Call 1' };
  }
  if (mode === '0968900390') {
    return { number: '0968900390', label: 'Team Call 2' };
  }
  // ROTATE: alternate cleanly between Team Call 1 (0967525290) and Team Call 2 (0968900390)
  if (lastUsedNumber === '0967525290') {
    return { number: '0968900390', label: 'Team Call 2' };
  }
  return { number: '0967525290', label: 'Team Call 1' };
}

/**
 * Normalizes OmiCall getSipNumbers() payloads into an outbound-capable hotline list.
 * Inbound-only numbers (e.g. 1800... or network_list: []) are excluded.
 * Non-admin Telesales only see the 2 Team Call hotlines (0967525290 / 0968900390).
 */
export function normalizeOmiCallHotlines(
  raw: unknown,
  fallbackHotline?: string | null,
  options?: { isAdmin?: boolean }
): OmiCallHotline[] {
  const isAdmin = Boolean(options?.isAdmin);
  const items = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).items ??
        (raw as Record<string, unknown>).data ??
        (raw as Record<string, unknown>).payload ??
        (raw as Record<string, unknown>).result ??
        [])
      : [];

  const list = Array.isArray(items) ? items : [];
  const byNumber = new Map<string, OmiCallHotline>();

  // Always seed Team Call 1 & Team Call 2 first
  for (const preset of OMICALL_TEAM_CALL_HOTLINES) {
    byNumber.set(preset.number, { number: preset.number, label: preset.label, provider: preset.provider });
  }

  for (const item of list) {
    if (typeof item === 'string') {
      const num = item.trim();
      if (!num || num.startsWith('1800') || num.startsWith('1900')) continue;
      if (!isAdmin && !TEAM_CALL_NUMBER_SET.has(num)) continue;
      if (!byNumber.has(num)) {
        byNumber.set(num, { number: num });
      }
      continue;
    }

    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const rawNum = record.number ?? record.hotline ?? record.phone_number ?? record.phoneNumber ?? record.sipNumber;
    const num = typeof rawNum === 'string' || typeof rawNum === 'number' ? String(rawNum).trim() : '';
    if (!num || num.startsWith('1800') || num.startsWith('1900')) continue;

    // Exclude inbound-only numbers (explicitly empty network_list)
    if (Array.isArray(record.network_list) && record.network_list.length === 0) continue;
    if (!isAdmin && !TEAM_CALL_NUMBER_SET.has(num)) continue;

    const otherConfigs =
      record.other_configs && typeof record.other_configs === 'object'
        ? (record.other_configs as Record<string, unknown>)
        : null;
    const provider =
      typeof record.provider === 'string'
        ? record.provider
        : typeof record.network === 'string'
          ? record.network
          : typeof record.telco === 'string'
            ? record.telco
            : undefined;
    const label =
      resolveTeamCallHotlineLabel(num) ||
      (typeof otherConfigs?.name === 'string'
        ? otherConfigs.name
        : typeof record.name === 'string'
          ? record.name
          : typeof record.label === 'string'
            ? record.label
            : undefined);

    if (!byNumber.has(num)) {
      byNumber.set(num, { number: num, label, provider });
    } else if (label || provider) {
      const existing = byNumber.get(num)!;
      byNumber.set(num, {
        number: num,
        label: existing.label || label,
        provider: provider || existing.provider,
      });
    }
  }

  const fallback = typeof fallbackHotline === 'string' ? fallbackHotline.trim() : '';
  if (
    isAdmin &&
    fallback &&
    !byNumber.has(fallback) &&
    /^\d{6,}$/.test(fallback) &&
    !fallback.startsWith('1800') &&
    !fallback.startsWith('1900')
  ) {
    byNumber.set(fallback, { number: fallback, label: 'Mặc định máy lẻ' });
  }

  return Array.from(byNumber.values());
}

const REJECT_CODE_MESSAGES: Record<string, string> = {
  busy: 'Thuê bao đích đang bận (SIP 486).',
  ringingTimeout: 'Tổng đài báo hết thời gian đổ chuông / không thể nối máy (SIP 480).',
  noAnswer: 'Không kết nối được cuộc gọi qua trunk nhà mạng (SIP 503).',
  trialRejection: 'Tài khoản/đầu số bị tổng đài từ chối cuộc gọi ra (SIP 403).',
  requestTimeout: 'Quá thời gian phản hồi từ tổng đài (SIP 408).',
  limitationDecline: 'Cuộc gọi bị từ chối do giới hạn gói cước/hạn mức (SIP 603).',
  ccuLimited: 'Vượt quá số cuộc gọi đồng thời (CCU Limit - 850).',
  NO_PACKAGE: 'Tài khoản OmiCall chưa có gói cước thoại hiệu lực.',
  EXTENSION_DISABLE: 'Máy lẻ (Extension) hiện đang bị vô hiệu hóa trên OmiCall.',
  CALL_DNC_BARRED: 'Số điện thoại nằm trong danh sách chặn gọi (DNC).',
  TRIAL_MAX_CALL: 'Đã vượt quá số lượt gọi thử cho phép.',
  TRIAL_MAX_MINUTES: 'Đã vượt quá số phút gọi thử cho phép.',
  PHONE_BLOCK_BLACKLIST: 'Số điện thoại nằm trong danh sách đen của tổng đài.',
  DESTINATION_UNAVAILABLE: 'Số đích không liên lạc được hoặc không hợp lệ.',
  ALL_NUMBER_NOT_AVAILABLE: 'Không có đầu số hotline khả dụng để gọi ra tới nhà mạng này.',
};

/**
 * Translates OmiCall SDK reject codes into clear Vietnamese error metadata.
 * Returns null for normal local hangup (`selfHangUp`).
 */
export function formatOmiCallRejectError(
  rejectCode?: string | null,
  blockedProvider?: string | null,
  phone?: string
): OmiCallErrorInfo | null {
  const code = typeof rejectCode === 'string' ? rejectCode.trim() : '';
  if (!code || code === 'selfHangUp') {
    return null;
  }

  const baseMessage = REJECT_CODE_MESSAGES[code] || `Cuộc gọi bị tổng đài từ chối (mã lỗi: ${code}).`;
  const providerSuffix = blockedProvider ? ` [Nhà mạng/NCC: ${blockedProvider}]` : '';

  return {
    code,
    blockedProvider: blockedProvider || undefined,
    message: `${baseMessage}${providerSuffix}`,
    phone,
    at: Date.now(),
  };
}
