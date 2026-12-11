import type {
  DailyReconciliationDaySummaryDto,
  DailyReconciliationSavedRecordDto,
  DailyReconciliationStatus,
} from '@mos-lab/shared';

export const ACTIVE_STORE_IDS = [6, 16] as const;

export interface RawPaymentOrderRow {
  orderId: number;
  orderNumber: number | null;
  storeId: number;
  orderState: string | null;
  orderTotalPrice: number;
  paidAtStr: string;
  bookingDateStartStr: string | null;
  actualDateYmd: string | null;
  customerId: number;
  customerName: string | null;
  customerPhone: string | null;
  collectorStaffId: number | null;
  collectorStaffName: string | null;
  cvName: string | null;
  cashAmount: number;
  posAmount: number;
  bankAmount: number;
  tipAmount: number;
  posTransactionId: string | null;
  bankTransactionId: string | null;
}

export interface RawOrderServiceStaffRow {
  orderId: number;
  ccInName: string | null;
  ccOutName: string | null;
}

export interface RawDebtPaymentRow {
  orderId: number;
  paidAmount: number;
}

export interface RawPendingCheckoutRow {
  orderId: number;
  orderNumber: number | null;
  storeId: number;
  customerName: string | null;
  staffName: string | null;
  estimatedTotal: number;
  updatedAtStr: string | null;
}

export interface RawCalendarDayRow {
  dayYmd: string;
  totalInflow: number;
}

export function getTodayVnYmd(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export function normalizeVnYmd(raw?: string | null): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  return getTodayVnYmd();
}

export function getVnDayUtcBounds(dateYmd: string): { startUtc: Date; endUtc: Date } {
  const [y, m, d] = dateYmd.split('-').map(Number);
  const startUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - 7 * 60 * 60 * 1000);
  const endUtc = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - 7 * 60 * 60 * 1000);
  return { startUtc, endUtc };
}

export function toStoreCode(storeId: number): 'DT' | 'EP' {
  return Number(storeId) === 16 ? 'EP' : 'DT';
}

export function toStoreName(storeId: number): string {
  return Number(storeId) === 16 ? 'Estella Place' : 'Đề Thám';
}

export function sanitizeOptionalInt(val: unknown): number | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.round(num));
}

export function computeReconciliationStatus(params: {
  system: DailyReconciliationDaySummaryDto['system'];
  bankActualVnd: number | null;
  posDtActualVnd: number | null;
  posEpActualVnd: number | null;
  cashDtActualVnd: number | null;
  cashEpActualVnd: number | null;
  markResolved?: boolean;
  note?: string | null;
}): DailyReconciliationStatus {
  if (params.markResolved && String(params.note || '').trim().length > 0) {
    return 'RESOLVED';
  }

  const pairs: Array<[number, number | null]> = [
    [params.system.bank, params.bankActualVnd],
    [params.system.posDt, params.posDtActualVnd],
    [params.system.posEp, params.posEpActualVnd],
    [params.system.cashDt, params.cashDtActualVnd],
    [params.system.cashEp, params.cashEpActualVnd],
  ];

  const anyEntered = pairs.some(([, actual]) => actual !== null && actual !== undefined);
  if (!anyEntered) return 'PENDING';

  const anyMismatch = pairs.some(
    ([sys, actual]) => actual !== null && actual !== undefined && Math.round(actual) !== Math.round(sys)
  );
  if (anyMismatch) return 'MISMATCH';

  const allEntered = pairs.every(([, actual]) => actual !== null && actual !== undefined);
  return allEntered ? 'MATCHED' : 'PENDING';
}

export function mapSavedRecord(row: {
  reconcileDate: string;
  bankActualVnd: number | null;
  posDtActualVnd: number | null;
  posEpActualVnd: number | null;
  cashDtActualVnd: number | null;
  cashEpActualVnd: number | null;
  tipCashActualVnd: number | null;
  bankStatementRaw: string | null;
  posDtStatementRaw: string | null;
  posEpStatementRaw: string | null;
  excludedBankLinesJson: unknown;
  checkedOrderIdsJson: unknown;
  status: string;
  note: string | null;
  reconciledByStaffId: number | null;
  reconciledByName: string | null;
  reconciledAt: Date | null;
  updatedAt: Date;
}): DailyReconciliationSavedRecordDto {
  const excludedBankLineIds = Array.isArray(row.excludedBankLinesJson) ? row.excludedBankLinesJson.map(String) : [];
  const checkedOrderIds = Array.isArray(row.checkedOrderIdsJson)
    ? row.checkedOrderIdsJson.map(Number).filter(Number.isFinite)
    : [];

  return {
    date: row.reconcileDate,
    bankActualVnd: row.bankActualVnd,
    posDtActualVnd: row.posDtActualVnd,
    posEpActualVnd: row.posEpActualVnd,
    cashDtActualVnd: row.cashDtActualVnd,
    cashEpActualVnd: row.cashEpActualVnd,
    tipCashActualVnd: row.tipCashActualVnd,
    bankStatementRaw: row.bankStatementRaw,
    posDtStatementRaw: row.posDtStatementRaw,
    posEpStatementRaw: row.posEpStatementRaw,
    excludedBankLineIds,
    checkedOrderIds,
    status: (row.status as DailyReconciliationStatus) || 'PENDING',
    note: row.note,
    reconciledByStaffId: row.reconciledByStaffId,
    reconciledByName: row.reconciledByName,
    reconciledAt: row.reconciledAt ? row.reconciledAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}
