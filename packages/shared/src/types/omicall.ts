export const OMICALL_TEAM_CALL_HOTLINES = [
  { number: '0967525290', label: 'Team Call 1', provider: 'Viettel' },
  { number: '0968900390', label: 'Team Call 2', provider: 'Viettel' },
] as const;

export type OmiCallOutboundHotlineMode = 'ROTATE' | '0967525290' | '0968900390' | 'AUTO';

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
