import type { FastifyInstance } from 'fastify';
import {
  resolveDefaultCashFloatAmounts,
  type ActorCashFloatSummaryDto,
  type StaffCashLedgerItemDto,
  type StaffCashLedgerPeriod,
  type StaffCashShiftSummaryDto,
  type StaffCashWalletDto,
  type StaffCashWalletStatus,
} from '@mos-lab/shared';
import type { PrismaClient as CrmPrismaClient } from '../../generated/crm-client/index.js';
import { getCashFloatSettings } from './cash-float-config.service.js';
import { formatVnYmd, mapLedgerRow, mapSweepRow, mapWalletRow } from './cash-float-mappers.js';

export { formatVnYmd, mapLedgerRow, mapSweepRow, mapWalletRow };

export async function findWalletByStaffOrLegacyId(
  crm: CrmPrismaClient,
  lookup: { staffId?: number | null; legacyStaffId?: number | null }
) {
  const staffId = Number(lookup.staffId || 0);
  const legacyStaffId = Number(lookup.legacyStaffId || 0);
  if (staffId > 0) {
    const byStaff = await crm.crmStaffCashWallet.findUnique({ where: { staffId } });
    if (byStaff) return byStaff;
  }
  if (legacyStaffId > 0) {
    return crm.crmStaffCashWallet.findFirst({
      where: { legacyStaffId },
      orderBy: { id: 'desc' },
    });
  }
  return null;
}

export async function hasActiveCashFloatWallet(
  crm: CrmPrismaClient,
  lookup: { staffId?: number | null; legacyStaffId?: number | null }
): Promise<{ active: boolean; wallet: StaffCashWalletDto | null }> {
  const row = await findWalletByStaffOrLegacyId(crm, lookup);
  if (!row || row.status !== 'ACTIVE') {
    return { active: false, wallet: row ? mapWalletRow(row) : null };
  }
  return { active: true, wallet: mapWalletRow(row) };
}

export async function getActorCashFloatSummary(
  crm: CrmPrismaClient,
  lookup: { staffId?: number | null; legacyStaffId?: number | null }
): Promise<ActorCashFloatSummaryDto> {
  const row = await findWalletByStaffOrLegacyId(crm, lookup);
  if (!row) {
    return {
      hasWallet: false,
      isActive: false,
      status: null,
      walletId: null,
      baseFloatAmount: 0,
      sweepThresholdAmount: 0,
      currentBalance: 0,
      excessAmount: 0,
      needsSweepSoon: false,
      canDirectCounterSettle: false,
      activeSweep: null,
      overdueCount: 0,
    };
  }

  const openSweeps = await crm.crmStaffCashSweepRequest.findMany({
    where: {
      walletId: row.id,
      status: { in: ['PENDING', 'AI_VERIFIED', 'NEEDS_REVIEW', 'REJECTED', 'OVERDUE'] },
    },
    orderBy: [{ createdAt: 'desc' }],
    take: 5,
  });

  const overdueCount = openSweeps.filter((s) => s.status === 'OVERDUE').length;
  const activeSweep = openSweeps[0] ? mapSweepRow(openSweeps[0]) : null;
  const excessAmount = Math.max(0, row.currentBalance - row.baseFloatAmount);

  return {
    hasWallet: true,
    isActive: row.status === 'ACTIVE',
    status: row.status as StaffCashWalletStatus,
    walletId: row.id,
    baseFloatAmount: row.baseFloatAmount,
    sweepThresholdAmount: row.sweepThresholdAmount,
    currentBalance: row.currentBalance,
    excessAmount,
    needsSweepSoon: row.currentBalance >= row.sweepThresholdAmount || overdueCount > 0,
    canDirectCounterSettle: row.status === 'ACTIVE',
    activeSweep,
    overdueCount,
  };
}

