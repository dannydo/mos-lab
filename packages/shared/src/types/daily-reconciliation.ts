export type DailyReconciliationStatus = 'PENDING' | 'MATCHED' | 'MISMATCH' | 'RESOLVED';

export type ReconciliationChannelKey = 'bank' | 'pos_dt' | 'pos_ep' | 'cash_dt' | 'cash_ep';

export interface OrderTipChannelBreakdown {
  cash: number;
  pos: number;
  bank: number;
  isEstimatedMixed: boolean;
}

export interface DailyReconciliationOrderRowDto {
  orderId: number;
  orderNumber: string;
  storeId: number;
  storeCode: 'DT' | 'EP';
  storeName: string;
  paidAt: string;
  bookingDateStart: string | null;
  isCrossDayBooking: boolean;
  orderState: string;
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  collectorStaffId: number | null;
  collectorStaffName: string | null;
  ccInName: string | null;
  ccOutName: string | null;
  cvName: string | null;
  cashAmount: number;
  posAmount: number;
  bankAmount: number;
  tipAmount: number;
  tipBreakdown: OrderTipChannelBreakdown;
  serviceCash: number;
  servicePos: number;
  serviceBank: number;
  isDebtCollection: boolean;
  debtPaidAmount: number;
  posTransactionId: string | null;
  bankTransactionId: string | null;
  proofPhotoUrl: string | null;
  tipProofPhotoUrl: string | null;
  isChecked: boolean;
}

export interface DailyReconciliationSweepRowDto {
  sweepId: number;
  referenceCode: string;
  staffName: string;
  storeId: number | null;
  amount: number;
  status: string;
  bankTransactionRef: string | null;
  verifiedAt: string | null;
  proofImageUrl: string | null;
}

export interface DailyReconciliationPendingCheckoutDto {
  orderId: number;
  orderNumber: string;
  storeId: number;
  storeCode: 'DT' | 'EP';
  customerName: string;
  staffName: string | null;
  estimatedTotal: number;
  paymentMethod: string | null;
  updatedAt: string | null;
}

export interface DailyReconciliationSavedRecordDto {
  date: string;
  bankActualVnd: number | null;
  posDtActualVnd: number | null;
  posEpActualVnd: number | null;
  cashDtActualVnd: number | null;
  cashEpActualVnd: number | null;
  tipCashActualVnd: number | null;
  bankStatementRaw: string | null;
  posDtStatementRaw: string | null;
  posEpStatementRaw: string | null;
  excludedBankLineIds: string[];
  checkedOrderIds: number[];
  status: DailyReconciliationStatus;
  note: string | null;
  reconciledByStaffId: number | null;
  reconciledByName: string | null;
  reconciledAt: string | null;
  updatedAt: string;
}

export interface DailyReconciliationSystemTotals {
  bank: number;
  posDt: number;
  posEp: number;
  cashDt: number;
  cashEp: number;
  totalAll: number;
}

export interface DailyReconciliationTipTotals {
  total: number;
  cash: number;
  pos: number;
  bank: number;
  byStore: {
    dt: { total: number; cash: number; pos: number; bank: number };
    ep: { total: number; cash: number; pos: number; bank: number };
  };
  mixedEstimatedCount: number;
}

export interface DailyReconciliationDaySummaryDto {
  date: string;
  system: DailyReconciliationSystemTotals;
  bankByStore: {
    dt: number;
    ep: number;
  };
  sweepIntoVcbTotal: number;
  cashFloatWalletCashByStore: {
    dt: number;
    ep: number;
  };
  tipTotals: DailyReconciliationTipTotals;
  pendingCheckouts: DailyReconciliationPendingCheckoutDto[];
  sweeps: DailyReconciliationSweepRowDto[];
  orders: DailyReconciliationOrderRowDto[];
  saved: DailyReconciliationSavedRecordDto | null;
}

export interface DailyReconciliationCalendarStatusDto {
  date: string;
  status: DailyReconciliationStatus;
  totalSystemInflow: number;
  totalDeltaVnd: number | null;
  reconciledByName: string | null;
  updatedAt: string | null;
}

export interface SaveDailyReconciliationPayload {
  bankActualVnd?: number | null;
  posDtActualVnd?: number | null;
  posEpActualVnd?: number | null;
  cashDtActualVnd?: number | null;
  cashEpActualVnd?: number | null;
  tipCashActualVnd?: number | null;
  bankStatementRaw?: string | null;
  posDtStatementRaw?: string | null;
  posEpStatementRaw?: string | null;
  excludedBankLineIds?: string[];
  checkedOrderIds?: number[];
  markResolved?: boolean;
  note?: string | null;
}
