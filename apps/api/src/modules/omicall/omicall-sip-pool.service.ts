import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  isCskhRole,
  OMICALL_TEAM_CALL_HOTLINES,
  type OmiCallAccessMode,
  type OmiCallDialSource,
  type OmiCallOutboundHotlineMode,
  type OmiCallSipPoolAcquireResponse,
  type OmiCallSipPoolGroup,
  type OmiCallSipPoolSlotPayload,
  type OmiCallSipPoolStatusPayload,
} from '@mos-lab/shared';
import { decrypt } from '../../utils/crypto.js';

export const INITIAL_LEASE_TTL_MS = 90_000;
export const HEARTBEAT_EXTEND_MS = 90_000;
export const MAX_LEASE_DURATION_MS = 30 * 60 * 1000;

export const VALID_POOL_GROUPS = new Set<OmiCallSipPoolGroup>(['TELESALES_POOL', 'CSKH', 'ADMIN']);
export const VALID_ACCESS_MODES = new Set<OmiCallAccessMode>(['DEDICATED', 'SHARED_POOL']);

export function normalizePoolGroup(raw?: string | null): OmiCallSipPoolGroup | null {
  const val = String(raw || '')
    .trim()
    .toUpperCase();
  return VALID_POOL_GROUPS.has(val as OmiCallSipPoolGroup) ? (val as OmiCallSipPoolGroup) : null;
}

export function normalizeAccessMode(raw?: string | null): OmiCallAccessMode {
  const val = String(raw || '')
    .trim()
    .toUpperCase();
  return VALID_ACCESS_MODES.has(val as OmiCallAccessMode) ? (val as OmiCallAccessMode) : 'DEDICATED';
}

/**
 * Infers the default SIP pool group for a staff member based on role and active teams.
 */
export function inferDefaultPoolGroup(params: { role?: string | null; teamCodes?: string[] }): OmiCallSipPoolGroup {
  if (isAdminOrSuperAdminRole(params.role)) {
    return 'ADMIN';
  }
  const codes = params.teamCodes || [];
  if (isCskhRole(params.role) || codes.includes('BK_CS') || codes.includes('BK_CONTROL')) {
    return 'CSKH';
  }
  return 'TELESALES_POOL';
}

function getSipPoolRepo(fastify: FastifyInstance): SafeAny | null {
  const repo = (fastify.prisma as SafeAny)?.crm?.crmOmicallSipPool;
  return repo && typeof repo.findMany === 'function' ? repo : null;
}

function getLeaseLogRepo(fastify: FastifyInstance): SafeAny | null {
  const repo = (fastify.prisma as SafeAny)?.crm?.crmOmicallSipLeaseLog;
  return repo && typeof repo.findFirst === 'function' ? repo : null;
}

export async function countActiveSharedSlotsInGroup(
  fastify: FastifyInstance,
  poolGroup: OmiCallSipPoolGroup
): Promise<number> {
  const repo = (fastify.prisma as SafeAny)?.crm?.crmOmicallSipPool;
  if (!repo || typeof repo.count !== 'function') return 0;
  try {
    return await repo.count({
      where: {
        poolGroup,
        allocationMode: 'SHARED_POOL',
        isActive: true,
      },
    });
  } catch {
    return 0;
  }
}

export async function isExtensionInSharedPool(fastify: FastifyInstance, extension?: string | null): Promise<boolean> {
  const ext = String(extension || '').trim();
  if (!ext) return false;
  const repo = (fastify.prisma as SafeAny)?.crm?.crmOmicallSipPool;
  if (!repo || typeof repo.findFirst !== 'function') return false;
  try {
    const slot = await repo.findFirst({
      where: {
        extension: ext,
        allocationMode: 'SHARED_POOL',
        isActive: true,
      },
      select: { id: true },
    });
    return Boolean(slot);
  } catch {
    return false;
  }
}

