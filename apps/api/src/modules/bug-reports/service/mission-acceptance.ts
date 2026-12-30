import {
  validMissionBrief,
  type MissionBrief,
  type MissionAssessment,
  type MissionAcceptance,
  type InboxPlanDraft,
  type RecordInboxIdeImplementationReceiptRequest,
} from '@mos-lab/shared';
import { inboxImplementationPlanVersion } from '../inbox-implementation-version.js';
import { parseReleaseEvidence } from '../inbox-release-manifest.js';
import { InboxImplementationError } from '../inbox-implementation.service.js';

type Plan = { planVersion: string | null; sourceVersion: string | null; eventContextJson?: string | null };
export function approvedCriteria(plan?: Plan, version = plan?.planVersion) {
  const draft = parseReleaseEvidence(plan?.eventContextJson ?? null).approvedPlan as InboxPlanDraft | undefined;
  if (!draft?.acceptance && !version?.startsWith('v2:')) return;
  if (
    !draft?.acceptance ||
    !plan?.sourceVersion ||
    plan.planVersion !== version ||
    inboxImplementationPlanVersion(plan.sourceVersion, draft) !== plan.planVersion ||
    !validMissionBrief(draft.acceptance)
  )
    throw new InboxImplementationError('Tiêu chí đã đổi. Cần duyệt lại.', 409, 'STALE_CRITERIA');
  return draft.acceptance;
}

function labels(list: string[], min: number) {
  return (
    Array.isArray(list) &&
    list.length >= min &&
    list.length <= 8 &&
    list.every((v) => typeof v === 'string' && v.trim() && v.length <= 150)
  );
}

export function checkedAcceptance(
  brief: MissionBrief,
  assessment: MissionAssessment | undefined,
  patch: string,
  developer: string | null
): MissionAcceptance | null {
  if (
    !assessment ||
    typeof assessment.reviewer !== 'string' ||
    !assessment.reviewer.trim() ||
    assessment.reviewer === developer ||
    !patch ||
    assessment.patchHash !== patch ||
    !Array.isArray(assessment.checks) ||
    assessment.checks.length !== brief.criteria.length
  )
    return null;
  const checks = assessment.checks;
  if (
    !checks.every(
      (row, i) =>
        row?.criterion === brief.criteria[i] &&
        row.passed === true &&
        typeof row.observed === 'string' &&
        row.observed.trim().length >= 8 &&
        row.observed.length <= 480 &&
        row.probe &&
        labels(row.probe.steps, 0) &&
        labels(row.probe.visible, 1)
    )
  )
    return null;
  return {
    path: brief.path,
    checks: checks.map(({ criterion, passed, observed, probe }) => ({
      criterion,
      passed,
      observed,
      probe: { steps: probe.steps, visible: probe.visible },
    })),
  };
}

function screenshot(value: unknown, width: number) {
  if (
    typeof value !== 'string' ||
    value.length >= 1500000 ||
    value.length < 100 ||
    !/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(value)
  )
    return false;
  const png = Buffer.from(value, 'base64');
  return (
    png.toString('ascii', 12, 16) === 'IHDR' &&
    png.readUInt32BE(16) === width &&
    png.readUInt32BE(20) > 0 &&
    png.toString('ascii', png.length - 8, png.length - 4) === 'IEND'
  );
}

export function reviewCriteria(
  report: { inboxPlanJobs: Plan[] },
  job: { planVersion: string; ideTaskId: string | null },
  input: RecordInboxIdeImplementationReceiptRequest
) {
  const brief = approvedCriteria(
    report.inboxPlanJobs?.find((p) => p.planVersion === job.planVersion),
    job.planVersion
  );
  if (!brief) return;
  const accepted = checkedAcceptance(brief, input.assessment, input.patchHash, job.ideTaskId);
  const images = input.assessment?.screenshots;
  if (
    !accepted ||
    !Array.isArray(images) ||
    images.length !== 2 ||
    !screenshot(images[0], 1280) ||
    !screenshot(images[1], 390)
  )
    return null;
  return accepted;
}
