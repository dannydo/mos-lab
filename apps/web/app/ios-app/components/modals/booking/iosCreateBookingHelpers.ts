import {
  removeVietnameseTones,
  type IosBookingItem,
  type IosBookingServiceCatalogItem,
  type IosCreateBookingRequest,
  type IosStaffOverlapConflictItem,
} from '@mos-lab/shared';

export type IosCreateBookingKind = 'LASH_SERVICE' | 'REMOVAL' | 'PACKAGE_SALE_LOG';

export interface IosBookingCreatedOptions {
  postAction?: 'CHECKIN_NOW' | 'STAY_LOBBY' | 'STAY_RECEIPT';
  targetDateYmd?: string;
}

export const DEFAULT_BOOKING_SERVICES: IosBookingServiceCatalogItem[] = [
  {
    serviceId: 8,
    serviceName: 'Tháo Mi (Removal)',
    serviceGroup: 'LashesTop',
    serviceType: 'Removal',
    price: 100000,
    durationMinute: 30,
  },
  {
    serviceId: 1,
    serviceName: 'Classic 1D',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 550000,
    durationMinute: 90,
  },
  {
    serviceId: 2,
    serviceName: 'Flawless Mink 1D',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 880000,
    durationMinute: 70,
  },
  {
    serviceId: 3,
    serviceName: 'HyperLight 3X',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 660000,
    durationMinute: 70,
  },
  {
    serviceId: 4,
    serviceName: 'HyperLight 4X',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 770000,
    durationMinute: 70,
  },
  {
    serviceId: 5,
    serviceName: 'UltraLight 3D',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 550000,
    durationMinute: 60,
  },
];