export async function listPoolSlotsWithStatus(
  fastify: FastifyInstance,
  now = new Date()
): Promise<OmiCallSipPoolSlotPayload[]> {
  const repo = getSipPoolRepo(fastify);
  if (!repo) return [];

  const slots = await repo.findMany({
    orderBy: [{ poolGroup: 'asc' }, { extension: 'asc' }],
  });

  const staffIds = new Set<number>();
  for (const slot of slots) {
    if (slot.leasedByStaffId) staffIds.add(slot.leasedByStaffId);
    if (slot.dedicatedStaffId) staffIds.add(slot.dedicatedStaffId);
  }

  const staffMap = new Map<number, string>();
  if (staffIds.size > 0) {
    const staffRows = await fastify.prisma.crm.crmStaff.findMany({
      where: { id: { in: Array.from(staffIds) } },
      select: { id: true, displayName: true },
    });
    for (const s of staffRows) {
      staffMap.set(s.id, s.displayName);
    }
  }

  return slots.map((slot: SafeAny) => {
    const isCurrentlyLeased = Boolean(
      slot.leasedByStaffId && slot.leaseExpiresAt && new Date(slot.leaseExpiresAt).getTime() > now.getTime()
    );
    return {
      id: slot.id,
      extension: slot.extension,
      phoneNumber: slot.phoneNumber || null,
      hasSipPassword: Boolean(slot.sipPassword),
      poolGroup: (normalizePoolGroup(slot.poolGroup) || 'TELESALES_POOL') as OmiCallSipPoolGroup,
      allocationMode: normalizeAccessMode(slot.allocationMode),
      dedicatedStaffId: slot.dedicatedStaffId ?? null,
      dedicatedStaffName: slot.dedicatedStaffId ? staffMap.get(slot.dedicatedStaffId) || null : null,
      isActive: Boolean(slot.isActive),
      leasedByStaffId: isCurrentlyLeased ? slot.leasedByStaffId : null,
      leasedByStaffName: isCurrentlyLeased && slot.leasedByStaffId ? staffMap.get(slot.leasedByStaffId) || null : null,
      leasedAt: isCurrentlyLeased && slot.leasedAt ? new Date(slot.leasedAt).toISOString() : null,
      leaseExpiresAt: isCurrentlyLeased && slot.leaseExpiresAt ? new Date(slot.leaseExpiresAt).toISOString() : null,
      lastCallUuid: isCurrentlyLeased ? slot.lastCallUuid || null : null,
      lastUsedAt: slot.lastUsedAt ? new Date(slot.lastUsedAt).toISOString() : null,
      isCurrentlyLeased,
    };
  });
}

export async function getPoolGroupStatus(
  fastify: FastifyInstance,
  poolGroup: OmiCallSipPoolGroup,
  now = new Date()
): Promise<OmiCallSipPoolStatusPayload> {
  const repo = getSipPoolRepo(fastify);
  if (!repo) {
    return { poolGroup, totalSlots: 0, availableSlots: 0, busySlots: 0, activeCallers: [] };
  }

  const slots = await repo.findMany({
    where: {
      poolGroup,
      allocationMode: 'SHARED_POOL',
      isActive: true,
    },
    orderBy: [{ extension: 'asc' }],
  });

  const busyStaffIds = new Set<number>();
  const busyList: Array<{ staffId: number; extension: string; expiresAt: Date | null }> = [];
  for (const slot of slots) {
    if (slot.leasedByStaffId && slot.leaseExpiresAt && new Date(slot.leaseExpiresAt).getTime() > now.getTime()) {
      busyStaffIds.add(slot.leasedByStaffId);
      busyList.push({
        staffId: slot.leasedByStaffId,
        extension: slot.extension,
        expiresAt: slot.leaseExpiresAt ? new Date(slot.leaseExpiresAt) : null,
      });
    }
  }

  const staffNameById = new Map<number, string>();
  if (busyStaffIds.size > 0) {
    const rows = await fastify.prisma.crm.crmStaff.findMany({
      where: { id: { in: Array.from(busyStaffIds) } },
      select: { id: true, displayName: true },
    });
    for (const r of rows) {
      staffNameById.set(r.id, r.displayName);
    }
  }

  const totalSlots = slots.length;
  const busySlots = busyList.length;
  const availableSlots = Math.max(0, totalSlots - busySlots);

  return {
    poolGroup,
    totalSlots,
    availableSlots,
    busySlots,
    activeCallers: busyList.map((item) => ({
      staffName: staffNameById.get(item.staffId) || `Staff #${item.staffId}`,
      extension: item.extension,
      expiresAt: item.expiresAt ? item.expiresAt.toISOString() : null,
    })),
  };
}

