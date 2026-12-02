import mysql from 'mysql2/promise';
import { FastifyInstance } from 'fastify';
import {
  canAccessIosConsultationApp,
  getVietnamDateYmd,
  IosBookingItem,
  IosCreateBookingRequest,
  IosCreateBookingResponse,
  isAdminOrSuperAdminRole,
  isPackageSaleOnlyBooking,
  isRemovalOnlyBooking,
  normalizeCustomerDateOfBirth,
  resolveAssignedSalonStoreId,
  SafeAny,
} from '@mos-lab/shared';
import { getLegacyPool } from './db-pools.js';
import { IosAuthContext } from './ios-auth.service.js';
import { CrmConfigStoreAdapter, defaultIosOverrideRepo } from './ios-overrides.service.js';
import { formatPhoneNumberDots } from './ios-bookings-formatters.js';
import { fetchCustomerEnrichmentContext } from './ios-customer-enrichment.service.js';
import { getSimulationOverrideRepository, saveSimulationCustomBooking } from './ios-simulation.service.js';
import { CustomerCreationService } from '../../customers/services/customer-creation.service.js';
import { BookingSaleClassificationService } from '../../customers/services/booking-sale-classification.service.js';
import { UserServiceTypeService } from '../../customers/services/user-service-type.service.js';
import { BookingAuditService } from '../../customers/services/booking-audit.service.js';
import {
  FALLBACK_SERVICE_CATALOG,
  fetchIosBookingServiceCatalog,
  formatSqlDateTimeRange,
  lookupIosCustomersForBooking,
  nextSyntheticBookingId,
  nextSyntheticCustomerId,
  normalizeTimeHm,
  to12hFormat,
} from './ios-booking-create-lookup.helper.js';

export { fetchIosBookingServiceCatalog, lookupIosCustomersForBooking };

