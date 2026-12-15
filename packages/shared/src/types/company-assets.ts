import { isAdminOrSuperAdminRole } from './auth.js';

export type CompanyAssetCategory =
  'PC_WORKSTATION' | 'LAPTOP' | 'PHONE' | 'MONITOR' | 'ACCESSORY' | 'OFFICE_EQUIPMENT' | 'OTHER';

export type CompanyAssetStatus = 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'BROKEN' | 'LOST' | 'RETIRED';

export type AssetHandoverAction = 'ASSIGN' | 'RETURN' | 'TRANSFER' | 'MAINTENANCE_OUT' | 'MAINTENANCE_IN' | 'RETIRE';

export type FleetAccessTargetType = 'STAFF' | 'TEAM' | 'ALL_ACTIVE';

export type FleetJobType = 'SYNC_STAFF' | 'PROVISION' | 'WEEKLY_UPDATE' | 'LOCK_SCREEN' | 'RESET_PASSWORD' | 'AUDIT';

export type FleetJobStatus = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';

export const COMPANY_ASSET_CATEGORIES: readonly CompanyAssetCategory[] = [
  'PC_WORKSTATION',
  'LAPTOP',
  'PHONE',
  'MONITOR',
  'ACCESSORY',
  'OFFICE_EQUIPMENT',
  'OTHER',
] as const;

export const COMPANY_ASSET_STATUSES: readonly CompanyAssetStatus[] = [
  'AVAILABLE',
  'IN_USE',
  'MAINTENANCE',
  'BROKEN',
  'LOST',
  'RETIRED',
] as const;

export const ASSET_HANDOVER_ACTIONS: readonly AssetHandoverAction[] = [
  'ASSIGN',
  'RETURN',
  'TRANSFER',
  'MAINTENANCE_OUT',
  'MAINTENANCE_IN',
  'RETIRE',
] as const;

export const FLEET_JOB_TYPES: readonly FleetJobType[] = [
  'SYNC_STAFF',
  'PROVISION',
  'WEEKLY_UPDATE',
  'LOCK_SCREEN',
  'RESET_PASSWORD',
  'AUDIT',
] as const;

/** Job types HR is allowed to trigger directly (staff directory sync only). */
export const HR_ALLOWED_FLEET_JOB_TYPES: readonly FleetJobType[] = ['SYNC_STAFF'] as const;

/** Tier 1 + Tier 2: Admin, Super Admin, and HR can manage company assets & login rules. */
export function canManageCompanyAssets(role?: string | null): boolean {
  const normalized = String(role || '')
    .trim()
    .toLowerCase();
  return isAdminOrSuperAdminRole(normalized) || normalized === 'hr';
}

/** Tier 1 only: Only Admin / Super Admin may execute remote IT machine operations. */
export function canRunFleetRemoteOps(role?: string | null): boolean {
  return isAdminOrSuperAdminRole(role);
}

export function canTriggerFleetJobType(role: string | null | undefined, jobType: FleetJobType): boolean {
  if (canRunFleetRemoteOps(role)) return true;
  if (canManageCompanyAssets(role)) {
    return HR_ALLOWED_FLEET_JOB_TYPES.includes(jobType);
  }
  return false;
}

export interface AssetStaffBrief {
  id: number;
  displayName: string;
  username: string;
  role: string;
  employmentStatus?: string | null;
  isActive?: boolean;
}

export interface FleetMetricsSnapshot {
  cpuPct?: number | null;
  memPct?: number | null;
  diskPct?: number | null;
  beszelStatus?: string | null;
  loggedInUsers?: string[];
  osAccounts?: string[];
}

