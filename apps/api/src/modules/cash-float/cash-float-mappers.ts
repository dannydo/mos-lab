import type {
  StaffCashLedgerItemDto,
  StaffCashSweepRequestDto,
  StaffCashWalletDto,
  StaffCashWalletStatus,
} from '@mos-lab/shared';
import { buildDynamicVietQrUrl } from './cash-float-config.service.js';

export function formatVnYmd(date: Date = new Date()): string {
  const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(vnMs).toISOString().slice(0, 10);
}

export function mapWalletRow(row: {
  id: number;
  staffId: number;
  legacyStaffId: number | null;
  staffName: string;
  staffRole: string;
  staffCode: string | null;
  storeId: number | null;
  status: string;
  baseFloatAmount: number;
  sweepThresholdAmount: number;
  currentBalance: number;
  issuedByStaffId: number | null;
  issuedAt: Date | null;
  acceptedAt: Date | null;
  closedAt: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}): StaffCashWalletDto {
  return {
    id: row.id,
    staffId: row.staffId,
    legacyStaffId: row.legacyStaffId,
    staffName: row.staffName,
    staffRole: row.staffRole,
    staffCode: row.staffCode,
    storeId: row.storeId,
    status: row.status as StaffCashWalletStatus,
    baseFloatAmount: row.baseFloatAmount,
    sweepThresholdAmount: row.sweepThresholdAmount,
    currentBalance: row.currentBalance,
    excessAmount: Math.max(0, row.currentBalance - row.baseFloatAmount),
    issuedByStaffId: row.issuedByStaffId,
    issuedAt: row.issuedAt ? row.issuedAt.toISOString() : null,
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapLedgerRow(row: {
  id: number;
  walletId: number;
  staffId: number;
  storeId: number | null;
  entryType: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  orderId: number | null;
  customerName?: string | null;
  serviceCashAmount?: number | null;
  tipCashAmount?: number | null;
  sweepRequestId: number | null;
  cashFlowEntryId: number | null;
  idempotencyKey: string;
  note: string | null;
  actorStaffId: number | null;
  actorStaffName: string | null;
  createdAt: Date;
}): StaffCashLedgerItemDto {
  return {
    id: row.id,
    walletId: row.walletId,
    staffId: row.staffId,
    storeId: row.storeId,
    entryType: row.entryType as StaffCashLedgerItemDto['entryType'],
    amount: row.amount,
    balanceBefore: row.balanceBefore,
    balanceAfter: row.balanceAfter,
    orderId: row.orderId,
    customerName: row.customerName ?? null,
    serviceCashAmount: row.serviceCashAmount ?? null,
    tipCashAmount: row.tipCashAmount ?? null,
    sweepRequestId: row.sweepRequestId,
    cashFlowEntryId: row.cashFlowEntryId,
    idempotencyKey: row.idempotencyKey,
    note: row.note,
    actorStaffId: row.actorStaffId,
    actorStaffName: row.actorStaffName,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapSweepRow(row: {
  id: number;
  walletId: number;
  staffId: number;
  staffName: string;
  storeId: number | null;
  triggerType: string;
  referenceCode: string;
  targetBankAccountId: number | null;
  targetBankCode: string | null;
  targetAccountNumber: string | null;
  targetAccountName: string | null;
  snapshotBalance: number;
  requiredAmount: number;
  submittedAmount: number | null;
  dueAt: Date;
  status: string;
  proofImageUrl: string | null;
  bankTransactionRef: string | null;
  aiVerificationJson: unknown;
  verifiedByStaffId: number | null;
  verifiedByStaffName: string | null;
  verifiedAt: Date | null;
  rejectionReason: string | null;
  reminderCount: number;
  lastRemindedAt: Date | null;
  escalatedAt: Date | null;
  finalEscalatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): StaffCashSweepRequestDto {
  return {
    id: row.id,
    walletId: row.walletId,
    staffId: row.staffId,
    staffName: row.staffName,
    storeId: row.storeId,
    triggerType: row.triggerType as StaffCashSweepRequestDto['triggerType'],
    referenceCode: row.referenceCode,
    targetBankAccountId: row.targetBankAccountId,
    targetBankCode: row.targetBankCode,
    targetAccountNumber: row.targetAccountNumber,
    targetAccountName: row.targetAccountName,
    vietQrUrl: buildDynamicVietQrUrl({
      bankCode: row.targetBankCode,
      accountNumber: row.targetAccountNumber,
      accountName: row.targetAccountName,
      amount: row.requiredAmount,
      referenceCode: row.referenceCode,
    }),
    snapshotBalance: row.snapshotBalance,
    requiredAmount: row.requiredAmount,
    submittedAmount: row.submittedAmount,
    dueAt: row.dueAt.toISOString(),
    status: row.status as StaffCashSweepRequestDto['status'],
    proofImageUrl: row.proofImageUrl,
    bankTransactionRef: row.bankTransactionRef,
    aiVerification: (row.aiVerificationJson as StaffCashSweepRequestDto['aiVerification']) || null,
    verifiedByStaffId: row.verifiedByStaffId,
    verifiedByStaffName: row.verifiedByStaffName,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    rejectionReason: row.rejectionReason,
    reminderCount: row.reminderCount,
    lastRemindedAt: row.lastRemindedAt ? row.lastRemindedAt.toISOString() : null,
    escalatedAt: row.escalatedAt ? row.escalatedAt.toISOString() : null,
    finalEscalatedAt: row.finalEscalatedAt ? row.finalEscalatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/** Builds an Excel-friendly UTF-8 BOM CSV string. */
export function buildCsvWithBom(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}