export async function issueStaffCashWallet(
  fastify: FastifyInstance,
  input: {
    staffId: number;
    storeId?: number | null;
    baseFloatAmount?: number;
    notes?: string;
  },
  actor: { id: number; displayName: string }
): Promise<StaffCashWalletDto> {
  const staff = await fastify.prisma.crm.crmStaff.findUnique({
    where: { id: Number(input.staffId) },
    select: { id: true, displayName: true, role: true, legacyStaffId: true, staffCode: true },
  });
  if (!staff) {
    throw Object.assign(new Error('Không tìm thấy nhân sự trong hệ thống.'), { statusCode: 404 });
  }

  const settings = await getCashFloatSettings(fastify);
  const roleDefaults = resolveDefaultCashFloatAmounts(staff.role);
  const defaultBase =
    staff.role.toLowerCase() === 'cc' || staff.role.toLowerCase() === 'consultant'
      ? settings.ccBaseFloatAmount
      : settings.cvlBaseFloatAmount || roleDefaults.baseFloatAmount;
  const baseFloatAmount = Math.max(100_000, Math.round(Number(input.baseFloatAmount || defaultBase)));
  const sweepThresholdAmount = baseFloatAmount + settings.excessTriggerAmount;

  const existing = await fastify.prisma.crm.crmStaffCashWallet.findUnique({
    where: { staffId: staff.id },
  });
  if (existing && (existing.status === 'ACTIVE' || existing.status === 'PENDING_ACCEPTANCE')) {
    throw Object.assign(new Error('Nhân sự này đã được cấp ví quỹ tiền mặt.'), { statusCode: 409 });
  }

  const now = new Date();
  const wallet = existing
    ? await fastify.prisma.crm.crmStaffCashWallet.update({
        where: { id: existing.id },
        data: {
          legacyStaffId: staff.legacyStaffId,
          staffName: staff.displayName || `NV #${staff.id}`,
          staffRole: staff.role,
          staffCode: staff.staffCode || `NV${staff.legacyStaffId || staff.id}`,
          storeId: input.storeId ?? existing.storeId,
          status: 'PENDING_ACCEPTANCE',
          baseFloatAmount,
          sweepThresholdAmount,
          currentBalance: 0,
          issuedByStaffId: actor.id,
          issuedAt: now,
          acceptedAt: null,
          acceptedIp: null,
          closedAt: null,
          notes: input.notes ?? existing.notes,
        },
      })
    : await fastify.prisma.crm.crmStaffCashWallet.create({
        data: {
          staffId: staff.id,
          legacyStaffId: staff.legacyStaffId,
          staffName: staff.displayName || `NV #${staff.id}`,
          staffRole: staff.role,
          staffCode: staff.staffCode || `NV${staff.legacyStaffId || staff.id}`,
          storeId: input.storeId ?? null,
          status: 'PENDING_ACCEPTANCE',
          baseFloatAmount,
          sweepThresholdAmount,
          currentBalance: 0,
          issuedByStaffId: actor.id,
          issuedAt: now,
          notes: input.notes ?? null,
        },
      });

  return mapWalletRow(wallet);
}

