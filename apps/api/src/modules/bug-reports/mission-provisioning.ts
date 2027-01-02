import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { extractModelTierFromLabel, missionOwner } from './mission-model.js';
import { safeJsonParse } from './service/bug-report-filters.js';

const macAttemptLimit = 3;
const startupErrors = new Map([
  [
    'CODEX_SANDBOX_MISMATCH',
    'Quyền của phiên Codex khác với cấu hình Mission. Kiểm tra quyền mạng và thư mục làm việc.',
  ],
  ['CODEX_START_TIMEOUT', 'Quá thời gian khởi tạo Codex.'],
  ['CODEX_WORKTREE_FAILED', 'Không thể chuẩn bị thư mục làm việc của ticket.'],
  ['CODEX_APP_SERVER_UNAVAILABLE', 'Không thể khởi tạo phiên Codex.'],
]);

export function provisioningIssue(job: {
  status: string;
  executionPhase: string;
  executionOwner?: string;
  ideProvisioningFailureCode?: string | null;
  ideProvisioningAttemptCount?: number;
}) {
  const code = job.ideProvisioningFailureCode;
  if (job.status !== 'PENDING' || job.executionPhase !== 'IDE_PROVISIONING_PENDING' || !code) return;
  const cause = startupErrors.get(code);
  if (!cause) return;
  const machine = job.executionOwner === 'AG_WIN' ? 'Zorin' : job.executionOwner === 'IDE' ? 'IDE' : 'Mac';
  const attempt = job.ideProvisioningAttemptCount ? ` · lần ${job.ideProvisioningAttemptCount}` : '';
  const retry = job.executionOwner === 'AUTO' ? 'Tự thử lại, ưu tiên Zorin.' : 'Sẽ tự thử lại.';
  return `${machine}${attempt}. ${cause} ${retry}`;
}

export async function deferProvisioning(app: FastifyInstance, id: string, requestId: string, failureCode: string) {
  const crm = app.prisma.crm;
  const job = await crm.crmInboxImplementationJob.findUnique?.({
    where: { id },
    select: {
      reportId: true,
      sourceVersion: true,
      executionOwner: true,
      progressLabel: true,
      ideProvisioningAttemptCount: true,
    },
  });
  const attempts = Math.max(1, job?.ideProvisioningAttemptCount ?? 1);
  const tier = extractModelTierFromLabel(job?.progressLabel);
  let reroute = false;
  // Claim replaces AUTO with the machine. Only the matching approval can restore AUTO.
  if (
    job?.executionOwner === 'AG_MAC' &&
    tier === 'codex' &&
    attempts >= macAttemptLimit &&
    startupErrors.has(failureCode)
  ) {
    const audit = await crm.crmBugReportAudit.findFirst({
      where: { reportId: job.reportId, action: 'IMPLEMENTATION_APPROVED' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { afterJson: true },
    });
    const approval = safeJsonParse<Record<string, unknown> | null>(audit?.afterJson ?? null, null);
    reroute =
      approval?.executionOwner === 'AUTO' &&
      approval.modelTier === 'codex' &&
      approval.implementationApprovalSourceVersion === job.sourceVersion;
  }
  const owner = reroute ? 'AUTO' : job?.executionOwner;
  const label = owner ? missionOwner(owner, tier) : 'Codex IDE';
  const backoffMs = Math.min(300_000, 60_000 * 2 ** (attempts - 1));
  return crm.crmInboxImplementationJob.updateMany({
    where: {
      id,
      status: 'PENDING',
      ideProvisioningRequestId: requestId,
      ideProvisioningState: 'LEASED',
      ideProvisioningAttemptCount: job?.ideProvisioningAttemptCount,
      ideTaskId: null,
      ideHandoffRevokedAt: null,
    },
    data: {
      // Invalidate late completions from the previous machine before opening the queue.
      ...(reroute ? { executionOwner: 'AUTO', ideProvisioningRequestId: randomUUID() } : {}),
      ideProvisioningState: 'PENDING',
      ideProvisioningLeaseToken: null,
      ideProvisioningLeaseExpiresAt: new Date(Date.now() + backoffMs),
      ideProvisioningFailureCode: failureCode,
      executionPhase: 'IDE_PROVISIONING_PENDING',
      progressLabel: `Chờ ${label} tạo handoff cục bộ.${tier ? ` [model:${tier}]` : ''}`,
    },
  });
}
