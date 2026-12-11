import type { FastifyInstance } from 'fastify';
import {
  resolveOrderTipBreakdown,
  type DailyReconciliationCalendarStatusDto,
  type DailyReconciliationDaySummaryDto,
  type DailyReconciliationOrderRowDto,
  type DailyReconciliationPendingCheckoutDto,
  type DailyReconciliationStatus,
  type DailyReconciliationSweepRowDto,
  type DailyReconciliationTipTotals,
  type SaveDailyReconciliationPayload,
} from '@mos-lab/shared';
import {
  ACTIVE_STORE_IDS,
  computeReconciliationStatus,
  getVnDayUtcBounds,
  mapSavedRecord,
  normalizeVnYmd,
  sanitizeOptionalInt,
  toStoreCode,
  toStoreName,
  type RawCalendarDayRow,
  type RawDebtPaymentRow,
  type RawOrderServiceStaffRow,
  type RawPaymentOrderRow,
  type RawPendingCheckoutRow,
} from './daily-reconciliation.helpers.js';

export async function getDailyReconciliation(
  fastify: FastifyInstance,
  rawDate?: string | null
): Promise<DailyReconciliationDaySummaryDto> {
  const dateYmd = normalizeVnYmd(rawDate);
  const startDt = `${dateYmd} 00:00:00`;
  const endDt = `${dateYmd} 23:59:59`;
  const { startUtc, endUtc } = getVnDayUtcBounds(dateYmd);

  const [paymentRows, pendingCheckoutRows, savedRow, sweepsRows, cashFloatLedgerRows] = await Promise.all([
    fastify.prisma.legacy.$queryRawUnsafe<RawPaymentOrderRow[]>(
      `SELECT
         o.id AS orderId,
         o.order_number AS orderNumber,
         o.client_store_id AS storeId,
         o.order_state AS orderState,
         CAST(COALESCE(o.total_price, 0) AS SIGNED) AS orderTotalPrice,
         DATE_FORMAT(op.date_created, '%Y-%m-%d %H:%i:%s') AS paidAtStr,
         DATE_FORMAT(COALESCE(ro.actual_booking_date_start, o.booking_date_start), '%Y-%m-%d %H:%i:%s') AS bookingDateStartStr,
         DATE_FORMAT(COALESCE(ro.actual_booking_date_start, o.booking_date_start), '%Y-%m-%d') AS actualDateYmd,
         o.user_id AS customerId,
         COALESCE(NULLIF(TRIM(cu.full_name), ''), CONCAT('KH #', o.user_id)) AS customerName,
         NULLIF(TRIM(uc.phone_number), '') AS customerPhone,
         op.created_staff_id AS collectorStaffId,
         NULLIF(TRIM(su.full_name), '') AS collectorStaffName,
         NULLIF(TRIM(cvu.full_name), '') AS cvName,
         CAST(COALESCE(op.paid_cash_amount, 0) AS SIGNED) AS cashAmount,
         CAST(COALESCE(op.paid_credit_card_amount, 0) AS SIGNED) AS posAmount,
         CAST(COALESCE(op.paid_bank_transfer_amount, 0) AS SIGNED) AS bankAmount,
         CAST(COALESCE(op.tip_amount, 0) AS SIGNED) AS tipAmount,
         NULLIF(TRIM(op.paid_credit_card_transaction_id), '') AS posTransactionId,
         NULLIF(TRIM(op.paid_bank_transfer_transaction_id), '') AS bankTransactionId
       FROM order_payment op
       INNER JOIN \`order\` o ON o.id = op.order_id
       LEFT JOIN report_order ro ON ro.order_id = o.id
       LEFT JOIN user_profile cu ON cu.user_id = o.user_id
       LEFT JOIN user_contact uc ON uc.id = o.user_contact_id
       LEFT JOIN user_profile su ON su.user_id = op.created_staff_id
       LEFT JOIN user_profile cvu ON cvu.user_id = o.assigned_staff_id
       WHERE op.date_created >= ?
         AND op.date_created <= ?
         AND o.client_store_id IN (${ACTIVE_STORE_IDS.join(',')})
         AND (
           COALESCE(op.paid_cash_amount, 0) > 0
           OR COALESCE(op.paid_credit_card_amount, 0) > 0
           OR COALESCE(op.paid_bank_transfer_amount, 0) > 0
           OR COALESCE(op.tip_amount, 0) > 0
         )
       ORDER BY op.date_created DESC, op.id DESC`,
      startDt,
      endDt
    ),
    fastify.prisma.legacy.$queryRawUnsafe<RawPendingCheckoutRow[]>(
      `SELECT
         o.id AS orderId,
         o.order_number AS orderNumber,
         o.client_store_id AS storeId,
         COALESCE(NULLIF(TRIM(cu.full_name), ''), CONCAT('KH #', o.user_id)) AS customerName,
         NULLIF(TRIM(cvu.full_name), '') AS staffName,
         CAST(COALESCE(o.total_price, 0) AS SIGNED) AS estimatedTotal,
         DATE_FORMAT(COALESCE(o.date_updated, o.booking_date_start), '%Y-%m-%d %H:%i:%s') AS updatedAtStr
       FROM \`order\` o
       LEFT JOIN report_order ro ON ro.order_id = o.id
       LEFT JOIN user_profile cu ON cu.user_id = o.user_id
       LEFT JOIN user_profile cvu ON cvu.user_id = o.assigned_staff_id
       WHERE o.order_state = 'CheckOut'
         AND o.client_store_id IN (${ACTIVE_STORE_IDS.join(',')})
         AND DATE(COALESCE(ro.actual_booking_date_start, o.booking_date_start)) = ?
         AND NOT EXISTS (SELECT 1 FROM order_payment op2 WHERE op2.order_id = o.id)
       ORDER BY o.id DESC
       LIMIT 50`,
      dateYmd
    ),
    fastify.prisma.crm.crmDailyCashInReconciliation.findUnique({
      where: { reconcileDate: dateYmd },
    }),
    fastify.prisma.crm.crmStaffCashSweepRequest.findMany({
      where: {
        status: { in: ['APPROVED', 'AUTO_MATCHED'] },
        verifiedAt: { gte: startUtc, lte: endUtc },
      },
      orderBy: { id: 'desc' },
    }),
    fastify.prisma.crm.crmStaffCashLedger.findMany({
      where: {
        entryType: 'ORDER_CASH_IN',
        createdAt: { gte: startUtc, lte: endUtc },
      },
      select: { storeId: true, amount: true },
    }),
  ]);

  const orderIds = Array.from(new Set(paymentRows.map((r) => Number(r.orderId)).filter(Boolean)));
  const ccStaffMap = new Map<number, { ccInName: string | null; ccOutName: string | null }>();
  const debtMap = new Map<number, number>();
  const ovrMap = new Map<number, Record<string, unknown>>();

  if (orderIds.length > 0) {
    const placeholders = orderIds.map(() => '?').join(',');
    const keys = orderIds.map((id) => `IOS_BK_OVR:${id}`);

    const [serviceStaffRows, debtRows, ovrRows] = await Promise.all([
      fastify.prisma.legacy.$queryRawUnsafe<RawOrderServiceStaffRow[]>(
        `SELECT
           os.order_id AS orderId,
           MAX(NULLIF(TRIM(cin.full_name), '')) AS ccInName,
           MAX(NULLIF(TRIM(cout.full_name), '')) AS ccOutName
         FROM order_service os
         LEFT JOIN user_profile cin ON cin.user_id = os.check_in_staff_id
         LEFT JOIN user_profile cout ON cout.user_id = os.check_out_staff_id
         WHERE os.order_id IN (${placeholders})
         GROUP BY os.order_id`,
        ...orderIds
      ),
      fastify.prisma.legacy.$queryRawUnsafe<RawDebtPaymentRow[]>(
        `SELECT
           udp.order_id AS orderId,
           CAST(SUM(COALESCE(udp.paid_amount, 0)) AS SIGNED) AS paidAmount
         FROM user_debt_payment udp
         WHERE udp.order_id IN (${placeholders})
           AND udp.is_completed = 1
           AND udp.is_cancelled = 0
         GROUP BY udp.order_id`,
        ...orderIds
      ),
      fastify.prisma.crm.crmConfig.findMany({
        where: { key: { in: keys } },
        select: { key: true, value: true },
      }),
    ]);

    for (const row of serviceStaffRows) {
      ccStaffMap.set(Number(row.orderId), {
        ccInName: row.ccInName || null,
        ccOutName: row.ccOutName || null,
      });
    }
    for (const row of debtRows) {
      debtMap.set(Number(row.orderId), Math.round(Number(row.paidAmount || 0)));
    }
    for (const row of ovrRows) {
      const id = Number(row.key.replace('IOS_BK_OVR:', ''));
      try {
        ovrMap.set(id, JSON.parse(row.value) as Record<string, unknown>);
      } catch {
        // ignore invalid override JSON
      }
    }
  }

  const pendingOrderIds = pendingCheckoutRows.map((r) => Number(r.orderId)).filter(Boolean);
  const pendingOvrMap = new Map<number, Record<string, unknown>>();
  if (pendingOrderIds.length > 0) {
    const pKeys = pendingOrderIds.map((id) => `IOS_BK_OVR:${id}`);
    const pOvrRows = await fastify.prisma.crm.crmConfig.findMany({
      where: { key: { in: pKeys } },
      select: { key: true, value: true },
    });
    for (const row of pOvrRows) {
      const id = Number(row.key.replace('IOS_BK_OVR:', ''));
      try {
        pendingOvrMap.set(id, JSON.parse(row.value) as Record<string, unknown>);
      } catch {
        // ignore invalid JSON
      }
    }
  }

  const saved = savedRow ? mapSavedRecord(savedRow) : null;
  const checkedSet = new Set<number>(saved?.checkedOrderIds || []);

  let bankDt = 0;
  let bankEp = 0;
  let posDt = 0;
  let posEp = 0;
  let cashDt = 0;
  let cashEp = 0;

  const tipTotals: DailyReconciliationTipTotals = {
    total: 0,
    cash: 0,
    pos: 0,
    bank: 0,
    byStore: {
      dt: { total: 0, cash: 0, pos: 0, bank: 0 },
      ep: { total: 0, cash: 0, pos: 0, bank: 0 },
    },
    mixedEstimatedCount: 0,
  };

  const orders: DailyReconciliationOrderRowDto[] = paymentRows.map((r) => {
    const orderId = Number(r.orderId);
    const storeId = Number(r.storeId);
    const storeCode = toStoreCode(storeId);
    const cashAmount = Math.max(0, Math.round(Number(r.cashAmount || 0)));
    const posAmount = Math.max(0, Math.round(Number(r.posAmount || 0)));
    const bankAmount = Math.max(0, Math.round(Number(r.bankAmount || 0)));
    const tipAmount = Math.max(0, Math.round(Number(r.tipAmount || 0)));

    const tipBreakdown = resolveOrderTipBreakdown({
      cash: cashAmount,
      pos: posAmount,
      bank: bankAmount,
      tip: tipAmount,
      orderTotalPrice: Number(r.orderTotalPrice || 0),
    });

    if (storeCode === 'DT') {
      bankDt += bankAmount;
      posDt += posAmount;
      cashDt += cashAmount;
      tipTotals.byStore.dt.total += tipAmount;
      tipTotals.byStore.dt.cash += tipBreakdown.cash;
      tipTotals.byStore.dt.pos += tipBreakdown.pos;
      tipTotals.byStore.dt.bank += tipBreakdown.bank;
    } else {
      bankEp += bankAmount;
      posEp += posAmount;
      cashEp += cashAmount;
      tipTotals.byStore.ep.total += tipAmount;
      tipTotals.byStore.ep.cash += tipBreakdown.cash;
      tipTotals.byStore.ep.pos += tipBreakdown.pos;
      tipTotals.byStore.ep.bank += tipBreakdown.bank;
    }

    tipTotals.total += tipAmount;
    tipTotals.cash += tipBreakdown.cash;
    tipTotals.pos += tipBreakdown.pos;
    tipTotals.bank += tipBreakdown.bank;
    if (tipBreakdown.isEstimatedMixed) tipTotals.mixedEstimatedCount += 1;

    const ccInfo = ccStaffMap.get(orderId);
    const debtPaidAmount = debtMap.get(orderId) || 0;
    const ovr = ovrMap.get(orderId);
    const billing = (ovr?.billing as Record<string, unknown> | undefined) || undefined;

    const collectorStaffName =
      (billing?.checkOutStaffName as string | undefined) ||
      (ovr?.checkOutStaffName as string | undefined) ||
      ccInfo?.ccOutName ||
      r.collectorStaffName ||
      ccInfo?.ccInName ||
      null;

    const proofPhotoUrl =
      (billing?.posProofPhotoUrl as string | undefined) || (billing?.transferProofPhoto as string | undefined) || null;
    const tipProofPhotoUrl = (billing?.tipTransferProofPhoto as string | undefined) || null;

    return {
      orderId,
      orderNumber: r.orderNumber ? `BK-${r.orderNumber}` : `BK-${orderId}`,
      storeId,
      storeCode,
      storeName: toStoreName(storeId),
      paidAt: r.paidAtStr,
      bookingDateStart: r.bookingDateStartStr || null,
      isCrossDayBooking: Boolean(r.actualDateYmd && r.actualDateYmd !== dateYmd),
      orderState: String(r.orderState || ''),
      customerId: Number(r.customerId || 0),
      customerName: String(r.customerName || `KH #${r.customerId}`),
      customerPhone: r.customerPhone || null,
      collectorStaffId: r.collectorStaffId ? Number(r.collectorStaffId) : null,
      collectorStaffName,
      ccInName: ccInfo?.ccInName || null,
      ccOutName: ccInfo?.ccOutName || null,
      cvName: r.cvName || null,
      cashAmount,
      posAmount,
      bankAmount,
      tipAmount,
      tipBreakdown,
      serviceCash: Math.max(0, cashAmount - tipBreakdown.cash),
      servicePos: Math.max(0, posAmount - tipBreakdown.pos),
      serviceBank: Math.max(0, bankAmount - tipBreakdown.bank),
      isDebtCollection: debtPaidAmount > 0,
      debtPaidAmount,
      posTransactionId: (billing?.posTransactionId as string | undefined) || r.posTransactionId || null,
      bankTransactionId: r.bankTransactionId || null,
      proofPhotoUrl,
      tipProofPhotoUrl,
      isChecked: checkedSet.has(orderId),
    };
  });

  const pendingCheckouts: DailyReconciliationPendingCheckoutDto[] = pendingCheckoutRows.map((r) => {
    const orderId = Number(r.orderId);
    const storeId = Number(r.storeId);
    const ovr = pendingOvrMap.get(orderId);
    const billing = (ovr?.billing as Record<string, unknown> | undefined) || undefined;
    const estimatedTotal = Math.round(Number(billing?.grandTotal ?? r.estimatedTotal ?? 0));
    return {
      orderId,
      orderNumber: r.orderNumber ? `BK-${r.orderNumber}` : `BK-${orderId}`,
      storeId,
      storeCode: toStoreCode(storeId),
      customerName: String(r.customerName || 'Khách hàng'),
      staffName: (billing?.checkOutStaffName as string | undefined) || r.staffName || null,
      estimatedTotal,
      paymentMethod: (billing?.paymentMethod as string | undefined) || null,
      updatedAt: r.updatedAtStr || null,
    };
  });

  const sweeps: DailyReconciliationSweepRowDto[] = sweepsRows.map((s) => ({
    sweepId: s.id,
    referenceCode: s.referenceCode,
    staffName: s.staffName,
    storeId: s.storeId,
    amount: Math.round(Number(s.submittedAmount ?? s.requiredAmount ?? 0)),
    status: s.status,
    bankTransactionRef: s.bankTransactionRef,
    verifiedAt: s.verifiedAt ? s.verifiedAt.toISOString() : null,
    proofImageUrl: s.proofImageUrl,
  }));

  const sweepIntoVcbTotal = sweeps.reduce((sum, s) => sum + s.amount, 0);

  let walletCashDt = 0;
  let walletCashEp = 0;
  for (const ledger of cashFloatLedgerRows) {
    if (ledger.storeId === 16) walletCashEp += Number(ledger.amount || 0);
    else if (ledger.storeId === 6) walletCashDt += Number(ledger.amount || 0);
  }

  const bankTotal = bankDt + bankEp;
  const totalAll = bankTotal + posDt + posEp + cashDt + cashEp;

  return {
    date: dateYmd,
    system: {
      bank: bankTotal,
      posDt,
      posEp,
      cashDt,
      cashEp,
      totalAll,
    },
    bankByStore: {
      dt: bankDt,
      ep: bankEp,
    },
    sweepIntoVcbTotal,
    cashFloatWalletCashByStore: {
      dt: walletCashDt,
      ep: walletCashEp,
    },
    tipTotals,
    pendingCheckouts,
    sweeps,
    orders,
    saved,
  };
}

