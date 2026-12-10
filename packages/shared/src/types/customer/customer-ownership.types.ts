export type CustomerOwnershipStatus =
  'ASSIGNED' | 'PENDING_ACCEPT' | 'SHARED_POOL_CLAIMED' | 'SHARED_POOL_AVAILABLE' | 'UNASSIGNED';

export interface CustomerOwnershipInfo {
  status: CustomerOwnershipStatus;
  staffId?: number | null;
  staffName?: string | null;
  staffUsername?: string | null;
  assignedAt?: string | null;
  campaignId?: number | null;
  campaignName?: string | null;
  campaignSlug?: string | null;
  claimExpiresAt?: string | null;
}

export interface CustomerOwnershipLookupItem {
  id: number;
  name: string;
  phone: string;
  matchedPhone?: string | null;
  isMatchedPhoneDisabled?: boolean;
  avatar?: string | null;
  isDeleted?: boolean;
  ownership: CustomerOwnershipInfo;
  canOpenProfile: boolean;
  canOpenCampaign: boolean;
  campaignUrl?: string | null;
}

export interface CustomerOwnershipLookupResponse {
  data: CustomerOwnershipLookupItem[];
  queryDigits: string;
  minDigitsRequired: number;
}

export const CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS = 8;

export function extractPhoneLookupDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '');
}

export function normalizeVietnamPhoneVariants(raw: string): {
  rawDigits: string;
  coreDigits: string;
  variants: string[];
} {
  const rawDigits = extractPhoneLookupDigits(raw);
  if (!rawDigits) {
    return { rawDigits: '', coreDigits: '', variants: [] };
  }

  let coreDigits = rawDigits;
  if (rawDigits.startsWith('84') && rawDigits.length >= 10) {
    coreDigits = rawDigits.slice(2);
  } else if (rawDigits.startsWith('0') && rawDigits.length >= 9) {
    coreDigits = rawDigits.slice(1);
  }

  const variantSet = new Set<string>([rawDigits]);
  if (coreDigits) {
    variantSet.add(coreDigits);
    variantSet.add(`0${coreDigits}`);
    variantSet.add(`84${coreDigits}`);
  }

  return {
    rawDigits,
    coreDigits,
    variants: Array.from(variantSet),
  };
}

export function isEligiblePhoneLookupQuery(
  raw: string,
  minDigits: number = CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS
): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  // Do not treat customer name queries (containing letters) as phone ownership lookups.
  if (/\p{L}/u.test(trimmed)) return false;
  const digits = extractPhoneLookupDigits(trimmed);
  return digits.length >= minDigits;
}
