import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { requireIdeTaskBridge } from './bug-report-route-guards.js';

const approved = { status: 'AWAITING_DEPLOY_REVIEW', executionPhase: 'DEPLOY_APPROVED', leaseToken: null };
const maxAttempts = 3;
const errors = {
  GIT: 'Git không thể lấy, gộp hoặc đẩy commit',
  CONFLICT: 'Git gặp xung đột khi gộp commit',
  VPS: 'Triển khai API trên VPS thất bại',
  VERIFY: 'Chưa xác minh được phiên bản hoặc bằng chứng phát hành',
  LIVE_QA: 'Kiểm tra chức năng trên bản phát hành chưa đạt',
  CHECKPOINT: 'Chưa ghi được xác nhận phát hành',
};
type Identity = { jobId: string; commitSha: string; token: string };

function validCandidate(body?: Partial<Identity>) {
  return (
    typeof body?.jobId === 'string' &&
    /^[0-9a-f-]{36}$/.test(body.jobId) &&
    typeof body.commitSha === 'string' &&
    /^[0-9a-f]{40}$/.test(body.commitSha)
  );
}

function current(body: Identity) {
  if (!validCandidate(body) || typeof body.token !== 'string' || !/^[0-9a-f-]{36}$/.test(body.token)) return null;
  return {
    ...approved,
    id: body.jobId,
    commitSha: body.commitSha,
    leasedBy: 'deploy:' + body.token,
    leaseExpiresAt: { gt: new Date() },
  };
}

function deployQueue(qaReady: boolean) {
  return qaReady ? { ...approved, executionPhase: { in: ['DEPLOY_APPROVED', 'WAITING_LIVE_QA'] } } : approved;
}

export async function availableDeployments(app: FastifyInstance, qaReady = false) {
  const jobs = app.prisma.crm.crmInboxImplementationJob;
  const now = new Date();
  const expired = { ...approved, leaseExpiresAt: { lte: now }, attemptCount: { gte: maxAttempts } };
  // A lost worker consumes its attempt, even if it could not post a failure.
  if (await jobs.findFirst({ where: expired, select: { id: true } })) {
    await jobs.updateMany({
      where: expired,
      data: {
        executionPhase: 'DEPLOY_BLOCKED',
        leasedBy: null,
        leaseExpiresAt: null,
        progressLabel: 'AutoDeploy đã dừng sau 3 lượt do hết thời gian xử lý.',
        lastProgressAt: now,
      },
    });
  }
  return jobs.findMany({
    where: {
      ...deployQueue(qaReady),
      commitSha: { not: null },
      attemptCount: { lt: maxAttempts },
      OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: now } }],
    },
    include: { report: { select: { id: true, requestType: true, title: true } } },
    orderBy: { updatedAt: 'asc' },
    take: 5,
  });
}

export function registerMissionDeployRoutes(app: FastifyInstance) {
  const guard = { preHandler: [requireIdeTaskBridge] };
  app.post('/ag-task-bridge/deploy/claim', guard, async (request, reply) => {
    const body = request.body as Pick<Identity, 'jobId' | 'commitSha'> & { revision: number };
    if (!validCandidate(body) || !Number.isSafeInteger(body.revision)) return reply.code(400).send();
    const token = randomUUID();
    const now = new Date();
    const result = await app.prisma.crm.crmInboxImplementationJob.updateMany({
      where: {
        ...deployQueue(request.headers['x-mission-qa-ready'] === '1'),
        id: body.jobId,
        commitSha: body.commitSha,
        progressCount: body.revision,
        attemptCount: { lt: maxAttempts },
        OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: now } }],
      },
      // Keep the implementation lease empty for the independent release verifier.
      data: {
        executionPhase: 'DEPLOY_APPROVED',
        leasedBy: 'deploy:' + token,
        leaseExpiresAt: new Date(now.getTime() + 20 * 60_000),
        attemptCount: { increment: 1 },
        progressCount: { increment: 1 },
        lastProgressAt: now,
        progressLabel: 'AutoDeploy đang đối chiếu commit và phiên bản production.',
      },
    });
    return reply.send({ data: result.count === 1 ? { token } : null });
  });
  app.post('/ag-task-bridge/deploy/current', guard, async (request, reply) => {
    const where = current(request.body as Identity);
    if (!where) return reply.code(400).send();
    const job = await app.prisma.crm.crmInboxImplementationJob.findFirst({ where, select: { id: true } });
    return reply.send({ data: Boolean(job) });
  });
  app.post('/ag-task-bridge/deploy/wait-qa', guard, async (request, reply) => {
    const where = current(request.body as Identity);
    if (!where) return reply.code(400).send();
    // Return only the current reservation. A waiting job has no expiring lease.
    const result = await app.prisma.crm.crmInboxImplementationJob.updateMany({
      where: { ...where, attemptCount: { gt: 0 } },
      data: {
        executionPhase: 'WAITING_LIVE_QA',
        leasedBy: null,
        leaseExpiresAt: null,
        attemptCount: { decrement: 1 },
        progressLabel: 'Đã triển khai. Chờ phiên QA để kiểm tra trên production trước khi gửi nghiệm thu.',
        lastProgressAt: new Date(),
      },
    });
    return reply.code(result.count === 1 ? 200 : 409).send({ data: result.count === 1 });
  });
  app.post('/ag-task-bridge/deploy/failure', guard, async (request, reply) => {
    const body = request.body as Identity & { stage: keyof typeof errors };
    const where = current(body);
    if (!where || typeof body.stage !== 'string' || !Object.hasOwn(errors, body.stage)) return reply.code(400).send();
    const jobs = app.prisma.crm.crmInboxImplementationJob;
    const job = await jobs.findFirst({ where, select: { attemptCount: true } });
    if (!job) return reply.code(409).send();
    const blocked = body.stage === 'CONFLICT' || job.attemptCount >= maxAttempts;
    const delay = job.attemptCount === 1 ? 60 : 180;
    const suffix = blocked ? 'Đã dừng. Kiểm tra trước khi duyệt lại.' : 'Thử lại sau ' + delay + ' giây.';
    const result = await jobs.updateMany({
      where,
      data: {
        executionPhase: blocked ? 'DEPLOY_BLOCKED' : 'DEPLOY_APPROVED',
        leasedBy: null,
        leaseExpiresAt: blocked ? null : new Date(Date.now() + delay * 1000),
        progressLabel: 'AutoDeploy ' + job.attemptCount + '/3 · ' + errors[body.stage] + '. ' + suffix,
        lastProgressAt: new Date(),
      },
    });
    return reply.code(result.count === 1 ? 200 : 409).send({ data: blocked });
  });
}