export async function acceptStaffCashFloat(
  fastify: FastifyInstance,
  staffId: number,
  ip: string
): Promise<StaffCashWalletDto> {
  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    const wallet = await tx.crmStaffCashWallet.findUnique({ where: { staffId } });
    if (!wallet) {
      throw Object.assign(new Error('Bạn chưa được cấp ví quỹ tiền mặt.'), { statusCode: 404 });
    }
    if (wallet.status === 'ACTIVE') {
      return wallet;
    }
    if (wallet.status !== 'PENDING_ACCEPTANCE') {
      throw Object.assign(new Error('Ví quỹ không ở trạng thái chờ xác nhận nhận tiền.'), { statusCode: 400 });
    }

    const now = new Date();
    const issueTs = Math.floor((wallet.issuedAt?.getTime() || now.getTime()) / 1000);
    const idempotencyKey = `FLOAT_ISSUE:${wallet.id}:${issueTs}`;
    const alreadyIssued = await tx.crmStaffCashLedger.findUnique({ where: { idempotencyKey } });

    const safeAccount = wallet.storeId
      ? await tx.crmCashAccount.findUnique({ where: { code: `STORE_CHANGE_SAFE_${wallet.storeId}` } })
      : null;

    let cashFlowEntryId: number | null = null;
    if (!alreadyIssued) {
      const cf = await tx.crmCashFlowEntry.create({
        data: {
          flowType: 'OUTFLOW',
          category: 'STAFF_FLOAT_TRANSFER',
          title: `Cấp quỹ tiền mặt cá nhân cho ${wallet.staffName} (${wallet.baseFloatAmount.toLocaleString('vi-VN')}đ)`,
          description: `Xác nhận nhận quỹ gốc lần đầu trên /ios-app (IP: ${ip})`,
          amount: wallet.baseFloatAmount,
          hasVat: false,
          vatRate: 0,
          vatAmount: 0,
          totalAmount: wallet.baseFloatAmount,
          priority: 'MEDIUM',
          status: 'PAID',
          expectedDate: new Date(`${formatVnYmd(now)}T00:00:00.000Z`),
          actualDate: new Date(`${formatVnYmd(now)}T00:00:00.000Z`),
          accountId: safeAccount?.id ?? null,
          storeId: wallet.storeId,
          paymentMethod: 'CASH',
          sourceRef: idempotencyKey,
          createdByStaffId: wallet.issuedByStaffId ?? wallet.staffId,
          createdByName: wallet.staffName,
          approvedByStaffId: wallet.staffId,
          approvedByName: wallet.staffName,
        },
      });
      cashFlowEntryId = cf.id;

      await tx.crmStaffCashLedger.create({
        data: {
          walletId: wallet.id,
          staffId: wallet.staffId,
          storeId: wallet.storeId,
          entryType: 'FLOAT_ISSUE',
          amount: wallet.baseFloatAmount,
          balanceBefore: wallet.currentBalance,
          balanceAfter: wallet.currentBalance + wallet.baseFloatAmount,
          cashFlowEntryId,
          idempotencyKey,
          note: `Nhân sự xác nhận nhận đủ quỹ gốc ${wallet.baseFloatAmount.toLocaleString('vi-VN')}đ`,
          actorStaffId: wallet.staffId,
          actorStaffName: wallet.staffName,
        },
      });
    }

    return tx.crmStaffCashWallet.update({
      where: { id: wallet.id },
      data: {
        status: 'ACTIVE',
        currentBalance: alreadyIssued ? wallet.currentBalance : wallet.currentBalance + wallet.baseFloatAmount,
        acceptedAt: now,
        acceptedIp: ip.slice(0, 64),
      },
    });
  });

  return mapWalletRow(updated);
}

async function appendOrderWalletLedgerEntry(
  crm: CrmPrismaClient,
  params: {
    orderId: number;
    entryType: 'ORDER_CASH_IN' | 'ORDER_ADJUSTMENT';
    amount: number;
    idempotencyKey: string;
    note: string;
    customerName?: string | null;
    serviceCashAmount?: number | null;
    tipCashAmount?: number | null;
    staffId?: number | null;
    legacyStaffId?: number | null;
    storeId?: number | null;
    actorStaffId?: number | null;
    actorStaffName?: string | null;
  }
): Promise<boolean> {
  const delta = Math.round(Number(params.amount || 0));
  if (delta === 0 || params.orderId <= 0) return false;
  return crm.$transaction(async (tx) => {
    const existing = await tx.crmStaffCashLedger.findUnique({ where: { idempotencyKey: params.idempotencyKey } });
    if (existing) return false;
    const wallet =
      (params.staffId && (await tx.crmStaffCashWallet.findUnique({ where: { staffId: params.staffId } }))) ||
      (params.legacyStaffId &&
        (await tx.crmStaffCashWallet.findFirst({
          where: { legacyStaffId: params.legacyStaffId },
          orderBy: { id: 'desc' },
        }))) ||
      null;
    if (!wallet || wallet.status !== 'ACTIVE') return false;
    const balanceBefore = wallet.currentBalance;
    const balanceAfter = balanceBefore + delta;
    await tx.crmStaffCashWallet.update({ where: { id: wallet.id }, data: { currentBalance: balanceAfter } });
    await tx.crmStaffCashLedger.create({
      data: {
        walletId: wallet.id,
        staffId: wallet.staffId,
        storeId: params.storeId ?? wallet.storeId,
        entryType: params.entryType,
        amount: delta,
        balanceBefore,
        balanceAfter,
        orderId: params.orderId,
        customerName: params.customerName ? String(params.customerName).trim().slice(0, 120) : null,
        serviceCashAmount:
          params.serviceCashAmount !== undefined && params.serviceCashAmount !== null
            ? Math.round(Number(params.serviceCashAmount))
            : null,
        tipCashAmount:
          params.tipCashAmount !== undefined && params.tipCashAmount !== null
            ? Math.round(Number(params.tipCashAmount))
            : null,
        idempotencyKey: params.idempotencyKey,
        note: params.note,
        actorStaffId: params.actorStaffId ?? wallet.staffId,
        actorStaffName: params.actorStaffName ?? wallet.staffName,
      },
    });
    return true;
  });
}

