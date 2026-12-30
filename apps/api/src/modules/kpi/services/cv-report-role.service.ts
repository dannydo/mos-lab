import type { FastifyInstance } from 'fastify';
import { type CvlTrainingMentorshipPair, getVietnamDateYmd, resolveCvlStatusForPeriod } from '@mos-lab/shared';
import { CvlTrainingMentorshipService } from './cvl-training-mentorship.service.js';

interface CvRoleHistory {
  role?: string;
  staffAuditsReceived?: { createdAt: Date; oldValue: string | null; newValue: string | null }[];
}

interface CvProgression {
  currentRole: string;
  promotedAt: Date | null;
}

export function resolveCvReportRole({
  legacyStaffId,
  staff,
  progression,
  pairs,
  startPart,
  endPart,
  todayYmd,
}: {
  legacyStaffId: number;
  staff?: CvRoleHistory;
  progression?: CvProgression | null;
  pairs: CvlTrainingMentorshipPair[];
  startPart: string;
  endPart: string;
  todayYmd: string;
}) {
  const month = endPart.slice(0, 7);
  const singleMonth = startPart.startsWith(month);
  // A return to CV applies from the first day of the payroll month, even for a partial report.
  function appliesToReport(date: Date, role: string | null) {
    const day = getVietnamDateYmd(date);
    return day <= endPart || (singleMonth && role?.toUpperCase() === 'CV' && day.startsWith(month));
  }

  const audits = staff?.staffAuditsReceived ?? [];
  const audit = audits.find((entry) => appliesToReport(entry.createdAt, entry.newValue));
  const lastChange = progression?.promotedAt;
  const hasProgression = lastChange && appliesToReport(lastChange, progression.currentRole);
  // Staff edits and career actions can both change a role. Use the last effective decision.
  const useAudit = audit && (!hasProgression || audit.createdAt >= lastChange);
  const effectiveAt = useAudit ? audit.createdAt : hasProgression ? lastChange : null;
  const role = useAudit ? audit.newValue : hasProgression ? progression.currentRole : null;
  const fallback = audits.at(-1)?.oldValue ?? (!lastChange ? (progression?.currentRole ?? staff?.role) : null);
  const officialRole = String(role ?? fallback ?? '').toUpperCase();
  const decisionDay = effectiveAt ? getVietnamDateYmd(effectiveAt) : null;
  const isReturnMonth = singleMonth && officialRole === 'CV' && decisionDay?.startsWith(month);
  const promotedAtYmd = isReturnMonth && decisionDay && decisionDay > endPart ? endPart : decisionDay;

  const periodStatus = resolveCvlStatusForPeriod({
    legacyStaffId,
    officialRole,
    promotedAtYmd,
    pairs,
    periodStartYmd: startPart,
    periodEndYmd: endPart,
    todayYmd,
  });
  return { periodStatus, officialRole, isReturnMonth };
}

export async function loadCvReportStaff(
  fastify: FastifyInstance,
  staffIds: number[],
  startPart: string,
  endPart: string
) {
  const ids = [...new Set(staffIds.filter((id) => id > 0))];
  const result = new Map<
    number,
    {
      id?: number;
      displayName?: string | null;
      avatarUrl?: string | null;
      isCvlInPeriod: boolean;
    }
  >();
  if (!ids.length) return result;

  const [staffRows, { pairs }] = await Promise.all([
    fastify.prisma.crm.crmStaff.findMany({
      where: { legacyStaffId: { in: ids } },
      select: {
        id: true,
        legacyStaffId: true,
        displayName: true,
        avatarUrl: true,
        role: true,
        careerProgression: { select: { currentRole: true, promotedAt: true } },
        staffAuditsReceived: {
          where: { fieldName: 'role' },
          select: { createdAt: true, newValue: true, oldValue: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        },
      },
    }),
    CvlTrainingMentorshipService.getConfig(fastify),
  ]);
  const byId = new Map(staffRows.map((staff) => [staff.legacyStaffId, staff]));
  const todayYmd = getVietnamDateYmd();
  for (const legacyStaffId of ids) {
    const staff = byId.get(legacyStaffId);
    const { periodStatus } = resolveCvReportRole({
      legacyStaffId,
      staff,
      progression: staff?.careerProgression,
      pairs,
      startPart,
      endPart,
      todayYmd,
    });
    result.set(legacyStaffId, {
      id: staff?.id,
      displayName: staff?.displayName,
      avatarUrl: staff?.avatarUrl,
      isCvlInPeriod: periodStatus.isCvlInPeriod,
    });
  }
  return result;
}
