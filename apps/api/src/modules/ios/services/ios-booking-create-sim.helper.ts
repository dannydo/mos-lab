import mysql from 'mysql2/promise';
import {
  IosBookingItem,
  IosCreateBookingRequest,
  IosCreateBookingResponse,
  normalizeCustomerDateOfBirth,
} from '@mos-lab/shared';
import { getLegacyPool } from './db-pools.js';
import { IosAuthContext } from './ios-auth.service.js';
import { CrmConfigStoreAdapter } from './ios-overrides.service.js';
import { formatPhoneNumberDots } from './ios-bookings-formatters.js';
import { fetchCustomerEnrichmentContext } from './ios-customer-enrichment.service.js';
import { getSimulationOverrideRepository, saveSimulationCustomBooking } from './ios-simulation.service.js';
import { nextSyntheticBookingId, nextSyntheticCustomerId, to12hFormat } from './ios-booking-create-lookup.helper.js';

export interface CreateSimulationBookingParams {
  authUser: IosAuthContext;
  input: IosCreateBookingRequest;
  baseStore?: CrmConfigStoreAdapter;
  actorStaffId: number;
  actorStaffName: string;
  isCvl: boolean;
  targetDate: string;
  timeHm: string;
  storeId: number;
  isPackageSaleLog: boolean;
  finalServiceName: string;
  finalServicePrice: number;
  finalServiceDuration: number;
  resolvedBookingServiceType: string;
  effectiveAssignedStaffId: number;
  effectiveAssignedStaffName: string;
}