export async function recordOrderCashIn(
  crm: CrmPrismaClient,
  params: {
    orderId: number;
    staffId?: number | null;
    legacyStaffId?: number | null;
    storeId?: number | null;
    cashAmount: number;
    customerName?: string | null;
    serviceCashAmount?: number | null;
    tipCashAmount?: number | null;
    actorStaffId?: number | null;
    actorStaffName?: string | null;
  }
): Promise<boolean> {
  const cashAmount = Math.round(Number(params.cashAmount || 0));
  if (cashAmount <= 0) return false;
  const tipCashAmount =
    params.tipCashAmount !== undefined && params.tipCashAmount !== null
      ? Math.min(cashAmount, Math.max(0, Math.round(Number(params.tipCashAmount))))
      : 0;
  const serviceCashAmount =
    params.serviceCashAmount !== undefined && params.serviceCashAmount !== null
      ? Math.max(0, Math.round(Number(params.serviceCashAmount)))
      : Math.max(0, cashAmount - tipCashAmount);
  const custSuffix = params.customerName ? ` · KH: ${String(params.customerName).trim()}` : '';
  return appendOrderWalletLedgerEntry(crm, {
    ...params,
    serviceCashAmount,
    tipCashAmount,
    entryType: 'ORDER_CASH_IN',
    amount: cashAmount,
    idempotencyKey: `ORDER_CASH_IN:${params.orderId}`,
    note: `Thu tiền mặt đơn #${params.orderId}${custSuffix} (DV ${serviceCashAmount.toLocaleString('vi-VN')}đ + Tip ${tipCashAmount.toLocaleString('vi-VN')}đ)`,
  });
}

export async function queryStaffWalletLedgersWithSummary(
  crm: CrmPrismaClient,
  walletId: number,
  currentBalance: number,
  period: StaffCashLedgerPeriod = 'since_sweep'
): Promise<{ ledgers: StaffCashLedgerItemDto[]; shiftSummary: StaffCashShiftSummaryDto }> {
  const now = new Date();
  const vnYmd = formatVnYmd(now);
  const [y, m, d] = vnYmd.split('-').map(Number);

  let sinceDate: Date | undefined;
  if (period === 'today') {
    // 00:00 UTC+7 == previous day 17:00 UTC
    sinceDate = new Date(Date.UTC(y, m - 1, d, -7, 0, 0, 0));
  } else if (period === 'month') {
    sinceDate = new Date(Date.UTC(y, m - 1, 1, -7, 0, 0, 0));
  } else {
    const latestSettled = await crm.crmStaffCashSweepRequest.findFirst({
      where: { walletId, status: { in: ['APPROVED', 'AUTO_MATCHED'] } },
      orderBy: [{ verifiedAt: 'desc' }, { id: 'desc' }],
      select: { verifiedAt: true, updatedAt: true },
    });
    if (latestSettled) {
      sinceDate = latestSettled.verifiedAt || latestSettled.updatedAt;
    }
  }

  const rows = await crm.crmStaffCashLedger.findMany({
    where: {
      walletId,
      ...(sinceDate ? { createdAt: { gte: sinceDate } } : {}),
    },
    orderBy: { id: 'desc' },
    take: 100,
  });

  const mapped = rows.map(mapLedgerRow);
  const orderRows = mapped.filter((r) => r.entryType === 'ORDER_CASH_IN');
  const serviceCashTotal = orderRows.reduce((s, r) => s + Number(r.serviceCashAmount ?? r.amount ?? 0), 0);
  const tipCashTotal = orderRows.reduce((s, r) => s + Number(r.tipCashAmount ?? 0), 0);
  const totalCashInVnd = mapped.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const totalSweepOutVnd = mapped
    .filter((r) => r.entryType === 'SWEEP_REMITTANCE')
    .reduce((s, r) => s + Math.abs(r.amount), 0);

  return {
    ledgers: mapped,
    shiftSummary: {
      period,
      cashOrderCount: orderRows.length,
      serviceCashTotal,
      tipCashTotal,
      totalCashInVnd,
      totalSweepOutVnd,
      currentBalance,
    },
  };
}

