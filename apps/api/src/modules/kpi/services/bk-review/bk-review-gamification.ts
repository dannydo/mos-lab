import type { FastifyInstance } from 'fastify';
import type { BkReviewRankBadge, BkReviewStaffMetrics } from '@mos-lab/shared';

/**
 * Computes BK Idol Rank Badge ('S+' | 'S' | 'A' | 'B') from live/snapshot KPI metrics
 * combined with AI guess alignment score when available.
 */
export function computeStaffRankBadge(
  metrics: BkReviewStaffMetrics,
  alignmentScore?: number | null
): BkReviewRankBadge {
  const callScore = Math.min(115, Number(metrics.callCompliancePct || 0));
  const paceRatio =
    metrics.dailyBookingNeededWorkday > 0
      ? Math.min(130, (Number(metrics.bookingPerDayActual || 0) / metrics.dailyBookingNeededWorkday) * 100)
      : 100;
  const happyScore = Math.min(115, Number(metrics.happyCallCompliancePct || 0));

  const kpiComposite = callScore * 0.3 + paceRatio * 0.4 + happyScore * 0.3;
  const finalScore =
    typeof alignmentScore === 'number' && !Number.isNaN(alignmentScore)
      ? kpiComposite * 0.75 + Math.min(100, Math.max(0, alignmentScore)) * 0.25
      : kpiComposite;

  if (finalScore >= 95) return 'S+';
  if (finalScore >= 80) return 'S';
  if (finalScore >= 62) return 'A';
  return 'B';
}

/**
 * Counts consecutive recent Review entries with coachingStatus === 'COMMITTED'
 * per crmStaffId from newest to oldest.
 */
export async function computeCommitmentStreaksByStaff(
  fastify: FastifyInstance,
  crmStaffIds: number[]
): Promise<Map<number, number>> {
  const streaks = new Map<number, number>();
  const validIds = Array.from(new Set(crmStaffIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (validIds.length === 0) return streaks;

  const rows = await fastify.prisma.crm.crmBkReviewStaffEntry
    .findMany({
      where: { crmStaffId: { in: validIds } },
      select: { crmStaffId: true, coachingStatus: true, id: true },
      orderBy: [{ id: 'desc' }],
      take: validIds.length * 15,
    })
    .catch(() => []);

  const byStaff = new Map<number, string[]>();
  for (const r of rows) {
    const arr = byStaff.get(r.crmStaffId) || [];
    arr.push(r.coachingStatus);
    byStaff.set(r.crmStaffId, arr);
  }

  for (const sid of validIds) {
    const statuses = byStaff.get(sid) || [];
    let count = 0;
    for (const st of statuses) {
      if (st === 'COMMITTED') {
        count++;
      } else {
        break;
      }
    }
    streaks.set(sid, count);
  }

  return streaks;
}
