import type { FastifyInstance } from 'fastify';
import { normalizeCvFeatherRole } from '@mos-lab/shared';
import { CvlTrainingMentorshipService } from './cvl-training-mentorship.service.js';

export type CvFeatherTier = 'CVL' | 'CVLL';

/**
 * Resolves each technician's CVL / CVLL badge tier dynamically from live CRM roles
 * and active/historical CVL Training Mentorship windows for the queried date range.
 */
export async function resolveCvFeatherTierMapForRange(
  fastify: FastifyInstance,
  legacyStaffIds: number[],
  startPart: string,
  endPart: string
): Promise<Map<number, CvFeatherTier>> {
  const result = new Map<number, CvFeatherTier>();
  const validIds = Array.from(
    new Set(legacyStaffIds.map((id) => Math.floor(Number(id))).filter((id) => Number.isInteger(id) && id > 0))
  );
  if (validIds.length === 0) return result;

  const findManyStaff = fastify.prisma?.crm?.crmStaff?.findMany;
  const [crmStaffs, trainingPairs] = await Promise.all([
    typeof findManyStaff === 'function'
      ? findManyStaff({
          where: { legacyStaffId: { in: validIds }, isActive: true },
          select: { legacyStaffId: true, role: true },
        }).catch(() => [])
      : Promise.resolve([]),
    CvlTrainingMentorshipService.getActivePairsForRange(fastify, startPart, endPart).catch(() => []),
  ]);

  for (const staff of crmStaffs) {
    const legacyId = Number(staff.legacyStaffId || 0);
    if (legacyId <= 0) continue;
    const featherTier = normalizeCvFeatherRole(staff.role);
    if (featherTier === 'CVL' || featherTier === 'CVLL') {
      result.set(legacyId, featherTier);
    }
  }

  for (const pair of trainingPairs) {
    if (!pair.isActive || pair.outcome === 'RETURNED_TO_CV') continue;
    const menteeId = Math.floor(Number(pair.menteeLegacyStaffId || 0));
    if (menteeId > 0 && validIds.includes(menteeId) && !result.has(menteeId)) {
      result.set(menteeId, 'CVL');
    }
  }

  return result;
}