export async function recordOrderCashAdjustment(
  crm: CrmPrismaClient,
  params: {
    orderId: number;
    adjustmentId: string | number;
    staffId?: number | null;
    legacyStaffId?: number | null;
    storeId?: number | null;
    deltaCash: number;
    note?: string;
    actorStaffId?: number | null;
    actorStaffName?: string | null;
  }
): Promise<boolean> {
  return appendOrderWalletLedgerEntry(crm, {
    ...params,
    entryType: 'ORDER_ADJUSTMENT',
    amount: params.deltaCash,
    idempotencyKey: `ORDER_ADJUSTMENT:${params.orderId}:${String(params.adjustmentId)}`,
    note: params.note || `Điều chỉnh tiền mặt sau checkout đơn #${params.orderId}`,
  });
}

export async function syncPostCheckoutAdjustmentCashFloat(
  crm: CrmPrismaClient,
  params: {
    orderId: number;
    adjustmentId: string;
    previousCheckOutStaffId: number;
    targetCheckOutStaffId: number;
    previousCashAmount: number;
    nextCashAmount: number;
    reason?: string;
    actorStaffId?: number;
    actorStaffName?: string;
  }
): Promise<void> {
  const prevCash = Math.round(Number(params.previousCashAmount || 0));
  const nextCash = Math.round(Number(params.nextCashAmount || 0));
  if (params.targetCheckOutStaffId === params.previousCheckOutStaffId) {
    const cashDelta = nextCash - prevCash;
    if (cashDelta !== 0) {
      await recordOrderCashAdjustment(crm, {
        orderId: params.orderId,
        adjustmentId: params.adjustmentId,
        legacyStaffId: params.targetCheckOutStaffId,
        deltaCash: cashDelta,
        note: params.reason || `Điều chỉnh tiền mặt sau checkout đơn #${params.orderId}`,
        actorStaffId: params.actorStaffId,
        actorStaffName: params.actorStaffName,
      });
    }
    return;
  }
  if (prevCash > 0) {
    await recordOrderCashAdjustment(crm, {
      orderId: params.orderId,
      adjustmentId: `${params.adjustmentId}-out`,
      legacyStaffId: params.previousCheckOutStaffId,
      deltaCash: -prevCash,
      note: params.reason || `Chuyển người thu đơn #${params.orderId}`,
      actorStaffId: params.actorStaffId,
      actorStaffName: params.actorStaffName,
    });
  }
  if (nextCash > 0) {
    await recordOrderCashAdjustment(crm, {
      orderId: params.orderId,
      adjustmentId: `${params.adjustmentId}-in`,
      legacyStaffId: params.targetCheckOutStaffId,
      deltaCash: nextCash,
      note: params.reason || `Nhận người thu đơn #${params.orderId}`,
      actorStaffId: params.actorStaffId,
      actorStaffName: params.actorStaffName,
    });
  }
}

