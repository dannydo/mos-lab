export interface LocaCareCounts {
  normal: number;
  refill: number;
}

export interface LocaCareWalletSnapshot extends LocaCareCounts {
  expiresOn: string | null;
}

export interface LocaCareSourceNote {
  id: number;
  bookingId: number | null;
  text: string;
  author: string;
  createdAt: string | null;
}

export interface LocaCareNoteBalance extends LocaCareWalletSnapshot {
  source: LocaCareSourceNote;
}

export interface LocaCarePurchase {
  id: number;
  bookingId: number;
  purchasedOn: string;
  serviceName: string;
  packageKey: string | null;
  quantity: number | null;
  serviceId?: number;
  serviceGroup?: string;
  normal?: number | null;
  refill?: number | null;
  catalogValidityDays: number | null;
}

export interface LocaCareLedgerEvent {
  id: string;
  at: string;
  kind: 'CREDIT' | 'USE' | 'CHANGE' | 'CANCEL';
  normalDelta: number;
  refillDelta: number;
  remaining: LocaCareCounts | null;
  bookingId: number | null;
  sourceId: number | null;
  serviceName: string | null;
  serviceType: string | null;
  bookingState: string | null;
}

export interface LocaCareLedgerPhase {
  startsAt: string;
  events: LocaCareLedgerEvent[];
}

export interface LocaCareWalletReport {
  id: number;
  serviceName: string;
  packageKey: string | null;
  serviceGroup: string;
  serviceId?: number;
  createdOn?: string | null;
  audit?: LocaCareAudit;
  recorded: LocaCareWalletSnapshot;
  noteBalance: LocaCareNoteBalance | null;
  ledgerRemaining: LocaCareCounts | null;
  phases: LocaCareLedgerPhase[];
  issues: ('INCOMPLETE_LEDGER' | 'BALANCE_MISMATCH' | 'NOTE_MISMATCH' | 'HSD_NOTE_MISMATCH')[];
}

export interface LocaCareBooking {
  id: number;
  at: string | null;
  state: string | null;
  note: string | null;
  staff?: string | null;
  services: {
    serviceId?: number;
    group?: string | null;
    paid?: number;
    balancePaid?: number;
    promo?: string | null;
    walletId?: number | null;
    creditedOn?: string | null;
    id: number;
    name: string;
    serviceType: string | null;
    usageType: string | null;
    transactionId: number | null;
  }[];
}

export interface LocaCareStatus {
  customerId: number;
  matched: boolean;
  revision: string;
}

export interface LocaCareTicket {
  id: number;
  bookingId: number;
  state: string;
  expiresOn: string | null;
  usedOn: string | null;
  targetBookingId: number | null;
  usedByOther: boolean;
}

export interface LocaCareReport {
  status?: LocaCareStatus;
  buddyTickets?: LocaCareTicket[];
  customer: { id: number; name: string; phone?: string };
  unresolved?: { bookingId: number; reason: string }[];
  reportDate: string;
  wallets: LocaCareWalletReport[];
  purchases: LocaCarePurchase[];
  sourceNotes: LocaCareSourceNote[];
  bookings: LocaCareBooking[];
  limits: { ledger: boolean; purchases: boolean; notes: boolean; bookings: boolean };
}

export const locaCareUses = {
  NEW: 'Nối mới · −1N',
  REFILL: 'Dặm / hỗ trợ dặm trễ · −1R',
  TWO_REFILLS: 'Đổi hai lần dặm · −2R',
  RETAIL: 'Đi lẻ · +21 ngày',
  PROMO: 'Promo thay lượt · +21 ngày',
  CARD: 'Dùng thẻ riêng · +21 ngày',
  CONVERT: 'Đổi thẻ thành 1N · +1 tháng',
  NONE: 'Không dùng combo / bảo hành',
} as const;
export type LocaCareUse = keyof typeof locaCareUses;
export const locaCardKinds = ['Gift Card', 'Duo Ticket', 'Buddy Ticket', 'Voucher', 'Voucher mi dưới 550K'] as const;
export type LocaCardKind = (typeof locaCardKinds)[number];

export interface LocaCareDecision {
  walletId: number;
  bookingId: number;
  use?: LocaCareUse;
  from?: 'OLD' | 'NEW';
  months?: number;
  giftNormal?: number;
  giftRefill?: number;
  reserveDays?: number;
  card?: LocaCardKind;
  issued?: number;
  closing?: LocaCareWalletSnapshot;
}

export interface LocaCareAuditLine {
  bookingId: number;
  day: string;
  staff: string | null;
  service: string;
  purchase: string | null;
  mode: string;
  use: LocaCareUse | null;
  from?: 'OLD' | 'NEW';
  months: number | null;
  giftNormal: number;
  giftRefill: number;
  card?: LocaCardKind;
  issued: number;
  change: string;
  formula: string;
  after: LocaCareWalletSnapshot | null;
  note: LocaCareNoteBalance | null;
  problems: string[];
  differences: string[];
  confirmed: boolean;
  buddy?: {
    issued: number;
    usedByOther: number;
    mother: boolean;
    remaining: number;
    expiresOn: string | null;
    verified: boolean;
  };
}
export interface LocaCareAudit {
  lines: LocaCareAuditLine[];
  result: LocaCareWalletSnapshot | null;
  needsReview: boolean;
  differences: string[];
  benefits: { kind: LocaCardKind; count: number; issuedOn: string; expiresOn: string | null }[];
}
