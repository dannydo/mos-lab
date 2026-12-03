export const OMICALL_TEAM_CALL_HOTLINES = [
  { number: '0967525290', label: 'Team Call 1', provider: 'Viettel' },
  { number: '0968900390', label: 'Team Call 2', provider: 'Viettel' },
] as const;

export type OmiCallOutboundHotlineMode = 'ROTATE' | '0967525290' | '0968900390' | 'AUTO';

export type OmiCallSipPoolGroup = 'TELESALES_POOL' | 'CSKH' | 'ADMIN';

export type OmiCallAccessMode = 'DEDICATED' | 'SHARED_POOL';

export const OMICALL_SIP_POOL_GROUPS = [
  { key: 'TELESALES_POOL', label: 'Pool Telesales (Chung)', targetSlots: 3 },
  { key: 'CSKH', label: 'CSKH', targetSlots: 1 },
  { key: 'ADMIN', label: 'Admin', targetSlots: 1 },
] as const;

export interface OmiCallSipPoolSlotPayload {
  id: number;
  extension: string;
  phoneNumber: string | null;
  hasSipPassword: boolean;
  poolGroup: OmiCallSipPoolGroup;
  allocationMode: OmiCallAccessMode;
  dedicatedStaffId: number | null;
  dedicatedStaffName: string | null;
  isActive: boolean;
  leasedByStaffId: number | null;
  leasedByStaffName: string | null;
  leasedAt: string | null;
  leaseExpiresAt: string | null;
  lastCallUuid: string | null;
  lastUsedAt: string | null;
  isCurrentlyLeased: boolean;
}

export interface OmiCallSipPoolActiveCaller {
  staffName: string;
  extension: string;
  expiresAt: string | null;
}

export interface OmiCallSipPoolStatusPayload {
  poolGroup: OmiCallSipPoolGroup;
  totalSlots: number;
  availableSlots: number;
  busySlots: number;
  activeCallers: OmiCallSipPoolActiveCaller[];
}

export interface OmiCallSipPoolAcquireResponse {
  leaseToken: string;
  sipRealm: string;
  sipUser: string;
  sipPassword: string;
  phoneNumber: string;
  outboundHotlineMode: OmiCallOutboundHotlineMode;
  teamCallHotlines: typeof OMICALL_TEAM_CALL_HOTLINES;
  poolGroup: OmiCallSipPoolGroup;
  expiresAt: string;
}

export interface OmiCallDiagnosticResult {
  status: 'ok' | 'error' | 'simulation_fallback';
  code?: number;
  message: string;
  details?: unknown;
}

export interface OmiCallConfigPayload {
  id: number | null;
  staffId: number;
  displayName: string;
  username: string;
  role: string;
  extension: string | null;
  phoneNumber: string | null;
  hasSipPassword: boolean;
  isEnabled: boolean;
  accessMode: OmiCallAccessMode;
  poolGroup: OmiCallSipPoolGroup | null;
  outboundHotlineMode: OmiCallOutboundHotlineMode;
  isBkTelesales: boolean;
  isCskhTeam?: boolean;
  teamCodes: string[];
  duplicateExtensionStaffNames?: string[];
}

export interface OmiCallLogPayload {
  id: number;
  callUuid: string;
  duration: number;
  happyCallStatus: string;
  analysisStatus: string;
  laughCount: number;
  laughCountAgent: number;
  laughCountCustomer: number;
  laughTimestamps: unknown[];
  customerSatisfactionScore: number | null;
  customerSentiment: string | null;
  satisfactionAnalysis: string | null;
  transcript: string | null;
  customerName: string | null;
  legacyUserId: number | null;
}