export type AcquirePoolLeaseResult =
  | { kind: 'ok'; lease: OmiCallSipPoolAcquireResponse }
  | { kind: 'no_slots'; poolGroup: OmiCallSipPoolGroup }
  | { kind: 'exhausted'; status: OmiCallSipPoolStatusPayload };

function safeDecryptSipPassword(encrypted: string): string {
  try {
    return decrypt(encrypted);
  } catch {
    return '';
  }
}

function buildAcquireResponse(params: {
  slot: SafeAny;
  leaseToken: string;
  poolGroup: OmiCallSipPoolGroup;
  outboundHotlineMode: OmiCallOutboundHotlineMode;
  expiresAt: Date;
}): OmiCallSipPoolAcquireResponse {
  const sipPassword = safeDecryptSipPassword(params.slot.sipPassword);

  return {
    leaseToken: params.leaseToken,
    sipRealm: process.env.OMICALL_SIP_DOMAIN || 'quangnguyen2',
    sipUser: params.slot.extension,
    sipPassword,
    phoneNumber: params.slot.phoneNumber || '',
    outboundHotlineMode: params.outboundHotlineMode,
    teamCallHotlines: OMICALL_TEAM_CALL_HOTLINES,
    poolGroup: params.poolGroup,
    expiresAt: params.expiresAt.toISOString(),
  };
}