export interface CompanyAssetDto {
  id: number;
  assetCode: string;
  name: string;
  category: CompanyAssetCategory;
  brand?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  status: CompanyAssetStatus;
  location?: string | null;
  purchaseDate?: string | null;
  purchasePrice?: number | null;
  warrantyUntil?: string | null;
  notes?: string | null;
  legacyWarehouseItemId?: number | null;
  currentCustodianStaffId?: number | null;
  currentCustodian?: AssetStaffBrief | null;
  currentDepartment?: string | null;
  isFleetManaged: boolean;
  fleetHostname?: string | null;
  tailscaleIp?: string | null;
  osInfo?: string | null;
  fleetOnline: boolean;
  fleetLastSeenAt?: string | null;
  fleetProvisionedAt?: string | null;
  fleetMetrics?: FleetMetricsSnapshot | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssetHandoverDto {
  id: number;
  assetId: number;
  action: AssetHandoverAction;
  fromStaffId?: number | null;
  fromStaff?: AssetStaffBrief | null;
  toStaffId?: number | null;
  toStaff?: AssetStaffBrief | null;
  fromDepartment?: string | null;
  toDepartment?: string | null;
  actorStaffId?: number | null;
  actorStaff?: AssetStaffBrief | null;
  conditionNote?: string | null;
  notes?: string | null;
  happenedAt: string;
}

export interface FleetAccessRuleDto {
  id: number;
  assetId?: number | null;
  assetCode?: string | null;
  fleetHostname?: string | null;
  targetType: FleetAccessTargetType;
  staffId?: number | null;
  staff?: AssetStaffBrief | null;
  teamCode?: string | null;
  isEnabled: boolean;
  createdByStaffId?: number | null;
  createdAt: string;
}

export interface FleetJobDto {
  id: number;
  assetId?: number | null;
  assetCode?: string | null;
  targetHostname?: string | null;
  jobType: FleetJobType;
  status: FleetJobStatus;
  payload?: Record<string, unknown> | null;
  resultSummary?: string | null;
  outputLog?: string | null;
  requestedByStaffId?: number | null;
  requestedBy?: AssetStaffBrief | null;
  claimedByAgent?: string | null;
  claimedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
}

export interface FleetAgentStatusDto {
  agentName: string;
  tailscaleIp?: string | null;
  version?: string | null;
  lastHeartbeatAt: string;
  isHealthy: boolean;
  meta?: Record<string, unknown> | null;
}

export interface AssetLoginAccountDto {
  staffId?: number | null;
  displayName: string;
  loginEmail: string;
  osUsername: string;
  initialPassword?: string | null;
  state: 'present' | 'locked';
  reason?: string | null;
  isCustodian: boolean;
}

export interface CompanyAssetDetailDto extends CompanyAssetDto {
  handovers: AssetHandoverDto[];
  accessRules: FleetAccessRuleDto[];
  recentJobs: FleetJobDto[];
  loginAccounts?: AssetLoginAccountDto[];
}

export interface CompanyAssetsSummaryDto {
  totalAssets: number;
  inUseCount: number;
  availableCount: number;
  maintenanceOrBrokenCount: number;
  retiredOrLostCount: number;
  fleetManagedCount: number;
  fleetOnlineCount: number;
  pendingJobsCount: number;
  latestBridgeAgent?: FleetAgentStatusDto | null;
}

export interface CreateCompanyAssetInput {
  assetCode?: string;
  name: string;
  category: CompanyAssetCategory;
  brand?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  status?: CompanyAssetStatus;
  location?: string | null;
  purchaseDate?: string | null;
  purchasePrice?: number | null;
  warrantyUntil?: string | null;
  notes?: string | null;
  legacyWarehouseItemId?: number | null;
  isFleetManaged?: boolean;
  fleetHostname?: string | null;
  osInfo?: string | null;
}

export type UpdateCompanyAssetInput = Partial<CreateCompanyAssetInput>;

export interface CreateAssetHandoverInput {
  action: AssetHandoverAction;
  toStaffId?: number | null;
  toDepartment?: string | null;
  conditionNote?: string | null;
  notes?: string | null;
}

export interface CreateFleetAccessRuleInput {
  assetId?: number | null;
  targetType: FleetAccessTargetType;
  staffId?: number | null;
  teamCode?: string | null;
}

export interface CreateFleetJobInput {
  assetId?: number | null;
  targetHostname?: string | null;
  jobType: FleetJobType;
  payload?: Record<string, unknown>;
}

export interface FleetBridgePeerReport {
  hostname: string;
  tailscaleIp: string;
  osInfo?: string | null;
  brand?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  specsSummary?: string | null;
  online: boolean;
  lastSeenAt?: string | null;
  provisionedAt?: string | null;
  metrics?: FleetMetricsSnapshot | null;
}

export interface FleetBridgeHeartbeatPayload {
  agentName: string;
  agentTailscaleIp?: string | null;
  version?: string | null;
  peers: FleetBridgePeerReport[];
  meta?: Record<string, unknown>;
}

export interface FleetDesiredStaffEntry {
  staffId?: number | null;
  email: string;
  username?: string | null;
  fullName: string;
  initialPassword?: string | null;
  state: 'present' | 'locked';
  hosts: string[];
  reason?: string | null;
}

export interface FleetDesiredStaffResponse {
  revision: string;
  generatedAt: string;
  staff: FleetDesiredStaffEntry[];
}