export async function recordWalletAuditAdjustment(
  fastify: FastifyInstance,
  walletId: number,
  input: { deltaAmount: number; note: string },
  actor: { id: number; displayName: string }
): Promise<StaffCashWalletDto> {
  const delta = Math.round(Number(input.deltaAmount || 0));
  if (delta === 0) {
    throw Object.assign(new Error('Số tiền điều chỉnh kiểm kê phải khác 0.'), { statusCode: 400 });
  }
  const note = String(input.note || '').trim();
  if (!note) {
    throw Object.assign(new Error('Vui lòng nhập lý do kiểm kê quỹ.'), { statusCode: 400 });
  }

  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    const wallet = await tx.crmStaffCashWallet.findUnique({ where: { id: walletId } });
    if (!wallet) {
      throw Object.assign(new Error('Không tìm thấy ví quỹ.'), { statusCode: 404 });
    }
    const balanceBefore = wallet.currentBalance;
    const balanceAfter = balanceBefore + delta;
    if (balanceAfter < 0) {
      throw Object.assign(new Error('Số dư sau điều chỉnh không thể âm.'), { statusCode: 400 });
    }

    await tx.crmStaffCashLedger.create({
      data: {
        walletId: wallet.id,
        staffId: wallet.staffId,
        storeId: wallet.storeId,
        entryType: 'AUDIT_ADJUSTMENT',
        amount: delta,
        balanceBefore,
        balanceAfter,
        idempotencyKey: `AUDIT_ADJUSTMENT:${wallet.id}:${Date.now()}`,
        note,
        actorStaffId: actor.id,
        actorStaffName: actor.displayName,
      },
    });

    return tx.crmStaffCashWallet.update({
      where: { id: wallet.id },
      data: { currentBalance: balanceAfter },
    });
  });

  return mapWalletRow(updated);
}

export async function closeAndReturnStaffWallet(
  fastify: FastifyInstance,
  walletId: number,
  input: { returnedAmount?: number; note?: string },
  actor: { id: number; displayName: string }
): Promise<StaffCashWalletDto> {
  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    const wallet = await tx.crmStaffCashWallet.findUnique({ where: { id: walletId } });
    if (!wallet) {
      throw Object.assign(new Error('Không tìm thấy ví quỹ.'), { statusCode: 404 });
    }
    if (wallet.status === 'CLOSED') {
      return wallet;
    }

    const returned = Math.max(0, Math.round(Number(input.returnedAmount ?? wallet.currentBalance)));
    const now = new Date();
    const idempotencyKey = `FLOAT_RETURN:${wallet.id}:${Math.floor(now.getTime() / 1000)}`;

    if (returned > 0) {
      const cf = await tx.crmCashFlowEntry.create({
        data: {
          flowType: 'INFLOW',
          category: 'STAFF_FLOAT_TRANSFER',
          title: `Thu hồi quỹ tiền mặt từ ${wallet.staffName} (${returned.toLocaleString('vi-VN')}đ)`,
          description: input.note || 'Thu hồi quỹ khi tất toán / nghỉ việc',
          amount: returned,
          hasVat: false,
          vatRate: 0,
          vatAmount: 0,
          totalAmount: returned,
          priority: 'HIGH',
          status: 'COLLECTED',
          expectedDate: new Date(`${formatVnYmd(now)}T00:00:00.000Z`),
          actualDate: new Date(`${formatVnYmd(now)}T00:00:00.000Z`),
          storeId: wallet.storeId,
          paymentMethod: 'CASH',
          sourceRef: idempotencyKey,
          createdByStaffId: actor.id,
          createdByName: actor.displayName,
          approvedByStaffId: actor.id,
          approvedByName: actor.displayName,
        },
      });

      await tx.crmStaffCashLedger.create({
        data: {
          walletId: wallet.id,
          staffId: wallet.staffId,
          storeId: wallet.storeId,
          entryType: 'FLOAT_RETURN',
          amount: -returned,
          balanceBefore: wallet.currentBalance,
          balanceAfter: Math.max(0, wallet.currentBalance - returned),
          cashFlowEntryId: cf.id,
          idempotencyKey,
          note: input.note || 'Thu hồi quỹ tiền mặt khi đóng ví',
          actorStaffId: actor.id,
          actorStaffName: actor.displayName,
        },
      });
    }

    return tx.crmStaffCashWallet.update({
      where: { id: wallet.id },
      data: {
        status: 'CLOSED',
        currentBalance: Math.max(0, wallet.currentBalance - returned),
        closedAt: now,
        notes: input.note || wallet.notes,
      },
    });
  });

  return mapWalletRow(updated);
}
