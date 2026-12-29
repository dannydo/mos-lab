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
  services: {
    id: number;
    name: string;
    serviceType: string | null;
    usageType: string | null;
    transactionId: number | null;
  }[];
}

export interface LocaCareReport {
  customer: { id: number; name: string };
  reportDate: string;
  wallets: LocaCareWalletReport[];
  purchases: LocaCarePurchase[];
  sourceNotes: LocaCareSourceNote[];
  bookings: LocaCareBooking[];
  limits: { ledger: boolean; purchases: boolean; notes: boolean; bookings: boolean };
}