export async function createSimulationDraftBooking(
  params: CreateSimulationBookingParams
): Promise<{ statusCode: number; payload: IosCreateBookingResponse }> {
  const {
    authUser,
    input,
    baseStore,
    actorStaffId,
    actorStaffName,
    isCvl,
    targetDate,
    timeHm,
    storeId,
    isPackageSaleLog,
    finalServiceName,
    finalServicePrice,
    finalServiceDuration,
    resolvedBookingServiceType,
    effectiveAssignedStaffId,
    effectiveAssignedStaffName,
  } = params;

  const syntheticBookingId = nextSyntheticBookingId();
  let finalCustomerId = Number(input.existingCustomerId || 0);
  let finalCustomerName = String(input.customerName || '').trim();
  let rawPhone = String(input.customerPhone || '').trim();
  let customerVisits = 1;
  let lastVisitDate: string | undefined;
  let customerDateOfBirth: string | null = normalizeCustomerDateOfBirth(input.customerDateOfBirth);
  let comboLiveStatus: IosBookingItem['comboLiveStatus'];
  let underMinkComboStatus: IosBookingItem['underMinkComboStatus'];
  let comboWallets: IosBookingItem['comboWallets'];
  let lashHistory: IosBookingItem['lashHistory'];
  let diamondBalance = 0;

  if (input.customerMode === 'EXISTING') {
    if (!finalCustomerId || finalCustomerId <= 0) {
      return {
        statusCode: 400,
        payload: {
          success: false,
          simulationMode: true,
          error: 'Vui lòng chọn một khách hàng quay lại từ danh sách tìm kiếm.',
        },
      };
    }
    try {
      const pool = getLegacyPool();
      const [[custRow]] = await pool.query<mysql.RowDataPacket[]>(
        `SELECT up.full_name, up.last_order_booking,
           DATE_FORMAT(u.date_of_birth, '%Y-%m-%d') AS customer_dob,
           (SELECT uc.phone_number FROM user_contact uc WHERE uc.user_id = up.user_id AND uc.is_disabled = 0 ORDER BY uc.id DESC LIMIT 1) AS phone_number,
           (SELECT COUNT(*) FROM \`order\` o WHERE o.user_id = up.user_id AND o.order_state NOT IN ('Cancel','Deleted')) AS visits
         FROM user_profile up
         LEFT JOIN user u ON u.id = up.user_id
         WHERE up.user_id = ?
         LIMIT 1`,
        [finalCustomerId]
      );
      if (custRow) {
        finalCustomerName = String(custRow.full_name || finalCustomerName || `Khách #${finalCustomerId}`);
        rawPhone = String(custRow.phone_number || rawPhone || '');
        customerVisits = Math.max(1, Number(custRow.visits || 1));
        lastVisitDate = custRow.last_order_booking ? String(custRow.last_order_booking).slice(0, 10) : undefined;
        customerDateOfBirth = normalizeCustomerDateOfBirth(custRow.customer_dob) || customerDateOfBirth;
      }
      const enrichment = await fetchCustomerEnrichmentContext(pool, [finalCustomerId]);
      comboLiveStatus = enrichment.comboBalanceMap.get(finalCustomerId);
      underMinkComboStatus = enrichment.underMinkComboMap.get(finalCustomerId);
      comboWallets = enrichment.comboWalletsMap.get(finalCustomerId);
      lashHistory = enrichment.lashHistoryMap.get(finalCustomerId);
      diamondBalance = enrichment.diamondBalanceMap.get(finalCustomerId) || 0;
    } catch {
      finalCustomerName = finalCustomerName || `Khách #${finalCustomerId}`;
      customerVisits = 2;
    }
  } else {
    if (!finalCustomerName) {
      return {
        statusCode: 400,
        payload: {
          success: false,
          simulationMode: true,
          error: 'Vui lòng nhập họ tên khách hàng mới.',
        },
      };
    }
    finalCustomerId = nextSyntheticCustomerId();
    customerVisits = 1;
  }

  const simRepo = getSimulationOverrideRepository(actorStaffId, baseStore);
  const existingNl = await simRepo.loadCustomerNaturalLashProfile(finalCustomerId);
  const mergedSimAttrs =
    existingNl || input.attributes
      ? ({ ...(existingNl || {}), ...(input.attributes || {}) } as IosBookingItem['attributes'])
      : undefined;

  const finalAssignedStaffId = isPackageSaleLog ? effectiveAssignedStaffId || actorStaffId : effectiveAssignedStaffId;
  const finalAssignedStaffName =
    isPackageSaleLog && !effectiveAssignedStaffId ? actorStaffName : effectiveAssignedStaffName;

  const draftBooking: IosBookingItem = {
    id: syntheticBookingId,
    orderNumber: `SIM-${String(syntheticBookingId).slice(-5)}`,
    customerName: finalCustomerName,
    customerPhone: formatPhoneNumberDots(rawPhone || '0900000000', isCvl),
    customerId: finalCustomerId,
    customerDateOfBirth,
    customerVisits,
    customerNote:
      String(input.bookingNote || '').trim() ||
      (isPackageSaleLog ? 'Lịch log bán gói (khách không làm mi)' : 'Đặt lịch trong Phòng Tập Luyện Mô Phỏng'),
    timeSlot: `${timeHm} (${finalServiceDuration}m)`,
    time12h: to12hFormat(timeHm),
    serviceName: finalServiceName,
    serviceType: resolvedBookingServiceType,
    ...(isPackageSaleLog ? { isPackageSaleOnly: true } : {}),
    servicePrice: finalServicePrice,
    serviceDuration: finalServiceDuration,
    originalBookedServiceName: finalServiceName,
    originalBookedServicePrice: finalServicePrice,
    bookerName: actorStaffName,
    assignedStaffId: finalAssignedStaffId,
    assignedStaffName: finalAssignedStaffName,
    assignedStaffTier: isCvl ? 'CVL' : finalAssignedStaffId > 0 ? authUser.careerTier || 'CV' : undefined,
    ...(isPackageSaleLog
      ? {
          checkInStaffId: actorStaffId,
          checkInStaffName: actorStaffName,
          checkInStaffTier: authUser.careerTier || 'CVL',
          status: 'SERVICING' as const,
          orderState: 'Check-in',
          progress: { currentStep: 12, elapsedSeconds: 0, timerRunning: false },
        }
      : {
          isUnassignedQueue: !finalAssignedStaffId,
          isBookedInAdvance: finalAssignedStaffId > 0,
          bookingAccessTag:
            finalAssignedStaffId > 0 ? ('MY_BOOKED_CUSTOMER' as const) : ('NEXT_QUEUE_CUSTOMER' as const),
          status: 'INCOMING' as const,
          orderState: 'Confirmed',
        }),
    comboLiveStatus,
    underMinkComboStatus,
    comboWallets,
    diamondBalance,
    storeId,
    bookingDateYmd: targetDate,
    lastVisitDate,
    lashHistory,
    attributes: mergedSimAttrs,
    isSimulationBooking: true,
    isSimulationDraftBooking: true,
    simulationAttemptCount: 0,
    simulationFastForwardUnlocked: false,
  };

  await saveSimulationCustomBooking(actorStaffId, targetDate, draftBooking, baseStore);

  return {
    statusCode: 200,
    payload: {
      success: true,
      simulationMode: true,
      bookingId: syntheticBookingId,
      customerId: finalCustomerId,
      booking: draftBooking,
    },
  };
}
