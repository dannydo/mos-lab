export const CC_BASE_FLOAT_VND = 500_000;
export const CVL_BASE_FLOAT_VND = 1_000_000;
export const CASH_FLOAT_EXCESS_TRIGGER_VND = 1_000_000;
export const STORE_CHANGE_SAFE_TARGET_VND = 1_000_000;
export const SWEEP_DUE_HOUR_VN = 21;

export type StaffCashWalletStatus = 'PENDING_ACCEPTANCE' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED';

export type StaffCashLedgerEntryType =
  'FLOAT_ISSUE' | 'ORDER_CASH_IN' | 'ORDER_ADJUSTMENT' | 'SWEEP_REMITTANCE' | 'AUDIT_ADJUSTMENT' | 'FLOAT_RETURN';

export type StaffCashSweepTriggerType = 'THRESHOLD_2M' | 'MONTH_END' | 'EARLY_VOLUNTARY' | 'OFFBOARDING';

export type StaffCashSweepStatus =
  'PENDING' | 'AI_VERIFIED' | 'NEEDS_REVIEW' | 'APPROVED' | 'AUTO_MATCHED' | 'REJECTED' | 'OVERDUE' | 'CANCELLED';

export interface StaffCashAiVerificationResult {
  verified: boolean;
  fallbackReason?: string;
  recipientAccountNumber?: string | null;
  recipientBankName?: string | null;
  amountVnd?: number | null;
  transferContent?: string | null;
  transactionRef?: string | null;
  transferTimestamp?: string | null;
  confidence?: number;
  notes?: string;
  checks: {
    accountMatched: boolean;
    amountMatched: boolean;
    referenceMatched: boolean;
    transactionRefPresent: boolean;
  };
}

export interface StaffCashWalletDto {
  id: number;
  staffId: number;
  legacyStaffId: number | null;
  staffName: string;
  staffRole: string;
  staffCode: string | null;
  storeId: number | null;
  status: StaffCashWalletStatus;
  baseFloatAmount: number;
  sweepThresholdAmount: number;
  currentBalance: number;
  excessAmount: number;
  issuedByStaffId: number | null;
  issuedAt: string | null;
  acceptedAt: string | null;
  closedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffCashLedgerItemDto {
  id: number;
  walletId: number;
  staffId: number;
  storeId: number | null;
  entryType: StaffCashLedgerEntryType;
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
  createdAt: string;
}

export type StaffCashLedgerPeriod = 'since_sweep' | 'today' | 'month';

export interface StaffCashShiftSummaryDto {
  period: StaffCashLedgerPeriod;
  cashOrderCount: number;
  serviceCashTotal: number;
  tipCashTotal: number;
  totalCashInVnd: number;
  totalSweepOutVnd: number;
  currentBalance: number;
}

export interface StaffCashSweepRequestDto {
  id: number;
  walletId: number;
  staffId: number;
  staffName: string;
  storeId: number | null;
  triggerType: StaffCashSweepTriggerType;
  referenceCode: string;
  targetBankAccountId: number | null;
  targetBankCode: string | null;
  targetAccountNumber: string | null;
  targetAccountName: string | null;
  vietQrUrl: string;
  snapshotBalance: number;
  requiredAmount: number;
  submittedAmount: number | null;
  dueAt: string;
  status: StaffCashSweepStatus;
  proofImageUrl: string | null;
  bankTransactionRef: string | null;
  aiVerification: StaffCashAiVerificationResult | null;
  verifiedByStaffId: number | null;
  verifiedByStaffName: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  reminderCount: number;
  lastRemindedAt: string | null;
  escalatedAt: string | null;
  finalEscalatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffCashFloatSettingsDto {
  targetBankAccountId: number | null;
  targetBankCode: string;
  targetAccountNumber: string;
  targetAccountName: string;
  ccBaseFloatAmount: number;
  cvlBaseFloatAmount: number;
  excessTriggerAmount: number;
  storeChangeSafeTarget: number;
  webhookEnabled: boolean;
  proofChatSpaceId?: string | null;
}

export interface ActorCashFloatSummaryDto {
  hasWallet: boolean;
  isActive: boolean;
  status: StaffCashWalletStatus | null;
  walletId: number | null;
  baseFloatAmount: number;
  sweepThresholdAmount: number;
  currentBalance: number;
  excessAmount: number;
  needsSweepSoon: boolean;
  canDirectCounterSettle: boolean;
  activeSweep: StaffCashSweepRequestDto | null;
  overdueCount: number;
}

export interface StaffCashFloatOverviewDto {
  totalIssuedFloatVnd: number;
  totalCashHeldVnd: number;
  totalExcessPendingVnd: number;
  activeWalletCount: number;
  pendingAcceptanceCount: number;
  openSweepCount: number;
  aiVerifiedQueueCount: number;
  overdueSweepCount: number;
  storeSafesCount: number;
  totalStoreSafeBalanceVnd: number;
}

export interface PosSlipAuditItemDto {
  orderId: number;
  orderNumber: string;
  bookingDateStart: string | null;
  storeId: number | null;
  customerName: string;
  staffId: number;
  staffName: string;
  posAmount: number;
  totalAmount: number;
  posProofPhotoUrl: string | null;
  posTransactionId: string | null;
  orderState: string;
}

export interface BankTransferWebhookPayload {
  transactionRef?: string;
  referenceId?: string;
  id?: string | number;
  amount?: number;
  transferAmount?: number;
  content?: string;
  description?: string;
  accountNumber?: string;
  bankCode?: string;
  gateway?: string;
  transactionDate?: string;
  when?: string;
}

export function resolveDefaultCashFloatAmounts(roleOrTier?: string | null): {
  baseFloatAmount: number;
  sweepThresholdAmount: number;
} {
  const normalized = String(roleOrTier || '')
    .trim()
    .toLowerCase();
  const baseFloatAmount = normalized === 'cc' || normalized === 'consultant' ? CC_BASE_FLOAT_VND : CVL_BASE_FLOAT_VND;
  return {
    baseFloatAmount,
    sweepThresholdAmount: baseFloatAmount + CASH_FLOAT_EXCESS_TRIGGER_VND,
  };
}

export function buildCashSweepReferenceCode(staffCodeOrId: string | number, dateVnYmd: string, seq = 1): string {
  const rawCode = String(staffCodeOrId || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const code = rawCode || 'NV0';
  const parts = String(dateVnYmd || '').split('-');
  const ddmm = parts.length === 3 ? `${parts[2]}${parts[1]}` : '0000';
  const suffix = seq > 1 ? ` S${seq}` : '';
  return `WINGS NOPQUY ${code} ${ddmm}${suffix}`;
}