export function getRoundedVietnamTimeHm(stepMinutes = 5, nowDate: Date = new Date()): string {
  const vnStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(nowDate);
  const [hhStr, mmStr] = vnStr.split(':');
  const totalMins = Number(hhStr || 10) * 60 + Number(mmStr || 0);
  const step = Math.max(1, stepMinutes);
  const rounded = Math.round(totalMins / step) * step;
  const clamped = Math.min(23 * 60 + 55, Math.max(0, rounded));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatYmdShortVi(ymd: string): string {
  const parts = ymd.slice(0, 10).split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}`;
}

export function isRemovalServiceItem(svc: IosBookingServiceCatalogItem): boolean {
  return (
    String(svc.serviceType || '').toLowerCase() === 'removal' ||
    Number(svc.serviceId) === 8 ||
    /tháo|removal/i.test(svc.serviceName || '')
  );
}

export function filterLashServicesExcludingRemoval(
  services: IosBookingServiceCatalogItem[]
): IosBookingServiceCatalogItem[] {
  const nonRemoval = services.filter((s) => !isRemovalServiceItem(s));
  return nonRemoval.length > 0 ? nonRemoval : services;
}

function extractServiceFamilyTokens(name: string): string[] {
  const norm = removeVietnameseTones(name)
    .replace(/\b(noi moi|dam|retain|normal|combo|mi duoi|flawless|under)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return norm.split(/\s+/).filter((t) => t.length >= 2);
}

function isRetainService(svc: IosBookingServiceCatalogItem): boolean {
  return (
    String(svc.serviceType || '').toLowerCase() === 'retain' ||
    /\bdặm\b|\bdam\b|\bretain\b/i.test(removeVietnameseTones(svc.serviceName))
  );
}

export function pickSuggestedServiceForCustomer(params: {
  services: IosBookingServiceCatalogItem[];
  comboName?: string | null;
  comboServiceId?: number | null;
  comboServiceKey?: string | null;
  rebookFromBooking?: IosBookingItem | null;
}): { service: IosBookingServiceCatalogItem; reasonLabel?: string } {
  const lashPool = filterLashServicesExcludingRemoval(params.services);
  if (lashPool.length === 0) {
    return { service: params.services[0] };
  }

  // Priority 1: Match active Combo wallet (ID -> key -> fuzzy name)
  if (params.comboServiceId && Number(params.comboServiceId) > 0) {
    const byId = lashPool.find((s) => Number(s.serviceId) === Number(params.comboServiceId));
    if (byId) return { service: byId, reasonLabel: 'Khớp gói Combo' };
  }

  if (params.comboName) {
    const normCombo = removeVietnameseTones(params.comboName);
    const comboTokens = extractServiceFamilyTokens(params.comboName);
    const byName = lashPool.find((s) => {
      const normSvc = removeVietnameseTones(s.serviceName);
      if (normCombo.includes(normSvc) || normSvc.includes(normCombo)) return true;
      return comboTokens.length > 0 && comboTokens.every((tok) => normSvc.includes(tok));
    });
    if (byName) return { service: byName, reasonLabel: 'Khớp gói Combo' };
  }

  // Priority 2: Re-book alternation (Normal <-> Retain in same lash family)
  if (params.rebookFromBooking) {
    const prevName = params.rebookFromBooking.serviceName || '';
    const prevType = String(params.rebookFromBooking.serviceType || '').toLowerCase();
    const prevWasRetain = prevType === 'retain' || /\bdặm\b|\bretain\b/i.test(prevName);
    const targetWantRetain = !prevWasRetain;
    const prevTokens = extractServiceFamilyTokens(prevName);

    const familyAlternated = lashPool.find((s) => {
      if (isRetainService(s) !== targetWantRetain) return false;
      if (prevTokens.length === 0) return false;
      const normSvc = removeVietnameseTones(s.serviceName);
      return prevTokens.some((tok) => normSvc.includes(tok));
    });
    if (familyAlternated) {
      return {
        service: familyAlternated,
        reasonLabel: targetWantRetain ? 'Gợi ý Dặm sau Nối mới' : 'Gợi ý Nối mới',
      };
    }

    const sameService = lashPool.find((s) => removeVietnameseTones(s.serviceName) === removeVietnameseTones(prevName));
    if (sameService) {
      return { service: sameService, reasonLabel: 'Dịch vụ lần trước' };
    }
  }

  // Priority 3: First non-Removal service
  return { service: lashPool[0] };
}

function parseHmToMinutes(timeStr: string | undefined): number | null {
  const m = String(timeStr || '').match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function findLocalBookingConflicts(
  bookings: IosBookingItem[],
  params: {
    staffId: number;
    date: string;
    targetDate: string;
    timeSlot: string;
    durationMinute: number;
  }
): IosStaffOverlapConflictItem[] {
  if (!params.staffId || params.staffId <= 0) return [];
  const reqStart = parseHmToMinutes(params.timeSlot);
  if (reqStart === null) return [];
  const reqEnd = reqStart + Math.max(15, params.durationMinute || 60);

  const conflicts: IosStaffOverlapConflictItem[] = [];
  for (const b of bookings) {
    if (b.status === 'CANCELLED' || b.status === 'DONE') continue;
    if (Number(b.assignedStaffId || 0) !== Number(params.staffId)) continue;
    const bDate = (b.bookingDateYmd || params.targetDate).slice(0, 10);
    if (bDate !== params.date.slice(0, 10)) continue;
    const exStart = parseHmToMinutes(b.timeSlot);
    if (exStart === null) continue;
    const exEnd = exStart + Math.max(15, Number(b.serviceDuration || 60));
    if (reqStart < exEnd && exStart < reqEnd) {
      conflicts.push({
        bookingId: b.id,
        orderNumber: b.orderNumber,
        customerName: b.customerName,
        timeSlot: b.timeSlot,
        serviceName: b.serviceName,
      });
    }
  }
  return conflicts;
}

export function inferPrefillFromSearchQuery(queryText: string): { name: string; phone: string } {
  const trimmed = String(queryText || '').trim();
  if (!trimmed) return { name: '', phone: '' };
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 4 && digits.length >= trimmed.replace(/\s+/g, '').length * 0.6) {
    return { name: '', phone: digits };
  }
  return { name: trimmed, phone: '' };
}

export function resolveCreateBookingPrimaryLabel(params: {
  isRebookMode: boolean;
  bookingKind: IosCreateBookingKind;
  isWalkInToday: boolean;
  isSimulationMode: boolean;
}): string {
  if (params.isRebookMode) return 'XÁC NHẬN ĐẶT LỊCH KẾ TIẾP →';
  if (params.bookingKind === 'PACKAGE_SALE_LOG') {
    return params.isSimulationMode ? 'TẠO LỊCH LOG BÁN GÓI (MÔ PHỎNG) →' : 'TẠO LỊCH LOG & CHỌN GÓI NGAY →';
  }
  if (params.bookingKind === 'REMOVAL') {
    if (params.isWalkInToday) return 'TẠO LỊCH THÁO MI & ĐÓN NGAY →';
    return params.isSimulationMode ? 'TẠO LỊCH THÁO MI (MÔ PHỎNG) →' : 'ĐẶT LỊCH THÁO MI NGAY →';
  }
  if (params.isWalkInToday) return 'TẠO & ĐÓN KHÁCH NGAY →';
  return params.isSimulationMode ? 'TẠO LỊCH MÔ PHỎNG NGAY →' : 'LƯU LỊCH HẸN →';
}

export function buildCreateBookingPayload(params: {
  isSimulationMode: boolean;
  selectedStoreId: number;
  dateStr: string;
  targetDate: string;
  timeSlot: string;
  isRebookMode: boolean;
  rebookFromBooking?: IosBookingItem | null;
  customerMode: 'EXISTING' | 'NEW';
  existingCustomerId?: number;
  selectedCandidateName?: string;
  newCustomerName: string;
  newCustomerPhone: string;
  customerDateOfBirth: string;
  referrerPhone: string;
  bookingKind: IosCreateBookingKind;
  services: IosBookingServiceCatalogItem[];
  selectedService: IosBookingServiceCatalogItem;
  isCvlRole: boolean;
  actorStaffId?: number;
  assignedStaffId: number;
  bookingChannel: string;
  bookingNote: string;
}): IosCreateBookingRequest {
  const isPackageSaleLog = params.bookingKind === 'PACKAGE_SALE_LOG';
  const isRemovalMode = params.bookingKind === 'REMOVAL';
  const removalService = params.services.find((s) => isRemovalServiceItem(s)) || DEFAULT_BOOKING_SERVICES[0];
  const resolvedIsRemoval = isRemovalMode || (!isPackageSaleLog && isRemovalServiceItem(params.selectedService));

  const effectiveCustomerMode = params.isRebookMode ? 'EXISTING' : params.customerMode;
  const effectiveExistingCustomerId = params.isRebookMode
    ? params.rebookFromBooking?.customerId
    : params.existingCustomerId;
  const effectiveCustomerName = params.isRebookMode
    ? params.rebookFromBooking?.customerName
    : params.customerMode === 'EXISTING'
      ? params.selectedCandidateName
      : params.newCustomerName.trim();

  return {
    simulationMode: params.isSimulationMode,
    storeId: params.selectedStoreId,
    date: params.dateStr || params.targetDate,
    timeSlot: params.timeSlot || '15:00',
    customerMode: effectiveCustomerMode,
    existingCustomerId: effectiveCustomerMode === 'EXISTING' ? effectiveExistingCustomerId : undefined,
    customerName: effectiveCustomerName,
    customerPhone:
      effectiveCustomerMode === 'NEW'
        ? params.newCustomerPhone.trim() || undefined
        : params.isRebookMode &&
            params.isSimulationMode &&
            Number(effectiveExistingCustomerId) >= 900_000_000 &&
            params.rebookFromBooking?.customerPhone
          ? params.rebookFromBooking.customerPhone
          : undefined,
    customerDateOfBirth: effectiveCustomerMode === 'NEW' ? params.customerDateOfBirth || undefined : undefined,
    referrerPhone: effectiveCustomerMode === 'NEW' ? params.referrerPhone.trim() || undefined : undefined,
    rejectDuplicatePhone: !params.isSimulationMode && effectiveCustomerMode === 'NEW' ? true : undefined,
    serviceId: isPackageSaleLog ? 77 : isRemovalMode ? removalService.serviceId : params.selectedService.serviceId,
    serviceName: isPackageSaleLog
      ? 'Lịch Log Bán Gói (Không làm mi)'
      : isRemovalMode
        ? removalService.serviceName
        : params.selectedService.serviceName,
    serviceType: isPackageSaleLog
      ? 'Log'
      : resolvedIsRemoval
        ? 'Removal'
        : (params.selectedService.serviceType as 'Normal' | 'Retain' | undefined),
    isPackageSaleOnly: isPackageSaleLog || undefined,
    servicePrice: isPackageSaleLog ? 0 : isRemovalMode ? removalService.price : params.selectedService.price,
    serviceDuration: isPackageSaleLog
      ? 15
      : isRemovalMode
        ? removalService.durationMinute
        : params.selectedService.durationMinute,
    assignedStaffId: params.isCvlRole
      ? params.actorStaffId
      : isPackageSaleLog
        ? params.actorStaffId
        : params.assignedStaffId,
    bookingChannel: params.bookingChannel,
    bookingNote: params.bookingNote.trim() || undefined,
  };
}