export async function getReconciliationCalendar(
  fastify: FastifyInstance,
  params?: { days?: number; endDate?: string | null }
): Promise<DailyReconciliationCalendarStatusDto[]> {
  const days = Math.min(31, Math.max(3, Number(params?.days || 14)));
  const endYmd = normalizeVnYmd(params?.endDate);
  const [ey, em, ed] = endYmd.split('-').map(Number);

  const dateList: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(ey, em - 1, ed - i));
    dateList.push(dt.toISOString().slice(0, 10));
  }

  const startYmd = dateList[0];
  const [systemDays, savedRows] = await Promise.all([
    fastify.prisma.legacy.$queryRawUnsafe<RawCalendarDayRow[]>(
      `SELECT
         DATE_FORMAT(op.date_created, '%Y-%m-%d') AS dayYmd,
         CAST(SUM(
           COALESCE(op.paid_cash_amount, 0) +
           COALESCE(op.paid_credit_card_amount, 0) +
           COALESCE(op.paid_bank_transfer_amount, 0)
         ) AS SIGNED) AS totalInflow
       FROM order_payment op
       INNER JOIN \`order\` o ON o.id = op.order_id
       WHERE op.date_created >= ?
         AND op.date_created <= ?
         AND o.client_store_id IN (${ACTIVE_STORE_IDS.join(',')})
       GROUP BY DATE_FORMAT(op.date_created, '%Y-%m-%d')`,
      `${startYmd} 00:00:00`,
      `${endYmd} 23:59:59`
    ),
    fastify.prisma.crm.crmDailyCashInReconciliation.findMany({
      where: { reconcileDate: { in: dateList } },
    }),
  ]);

  const systemByDay = new Map<string, number>();
  for (const r of systemDays) {
    systemByDay.set(String(r.dayYmd), Math.round(Number(r.totalInflow || 0)));
  }

  const savedByDay = new Map(savedRows.map((r) => [r.reconcileDate, r]));

  return dateList.map((date) => {
    const sysInflow = systemByDay.get(date) || 0;
    const saved = savedByDay.get(date);
    if (!saved) {
      return {
        date,
        status: 'PENDING',
        totalSystemInflow: sysInflow,
        totalDeltaVnd: null,
        reconciledByName: null,
        updatedAt: null,
      };
    }

    const enteredPairs = [
      saved.bankActualVnd,
      saved.posDtActualVnd,
      saved.posEpActualVnd,
      saved.cashDtActualVnd,
      saved.cashEpActualVnd,
    ];
    const hasAllActuals = enteredPairs.every((v) => v !== null && v !== undefined);
    const totalActual = enteredPairs.reduce<number>((sum, v) => sum + Number(v || 0), 0);
    const totalDeltaVnd = hasAllActuals ? totalActual - sysInflow : null;

    return {
      date,
      status: (saved.status as DailyReconciliationStatus) || 'PENDING',
      totalSystemInflow: sysInflow,
      totalDeltaVnd,
      reconciledByName: saved.reconciledByName,
      updatedAt: saved.updatedAt.toISOString(),
    };
  });
}

