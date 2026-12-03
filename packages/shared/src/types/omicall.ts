export const OMICALL_TEAM_CALL_HOTLINES = [
  { number: '0967525290', label: 'Team Call 1', provider: 'Viettel' },
  { number: '0968900390', label: 'Team Call 2', provider: 'Viettel' },
] as const;

export type OmiCallOutboundHotlineMode = 'ROTATE' | '0967525290' | '0968900390' | 'AUTO';

export type OmiCallDialSource = 'PROFILE' | 'DIALPAD' | 'ALTERNATE_PHONE';

export interface OmiCallPhoneValidationResult {
  valid: boolean;
  normalized: string;
  code?: 'EMPTY' | 'INTERNATIONAL' | 'PREMIUM_1900' | 'TOLLFREE_1800' | 'INVALID_FORMAT';
  reason?: string;
}

/**
 * Validates and normalizes a phone number entered in the OmiCall Dialpad.
 * Allows valid Vietnam mobile (10 digits: 03/05/07/08/09) and landline (10-11 digits: 02x).
 * Blocks 1900, 1800, international prefixes (+ non-84 or 00...), and malformed short numbers.
 */
export function validateVietnamDialpadPhone(rawPhone: string): OmiCallPhoneValidationResult {
  const trimmed = String(rawPhone || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      code: 'EMPTY',
      reason: 'Vui lòng nhập số điện thoại.',
    };
  }

  if (trimmed.startsWith('+') && !/^\+84/.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      code: 'INTERNATIONAL',
      reason: 'Không hỗ trợ gọi số quốc tế từ Dialpad.',
    };
  }

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) {
    return {
      valid: false,
      normalized: '',
      code: 'EMPTY',
      reason: 'Vui lòng nhập số điện thoại.',
    };
  }

  if (digits.startsWith('00')) {
    return {
      valid: false,
      normalized: digits,
      code: 'INTERNATIONAL',
      reason: 'Không hỗ trợ gọi số quốc tế (00...) từ Dialpad.',
    };
  }

  const normalized =
    digits.startsWith('84') && digits.length >= 11 && digits.length <= 12 ? `0${digits.slice(2)}` : digits;

  if (normalized.startsWith('1900')) {
    return {
      valid: false,
      normalized,
      code: 'PREMIUM_1900',
      reason: 'Không cho phép gọi đầu số tính phí 1900 từ Dialpad.',
    };
  }

  if (normalized.startsWith('1800')) {
    return {
      valid: false,
      normalized,
      code: 'TOLLFREE_1800',
      reason: 'Không hỗ trợ gọi đầu số 1800 từ Dialpad.',
    };
  }

  if (/^0(3|5|7|8|9)\d{8}$/.test(normalized) || /^02\d{8,9}$/.test(normalized)) {
    return {
      valid: true,
      normalized,
    };
  }

  return {
    valid: false,
    normalized,
    code: 'INVALID_FORMAT',
    reason: 'Số điện thoại không hợp lệ (hỗ trợ di động VN 10 số 03/05/07/08/09 hoặc cố định 02x).',
  };
}

export type OmiCallSipPoolGroup = 'TELESALES_POOL' | 'CSKH' | 'ADMIN';

export type OmiCallAccessMode = 'DEDICATED' | 'SHARED_POOL';

export const OMICALL_SIP_POOL_GROUPS = [
  { key: 'TELESALES_POOL', label: 'Pool Telesales (Chung)', targetSlots: 3 },
  { key: 'CSKH', label: 'CSKH', targetSlots: 1 },
  { key: 'ADMIN', label: 'Admin', targetSlots: 1 },
] as const;

export interface OmiCallSipPoolSlotPayload {
  id: number;
  extension: string;
  phoneNumber: string | null;
  hasSipPassword: boolean;
  poolGroup: OmiCallSipPoolGroup;
  allocationMode: OmiCallAccessMode;
  dedicatedStaffId: number | null;
  dedicatedStaffName: string | null;
  isActive: boolean;
  leasedByStaffId: number | null;
  leasedByStaffName: string | null;
  leasedAt: string | null;
  leaseExpiresAt: string | null;
  lastCallUuid: string | null;
  lastUsedAt: string | null;
  isCurrentlyLeased: boolean;
}

export interface OmiCallSipPoolActiveCaller {
  staffName: string;
  extension: string;
  expiresAt: string | null;
}

export interface OmiCallSipPoolStatusPayload {
  poolGroup: OmiCallSipPoolGroup;
  totalSlots: number;
  availableSlots: number;
  busySlots: number;
  activeCallers: OmiCallSipPoolActiveCaller[];
}

export interface OmiCallSipPoolAcquireResponse {
  leaseToken: string;
  sipRealm: string;
  sipUser: string;
  sipPassword: string;
  phoneNumber: string;
  outboundHotlineMode: OmiCallOutboundHotlineMode;
  teamCallHotlines: typeof OMICALL_TEAM_CALL_HOTLINES;
  poolGroup: OmiCallSipPoolGroup;
  expiresAt: string;
}

export interface OmiCallDiagnosticResult {
  status: 'ok' | 'error' | 'simulation_fallback';
  code?: number;
  message: string;
  details?: unknown;
}

export interface OmiCallConfigPayload {
  id: number | null;
  staffId: number;
  displayName: string;
  username: string;
  role: string;
  extension: string | null;
  phoneNumber: string | null;
  hasSipPassword: boolean;
  isEnabled: boolean;
  accessMode: OmiCallAccessMode;
  poolGroup: OmiCallSipPoolGroup | null;
  outboundHotlineMode: OmiCallOutboundHotlineMode;
  isBkTelesales: boolean;
  isCskhTeam?: boolean;
  teamCodes: string[];
  duplicateExtensionStaffNames?: string[];
}

export interface OmiCallLogPayload {
  id: number;
  callUuid: string;
  duration: number;
  happyCallStatus: string;
  analysisStatus: string;
  laughCount: number;
  laughCountAgent: number;
  laughCountCustomer: number;
  laughTimestamps: unknown[];
  customerSatisfactionScore: number | null;
  customerSentiment: string | null;
  satisfactionAnalysis: string | null;
  transcript: string | null;
  customerName: string | null;
  legacyUserId: number | null;
}
