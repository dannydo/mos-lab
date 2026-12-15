import type { FastifyInstance } from 'fastify';
import type {
  AssetHandoverAction,
  AssetHandoverDto,
  AssetLoginAccountDto,
  AssetStaffBrief,
  CompanyAssetCategory,
  CompanyAssetDetailDto,
  CompanyAssetDto,
  CompanyAssetStatus,
  CompanyAssetsSummaryDto,
  CreateAssetHandoverInput,
  CreateCompanyAssetInput,
  FleetAccessRuleDto,
  FleetAgentStatusDto,
  FleetJobDto,
  FleetMetricsSnapshot,
  SafeAny,
  UpdateCompanyAssetInput,
} from '@mos-lab/shared';
import { buildAssetLoginAccounts } from './desired-staff.service.js';

export class CompanyAssetsServiceError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400
  ) {
    super(message);
    this.name = 'CompanyAssetsServiceError';
  }
}

const STAFF_BRIEF_SELECT = {
  id: true,
  displayName: true,
  username: true,
  role: true,
  employmentStatus: true,
  isActive: true,
} as const;

const CATEGORY_CODE_PREFIX: Record<string, string> = {
  PC_WORKSTATION: 'PC',
  LAPTOP: 'LT',
  PHONE: 'PH',
  MONITOR: 'MN',
  ACCESSORY: 'AC',
  OFFICE_EQUIPMENT: 'EQ',
  OTHER: 'OT',
};

function mapStaffBrief(staff?: SafeAny): AssetStaffBrief | null {
  if (!staff) return null;
  return {
    id: staff.id,
    displayName: staff.displayName,
    username: staff.username,
    role: staff.role,
    employmentStatus: staff.employmentStatus ?? null,
    isActive: typeof staff.isActive === 'boolean' ? staff.isActive : undefined,
  };
}