export async function createIosDualModeBooking(
  fastify: FastifyInstance | null,
  authUser: IosAuthContext,
  input: IosCreateBookingRequest,
  baseStore?: CrmConfigStoreAdapter
): Promise<{ statusCode: number; payload: IosCreateBookingResponse }> {
  if (!canAccessIosConsultationApp(authUser.role, authUser.teamCodes, authUser.isTrainingMentee)) {
    return {
      statusCode: 403,
      payload: {
        success: false,
        simulationMode: Boolean(input.simulationMode),
        error: 'Tài khoản không có quyền tạo lịch hẹn trên /ios-app.',
      },
    };
  }

  const isAdmin = authUser.careerTier === 'ADMIN' || isAdminOrSuperAdminRole(authUser.role || '');
  const isSimulationMode = Boolean(input.simulationMode);
  const actorStaffId = Number(authUser.legacyStaffId || 13783);
  const actorStaffName = String(authUser.displayName || `Nhân sự #${actorStaffId}`);
  const isCvl = authUser.careerTier === 'CVL';
  const targetDate = String(input.date || getVietnamDateYmd()).slice(0, 10);
  const timeHm = normalizeTimeHm(input.timeSlot);
  const assignedStoreId = resolveAssignedSalonStoreId(authUser.clientStoreId);
  const requestedStoreId = Number(input.storeId);
  const storeId =
    isAdmin && Number.isFinite(requestedStoreId) && requestedStoreId > 0 ? requestedStoreId : assignedStoreId;

  const isPackageSaleLog = isPackageSaleOnlyBooking({ serviceType: input.serviceType, isPackageSaleOnly: input.isPackageSaleOnly });
  const catalog = await fetchIosBookingServiceCatalog(fastify);
  const removalCatalog = catalog.find((s) => s.serviceType === 'Removal' || s.serviceId === 8) || FALLBACK_SERVICE_CATALOG[0];
  const requestedRemoval = !isPackageSaleLog && isRemovalOnlyBooking(input);
  const preferredLogFallback = catalog.find((s) => s.serviceId === 77) || catalog[0] || FALLBACK_SERVICE_CATALOG[0];
  const matchedService = requestedRemoval
    ? removalCatalog
    : catalog.find((s) => Number(s.serviceId) === Number(input.serviceId)) ||
      (isPackageSaleLog ? preferredLogFallback : catalog[0] || FALLBACK_SERVICE_CATALOG[0]);
  const isRemovalBooking = !isPackageSaleLog && (requestedRemoval || matchedService.serviceType === 'Removal' || matchedService.serviceId === 8);

  const finalServiceId = Number(
    (isPackageSaleLog && Number(input.serviceId || 0) <= 1 ? preferredLogFallback.serviceId : isRemovalBooking ? matchedService.serviceId : input.serviceId) ||
      matchedService.serviceId ||
      1
  );
  const finalServiceName = isPackageSaleLog
    ? String(input.serviceName || 'Lịch Log Bán Gói (Không làm mi)')
    : String(input.serviceName || matchedService.serviceName || (isRemovalBooking ? 'Tháo Mi (Removal)' : 'Classic 1D'));
  const finalServicePrice = isPackageSaleLog ? 0 : Number(input.servicePrice ?? matchedService.price ?? (isRemovalBooking ? 100000 : 550000));
  const finalServiceDuration = isPackageSaleLog ? 15 : Number(input.serviceDuration || matchedService.durationMinute || (isRemovalBooking ? 30 : 75));
  const resolvedBookingServiceType = isPackageSaleLog
    ? 'Log'
    : isRemovalBooking
      ? 'Removal'
      : input.serviceType || matchedService.serviceType || (finalServiceId === 128 ? 'Retain' : 'Normal');

  // Enforce UI-010: CVL may only create bookings assigned to themselves
  const effectiveAssignedStaffId = isCvl
    ? actorStaffId
    : input.assignedStaffId !== undefined
      ? Number(input.assignedStaffId || 0)
      : actorStaffId;
  const effectiveAssignedStaffName =
    effectiveAssignedStaffId === actorStaffId
      ? actorStaffName
      : effectiveAssignedStaffId > 0
        ? `CV #${effectiveAssignedStaffId}`
        : 'Chờ phân công (Đầu tua)';

  if (isSimulationMode) {
    const syntheticBookingId = nextSyntheticBookingId();
    let finalCustomerId = Number(input.existingCustomerId || 0);
    let finalCustomerName = String(input.customerName || '').trim();
    let rawPhone = String(input.customerPhone || '').trim();
    let customerVisits = 1;
    let lastVisitDate: string | undefined;
    let customerDateOfBirth: string | null = null;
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
          customerDateOfBirth = normalizeCustomerDateOfBirth(custRow.customer_dob);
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
      assignedStaffId: isPackageSaleLog ? effectiveAssignedStaffId || actorStaffId : effectiveAssignedStaffId,
      assignedStaffName: isPackageSaleLog && !effectiveAssignedStaffId ? actorStaffName : effectiveAssignedStaffName,
      assignedStaffTier: isCvl ? 'CVL' : authUser.careerTier || 'CC',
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
            isUnassignedQueue: !effectiveAssignedStaffId,
            isBookedInAdvance: effectiveAssignedStaffId > 0,
            bookingAccessTag:
              effectiveAssignedStaffId > 0 ? ('MY_BOOKED_CUSTOMER' as const) : ('NEXT_QUEUE_CUSTOMER' as const),
            status: 'INCOMING' as const,
            orderState: 'Confirmed',
          }),
      comboLiveStatus,
      underMinkComboStatus,
      comboWallets,
      diamondBalance,
      storeId,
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

  // LIVE MODE: Persist real customer & legacy MySQL order
  if (!fastify) {
    return {
      statusCode: 500,
      payload: {
        success: false,
        simulationMode: false,
        error: 'Thiếu kết nối Fastify để tạo lịch hẹn Live.',
      },
    };
  }

  try {
    let finalCustomerId = Number(input.existingCustomerId || 0);
    let finalCustomerName = String(input.customerName || '').trim();
    let finalCustomerPhone = String(input.customerPhone || '').trim();
    let finalCustomerDob: string | null = null;

    if (input.customerMode === 'EXISTING') {
      if (!finalCustomerId || finalCustomerId <= 0) {
        return {
          statusCode: 400,
          payload: {
            success: false,
            simulationMode: false,
            error: 'Vui lòng chọn khách hàng quay lại từ danh sách tìm kiếm.',
          },
        };
      }
      const existingRows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
        `SELECT up.full_name,
           DATE_FORMAT(u.date_of_birth, '%Y-%m-%d') AS customer_dob,
           (SELECT uc.phone_number FROM user_contact uc WHERE uc.user_id = up.user_id AND uc.is_disabled = 0 ORDER BY uc.id DESC LIMIT 1) AS phone_number
         FROM user_profile up
         LEFT JOIN user u ON u.id = up.user_id
         WHERE up.user_id = ? LIMIT 1`,
        finalCustomerId
      );
      if (existingRows.length > 0) {
        finalCustomerName = String(existingRows[0].full_name || finalCustomerName || `Khách #${finalCustomerId}`);
        finalCustomerPhone = String(existingRows[0].phone_number || finalCustomerPhone || '');
        finalCustomerDob = normalizeCustomerDateOfBirth(existingRows[0].customer_dob);
      }
    } else {
      if (!finalCustomerName || !finalCustomerPhone) {
        return {
          statusCode: 400,
          payload: {
            success: false,
            simulationMode: false,
            error: 'Khách mới bắt buộc nhập đầy đủ Tên khách hàng và Số điện thoại.',
          },
        };
      }
      const existingByPhone = await CustomerCreationService.findCustomerIdByPhone(fastify, finalCustomerPhone);
      if (existingByPhone) {
        finalCustomerId = existingByPhone;
      } else {
        const created = await CustomerCreationService.create(
          fastify,
          {
            id: Number(authUser.id || 0),
            displayName: actorStaffName,
          },
          { name: finalCustomerName, phone: finalCustomerPhone }
        );
        finalCustomerId = created.customer.id;
        finalCustomerName = created.customer.name;
        finalCustomerPhone = created.customer.phone;
      }
    }

    const { mysqlStart, mysqlEnd, startDate } = formatSqlDateTimeRange(targetDate, timeHm, finalServiceDuration);
    const serviceGroup = matchedService.serviceGroup || 'LashesTop';

    const { isNew, comboSaleRequired } = await BookingSaleClassificationService.determineBookingSaleClassification(
      fastify,
      finalCustomerId,
      startDate,
      serviceGroup
    );
    const userServiceType = await UserServiceTypeService.determineUserServiceType(
      fastify,
      finalCustomerId,
      mysqlStart,
      serviceGroup
    );

    const orderKey = 'ios_bk_' + Math.random().toString(36).slice(2, 12);
    const liveAssignedStaffId = isPackageSaleLog ? effectiveAssignedStaffId || actorStaffId : effectiveAssignedStaffId;
    const liveAssignedStaffName =
      isPackageSaleLog && !effectiveAssignedStaffId ? actorStaffName : effectiveAssignedStaffName;
    const techIdOrNull = liveAssignedStaffId > 0 ? liveAssignedStaffId : null;
    const finalNote =
      String(input.bookingNote || '').trim() || (isPackageSaleLog ? 'Lịch log bán gói (khách không làm mi)' : '');

    await fastify.prisma.legacy.$executeRawUnsafe(
      `INSERT INTO \`order\` (
        client_id, client_business_id, created_staff_id, order_key, client_store_id,
        user_id, currency_id, booking_note, booking_channels, booking_duration_minute,
        booking_date_start, booking_date_end, total_quantity, total_price, order_state,
        last_day_order_completed, combo_sale_required, is_new, is_debt, date_created, date_updated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      11,
      1,
      actorStaffId,
      orderKey,
      storeId,
      finalCustomerId,
      1,
      finalNote,
      isCvl ? 'WalkIn' : 'CC',
      finalServiceDuration,
      mysqlStart,
      mysqlEnd,
      1,
      finalServicePrice,
      'Confirmed',
      0,
      comboSaleRequired,
      isNew,
      0
    );

    const insertedOrder = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `SELECT id FROM \`order\` WHERE order_key = ? LIMIT 1`,
      orderKey
    );
    if (insertedOrder.length === 0) {
      throw new Error('Không thể khởi tạo đơn hàng mới trong Legacy DB.');
    }
    const orderId = Number(insertedOrder[0].id);

    await fastify.prisma.legacy.$executeRawUnsafe(
      `INSERT INTO order_booking_date_change (
        created_staff_id, order_id, client_store_id, assigned_staff_id,
        booking_note, booking_duration_minute, booking_date_start, booking_date_end, date_created
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      actorStaffId,
      orderId,
      storeId,
      techIdOrNull,
      finalNote,
      finalServiceDuration,
      mysqlStart,
      mysqlEnd
    );

    const resolvedServiceType = resolvedBookingServiceType;
    const resolvedServiceGroup = finalServiceId === 127 || finalServiceId === 128 ? 'LashesUnder' : serviceGroup;

    let logPriceId: number | null = null;
    if (isPackageSaleLog) {
      const logPriceRows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
        `SELECT id FROM service_price WHERE service_id = ? AND service_price_package_key = 'log' AND is_disabled = 0 LIMIT 1`,
        finalServiceId
      );
      logPriceId = logPriceRows.length > 0 ? Number(logPriceRows[0].id) : null;
    }

    await fastify.prisma.legacy.$executeRawUnsafe(
      `INSERT INTO order_service (
        client_id, client_business_id, user_id, order_id, service_id, ${logPriceId ? 'service_price_id,' : ''}
        service_type, service_group, user_service_type, assigned_staff_id, booked_staff_id,
        duration_minute, quantity, service_price, discount_amount, paid_credit_amount,
        tax_amount, balance_price, upgrade_price, downgrade_price, refund_price, total_price, date_created
      ) VALUES (?, ?, ?, ?, ?, ${logPriceId ? '?,' : ''} ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      11,
      1,
      finalCustomerId,
      orderId,
      finalServiceId,
      ...(logPriceId ? [logPriceId] : []),
      resolvedServiceType,
      resolvedServiceGroup,
      userServiceType || 'lead_book',
      techIdOrNull,
      techIdOrNull,
      finalServiceDuration,
      1,
      finalServicePrice,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      finalServicePrice
    );

    const liveNl = await defaultIosOverrideRepo.loadCustomerNaturalLashProfile(finalCustomerId);
    if (isPackageSaleLog || isRemovalBooking || input.attributes) {
      await defaultIosOverrideRepo.saveBookingOverride(orderId, {
        customerId: finalCustomerId,
        serviceName: finalServiceName,
        servicePrice: finalServicePrice,
        serviceType: resolvedServiceType,
        ...(isPackageSaleLog
          ? {
              isPackageSaleOnly: true,
              status: 'SERVICING',
              orderState: 'Check-in',
              checkInStaffId: actorStaffId,
              checkInStaffName: actorStaffName,
              checkInStaffTier: authUser.careerTier || 'CVL',
              assignedStaffId: liveAssignedStaffId,
              assignedStaffName: liveAssignedStaffName,
              progress: { currentStep: 12 },
            }
          : {}),
        serviceDuration: finalServiceDuration,
        ...(input.attributes
          ? { attributes: { ...(liveNl || {}), ...input.attributes } as IosBookingItem['attributes'] }
          : {}),
      });
    }

    await BookingAuditService.logAction(fastify, {
      orderId,
      actionType: 'EDIT',
      actorStaffId,
      actorStaffName,
      reasonCategory: 'IOS_BOOKING_CREATE',
      reasonNote: isPackageSaleLog ? 'Tạo lịch Log bán gói (không làm mi) từ /ios-app' : 'Tạo lịch hẹn từ /ios-app',
      newData: {
        source: 'ios-app',
        customerMode: input.customerMode,
        serviceId: finalServiceId,
        serviceType: resolvedServiceType,
      },
    });

    return {
      statusCode: 200,
      payload: {
        success: true,
        simulationMode: false,
        bookingId: orderId,
        customerId: finalCustomerId,
        booking: {
          id: orderId,
          orderNumber: `#${orderId}`,
          customerName: finalCustomerName,
          customerPhone: formatPhoneNumberDots(finalCustomerPhone, isCvl),
          customerId: finalCustomerId,
          customerDateOfBirth: finalCustomerDob,
          customerVisits: isNew ? 1 : 2,
          customerNote: finalNote,
          timeSlot: `${timeHm} (${finalServiceDuration}m)`,
          time12h: to12hFormat(timeHm),
          serviceName: finalServiceName,
          serviceType: resolvedServiceType,
          ...(isPackageSaleLog ? { isPackageSaleOnly: true } : {}),
          servicePrice: finalServicePrice,
          serviceDuration: finalServiceDuration,
          ...(input.attributes
            ? { attributes: { ...(liveNl || {}), ...input.attributes } as IosBookingItem['attributes'] }
            : {}),
          assignedStaffId: liveAssignedStaffId,
          assignedStaffName: liveAssignedStaffName,
          ...(isPackageSaleLog
            ? {
                checkInStaffId: actorStaffId,
                checkInStaffName: actorStaffName,
                checkInStaffTier: authUser.careerTier || 'CVL',
                status: 'SERVICING' as const,
                orderState: 'Check-in',
                progress: { currentStep: 12, elapsedSeconds: 0, timerRunning: false },
              }
            : { status: 'INCOMING' as const, orderState: 'Confirmed' }),
          storeId,
        },
      },
    };
  } catch (err: SafeAny) {
    return {
      statusCode: err?.statusCode || 400,
      payload: {
        success: false,
        simulationMode: false,
        error: err?.message || 'Không thể tạo lịch hẹn mới.',
      },
    };
  }
}
