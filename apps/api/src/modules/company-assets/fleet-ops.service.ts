import type { FastifyInstance } from 'fastify';
import {
  canTriggerFleetJobType,
  FLEET_JOB_TYPES,
  type CreateFleetAccessRuleInput,
  type CreateFleetJobInput,
  type FleetAccessRuleDto,
  type FleetAgentStatusDto,
  type FleetBridgeHeartbeatPayload,
  type FleetJobDto,
  type FleetJobStatus,
  type SafeAny,
} from '@mos-lab/shared';
import {
  CompanyAssetsServiceError,
  generateAssetCode,
  mapAccessRuleDto,
  mapAgentStatusDto,
  mapFleetJobDto,
} from './company-assets.service.js';

const STAFF_BRIEF_SELECT = {
  id: true,
  displayName: true,
  username: true,
  role: true,
  employmentStatus: true,
  isActive: true,
} as const;

const MAX_JOB_LOG_BYTES = 32 * 1024;
const GENERIC_OS_LABELS = new Set(['linux', 'macos', 'windows']);
const OEM_PLACEHOLDER_PATTERNS = [
  /^to be filled by o\.?e\.?m\.?$/i,
  /^default string$/i,
  /^system (manufacturer|product name|serial number|version)$/i,
  /^not (specified|applicable|available)$/i,
  /^(none|null|n\/a|unknown|na)$/i,
  /^0+$/,
  /^123456789+$/,
];

function isGenericOsInfo(val?: string | null): boolean {
  const norm = String(val || '')
    .trim()
    .toLowerCase();
  return !norm || GENERIC_OS_LABELS.has(norm);
}

function cleanHardwareText(val: string | null | undefined, maxLen: number): string | null {
  const cleaned = String(val || '').trim();
  if (!cleaned) return null;
  if (OEM_PLACEHOLDER_PATTERNS.some((re) => re.test(cleaned))) return null;
  return cleaned.slice(0, maxLen);
}

export function scrubJobOutput(raw?: string | null): string | null {
  if (!raw) return null;
  let cleaned = String(raw)
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/tskey-[A-Za-z0-9-]+/gi, 'tskey-[REDACTED]')
    .replace(
      /(password|initialPassword|initial_password|token|secret)\s*[:=]\s*["']?[^"'\s\n,}]+["']?/gi,
      '$1=[REDACTED]'
    );
  if (cleaned.length > MAX_JOB_LOG_BYTES) {
    cleaned = `${cleaned.slice(0, MAX_JOB_LOG_BYTES)}\n... [truncated ${cleaned.length - MAX_JOB_LOG_BYTES} chars]`;
  }
  return cleaned;
}

export async function listAccessRules(fastify: FastifyInstance, assetId?: number): Promise<FleetAccessRuleDto[]> {
  const rows = await fastify.prisma.crm.crmFleetAccessRule.findMany({
    where: assetId ? { assetId } : undefined,
    include: {
      asset: { select: { assetCode: true, fleetHostname: true } },
      staff: { select: STAFF_BRIEF_SELECT },
    },
    orderBy: [{ assetId: 'asc' }, { id: 'desc' }],
  });
  return rows.map(mapAccessRuleDto);
}

export async function createAccessRule(
  fastify: FastifyInstance,
  input: CreateFleetAccessRuleInput,
  actorStaffId: number
): Promise<FleetAccessRuleDto> {
  const tType = String(input.targetType || '').toUpperCase();
  if (!['STAFF', 'TEAM', 'ALL_ACTIVE'].includes(tType)) {
    throw new CompanyAssetsServiceError('targetType không hợp lệ (STAFF | TEAM | ALL_ACTIVE).');
  }
  if (tType === 'STAFF' && !input.staffId) {
    throw new CompanyAssetsServiceError('Vui lòng chọn nhân sự.');
  }
  if (tType === 'TEAM' && !input.teamCode?.trim()) {
    throw new CompanyAssetsServiceError('Vui lòng chọn đội nhóm.');
  }

  const normalizedTeamCode = tType === 'TEAM' ? input.teamCode!.trim().toUpperCase() : null;
  const targetAssetId = input.assetId ?? null;
  const targetStaffId = tType === 'STAFF' ? input.staffId! : null;

  const existing = await fastify.prisma.crm.crmFleetAccessRule.findFirst({
    where: {
      assetId: targetAssetId,
      targetType: tType,
      staffId: targetStaffId,
      teamCode: normalizedTeamCode,
      isEnabled: true,
    },
    include: {
      asset: { select: { assetCode: true, fleetHostname: true } },
      staff: { select: STAFF_BRIEF_SELECT },
    },
  });
  if (existing) {
    return mapAccessRuleDto(existing);
  }

  const created = await fastify.prisma.crm.crmFleetAccessRule.create({
    data: {
      assetId: targetAssetId,
      targetType: tType,
      staffId: targetStaffId,
      teamCode: normalizedTeamCode,
      isEnabled: true,
      createdByStaffId: actorStaffId,
    },
    include: {
      asset: { select: { assetCode: true, fleetHostname: true } },
      staff: { select: STAFF_BRIEF_SELECT },
    },
  });
  return mapAccessRuleDto(created);
}