export async function acquirePoolLease(
  fastify: FastifyInstance,
  params: {
    staffId: number;
    poolGroup: OmiCallSipPoolGroup;
    customerPhone?: string | null;
    legacyUserId?: number | null;
    dialSource?: OmiCallDialSource | null;
    outboundHotlineMode: OmiCallOutboundHotlineMode;
    now?: Date;
  }
): Promise<AcquirePoolLeaseResult> {
  const now = params.now ?? new Date();
  const repo = getSipPoolRepo(fastify);
  const leaseLogRepo = getLeaseLogRepo(fastify);
  if (!repo) {
    return { kind: 'no_slots', poolGroup: params.poolGroup };
  }

  const normalizedPhone = params.customerPhone ? String(params.customerPhone).trim() || null : null;
  const normalizedLegacyUserId =
    typeof params.legacyUserId === 'number' && Number.isSafeInteger(params.legacyUserId) && params.legacyUserId > 0
      ? params.legacyUserId
      : null;
  const normalizedDialSource = params.dialSource ?? null;

  const activeSlots = await repo.findMany({
    where: {
      poolGroup: params.poolGroup,
      allocationMode: 'SHARED_POOL',
      isActive: true,
    },
    orderBy: [{ lastUsedAt: 'asc' }, { id: 'asc' }],
  });

  if (activeSlots.length === 0) {
    return { kind: 'no_slots', poolGroup: params.poolGroup };
  }

  // 1. Idempotent re-acquire if this staff member already holds a non-expired slot in this pool
  const existingOwned = activeSlots.find(
    (s: SafeAny) =>
      s.leasedByStaffId === params.staffId &&
      s.leaseToken &&
      s.leaseExpiresAt &&
      new Date(s.leaseExpiresAt).getTime() > now.getTime()
  );
  if (existingOwned) {
    const leasedAt = existingOwned.leasedAt ? new Date(existingOwned.leasedAt) : now;
    const maxAllowed = new Date(leasedAt.getTime() + MAX_LEASE_DURATION_MS);
    const extendedExpiry = new Date(Math.min(now.getTime() + INITIAL_LEASE_TTL_MS, maxAllowed.getTime()));
    await repo.update({
      where: { id: existingOwned.id },
      data: { leaseExpiresAt: extendedExpiry },
    });
    if (
      leaseLogRepo &&
      existingOwned.leaseToken &&
      (normalizedPhone || normalizedLegacyUserId || normalizedDialSource)
    ) {
      await leaseLogRepo
        .updateMany({
          where: { leaseToken: existingOwned.leaseToken, releasedAt: null },
          data: {
            ...(normalizedPhone ? { customerPhone: normalizedPhone } : {}),
            ...(normalizedLegacyUserId ? { legacyUserId: normalizedLegacyUserId } : {}),
            ...(normalizedDialSource ? { dialSource: normalizedDialSource } : {}),
          },
        })
        .catch(() => {});
    }
    return {
      kind: 'ok',
      lease: buildAcquireResponse({
        slot: existingOwned,
        leaseToken: existingOwned.leaseToken,
        poolGroup: params.poolGroup,
        outboundHotlineMode: params.outboundHotlineMode,
        expiresAt: extendedExpiry,
      }),
    };
  }

  // 2. Try free or expired candidates in LRU rotation order
  const candidates = activeSlots.filter(
    (s: SafeAny) => !s.leasedByStaffId || !s.leaseExpiresAt || new Date(s.leaseExpiresAt).getTime() <= now.getTime()
  );

  for (const candidate of candidates) {
    const leaseToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(now.getTime() + INITIAL_LEASE_TTL_MS);

    const claimed = await repo.updateMany({
      where: {
        id: candidate.id,
        isActive: true,
        allocationMode: 'SHARED_POOL',
        OR: [{ leasedByStaffId: null }, { leaseExpiresAt: { lte: now } }],
      },
      data: {
        leasedByStaffId: params.staffId,
        leaseToken,
        leasedAt: now,
        leaseExpiresAt: expiresAt,
        lastCallUuid: null,
      },
    });

    if (claimed.count === 1) {
      if (leaseLogRepo) {
        if (candidate.leasedByStaffId) {
          await leaseLogRepo
            .updateMany({
              where: { poolSlotId: candidate.id, releasedAt: null },
              data: { releasedAt: now, releaseReason: 'expired_takeover' },
            })
            .catch(() => {});
        }
        await leaseLogRepo
          .create({
            data: {
              poolSlotId: candidate.id,
              extension: candidate.extension,
              poolGroup: params.poolGroup,
              staffId: params.staffId,
              leaseToken,
              customerPhone: normalizedPhone,
              legacyUserId: normalizedLegacyUserId,
              dialSource: normalizedDialSource,
              leasedAt: now,
            },
          })
          .catch(() => {});
      }

      return {
        kind: 'ok',
        lease: buildAcquireResponse({
          slot: candidate,
          leaseToken,
          poolGroup: params.poolGroup,
          outboundHotlineMode: params.outboundHotlineMode,
          expiresAt,
        }),
      };
    }
  }

  const status = await getPoolGroupStatus(fastify, params.poolGroup, now);
  return { kind: 'exhausted', status };
}