function parseJsonObject<T>(raw?: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function mapAssetDto(row: SafeAny): CompanyAssetDto {
  return {
    id: row.id,
    assetCode: row.assetCode,
    name: row.name,
    category: row.category as CompanyAssetCategory,
    brand: row.brand ?? null,
    model: row.model ?? null,
    serialNumber: row.serialNumber ?? null,
    status: row.status as CompanyAssetStatus,
    location: row.location ?? null,
    purchaseDate: row.purchaseDate ? new Date(row.purchaseDate).toISOString().slice(0, 10) : null,
    purchasePrice: row.purchasePrice ?? null,
    warrantyUntil: row.warrantyUntil ? new Date(row.warrantyUntil).toISOString().slice(0, 10) : null,
    notes: row.notes ?? null,
    legacyWarehouseItemId: row.legacyWarehouseItemId ?? null,
    currentCustodianStaffId: row.currentCustodianStaffId ?? null,
    currentCustodian: mapStaffBrief(row.currentCustodian),
    currentDepartment: row.currentDepartment ?? null,
    isFleetManaged: Boolean(row.isFleetManaged),
    fleetHostname: row.fleetHostname ?? null,
    tailscaleIp: row.tailscaleIp ?? null,
    osInfo: row.osInfo ?? null,
    fleetOnline: Boolean(row.fleetOnline),
    fleetLastSeenAt: row.fleetLastSeenAt ? new Date(row.fleetLastSeenAt).toISOString() : null,
    fleetProvisionedAt: row.fleetProvisionedAt ? new Date(row.fleetProvisionedAt).toISOString() : null,
    fleetMetrics: parseJsonObject<FleetMetricsSnapshot>(row.fleetMetricsJson),
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function mapHandoverDto(row: SafeAny): AssetHandoverDto {
  return {
    id: row.id,
    assetId: row.assetId,
    action: row.action as AssetHandoverAction,
    fromStaffId: row.fromStaffId ?? null,
    fromStaff: mapStaffBrief(row.fromStaff),
    toStaffId: row.toStaffId ?? null,
    toStaff: mapStaffBrief(row.toStaff),
    fromDepartment: row.fromDepartment ?? null,
    toDepartment: row.toDepartment ?? null,
    actorStaffId: row.actorStaffId ?? null,
    actorStaff: mapStaffBrief(row.actor),
    conditionNote: row.conditionNote ?? null,
    notes: row.notes ?? null,
    happenedAt: new Date(row.happenedAt).toISOString(),
  };
}

export function mapAccessRuleDto(row: SafeAny): FleetAccessRuleDto {
  return {
    id: row.id,
    assetId: row.assetId ?? null,
    assetCode: row.asset?.assetCode ?? null,
    fleetHostname: row.asset?.fleetHostname ?? null,
    targetType: row.targetType,
    staffId: row.staffId ?? null,
    staff: mapStaffBrief(row.staff),
    teamCode: row.teamCode ?? null,
    isEnabled: Boolean(row.isEnabled),
    createdByStaffId: row.createdByStaffId ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export function mapFleetJobDto(row: SafeAny): FleetJobDto {
  return {
    id: row.id,
    assetId: row.assetId ?? null,
    assetCode: row.asset?.assetCode ?? null,
    targetHostname: row.targetHostname ?? null,
    jobType: row.jobType,
    status: row.status,
    payload: parseJsonObject<Record<string, unknown>>(row.payloadJson),
    resultSummary: row.resultSummary ?? null,
    outputLog: row.outputLog ?? null,
    requestedByStaffId: row.requestedByStaffId ?? null,
    requestedBy: mapStaffBrief(row.requestedBy),
    claimedByAgent: row.claimedByAgent ?? null,
    claimedAt: row.claimedAt ? new Date(row.claimedAt).toISOString() : null,
    completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export function mapAgentStatusDto(row?: SafeAny): FleetAgentStatusDto | null {
  if (!row) return null;
  const lastMs = new Date(row.lastHeartbeatAt).getTime();
  const isHealthy = Date.now() - lastMs <= 10 * 60 * 1000;
  return {
    agentName: row.agentName,
    tailscaleIp: row.tailscaleIp ?? null,
    version: row.version ?? null,
    lastHeartbeatAt: new Date(row.lastHeartbeatAt).toISOString(),
    isHealthy,
    meta: parseJsonObject<Record<string, unknown>>(row.metaJson),
  };
}

export async function generateAssetCode(fastify: FastifyInstance, category: string): Promise<string> {
  const prefix = `WL-${CATEGORY_CODE_PREFIX[category] || 'AS'}-`;
  const existing = await fastify.prisma.crm.crmCompanyAsset.findMany({
    where: { assetCode: { startsWith: prefix } },
    select: { assetCode: true },
  });
  let maxNum = 0;
  for (const item of existing) {
    const tail = item.assetCode.slice(prefix.length);
    const num = parseInt(tail, 10);
    if (!Number.isNaN(num) && num > maxNum) maxNum = num;
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

export async function getAssetsSummary(fastify: FastifyInstance): Promise<CompanyAssetsSummaryDto> {
  const [
    totalAssets,
    inUseCount,
    availableCount,
    maintenanceOrBrokenCount,
    retiredOrLostCount,
    fleetManagedCount,
    fleetOnlineCount,
    pendingJobsCount,
    latestAgent,
  ] = await Promise.all([
    fastify.prisma.crm.crmCompanyAsset.count(),
    fastify.prisma.crm.crmCompanyAsset.count({ where: { status: 'IN_USE' } }),
    fastify.prisma.crm.crmCompanyAsset.count({ where: { status: 'AVAILABLE' } }),
    fastify.prisma.crm.crmCompanyAsset.count({ where: { status: { in: ['MAINTENANCE', 'BROKEN'] } } }),
    fastify.prisma.crm.crmCompanyAsset.count({ where: { status: { in: ['RETIRED', 'LOST'] } } }),
    fastify.prisma.crm.crmCompanyAsset.count({ where: { isFleetManaged: true } }),
    fastify.prisma.crm.crmCompanyAsset.count({ where: { isFleetManaged: true, fleetOnline: true } }),
    fastify.prisma.crm.crmFleetJob.count({ where: { status: { in: ['PENDING', 'RUNNING'] } } }),
    fastify.prisma.crm.crmFleetAgent.findFirst({ orderBy: { lastHeartbeatAt: 'desc' } }),
  ]);

  return {
    totalAssets,
    inUseCount,
    availableCount,
    maintenanceOrBrokenCount,
    retiredOrLostCount,
    fleetManagedCount,
    fleetOnlineCount,
    pendingJobsCount,
    latestBridgeAgent: mapAgentStatusDto(latestAgent),
  };
}

export async function listAssets(
  fastify: FastifyInstance,
  filters: {
    category?: string;
    status?: string;
    isFleetManaged?: boolean;
    fleetOnline?: boolean;
    custodianStaffId?: number;
    keyword?: string;
  }
): Promise<CompanyAssetDto[]> {
  const where: SafeAny = {};
  if (filters.category) where.category = filters.category;
  if (filters.status) where.status = filters.status;
  if (typeof filters.isFleetManaged === 'boolean') where.isFleetManaged = filters.isFleetManaged;
  if (typeof filters.fleetOnline === 'boolean') where.fleetOnline = filters.fleetOnline;
  if (filters.custodianStaffId) where.currentCustodianStaffId = filters.custodianStaffId;
  if (filters.keyword?.trim()) {
    const q = filters.keyword.trim();
    where.OR = [
      { assetCode: { contains: q } },
      { name: { contains: q } },
      { serialNumber: { contains: q } },
      { fleetHostname: { contains: q } },
      { location: { contains: q } },
      { currentDepartment: { contains: q } },
    ];
  }

  const rows = await fastify.prisma.crm.crmCompanyAsset.findMany({
    where,
    include: { currentCustodian: { select: STAFF_BRIEF_SELECT } },
    orderBy: [{ isFleetManaged: 'desc' }, { fleetOnline: 'desc' }, { id: 'desc' }],
  });
  return rows.map(mapAssetDto);
}

export async function getAssetDetail(fastify: FastifyInstance, assetId: number): Promise<CompanyAssetDetailDto> {
  const row = await fastify.prisma.crm.crmCompanyAsset.findUnique({
    where: { id: assetId },
    include: {
      currentCustodian: { select: STAFF_BRIEF_SELECT },
      handovers: {
        include: {
          fromStaff: { select: STAFF_BRIEF_SELECT },
          toStaff: { select: STAFF_BRIEF_SELECT },
          actor: { select: STAFF_BRIEF_SELECT },
        },
        orderBy: { happenedAt: 'desc' },
        take: 50,
      },
      accessRules: {
        include: {
          asset: { select: { assetCode: true, fleetHostname: true } },
          staff: { select: STAFF_BRIEF_SELECT },
        },
        orderBy: { id: 'desc' },
      },
      fleetJobs: {
        include: {
          asset: { select: { assetCode: true } },
          requestedBy: { select: STAFF_BRIEF_SELECT },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      },
    },
  });
  if (!row) {
    throw new CompanyAssetsServiceError('Không tìm thấy tài sản này.', 404);
  }
  let loginAccounts: AssetLoginAccountDto[] | undefined;
  if (row.isFleetManaged) {
    loginAccounts = await buildAssetLoginAccounts(fastify, {
      fleetHostname: row.fleetHostname,
      custodianStaffId: row.currentCustodianStaffId,
    });
  }
  return {
    ...mapAssetDto(row),
    handovers: (row.handovers || []).map(mapHandoverDto),
    accessRules: (row.accessRules || []).map(mapAccessRuleDto),
    recentJobs: (row.fleetJobs || []).map(mapFleetJobDto),
    ...(loginAccounts ? { loginAccounts } : {}),
  };
}

export async function createAsset(
  fastify: FastifyInstance,
  input: CreateCompanyAssetInput,
  actorStaffId: number
): Promise<CompanyAssetDto> {
  const name = input.name?.trim();
  if (!name) throw new CompanyAssetsServiceError('Tên tài sản là bắt buộc.');
  const assetCode = (input.assetCode || '').trim() || (await generateAssetCode(fastify, input.category || 'OTHER'));
  const serialNumber = input.serialNumber?.trim() || null;
  const fleetHostname = input.fleetHostname?.trim() || null;

  const created = await fastify.prisma.crm.crmCompanyAsset.create({
    data: {
      assetCode,
      name,
      category: input.category,
      brand: input.brand?.trim() || null,
      model: input.model?.trim() || null,
      serialNumber,
      status: input.status || 'AVAILABLE',
      location: input.location?.trim() || null,
      purchaseDate: input.purchaseDate ? new Date(input.purchaseDate) : null,
      purchasePrice: input.purchasePrice ?? null,
      warrantyUntil: input.warrantyUntil ? new Date(input.warrantyUntil) : null,
      notes: input.notes?.trim() || null,
      legacyWarehouseItemId: input.legacyWarehouseItemId ?? null,
      isFleetManaged: Boolean(input.isFleetManaged),
      fleetHostname,
      osInfo: input.osInfo?.trim() || null,
      createdByStaffId: actorStaffId,
    },
    include: { currentCustodian: { select: STAFF_BRIEF_SELECT } },
  });
  return mapAssetDto(created);
}

export async function updateAsset(
  fastify: FastifyInstance,
  assetId: number,
  input: UpdateCompanyAssetInput
): Promise<CompanyAssetDto> {
  const existing = await fastify.prisma.crm.crmCompanyAsset.findUnique({ where: { id: assetId } });
  if (!existing) throw new CompanyAssetsServiceError('Không tìm thấy tài sản này.', 404);

  const data: SafeAny = {};
  if (input.assetCode !== undefined) data.assetCode = input.assetCode.trim();
  if (input.name !== undefined) data.name = input.name.trim();
  if (input.category !== undefined) data.category = input.category;
  if (input.brand !== undefined) data.brand = input.brand?.trim() || null;
  if (input.model !== undefined) data.model = input.model?.trim() || null;
  if (input.serialNumber !== undefined) data.serialNumber = input.serialNumber?.trim() || null;
  if (input.status !== undefined) data.status = input.status;
  if (input.location !== undefined) data.location = input.location?.trim() || null;
  if (input.purchaseDate !== undefined) data.purchaseDate = input.purchaseDate ? new Date(input.purchaseDate) : null;
  if (input.purchasePrice !== undefined) data.purchasePrice = input.purchasePrice ?? null;
  if (input.warrantyUntil !== undefined)
    data.warrantyUntil = input.warrantyUntil ? new Date(input.warrantyUntil) : null;
  if (input.notes !== undefined) data.notes = input.notes?.trim() || null;
  if (input.legacyWarehouseItemId !== undefined) data.legacyWarehouseItemId = input.legacyWarehouseItemId ?? null;
  if (input.isFleetManaged !== undefined) data.isFleetManaged = Boolean(input.isFleetManaged);
  if (input.fleetHostname !== undefined) data.fleetHostname = input.fleetHostname?.trim() || null;
  if (input.osInfo !== undefined) data.osInfo = input.osInfo?.trim() || null;

  const updated = await fastify.prisma.crm.crmCompanyAsset.update({
    where: { id: assetId },
    data,
    include: { currentCustodian: { select: STAFF_BRIEF_SELECT } },
  });
  return mapAssetDto(updated);
}

export async function createHandover(
  fastify: FastifyInstance,
  assetId: number,
  input: CreateAssetHandoverInput,
  actorStaffId: number
): Promise<{ asset: CompanyAssetDto; handover: AssetHandoverDto }> {
  return fastify.prisma.crm.$transaction(async (tx: SafeAny) => {
    const existing = await tx.crmCompanyAsset.findUnique({ where: { id: assetId } });
    if (!existing) throw new CompanyAssetsServiceError('Không tìm thấy tài sản này.', 404);

    const action = input.action;
    if ((action === 'ASSIGN' || action === 'TRANSFER') && !input.toStaffId && !input.toDepartment?.trim()) {
      throw new CompanyAssetsServiceError('Vui lòng chọn nhân sự hoặc phòng ban tiếp nhận tài sản.');
    }

    let nextStatus = existing.status;
    let nextCustodianId: number | null = existing.currentCustodianStaffId ?? null;
    let nextDepartment: string | null = existing.currentDepartment ?? null;

    if (action === 'ASSIGN' || action === 'TRANSFER') {
      nextStatus = 'IN_USE';
      nextCustodianId = input.toStaffId ?? null;
      nextDepartment = input.toDepartment?.trim() || null;
    } else if (action === 'RETURN' || action === 'MAINTENANCE_IN') {
      nextStatus = 'AVAILABLE';
      nextCustodianId = null;
      nextDepartment = input.toDepartment?.trim() || null;
    } else if (action === 'MAINTENANCE_OUT') {
      nextStatus = 'MAINTENANCE';
    } else if (action === 'RETIRE') {
      nextStatus = 'RETIRED';
      nextCustodianId = null;
      nextDepartment = null;
    }

    const [updatedAsset, createdHandover] = await Promise.all([
      tx.crmCompanyAsset.update({
        where: { id: assetId },
        data: {
          status: nextStatus,
          currentCustodianStaffId: nextCustodianId,
          currentDepartment: nextDepartment,
        },
        include: { currentCustodian: { select: STAFF_BRIEF_SELECT } },
      }),
      tx.crmAssetHandover.create({
        data: {
          assetId,
          action,
          fromStaffId: existing.currentCustodianStaffId ?? null,
          toStaffId: nextCustodianId,
          fromDepartment: existing.currentDepartment ?? null,
          toDepartment: nextDepartment,
          actorStaffId,
          conditionNote: input.conditionNote?.trim() || null,
          notes: input.notes?.trim() || null,
        },
        include: {
          fromStaff: { select: STAFF_BRIEF_SELECT },
          toStaff: { select: STAFF_BRIEF_SELECT },
          actor: { select: STAFF_BRIEF_SELECT },
        },
      }),
    ]);

    return {
      asset: mapAssetDto(updatedAsset),
      handover: mapHandoverDto(createdHandover),
    };
  });
}
