import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  type CustomerCare24hSettings,
  type CustomerCare24hWorkstationContext,
  type CustomerCareTaskStatus,
  type SafeAny,
  type SubmitCareWorkstationDto,
} from '@mos-lab/shared';
import { recordCareAudit } from './customer-care-24h-audit.service.js';
import { createFollowUpRecord } from './customer-care-24h-follow-up.service.js';
import { createCareIssue } from './customer-care-24h-issue.service.js';
import { getCustomerCare24hSettings } from './customer-care-24h-settings.service.js';
import { hydrateWorkstationContext } from './customer-care-24h-workstation.helper.js';

export interface CareActor {
  id: number;
  displayName: string;
  role?: string;
}

export async function releaseExpiredLocks(
  fastify: FastifyInstance,
  settings: CustomerCare24hSettings
): Promise<number> {
  const timeoutMinutes = settings.dataPool.lockTimeoutMinutes;
  if (!timeoutMinutes || timeoutMinutes <= 0) return 0;

  const now = new Date();
  const expiredTasks = await fastify.prisma.crm.crmCustomerCareTask.findMany({
    where: {
      status: 'LOCKED',
      lockExpiresAt: { lt: now },
    },
    select: { id: true, customerId: true, lockedByStaffId: true, lockVersion: true },
  });
  if (expiredTasks.length === 0) return 0;

  let released = 0;
  for (const item of expiredTasks) {
    const res = await fastify.prisma.crm.crmCustomerCareTask.updateMany({
      where: {
        id: item.id,
        status: 'LOCKED',
        lockVersion: item.lockVersion,
      },
      data: {
        status: 'POOL',
        lockedByStaffId: null,
        lockedAt: null,
        lockExpiresAt: null,
        lockVersion: { increment: 1 },
      },
    });
    if (res.count === 1) {
      released += 1;
      await recordCareAudit(fastify, {
        entityType: 'CARE_TASK',
        entityId: item.id,
        careTaskId: item.id,
        customerId: item.customerId,
        action: 'LOCK_EXPIRED_RETURNED_TO_POOL',
        metadata: { previousLockedByStaffId: item.lockedByStaffId, timeoutMinutes },
      });
    }
  }
  return released;
}

async function countPoolReady(fastify: FastifyInstance, storeId?: number): Promise<number> {
  const now = new Date();
  const where: SafeAny = {
    status: 'POOL',
    dueAt: { lte: now },
  };
  if (storeId && storeId > 0) where.storeId = storeId;
  return fastify.prisma.crm.crmCustomerCareTask.count({ where });
}

export async function getCurrentWorkstation(
  fastify: FastifyInstance,
  actor: CareActor,
  options?: { storeId?: number }
): Promise<CustomerCare24hWorkstationContext> {
  const { settings } = await getCustomerCare24hSettings(fastify);
  await releaseExpiredLocks(fastify, settings);

  const [activeLock, poolReadyCount] = await Promise.all([
    fastify.prisma.crm.crmCustomerCareTask.findFirst({
      where: { status: 'LOCKED', lockedByStaffId: actor.id },
      orderBy: { lockedAt: 'desc' },
    }),
    countPoolReady(fastify, options?.storeId),
  ]);

  return hydrateWorkstationContext(fastify, activeLock, Boolean(activeLock), poolReadyCount, settings);
}

export async function claimNextCustomer(
  fastify: FastifyInstance,
  actor: CareActor,
  options?: { storeId?: number }
): Promise<CustomerCare24hWorkstationContext> {
  const { settings } = await getCustomerCare24hSettings(fastify);
  await releaseExpiredLocks(fastify, settings);

  const activeLocks = await fastify.prisma.crm.crmCustomerCareTask.findMany({
    where: { status: 'LOCKED', lockedByStaffId: actor.id },
    orderBy: { lockedAt: 'desc' },
  });

  if (activeLocks.length >= settings.dataPool.maxActiveLocksPerStaff && activeLocks.length > 0) {
    const poolReadyCount = await countPoolReady(fastify, options?.storeId);
    return hydrateWorkstationContext(fastify, activeLocks[0], true, poolReadyCount, settings);
  }

  const orderBy =
    settings.dataPool.priorityOrder === 'NEWEST_DONE_FIRST'
      ? [{ doneAt: 'desc' as const }, { id: 'desc' as const }]
      : [{ dueAt: 'asc' as const }, { id: 'asc' as const }];

  const timeoutMinutes = settings.dataPool.lockTimeoutMinutes;
  const now = new Date();
  const lockExpiresAt = timeoutMinutes && timeoutMinutes > 0 ? new Date(now.getTime() + timeoutMinutes * 60_000) : null;

  let claimedTask: SafeAny = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const where: SafeAny = {
      status: 'POOL',
      lockedByStaffId: null,
      dueAt: { lte: new Date() },
    };
    if (options?.storeId && options.storeId > 0) where.storeId = options.storeId;

    const candidate = await fastify.prisma.crm.crmCustomerCareTask.findFirst({
      where,
      orderBy,
    });
    if (!candidate) break;

    const claimRes = await fastify.prisma.crm.crmCustomerCareTask.updateMany({
      where: {
        id: candidate.id,
        status: 'POOL',
        lockedByStaffId: null,
        lockVersion: candidate.lockVersion,
      },
      data: {
        status: 'LOCKED',
        lockedByStaffId: actor.id,
        lockedAt: now,
        lockExpiresAt,
        lockVersion: { increment: 1 },
      },
    });

    if (claimRes.count === 1) {
      claimedTask = await fastify.prisma.crm.crmCustomerCareTask.findUnique({ where: { id: candidate.id } });
      await recordCareAudit(fastify, {
        entityType: 'CARE_TASK',
        entityId: candidate.id,
        careTaskId: candidate.id,
        customerId: candidate.customerId,
        action: 'LOCKED_NEXT_CUSTOMER',
        actorStaffId: actor.id,
        actorName: actor.displayName,
        before: { status: 'POOL', lockedByStaffId: null, lockVersion: candidate.lockVersion },
        after: {
          status: 'LOCKED',
          lockedByStaffId: actor.id,
          lockVersion: candidate.lockVersion + 1,
          lockExpiresAt: lockExpiresAt ? lockExpiresAt.toISOString() : null,
        },
      });
      break;
    }
  }

  const poolReadyCount = await countPoolReady(fastify, options?.storeId);
  return hydrateWorkstationContext(fastify, claimedTask, false, poolReadyCount, settings);
}

