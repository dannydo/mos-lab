import { validateVietnamDialpadPhone, type OmiCallDialSource } from '@mos-lab/shared';

export interface OmiCallIntentDetail {
  staffId: number;
  legacyUserId: number | null;
  dialSource: OmiCallDialSource | null;
}

const VALID_DIAL_SOURCES = new Set<OmiCallDialSource>(['PROFILE', 'DIALPAD', 'ALTERNATE_PHONE']);

export function parseDialSourceValue(raw: unknown): OmiCallDialSource | null {
  const val = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return VALID_DIAL_SOURCES.has(val as OmiCallDialSource) ? (val as OmiCallDialSource) : null;
}

export function parsePositiveIntValue(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Number.parseInt(raw.trim(), 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

/** Validates an outbound call-intent request payload and records it in memory. */
export function validateAndRecordOmiCallIntent(
  staffId: number,
  body: {
    phone?: string;
    extension?: string;
    callUuid?: string;
    legacyUserId?: unknown;
    dialSource?: unknown;
  }
): { ok: true } | { ok: false; code: string; message: string } {
  const dialSource = parseDialSourceValue(body.dialSource);
  const legacyUserId = parsePositiveIntValue(body.legacyUserId);
  let resolvedPhone = body.phone || '';

  if ((dialSource === 'DIALPAD' || dialSource === 'ALTERNATE_PHONE') && body.phone && !body.callUuid) {
    const validation = validateVietnamDialpadPhone(body.phone);
    if (!validation.valid) {
      return {
        ok: false,
        code: validation.code || 'INVALID_PHONE',
        message: validation.reason || 'Số điện thoại không hợp lệ.',
      };
    }
    resolvedPhone = validation.normalized;
  }

  recordOmiCallIntent({
    staffId,
    phone: resolvedPhone,
    extension: body.extension || null,
    callUuid: body.callUuid || null,
    legacyUserId,
    dialSource,
  });

  return { ok: true };
}

interface OmiCallIntentEntry {
  staffId: number;
  extension: string | null;
  phoneSuffix: string;
  callUuid: string | null;
  legacyUserId: number | null;
  dialSource: OmiCallDialSource | null;
  createdAt: number;
}

const CALL_INTENT_TTL_MS = 15 * 60 * 1000;
const callIntentStore: OmiCallIntentEntry[] = [];

function normalizePhoneSuffix(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 9 ? digits.slice(-9) : digits;
}

function pruneExpiredIntents(now: number): void {
  const cutoff = now - CALL_INTENT_TTL_MS;
  while (callIntentStore.length > 0 && callIntentStore[0].createdAt < cutoff) {
    callIntentStore.shift();
  }
}

/**
 * Records an outbound OmiCall click intent so shared-extension SIP trunks
 * (e.g. Ext 110 used by multiple admins/managers) and alternate-number dials
 * resolve the exact caller, attached customer, and dial source on webhook.
 */
export function recordOmiCallIntent(params: {
  staffId: number;
  phone: string;
  extension?: string | null;
  callUuid?: string | null;
  legacyUserId?: number | null;
  dialSource?: OmiCallDialSource | null;
  now?: number;
}): void {
  const now = params.now ?? Date.now();
  pruneExpiredIntents(now);

  const phoneSuffix = normalizePhoneSuffix(params.phone);
  const callUuid = params.callUuid ? String(params.callUuid).trim() || null : null;
  if (!phoneSuffix && !callUuid) return;

  const legacyUserId =
    typeof params.legacyUserId === 'number' && Number.isSafeInteger(params.legacyUserId) && params.legacyUserId > 0
      ? params.legacyUserId
      : null;

  callIntentStore.push({
    staffId: params.staffId,
    extension: params.extension ? String(params.extension).trim() || null : null,
    phoneSuffix,
    callUuid,
    legacyUserId,
    dialSource: params.dialSource ?? null,
    createdAt: now,
  });

  if (callIntentStore.length > 300) {
    callIntentStore.splice(0, callIntentStore.length - 300);
  }
}

/**
 * Finds the most recent matching outbound call intent detail for an incoming CDR webhook.
 * Precedence: exact `callUuid`, then `(extension + phoneSuffix)`, then `phoneSuffix`.
 */
export function resolveMatchingOmiCallIntentDetail(params: {
  extension?: string | null;
  customerPhone?: string | null;
  callUuid?: string | null;
  now?: number;
}): OmiCallIntentDetail | null {
  const now = params.now ?? Date.now();
  pruneExpiredIntents(now);

  const targetUuid = params.callUuid ? String(params.callUuid).trim() : '';
  const targetSuffix = normalizePhoneSuffix(params.customerPhone);
  const targetExt = params.extension ? String(params.extension).trim() : '';

  const toDetail = (entry: OmiCallIntentEntry): OmiCallIntentDetail => ({
    staffId: entry.staffId,
    legacyUserId: entry.legacyUserId,
    dialSource: entry.dialSource,
  });

  if (targetUuid) {
    for (let i = callIntentStore.length - 1; i >= 0; i--) {
      if (callIntentStore[i].callUuid === targetUuid) {
        return toDetail(callIntentStore[i]);
      }
    }
  }

  if (targetSuffix && targetExt) {
    for (let i = callIntentStore.length - 1; i >= 0; i--) {
      const entry = callIntentStore[i];
      if (entry.phoneSuffix === targetSuffix && entry.extension === targetExt) {
        return toDetail(entry);
      }
    }
  }

  if (targetSuffix) {
    for (let i = callIntentStore.length - 1; i >= 0; i--) {
      if (callIntentStore[i].phoneSuffix === targetSuffix) {
        return toDetail(callIntentStore[i]);
      }
    }
  }

  return null;
}

/**
 * Finds the most recent matching outbound call staffId for an incoming CDR webhook.
 */
export function resolveMatchingOmiCallIntent(params: {
  extension?: string | null;
  customerPhone?: string | null;
  callUuid?: string | null;
  now?: number;
}): number | null {
  return resolveMatchingOmiCallIntentDetail(params)?.staffId ?? null;
}

export function clearOmiCallIntentsForTest(): void {
  callIntentStore.length = 0;
}
