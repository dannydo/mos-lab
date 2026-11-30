import { FastifyInstance } from 'fastify';
import { BookingOverrideRecord, defaultIosOverrideRepo } from './ios-overrides.service.js';
import { settleIosOrderWithLegacyPhp } from './ios-legacy-bridge.service.js';
import { invalidateStaffStatsCache } from './ios-staff-stats.service.js';

export interface PendingLegacySettlementJob {
  orderId: number;
  fallbackOverride: BookingOverrideRecord;
  activeStaffId: number;
}

const inFlightSettlementOrderIds = new Set<number>();
const settlementCooldownUntilByOrderId = new Map<number, number>();
const SETTLEMENT_RETRY_COOLDOWN_MS = 30_000;
const MAX_CONCURRENT_SETTLEMENTS = 2;

let activeWorkers = 0;
const pendingQueue: Array<{ fastify: FastifyInstance; job: PendingLegacySettlementJob }> = [];

function pruneCooldownMap(now: number): void {
  if (settlementCooldownUntilByOrderId.size <= 500) return;
  for (const [id, until] of settlementCooldownUntilByOrderId) {
    if (until <= now) settlementCooldownUntilByOrderId.delete(id);
  }
}

async function processSettlementJob(fastify: FastifyInstance, job: PendingLegacySettlementJob): Promise<void> {
  const { orderId, fallbackOverride, activeStaffId } = job;
  try {
    await defaultIosOverrideRepo.withBookingLock(orderId, async () => {
      const freshOvr: BookingOverrideRecord =
        (await defaultIosOverrideRepo.loadBookingOverride(orderId)) || fallbackOverride;
      const settleStatus = String(freshOvr.billing?.settlementStatus || '');
      if (
        freshOvr.status !== 'DONE' ||
        settleStatus === 'SETTLED_COMPLETED' ||
        settleStatus === 'PENDING_COUNTER_SETTLEMENT' ||
        settleStatus === 'PENDING_POST_CHECKOUT_ADJUSTMENT' ||
        settleStatus === 'DEMO_ONLY'
      ) {
        return;
      }

      const assignedStaffId = Number(freshOvr.assignedStaffId || freshOvr.checkOutStaffId || activeStaffId);
      const checkInStaffId = Number(freshOvr.checkInStaffId || assignedStaffId || activeStaffId);
      const checkOutStaffId = Number(freshOvr.checkOutStaffId || assignedStaffId || activeStaffId);

      const settlement = await settleIosOrderWithLegacyPhp(
        {
          bookingId: orderId,
          mergedOverride: freshOvr,
          checkInStaffId,
          assignedStaffId,
          checkOutStaffId,
        },
        {
          loadSettlementReceipt: (id) => defaultIosOverrideRepo.loadSettlementReceipt(id),
          saveSettlementReceipt: (id, receipt) => defaultIosOverrideRepo.saveSettlementReceipt(id, receipt),
        }
      );

      if (
        settlement.settlementStatus === 'SETTLED_COMPLETED' ||
        settlement.settlementStatus === 'PENDING_COUNTER_SETTLEMENT'
      ) {
        const updatedOvr: BookingOverrideRecord = {
          ...freshOvr,
          orderState: settlement.orderState,
          billing: {
            ...(freshOvr.billing || {}),
            settlementStatus: settlement.settlementStatus,
            ...(settlement.bankTransferRef ? { bankTransferRef: settlement.bankTransferRef } : {}),
            legacySyncedAt: settlement.settledAt,
          },
        };
        await defaultIosOverrideRepo.saveBookingOverride(orderId, updatedOvr);
        invalidateStaffStatsCache([activeStaffId, assignedStaffId, checkInStaffId, checkOutStaffId]);
      }
    });
  } catch (err) {
    fastify.log?.warn?.({ err, orderId }, '[iOS] Background Legacy settlement reconciliation failed');
  } finally {
    const now = Date.now();
    pruneCooldownMap(now);
    settlementCooldownUntilByOrderId.set(orderId, now + SETTLEMENT_RETRY_COOLDOWN_MS);
    inFlightSettlementOrderIds.delete(orderId);
  }
}

function drainQueue(): void {
  while (activeWorkers < MAX_CONCURRENT_SETTLEMENTS && pendingQueue.length > 0) {
    const next = pendingQueue.shift();
    if (!next) break;
    activeWorkers += 1;
    void processSettlementJob(next.fastify, next.job).finally(() => {
      activeWorkers -= 1;
      drainQueue();
    });
  }
}

/**
 * Enqueues unsettled DONE bookings for asynchronous Legacy PHP reconciliation
 * so `GET /api/ios/bookings` never stalls on external HTTP calls or retries.
 */
export function enqueueIosBackgroundSettlements(fastify: FastifyInstance, jobs: PendingLegacySettlementJob[]): number {
  if (jobs.length === 0) return 0;
  const now = Date.now();
  let enqueued = 0;

  for (const job of jobs) {
    if (inFlightSettlementOrderIds.has(job.orderId)) continue;
    const cooldownUntil = settlementCooldownUntilByOrderId.get(job.orderId) || 0;
    if (cooldownUntil > now) continue;

    inFlightSettlementOrderIds.add(job.orderId);
    pendingQueue.push({ fastify, job });
    enqueued += 1;
  }

  if (enqueued > 0) {
    drainQueue();
  }
  return enqueued;
}