export async function releaseCareTaskLock(fastify: FastifyInstance, taskId: number, actor: CareActor, reason?: string) {
  const task = await fastify.prisma.crm.crmCustomerCareTask.findUnique({ where: { id: taskId } });
  if (!task) throw new Error('Không tìm thấy nhiệm vụ Care 24h');
  if (task.status !== 'LOCKED') throw new Error('Nhiệm vụ không ở trạng thái đang khóa');

  const isAdmin = isAdminOrSuperAdminRole(actor.role);
  if (task.lockedByStaffId !== actor.id && !isAdmin) {
    throw new Error('Bạn không phải người đang giữ khóa nhiệm vụ này');
  }

  const res = await fastify.prisma.crm.crmCustomerCareTask.updateMany({
    where: { id: taskId, status: 'LOCKED', lockVersion: task.lockVersion },
    data: {
      status: 'POOL',
      lockedByStaffId: null,
      lockedAt: null,
      lockExpiresAt: null,
      lockVersion: { increment: 1 },
    },
  });
  if (res.count === 0) throw new Error('Trạng thái nhiệm vụ vừa thay đổi, vui lòng tải lại');

  await recordCareAudit(fastify, {
    entityType: 'CARE_TASK',
    entityId: taskId,
    careTaskId: taskId,
    customerId: task.customerId,
    action: 'RELEASED_LOCK',
    actorStaffId: actor.id,
    actorName: actor.displayName,
    before: { status: 'LOCKED', lockedByStaffId: task.lockedByStaffId },
    after: { status: 'POOL', lockedByStaffId: null },
    metadata: reason ? { reason } : undefined,
  });

  return { success: true };
}

