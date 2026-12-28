import { FAL_RULES } from '../fal.js';

export const IOS_FAL_TYPES = FAL_RULES.filter((type) => type !== 'Replace');
export type IosFalType = (typeof IOS_FAL_TYPES)[number];
export type IosConsultationServiceType = 'Normal' | 'Retain' | 'Removal' | IosFalType;

type ServiceSelection = { serviceType?: string | null; isPackageSaleOnly?: boolean };

export function isIosFalServiceType(value?: string | null): value is IosFalType {
  return IOS_FAL_TYPES.some((type) => type === value);
}

// Older package-only sales used Log alone. Log selected during consultation explicitly sets false.
export function isPackageSaleOnlyBooking(booking?: ServiceSelection | null): boolean {
  if (typeof booking?.isPackageSaleOnly === 'boolean') return booking.isPackageSaleOnly;
  return (
    String(booking?.serviceType ?? '')
      .trim()
      .toLowerCase() === 'log'
  );
}

export function isIosFalBooking(booking?: ServiceSelection | null): boolean {
  return isIosFalServiceType(booking?.serviceType) && !isPackageSaleOnlyBooking(booking);
}
