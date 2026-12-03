import type { FastifyInstance } from 'fastify';
import { MAX_LEASE_DURATION_MS } from './omicall-sip-pool.service.js';

const LEASE_MATCH_WINDOW_PAD_MS = 2 * 60 * 1000;

function normalizePhoneSuffix(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 9 ? digits.slice(-9) : digits;
}

function getSipPoolRepo(fastify: FastifyInstance): SafeAny | null {
  const repo = (fastify.prisma as SafeAny)?.crm?.crmOmicallSipPool;
  return repo && typeof repo.findMany === 'function' ? repo : null;
}

function getLeaseLogRepo(fastify: FastifyInstance): SafeAny | null {
  const repo = (fastify.prisma as SafeAny)?.crm?.crmOmicallSipLeaseLog;
  return repo && typeof repo.findFirst === 'function' ? repo : null;
}

export async function releasePoolLeaseByWebhook(
  fastify: FastifyInstance,
  params: { extension?: string | null; callUuid?: string | null; now?: Date }
): Promise<boolean> {
  const now = params.now ?? new Date();
  const repo = getSipPoolRepo(fastify);
  const leaseLogRepo = getLeaseLogRepo(fastify);
  if (!repo) return false;

  const cleanUuid = params.callUuid ? String(params.callUuid).trim() : '';
  const cleanExt = params.extension ? String(params.extension).trim() : '';

  let targetSlot: SafeAny = null;
  if (cleanUuid) {
    targetSlot = await repo.findFirst({
      where: {
        lastCallUuid: cleanUuid,
        leasedByStaffId: { not: null },
      },
    });
  }

  if (!targetSlot && cleanExt) {
    const candidate = await repo.findFirst({
      where: {
        extension: cleanExt,
        allocationMode: 'SHARED_POOL',
        leasedByStaffId: { not: null },
      },
    });
    if (candidate) {
      const sameOrUnboundCall = !candidate.lastCallUuid || !cleanUuid || candidate.lastCallUuid === cleanUuid;
      const startedBeforeNow = !candidate.leasedAt || new Date(candidate.leasedAt).getTime() <= now.getTime();
      if (sameOrUnboundCall && startedBeforeNow) {
        targetSlot = candidate;
      }
    }
  }

  if (!targetSlot || !targetSlot.leasedByStaffId) return false;

  const released = await repo.updateMany({
    where: {
      id: targetSlot.id,
      leaseToken: targetSlot.leaseToken,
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

  if (released.count === 1 && leaseLogRepo && targetSlot.leaseToken) {
    await leaseLogRepo
      .updateMany({
        where: { leaseToken: targetSlot.leaseToken, releasedAt: null },
        data: {
          releasedAt: now,
          releaseReason: 'webhook_hangup',
          ...(cleanUuid ? { callUuid: cleanUuid } : {}),
        },
      })
      .catch(() => {});
    return true;
  }

  return false;
}

export interface LeaseHistoryAttribution {
  staffId: number;
  legacyUserId: number | null;
  dialSource: string | null;
}

/**
 * Resolves attribution (staffId, optional attached legacyUserId, dialSource)
 * for an incoming CDR record from persistent lease history.
 */
export async function resolveAttributionFromLeaseHistory(
  fastify: FastifyInstance,
  params: {
    extension?: string | null;
    callUuid?: string | null;
    customerPhone?: string | null;
    timeStartCall?: Date | null;
  }
): Promise<LeaseHistoryAttribution | null> {
  const leaseLogRepo = getLeaseLogRepo(fastify);
  if (!leaseLogRepo) return null;

  const toAttribution = (entry: SafeAny): LeaseHistoryAttribution | null => {
    if (!entry?.staffId) return null;
    return {
      staffId: entry.staffId,
      legacyUserId: typeof entry.legacyUserId === 'number' && entry.legacyUserId > 0 ? entry.legacyUserId : null,
      dialSource: typeof entry.dialSource === 'string' && entry.dialSource ? entry.dialSource : null,
    };
  };

  const cleanUuid = params.callUuid ? String(params.callUuid).trim() : '';
  if (cleanUuid) {
    try {
      const byUuid = await leaseLogRepo.findFirst({
        where: { callUuid: cleanUuid },
        orderBy: { id: 'desc' },
        select: { staffId: true, legacyUserId: true, dialSource: true },
      });
      const resolved = toAttribution(byUuid);
      if (resolved) return resolved;
    } catch {
      // ignore and fall through to time-window match
    }
  }

  const cleanExt = params.extension ? String(params.extension).trim() : '';
  if (!cleanExt) return null;

  const callStart = params.timeStartCall || new Date();
  const minLeasedAt = new Date(callStart.getTime() - MAX_LEASE_DURATION_MS - LEASE_MATCH_WINDOW_PAD_MS);
  const maxLeasedAt = new Date(callStart.getTime() + LEASE_MATCH_WINDOW_PAD_MS);

  try {
    const candidates = await leaseLogRepo.findMany({
      where: {
        extension: cleanExt,
        leasedAt: {
          gte: minLeasedAt,
          lte: maxLeasedAt,
        },
      },
      orderBy: [{ leasedAt: 'desc' }, { id: 'desc' }],
      take: 15,
    });

    const targetSuffix = normalizePhoneSuffix(params.customerPhone);
    const callTimeMs = callStart.getTime();

    const coveringWindow = candidates.filter((entry: SafeAny) => {
      const leasedAtMs = new Date(entry.leasedAt).getTime();
      const endMs = entry.releasedAt ? new Date(entry.releasedAt).getTime() : leasedAtMs + MAX_LEASE_DURATION_MS;
      return callTimeMs >= leasedAtMs - LEASE_MATCH_WINDOW_PAD_MS && callTimeMs <= endMs + LEASE_MATCH_WINDOW_PAD_MS;
    });

    if (targetSuffix) {
      const phoneMatch = coveringWindow.find(
        (entry: SafeAny) => normalizePhoneSuffix(entry.customerPhone) === targetSuffix
      );
      const resolved = toAttribution(phoneMatch);
      if (resolved) return resolved;
    }

    if (coveringWindow.length > 0) {
      const resolved = toAttribution(coveringWindow[0]);
      if (resolved) return resolved;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves the exact staffId for an incoming CDR record from persistent lease history.
 */
export async function resolveStaffIdFromLeaseHistory(
  fastify: FastifyInstance,
  params: {
    extension?: string | null;
    callUuid?: string | null;
    customerPhone?: string | null;
    timeStartCall?: Date | null;
  }
): Promise<number | null> {
  const res = await resolveAttributionFromLeaseHistory(fastify, params);
  return res?.staffId ?? null;
}