export async function submitCareResult(
  fastify: FastifyInstance,
  taskId: number,
  dto: SubmitCareWorkstationDto,
  actor: CareActor
) {
  const [{ settings }, task] = await Promise.all([
    getCustomerCare24hSettings(fastify),
    fastify.prisma.crm.crmCustomerCareTask.findUnique({ where: { id: taskId } }),
  ]);

  if (!task) throw new Error('Không tìm thấy nhiệm vụ Care 24h');
  if (task.status === 'COMPLETED') {
    throw new Error('Nhiệm vụ Care này đã hoàn tất trước đó');
  }

  const isAdmin = isAdminOrSuperAdminRole(actor.role);
  if (task.status === 'LOCKED' && task.lockedByStaffId && task.lockedByStaffId !== actor.id && !isAdmin) {
    throw new Error('Nhiệm vụ đang được nhân viên khác khóa xử lý');
  }

  if (
    settings.feedback.requireNoteOnNegativeFeedback &&
    dto.feedbackSentiment === 'NEGATIVE' &&
    !dto.careNote?.trim() &&
    !dto.feedbackSummary?.trim()
  ) {
    throw new Error('Vui lòng nhập ghi chú phản hồi khi khách hàng có cảm nhận chưa hài lòng.');
  }

  const shouldAutoFollowUp =
    !dto.createFollowUp &&
    settings.dataPool.autoCreateFollowUpOnNoAnswer &&
    (dto.careOutcome === 'NO_ANSWER' || dto.careOutcome === 'BUSY_CALLBACK');

  const createFollowUp = Boolean(dto.createFollowUp || shouldAutoFollowUp);
  let followUpScheduledAt: string | null = dto.followUpScheduledAt || null;
  if (createFollowUp && !followUpScheduledAt) {
    const delayHours = settings.dataPool.followUpDefaultDelayHours;
    if (!delayHours || delayHours <= 0) {
      throw new Error('Chưa cấu hình độ trễ Follow Up trong Settings — vui lòng chọn Thời gian hẹn Follow Up cụ thể.');
    }
    followUpScheduledAt = new Date(Date.now() + delayHours * 3600_000).toISOString();
  }

  const nextStatus: CustomerCareTaskStatus =
    dto.careOutcome === 'NO_ANSWER' || dto.careOutcome === 'BUSY_CALLBACK' ? 'NO_ANSWER' : 'COMPLETED';
  const now = new Date();

  const txResult = await fastify.prisma.crm.$transaction(async (tx: SafeAny) => {
    const updatedTask = await tx.crmCustomerCareTask.update({
      where: { id: taskId },
      data: {
        status: nextStatus,
        lockedByStaffId: null,
        lockedAt: null,
        lockExpiresAt: null,
        lockVersion: { increment: 1 },
        handledByStaffId: actor.id,
        completedAt: now,
        careChannel: dto.careChannel,
        careOutcome: dto.careOutcome,
        feedbackSentiment: dto.feedbackSentiment,
        satisfactionScore: dto.satisfactionScore ?? null,
        feedbackTagsJson: dto.feedbackTags?.length ? JSON.stringify(dto.feedbackTags) : null,
        feedbackSummary: dto.feedbackSummary?.trim() || null,
        careNote: dto.careNote?.trim() || null,
        attemptCount: { increment: 1 },
      },
    });

    await recordCareAudit(
      fastify,
      {
        entityType: 'CARE_TASK',
        entityId: taskId,
        careTaskId: taskId,
        customerId: task.customerId,
        action: 'CARE_RECORDED',
        actorStaffId: actor.id,
        actorName: actor.displayName,
        before: { status: task.status, attemptCount: task.attemptCount },
        after: {
          status: nextStatus,
          careChannel: dto.careChannel,
          careOutcome: dto.careOutcome,
          feedbackSentiment: dto.feedbackSentiment,
          satisfactionScore: dto.satisfactionScore ?? null,
        },
      },
      tx
    );

    let createdFollowUp: SafeAny = null;
    if (createFollowUp && followUpScheduledAt) {
      createdFollowUp = await createFollowUpRecord(
        fastify,
        {
          careTaskId: taskId,
          triggerReason:
            dto.followUpTriggerReason ||
            (dto.careOutcome === 'NO_ANSWER'
              ? 'NO_ANSWER'
              : dto.careOutcome === 'BUSY_CALLBACK'
                ? 'BUSY_CALLBACK'
                : 'CUSTOMER_REQUEST'),
          scheduledAt: followUpScheduledAt,
          assignedStaffId: actor.id,
          note: dto.followUpNote || dto.careNote || undefined,
        },
        actor,
        tx
      );
    }

    let createdIssue: SafeAny = null;
    if (dto.createIssue) {
      const title = dto.issueTitle?.trim() || dto.feedbackSummary?.trim() || `Vấn đề KH từ đơn #${task.orderId}`;
      const description = dto.issueDescription?.trim() || dto.careNote?.trim() || title;
      createdIssue = await createCareIssue(
        fastify,
        {
          careTaskId: taskId,
          followUpId: createdFollowUp?.id ?? null,
          customerId: task.customerId,
          orderId: task.orderId,
          storeId: task.storeId,
          storeName: task.storeName,
          serviceNames: task.serviceNames,
          technicianId: task.technicianId,
          technicianName: task.technicianName,
          category: dto.issueCategory || 'OTHER',
          severity: dto.issueSeverity || 'MEDIUM',
          assignedDepartment: dto.issueDepartment || null,
          title,
          description,
        },
        actor,
        {
          prismaClient: tx,
          issueResolutionHours: settings.sla.issueResolutionHours,
          auditMetadata: { source: 'CARE_WORKSTATION' },
        }
      );
    }

    return { updatedTask, createdFollowUp, createdIssue };
  });

  // Mirror care outcome into unified CRM call log stream without blocking the main transaction
  try {
    await fastify.prisma.crm.crmCallLog.create({
      data: {
        legacyUserId: task.customerId,
        staffId: actor.id,
        callType: dto.careChannel === 'CALL' ? 'OUTBOUND' : dto.careChannel,
        callResult: dto.careOutcome === 'NO_ANSWER' || dto.careOutcome === 'BUSY_CALLBACK' ? 'NO_ANSWER' : 'ANSWERED',
        outcome: dto.careOutcome,
        note: `[CSKH 24h #${task.orderId}] ${dto.careNote || dto.feedbackSummary || dto.careOutcome}`,
      },
    });
  } catch (err) {
    fastify.log.warn({ err, taskId }, 'Non-blocking CrmCallLog sync skipped during Care 24h submit');
  }

  return {
    task: txResult.updatedTask,
    followUpId: txResult.createdFollowUp?.id ?? null,
    issueId: txResult.createdIssue?.id ?? null,
    issueCode: txResult.createdIssue?.issueCode ?? null,
  };
}