export async function saveDailyReconciliation(
  fastify: FastifyInstance,
  rawDate: string,
  payload: SaveDailyReconciliationPayload,
  actor: { id: number; displayName: string }
): Promise<DailyReconciliationDaySummaryDto> {
  const dateYmd = normalizeVnYmd(rawDate);
  const current = await getDailyReconciliation(fastify, dateYmd);
  const existing = current.saved;

  const bankActualVnd =
    sanitizeOptionalInt(payload.bankActualVnd) !== undefined
      ? (sanitizeOptionalInt(payload.bankActualVnd) ?? null)
      : (existing?.bankActualVnd ?? null);
  const posDtActualVnd =
    sanitizeOptionalInt(payload.posDtActualVnd) !== undefined
      ? (sanitizeOptionalInt(payload.posDtActualVnd) ?? null)
      : (existing?.posDtActualVnd ?? null);
  const posEpActualVnd =
    sanitizeOptionalInt(payload.posEpActualVnd) !== undefined
      ? (sanitizeOptionalInt(payload.posEpActualVnd) ?? null)
      : (existing?.posEpActualVnd ?? null);
  const cashDtActualVnd =
    sanitizeOptionalInt(payload.cashDtActualVnd) !== undefined
      ? (sanitizeOptionalInt(payload.cashDtActualVnd) ?? null)
      : (existing?.cashDtActualVnd ?? null);
  const cashEpActualVnd =
    sanitizeOptionalInt(payload.cashEpActualVnd) !== undefined
      ? (sanitizeOptionalInt(payload.cashEpActualVnd) ?? null)
      : (existing?.cashEpActualVnd ?? null);
  const tipCashActualVnd =
    sanitizeOptionalInt(payload.tipCashActualVnd) !== undefined
      ? (sanitizeOptionalInt(payload.tipCashActualVnd) ?? null)
      : (existing?.tipCashActualVnd ?? null);

  const bankStatementRaw =
    payload.bankStatementRaw !== undefined ? payload.bankStatementRaw : (existing?.bankStatementRaw ?? null);
  const posDtStatementRaw =
    payload.posDtStatementRaw !== undefined ? payload.posDtStatementRaw : (existing?.posDtStatementRaw ?? null);
  const posEpStatementRaw =
    payload.posEpStatementRaw !== undefined ? payload.posEpStatementRaw : (existing?.posEpStatementRaw ?? null);
  const excludedBankLineIds =
    payload.excludedBankLineIds !== undefined
      ? payload.excludedBankLineIds.map(String)
      : (existing?.excludedBankLineIds ?? []);
  const checkedOrderIds =
    payload.checkedOrderIds !== undefined
      ? Array.from(new Set(payload.checkedOrderIds.map(Number).filter(Number.isFinite)))
      : (existing?.checkedOrderIds ?? []);
  const note = payload.note !== undefined ? payload.note : (existing?.note ?? null);

  const status = computeReconciliationStatus({
    system: current.system,
    bankActualVnd,
    posDtActualVnd,
    posEpActualVnd,
    cashDtActualVnd,
    cashEpActualVnd,
    markResolved: payload.markResolved,
    note,
  });

  const now = new Date();
  const isFinalized = status === 'MATCHED' || status === 'RESOLVED';

  await fastify.prisma.crm.crmDailyCashInReconciliation.upsert({
    where: { reconcileDate: dateYmd },
    create: {
      reconcileDate: dateYmd,
      bankActualVnd,
      posDtActualVnd,
      posEpActualVnd,
      cashDtActualVnd,
      cashEpActualVnd,
      tipCashActualVnd,
      bankStatementRaw,
      posDtStatementRaw,
      posEpStatementRaw,
      excludedBankLinesJson: excludedBankLineIds,
      checkedOrderIdsJson: checkedOrderIds,
      systemSnapshotJson: current.system as unknown as object,
      status,
      note,
      reconciledByStaffId: isFinalized ? actor.id : null,
      reconciledByName: isFinalized ? actor.displayName : null,
      reconciledAt: isFinalized ? now : null,
    },
    update: {
      bankActualVnd,
      posDtActualVnd,
      posEpActualVnd,
      cashDtActualVnd,
      cashEpActualVnd,
      tipCashActualVnd,
      bankStatementRaw,
      posDtStatementRaw,
      posEpStatementRaw,
      excludedBankLinesJson: excludedBankLineIds,
      checkedOrderIdsJson: checkedOrderIds,
      systemSnapshotJson: current.system as unknown as object,
      status,
      note,
      reconciledByStaffId: isFinalized ? actor.id : (existing?.reconciledByStaffId ?? null),
      reconciledByName: isFinalized ? actor.displayName : (existing?.reconciledByName ?? null),
      reconciledAt: isFinalized ? now : existing?.reconciledAt ? new Date(existing.reconciledAt) : null,
    },
  });

  return getDailyReconciliation(fastify, dateYmd);
}