export async function deleteAccessRule(fastify: FastifyInstance, ruleId: number): Promise<void> {
  const existing = await fastify.prisma.crm.crmFleetAccessRule.findUnique({ where: { id: ruleId } });
  if (!existing) throw new CompanyAssetsServiceError('Không tìm thấy quy tắc phân quyền.', 404);
  await fastify.prisma.crm.crmFleetAccessRule.delete({ where: { id: ruleId } });
}

export async function listFleetJobs(fastify: FastifyInstance, assetId?: number): Promise<FleetJobDto[]> {
  const rows = await fastify.prisma.crm.crmFleetJob.findMany({
    where: assetId ? { assetId } : undefined,
    include: {
      asset: { select: { assetCode: true } },
      requestedBy: { select: STAFF_BRIEF_SELECT },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return rows.map(mapFleetJobDto);
}

export async function createFleetJob(
  fastify: FastifyInstance,
  input: CreateFleetJobInput,
  actor: { id: number; role: string }
): Promise<FleetJobDto> {
  if (!FLEET_JOB_TYPES.includes(input.jobType)) {
    throw new CompanyAssetsServiceError('Loại lệnh Fleet không hợp lệ.');
  }
  if (!canTriggerFleetJobType(actor.role, input.jobType)) {
    throw new CompanyAssetsServiceError('Chỉ Admin hoặc Super Admin mới có quyền gửi lệnh điều khiển máy từ xa.', 403);
  }

  let resolvedHostname = input.targetHostname?.trim() || null;
  if (input.assetId) {
    const asset = await fastify.prisma.crm.crmCompanyAsset.findUnique({
      where: { id: input.assetId },
      select: { id: true, isFleetManaged: true, fleetHostname: true },
    });
    if (!asset) throw new CompanyAssetsServiceError('Không tìm thấy thiết bị.', 404);
    if (!asset.isFleetManaged || !asset.fleetHostname) {
      throw new CompanyAssetsServiceError('Thiết bị này chưa kết nối Office Fleet.');
    }
    resolvedHostname = asset.fleetHostname;
  }

  const created = await fastify.prisma.crm.crmFleetJob.create({
    data: {
      assetId: input.assetId ?? null,
      targetHostname: resolvedHostname,
      jobType: input.jobType,
      status: 'PENDING',
      payloadJson: input.payload ? JSON.stringify(input.payload) : null,
      requestedByStaffId: actor.id,
    },
    include: {
      asset: { select: { assetCode: true } },
      requestedBy: { select: STAFF_BRIEF_SELECT },
    },
  });
  return mapFleetJobDto(created);
}

export async function cancelFleetJob(
  fastify: FastifyInstance,
  jobId: number,
  actor: { id: number; role: string }
): Promise<FleetJobDto> {
  const job = await fastify.prisma.crm.crmFleetJob.findUnique({ where: { id: jobId } });
  if (!job) throw new CompanyAssetsServiceError('Không tìm thấy lệnh Fleet.', 404);
  if (!['PENDING', 'RUNNING'].includes(job.status)) {
    throw new CompanyAssetsServiceError('Chỉ có thể huỷ lệnh đang chờ hoặc đang chạy.');
  }
  if (!canTriggerFleetJobType(actor.role, job.jobType as SafeAny)) {
    throw new CompanyAssetsServiceError('Bạn không có quyền huỷ loại lệnh này.', 403);
  }

  const updated = await fastify.prisma.crm.crmFleetJob.update({
    where: { id: jobId },
    data: {
      status: 'CANCELLED',
      completedAt: new Date(),
      resultSummary: 'Đã huỷ từ giao diện quản trị',
    },
    include: {
      asset: { select: { assetCode: true } },
      requestedBy: { select: STAFF_BRIEF_SELECT },
    },
  });
  return mapFleetJobDto(updated);
}

export async function getBridgeStatus(fastify: FastifyInstance): Promise<FleetAgentStatusDto[]> {
  const agents = await fastify.prisma.crm.crmFleetAgent.findMany({
    orderBy: { lastHeartbeatAt: 'desc' },
  });
  return agents.map((a) => mapAgentStatusDto(a)).filter((x): x is FleetAgentStatusDto => Boolean(x));
}

function buildFleetAssetCodeCandidate(hostname: string): string | null {
  const match = hostname.match(/^office-(?:zorin|mac)-([a-z0-9]{4})$/i);
  if (!match) return null;
  return `WL-PC-${match[1].toUpperCase()}`;
}

export async function processBridgeHeartbeat(
  fastify: FastifyInstance,
  payload: FleetBridgeHeartbeatPayload
): Promise<{ upserted: number; markedOffline: number }> {
  const now = new Date();
  const agentName = payload.agentName || 'zorin-ag';
  const agentData = {
    tailscaleIp: payload.agentTailscaleIp || null,
    version: payload.version || null,
    lastHeartbeatAt: now,
    metaJson: payload.meta ? JSON.stringify(payload.meta) : null,
  };
  try {
    await fastify.prisma.crm.crmFleetAgent.upsert({
      where: { agentName },
      create: { agentName, ...agentData },
      update: agentData,
    });
  } catch (err) {
    if ((err as { code?: string })?.code !== 'P2002') throw err;
    await fastify.prisma.crm.crmFleetAgent.update({ where: { agentName }, data: agentData });
  }

  const reportedHostnames = new Set<string>();
  let upserted = 0;

  for (const peer of payload.peers || []) {
    const hostname = String(peer.hostname || '').trim();
    if (!hostname) continue;
    reportedHostnames.add(hostname);

    const existing = await fastify.prisma.crm.crmCompanyAsset.findUnique({
      where: { fleetHostname: hostname },
      select: {
        id: true,
        assetCode: true,
        brand: true,
        model: true,
        serialNumber: true,
        osInfo: true,
        notes: true,
      },
    });

    const candidateBrand = cleanHardwareText(peer.brand, 80);
    const candidateModel = cleanHardwareText(peer.model, 120);
    const candidateNotes = cleanHardwareText(peer.specsSummary, 2000);
    const candidateSerial = cleanHardwareText(peer.serialNumber, 100);
    const rawOsInfo = cleanHardwareText(peer.osInfo, 120);

    const resolveUniqueSerial = async (): Promise<string | null> => {
      if (!candidateSerial) return null;
      const owner = await fastify.prisma.crm.crmCompanyAsset.findFirst({
        where: { serialNumber: candidateSerial },
        select: { id: true },
      });
      return owner && owner.id !== existing?.id ? null : candidateSerial;
    };

    const nextOsInfo =
      rawOsInfo && (!isGenericOsInfo(rawOsInfo) || isGenericOsInfo(existing?.osInfo)) ? rawOsInfo : undefined;
    const nextBrand = !cleanHardwareText(existing?.brand, 80) && candidateBrand ? candidateBrand : undefined;
    const nextModel = !cleanHardwareText(existing?.model, 120) && candidateModel ? candidateModel : undefined;
    const nextNotes = !String(existing?.notes || '').trim() && candidateNotes ? candidateNotes : undefined;
    const nextSerial =
      !cleanHardwareText(existing?.serialNumber, 100) && candidateSerial ? await resolveUniqueSerial() : undefined;

    const fleetLastSeenAt = peer.lastSeenAt ? new Date(peer.lastSeenAt) : peer.online ? now : undefined;
    const fleetProvisionedAt = peer.provisionedAt ? new Date(peer.provisionedAt) : undefined;
    const fleetMetricsJson = peer.metrics ? JSON.stringify(peer.metrics) : undefined;
    const updateData = {
      isFleetManaged: true,
      tailscaleIp: peer.tailscaleIp || null,
      ...(nextOsInfo ? { osInfo: nextOsInfo } : {}),
      ...(nextBrand ? { brand: nextBrand } : {}),
      ...(nextModel ? { model: nextModel } : {}),
      ...(nextNotes ? { notes: nextNotes } : {}),
      ...(nextSerial ? { serialNumber: nextSerial } : {}),
      fleetOnline: Boolean(peer.online),
      ...(fleetLastSeenAt ? { fleetLastSeenAt } : {}),
      ...(fleetProvisionedAt ? { fleetProvisionedAt } : {}),
      ...(fleetMetricsJson !== undefined ? { fleetMetricsJson } : {}),
    };

    if (existing) {
      await fastify.prisma.crm.crmCompanyAsset.update({ where: { id: existing.id }, data: updateData });
    } else {
      const preferredCode = buildFleetAssetCodeCandidate(hostname);
      let assetCode = preferredCode || (await generateAssetCode(fastify, 'PC_WORKSTATION'));
      const codeCollision = await fastify.prisma.crm.crmCompanyAsset.findUnique({
        where: { assetCode },
        select: { id: true },
      });
      if (codeCollision) {
        assetCode = await generateAssetCode(fastify, 'PC_WORKSTATION');
      }

      try {
        await fastify.prisma.crm.crmCompanyAsset.create({
          data: {
            assetCode,
            name: hostname,
            category: hostname.includes('mac') ? 'LAPTOP' : 'PC_WORKSTATION',
            status: 'AVAILABLE',
            brand: candidateBrand,
            model: candidateModel,
            serialNumber: nextSerial ?? null,
            notes: candidateNotes,
            isFleetManaged: true,
            fleetHostname: hostname,
            tailscaleIp: peer.tailscaleIp || null,
            osInfo: rawOsInfo,
            fleetOnline: Boolean(peer.online),
            fleetLastSeenAt: fleetLastSeenAt || null,
            fleetProvisionedAt: fleetProvisionedAt || null,
            fleetMetricsJson: fleetMetricsJson || null,
          },
        });
      } catch (err) {
        if ((err as { code?: string })?.code !== 'P2002') throw err;
        await fastify.prisma.crm.crmCompanyAsset.update({ where: { fleetHostname: hostname }, data: updateData });
      }
    }
    upserted += 1;
  }

  let markedOffline = 0;
  const managedAssets = await fastify.prisma.crm.crmCompanyAsset.findMany({
    where: { isFleetManaged: true, fleetOnline: true },
    select: { id: true, fleetHostname: true },
  });
  for (const m of managedAssets) {
    if (!m.fleetHostname || !reportedHostnames.has(m.fleetHostname)) {
      await fastify.prisma.crm.crmCompanyAsset.update({
        where: { id: m.id },
        data: { fleetOnline: false },
      });
      markedOffline += 1;
    }
  }

  return { upserted, markedOffline };
}

export async function claimNextFleetJob(fastify: FastifyInstance, agentName: string): Promise<FleetJobDto | null> {
  return fastify.prisma.crm.$transaction(async (tx: SafeAny) => {
    const nextJob = await tx.crmFleetJob.findFirst({
      where: { status: 'PENDING' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    if (!nextJob) return null;

    const claimed = await tx.crmFleetJob.updateMany({
      where: { id: nextJob.id, status: 'PENDING' },
      data: {
        status: 'RUNNING',
        claimedByAgent: agentName || 'zorin-ag',
        claimedAt: new Date(),
      },
    });
    if (claimed.count === 0) return null;

    const updated = await tx.crmFleetJob.findUnique({
      where: { id: nextJob.id },
      include: {
        asset: { select: { assetCode: true } },
        requestedBy: { select: STAFF_BRIEF_SELECT },
      },
    });
    return updated ? mapFleetJobDto(updated) : null;
  });
}

export async function completeFleetJob(
  fastify: FastifyInstance,
  jobId: number,
  input: { status: 'SUCCEEDED' | 'FAILED'; resultSummary?: string | null; outputLog?: string | null }
): Promise<FleetJobDto> {
  const existing = await fastify.prisma.crm.crmFleetJob.findUnique({ where: { id: jobId } });
  if (!existing) throw new CompanyAssetsServiceError('Không tìm thấy lệnh Fleet.', 404);

  const finalStatus: FleetJobStatus = input.status === 'SUCCEEDED' ? 'SUCCEEDED' : 'FAILED';
  const updated = await fastify.prisma.crm.crmFleetJob.update({
    where: { id: jobId },
    data: {
      status: finalStatus,
      resultSummary: input.resultSummary ? input.resultSummary.slice(0, 250) : null,
      outputLog: scrubJobOutput(input.outputLog),
      completedAt: new Date(),
    },
    include: {
      asset: { select: { assetCode: true } },
      requestedBy: { select: STAFF_BRIEF_SELECT },
    },
  });
  return mapFleetJobDto(updated);
}