export async function heartbeatPoolLease(
  fastify: FastifyInstance,
  params: {
    staffId: number;
    leaseToken: string;
    callUuid?: string | null;
    customerPhone?: string | null;
    now?: Date;
  }
): Promise<{ ok: boolean; expiresAt?: string }> {
  const now = params.now ?? new Date();
  const repo = getSipPoolRepo(fastify);
  const leaseLogRepo = getLeaseLogRepo(fastify);
  if (!repo || !params.leaseToken) return { ok: false };

  const slot = await repo.findFirst({
    where: {
      leasedByStaffId: params.staffId,
      leaseToken: params.leaseToken,
    },
  });

  if (!slot || !slot.leaseExpiresAt || new Date(slot.leaseExpiresAt).getTime() <= now.getTime()) {
    return { ok: false };
  }

  const leasedAt = slot.leasedAt ? new Date(slot.leasedAt) : now;
  const maxAllowed = new Date(leasedAt.getTime() + MAX_LEASE_DURATION_MS);
  if (now.getTime() >= maxAllowed.getTime()) {
    return { ok: false };
  }

  const nextExpiry = new Date(Math.min(now.getTime() + HEARTBEAT_EXTEND_MS, maxAllowed.getTime()));
  const cleanUuid = params.callUuid ? String(params.callUuid).trim() || null : null;
  const cleanPhone = params.customerPhone ? String(params.customerPhone).trim() || null : null;

  await repo.update({
    where: { id: slot.id },
    data: {
      leaseExpiresAt: nextExpiry,
      ...(cleanUuid ? { lastCallUuid: cleanUuid } : {}),
    },
  });

  if (leaseLogRepo && (cleanUuid || cleanPhone)) {
    await leaseLogRepo
      .updateMany({
        where: { leaseToken: params.leaseToken, staffId: params.staffId, releasedAt: null },
        data: {
          ...(cleanUuid ? { callUuid: cleanUuid } : {}),
          ...(cleanPhone ? { customerPhone: cleanPhone } : {}),
        },
      })
      .catch(() => {});
  }

  return { ok: true, expiresAt: nextExpiry.toISOString() };
}

export async function releasePoolLease(
  fastify: FastifyInstance,
  params: {
    staffId: number;
    leaseToken?: string | null;
    reason?: string | null;
    now?: Date;
  }
): Promise<{ released: boolean }> {
  const now = params.now ?? new Date();
  const repo = getSipPoolRepo(fastify);
  const leaseLogRepo = getLeaseLogRepo(fastify);
  if (!repo) return { released: false };

  const whereSlot: SafeAny = { leasedByStaffId: params.staffId };
  if (params.leaseToken) {
    whereSlot.leaseToken = params.leaseToken;
  }

  const slots = await repo.findMany({ where: whereSlot });
  if (slots.length === 0) return { released: false };

  const reason = params.reason ? String(params.reason).trim().slice(0, 50) : 'client_release';
  for (const slot of slots) {
    await repo.updateMany({
      where: {
        id: slot.id,
        leasedByStaffId: params.staffId,
        ...(params.leaseToken ? { leaseToken: params.leaseToken } : {}),
      },
      data: {
        leasedByStaffId: null,
        leaseToken: null,
        leasedAt: null,
        leaseExpiresAt: null,
        lastCallUuid: null,
        lastUsedAt: now,
      },
    });

    if (leaseLogRepo) {
      await leaseLogRepo
        .updateMany({
          where: {
            poolSlotId: slot.id,
            staffId: params.staffId,
            releasedAt: null,
            ...(params.leaseToken ? { leaseToken: params.leaseToken } : {}),
          },
          data: {
            releasedAt: now,
            releaseReason: reason,
          },
        })
        .catch(() => {});
    }
  }

  return { released: true };
}

export async function forceReleasePoolSlot(
  fastify: FastifyInstance,
  slotId: number,
  now = new Date()
): Promise<{ released: boolean }> {
  const repo = getSipPoolRepo(fastify);
  const leaseLogRepo = getLeaseLogRepo(fastify);
  if (!repo) return { released: false };

  const slot = await repo.findUnique({ where: { id: slotId } });
  if (!slot) return { released: false };

  await repo.update({
    where: { id: slotId },
    data: {
      leasedByStaffId: null,
      leaseToken: null,
      leasedAt: null,
      leaseExpiresAt: null,
      lastCallUuid: null,
      ...(slot.leasedByStaffId ? { lastUsedAt: now } : {}),
    },
  });

  if (leaseLogRepo) {
    await leaseLogRepo
      .updateMany({
        where: { poolSlotId: slotId, releasedAt: null },
        data: { releasedAt: now, releaseReason: 'admin_force_release' },
      })
      .catch(() => {});
  }

  return { released: true };
}
