import type { FastifyInstance } from 'fastify';
import type {
  BkReviewAdminRecipientOption,
  BkReviewAdminReviewActionDto,
  BkReviewAdminSummaryDto,
  BkReviewAiStatus,
  BkReviewAutoScheduleConfig,
  BkReviewOversightSummary,
  BkReviewPeriodType,
  BkReviewPrevCommitmentCheck,
  BkReviewStaffEntryDto,
  BkReviewViewerRoleTier,
  SafeAny,
  TelesaleTargetConfigDto,
} from '@mos-lab/shared';
import { TelesaleTargetConfigService } from '../telesale-target-config.service.js';
import { computeCommitmentStreaksByStaff, computeStaffRankBadge } from './bk-review-gamification.js';
import { sendBkReviewChatDm } from './bk-review-notify.service.js';
import {
  redactStaffEntryForViewer,
  type RawStaffEntryRecord,
  type ViewerRedactionContext,
} from './bk-review-redaction.js';

const AUTO_SCHEDULE_KEY = 'BK_REVIEW_AUTO_SCHEDULE_CONFIG';

export async function resolveBkViewerRoleTier(
  fastify: FastifyInstance,
  viewer: { isAdmin: boolean; crmStaffId: number; legacyStaffId?: number | null },
  configOverride?: TelesaleTargetConfigDto | null
): Promise<BkReviewViewerRoleTier> {
  if (viewer.isAdmin) return 'ADMIN';

  try {
    const month = new Date().toISOString().slice(0, 7);
    const config = configOverride || (await TelesaleTargetConfigService.getConfig(fastify, month));
    const matched = (config?.staffTargets || []).find(
      (s) =>
        (viewer.legacyStaffId && Number(s.legacyStaffId) === Number(viewer.legacyStaffId)) ||
        Number(s.legacyStaffId) === Number(viewer.crmStaffId)
    );
    if (matched?.staffTag === 'LEADER') {
      return 'LEADER';
    }
  } catch {
    // ignore fallback to STAFF
  }
  return 'STAFF';
}

export async function buildPrevCommitmentCheckForStaff(
  fastify: FastifyInstance,
  crmStaffId: number,
  legacyStaffId: number,
  excludeSnapshotId?: number
): Promise<BkReviewPrevCommitmentCheck | null> {
  const baseWhere: SafeAny = {
    OR: [{ crmStaffId }, { legacyStaffId }],
    committedActionsJson: { not: null },
    snapshot: {
      publishStatus: 'PUBLISHED',
      ...(excludeSnapshotId ? { id: { not: excludeSnapshotId } } : {}),
    },
  };

  let prev = await fastify.prisma.crm.crmBkReviewStaffEntry.findFirst({
    where: { ...baseWhere, adminReviewStatus: 'APPROVED' },
    include: {
      snapshot: { select: { id: true, title: true, cutoffDate: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });

  if (!prev) {
    prev = await fastify.prisma.crm.crmBkReviewStaffEntry.findFirst({
      where: { ...baseWhere, coachingStatus: 'COMMITTED' },
      include: {
        snapshot: { select: { id: true, title: true, cutoffDate: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  if (!prev || !Array.isArray(prev.committedActionsJson)) return null;
  const committedActions = (prev.committedActionsJson as unknown[])
    .map((item) => String(item || '').trim())
    .filter(Boolean);

  if (committedActions.length === 0) return null;

  return {
    previousSnapshotId: prev.snapshot.id,
    previousSnapshotTitle: prev.snapshot.title,
    previousCutoffDate: prev.snapshot.cutoffDate,
    committedActions,
    items: committedActions.map((action) => ({ action, status: null, note: null })),
    checkedAt: null,
    checkedByName: null,
  };
}

export async function enrichEntryWithGamification(
  fastify: FastifyInstance,
  entry: RawStaffEntryRecord,
  viewer: ViewerRedactionContext
): Promise<BkReviewStaffEntryDto> {
  const dto = redactStaffEntryForViewer(entry, viewer);
  const streaks = await computeCommitmentStreaksByStaff(fastify, [entry.crmStaffId]);
  return {
    ...dto,
    commitmentStreak: streaks.get(entry.crmStaffId) || 0,
    rankBadge: computeStaffRankBadge(dto.metrics, dto.aiGuessComparison?.alignmentScore ?? null),
  };
}

export async function updateSnapshotDraftNotes(
  fastify: FastifyInstance,
  snapshotId: number,
  payload: { adminTeamNote?: string; staffNotes?: Record<string, string> }
): Promise<void> {
  const snap = await fastify.prisma.crm.crmBkReviewSnapshot.findUnique({
    where: { id: snapshotId },
    include: { entries: true },
  });
  if (!snap) {
    throw Object.assign(new Error('Không tìm thấy Snapshot Review.'), { statusCode: 404 });
  }

  const updates: Promise<unknown>[] = [];
  if (payload.adminTeamNote !== undefined) {
    updates.push(
      fastify.prisma.crm.crmBkReviewSnapshot.update({
        where: { id: snapshotId },
        data: { adminTeamNote: payload.adminTeamNote.trim() || null },
      })
    );
  }

  if (payload.staffNotes && typeof payload.staffNotes === 'object') {
    for (const entry of snap.entries) {
      const note = payload.staffNotes[String(entry.legacyStaffId)] ?? payload.staffNotes[String(entry.id)];
      if (note !== undefined) {
        updates.push(
          fastify.prisma.crm.crmBkReviewStaffEntry.update({
            where: { id: entry.id },
            data: { adminNote: String(note || '').trim() || null },
          })
        );
      }
    }
  }

  await Promise.all(updates);
}

export async function reviewStaffEntryByAdmin(
  fastify: FastifyInstance,
  entryId: number,
  payload: BkReviewAdminReviewActionDto,
  actor: { crmStaffId: number; displayName: string }
): Promise<BkReviewStaffEntryDto> {
  const entry = await fastify.prisma.crm.crmBkReviewStaffEntry.findUnique({
    where: { id: entryId },
    include: { snapshot: true },
  });
  if (!entry) {
    throw Object.assign(new Error('Không tìm thấy bài Review của nhân viên.'), { statusCode: 404 });
  }

  const decision = payload.decision;
  if (decision !== 'APPROVE' && decision !== 'REQUEST_REVISION') {
    throw Object.assign(new Error('Quyết định duyệt không hợp lệ.'), { statusCode: 400 });
  }

  const cleanFeedback = String(payload.feedback || '').trim() || null;
  const cleanSticker = String(payload.cheerSticker || '').trim() || null;

  if (decision === 'REQUEST_REVISION' && !cleanFeedback) {
    throw Object.assign(new Error('Vui lòng nhập góp ý để nhân viên biết cần chỉnh sửa cam kết điểm nào.'), {
      statusCode: 400,
    });
  }

  const now = new Date();
  const updated = await fastify.prisma.crm.crmBkReviewStaffEntry.update({
    where: { id: entryId },
    data:
      decision === 'APPROVE'
        ? {
            adminReviewStatus: 'APPROVED',
            adminFeedback: cleanFeedback,
            adminCheerSticker: cleanSticker || '🔥 Xuất sắc',
            adminReviewedAt: now,
            adminReviewedByName: actor.displayName,
            coachingStatus: 'COMMITTED',
          }
        : {
            adminReviewStatus: 'REVISION_REQUESTED',
            adminFeedback: cleanFeedback,
            adminCheerSticker: null,
            adminReviewedAt: now,
            adminReviewedByName: actor.displayName,
            coachingStatus: 'UNLOCKED',
          },
  });

  if (decision === 'APPROVE') {
    const stickerLine = cleanSticker || '🔥 Xuất sắc';
    const noteLine = cleanFeedback ? `\n💬 Lời khen từ ${actor.displayName}: "${cleanFeedback}"` : '';
    void sendBkReviewChatDm(
      fastify,
      entry.crmStaffId,
      `🎉 **${actor.displayName} đã duyệt & khen bài Review BK (${entry.snapshot.title})**\n• Huy hiệu: ${stickerLine}${noteLine}\n• Giữ vững Commitment Streak nhé Idol!\n👉 /dashboard/telesale-review?snapshotId=${entry.snapshotId}`
    );
  } else {
    void sendBkReviewChatDm(
      fastify,
      entry.crmStaffId,
      `🔁 **${actor.displayName} góp ý bổ sung Review BK (${entry.snapshot.title})**\n• Góp ý: "${cleanFeedback}"\n• Hãy mở lại màn hình Review để cập nhật & xác nhận cam kết nhé:\n👉 /dashboard/telesale-review?snapshotId=${entry.snapshotId}`
    );
  }

  return enrichEntryWithGamification(fastify, updated, {
    isAdmin: true,
    roleTier: 'ADMIN',
    crmStaffId: actor.crmStaffId,
  });
}

export async function updatePrevCommitmentCheck(
  fastify: FastifyInstance,
  entryId: number,
  items: BkReviewPrevCommitmentCheck['items'],
  actor: { displayName: string }
): Promise<BkReviewStaffEntryDto> {
  const entry = await fastify.prisma.crm.crmBkReviewStaffEntry.findUnique({ where: { id: entryId } });
  if (!entry) {
    throw Object.assign(new Error('Không tìm thấy bài Review cá nhân.'), { statusCode: 404 });
  }

  const existing = (entry.prevCommitmentReviewJson as BkReviewPrevCommitmentCheck | null) || null;
  if (!existing) {
    throw Object.assign(new Error('Nhân viên này chưa có cam kết kỳ trước để đối chiếu.'), { statusCode: 400 });
  }

  const normalizedItems = (Array.isArray(items) ? items : []).map((item) => ({
    action: String(item.action || '').trim(),
    status: item.status === 'ACHIEVED' || item.status === 'PARTIAL' || item.status === 'MISSED' ? item.status : null,
    note: item.note ? String(item.note).trim() : null,
  }));

  const nextCheck: BkReviewPrevCommitmentCheck = {
    ...existing,
    items: normalizedItems.length > 0 ? normalizedItems : existing.items,
    checkedAt: new Date().toISOString(),
    checkedByName: actor.displayName,
  };

  const updated = await fastify.prisma.crm.crmBkReviewStaffEntry.update({
    where: { id: entryId },
    data: { prevCommitmentReviewJson: JSON.parse(JSON.stringify(nextCheck)) },
  });

  return enrichEntryWithGamification(fastify, updated, {
    isAdmin: true,
    roleTier: 'ADMIN',
    crmStaffId: 1,
  });
}

export async function getAdminWorkflowSummary(fastify: FastifyInstance): Promise<BkReviewAdminSummaryDto> {
  const sinceDate = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  const [draftCount, latestDraft, recentPublished] = await Promise.all([
    fastify.prisma.crm.crmBkReviewSnapshot.count({ where: { publishStatus: 'DRAFT' } }),
    fastify.prisma.crm.crmBkReviewSnapshot.findFirst({
      where: { publishStatus: 'DRAFT' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, title: true, periodType: true, cutoffDate: true, aiStatus: true, createdAt: true },
    }),
    fastify.prisma.crm.crmBkReviewSnapshot.findMany({
      where: { publishStatus: 'PUBLISHED', createdAt: { gte: sinceDate } },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: 10,
      include: {
        entries: {
          select: { id: true, coachingStatus: true, adminReviewStatus: true },
        },
      },
    }),
  ]);

  let pendingApprovalCount = 0;
  let revisionRequestedCount = 0;
  for (const snap of recentPublished) {
    for (const entry of snap.entries) {
      if (entry.coachingStatus === 'COMMITTED' && entry.adminReviewStatus === 'PENDING') {
        pendingApprovalCount++;
      } else if (entry.adminReviewStatus === 'REVISION_REQUESTED') {
        revisionRequestedCount++;
      }
    }
  }

  const latestPub = recentPublished[0] || null;
  const pendingStaffCount = latestPub ? latestPub.entries.filter((e) => e.coachingStatus !== 'COMMITTED').length : 0;
  const latestCommitted = latestPub ? latestPub.entries.filter((e) => e.coachingStatus === 'COMMITTED').length : 0;
  const latestApproved = latestPub ? latestPub.entries.filter((e) => e.adminReviewStatus === 'APPROVED').length : 0;

  return {
    draftCount,
    pendingApprovalCount,
    pendingStaffCount,
    revisionRequestedCount,
    totalActionCount: draftCount + pendingApprovalCount,
    latestDraft: latestDraft
      ? {
          id: latestDraft.id,
          title: latestDraft.title,
          periodType: latestDraft.periodType as BkReviewPeriodType,
          cutoffDate: latestDraft.cutoffDate,
          aiStatus: latestDraft.aiStatus as BkReviewAiStatus,
          createdAt: latestDraft.createdAt.toISOString(),
        }
      : null,
    latestPublished: latestPub
      ? {
          id: latestPub.id,
          title: latestPub.title,
          periodType: latestPub.periodType as BkReviewPeriodType,
          cutoffDate: latestPub.cutoffDate,
          committedCount: latestCommitted,
          approvedCount: latestApproved,
          totalCount: latestPub.entries.length,
          publishedAt: latestPub.publishedAt ? latestPub.publishedAt.toISOString() : null,
        }
      : null,
  };
}

export async function listAdminNotifyRecipients(fastify: FastifyInstance): Promise<BkReviewAdminRecipientOption[]> {
  const rows = await fastify.prisma.crm.crmStaff.findMany({
    where: {
      isActive: true,
      role: { in: ['super_admin', 'admin', 'SUPER_ADMIN', 'ADMIN'] },
    },
    select: { id: true, displayName: true, role: true, avatarUrl: true },
    orderBy: { id: 'asc' },
  });

  return rows.map((r) => ({
    crmStaffId: r.id,
    displayName: r.displayName,
    role: r.role,
    avatarUrl: r.avatarUrl,
  }));
}

async function resolveNotifyAdminStaffIds(fastify: FastifyInstance): Promise<number[]> {
  try {
    const row = await fastify.prisma.crm.crmConfig.findUnique({ where: { key: AUTO_SCHEDULE_KEY } });
    if (row?.value) {
      const parsed = JSON.parse(row.value) as Partial<BkReviewAutoScheduleConfig>;
      if (Array.isArray(parsed.notifyAdminStaffIds) && parsed.notifyAdminStaffIds.length > 0) {
        return parsed.notifyAdminStaffIds.map(Number).filter((id) => Number.isInteger(id) && id > 0);
      }
    }
  } catch {
    // ignore
  }
  return [1];
}

export async function notifyAdminsDraftReady(
  fastify: FastifyInstance,
  snapshot: { id: number; title: string; entriesCount: number }
): Promise<void> {
  const adminIds = await resolveNotifyAdminStaffIds(fastify);
  const text = `📝 **Nháp AI Review BK đã sẵn sàng (${snapshot.title})**\n• AI Zorin AG đã phân tích xong số liệu Team & ${snapshot.entriesCount} nhân viên BK.\n• Bấm vào **Báo Cáo BK → Review & AI** để xem trước, thêm Lời nhắn Sếp & Duyệt phát hành 1 chạm:\n👉 /dashboard/bk?tab=review&snapshotId=${snapshot.id}`;

  await Promise.all(adminIds.map((staffId) => sendBkReviewChatDm(fastify, staffId, text)));
}

export function computeOversightSummary(entries: RawStaffEntryRecord[]): BkReviewOversightSummary {
  const summary: BkReviewOversightSummary = {
    total: entries.length,
    notOpened: 0,
    pendingGuess: 0,
    comparing: 0,
    unlocked: 0,
    committed: 0,
    pendingApproval: 0,
    approved: 0,
    revisionRequested: 0,
  };
  for (const e of entries) {
    switch (e.coachingStatus) {
      case 'NOT_OPENED':
        summary.notOpened++;
        break;
      case 'PENDING_GUESS':
        summary.pendingGuess++;
        break;
      case 'COMPARING':
        summary.comparing++;
        break;
      case 'UNLOCKED':
        summary.unlocked++;
        break;
      case 'COMMITTED':
        summary.committed++;
        if ((e.adminReviewStatus || 'PENDING') === 'PENDING') {
          summary.pendingApproval++;
        }
        break;
      default:
        summary.notOpened++;
    }
    if (e.adminReviewStatus === 'APPROVED') {
      summary.approved++;
    } else if (e.adminReviewStatus === 'REVISION_REQUESTED') {
      summary.revisionRequested++;
    }
  }
  return summary;
}

export async function remindPendingStaffEntries(
  fastify: FastifyInstance,
  snapshotId: number,
  targetEntryId?: number
): Promise<{ sentCount: number }> {
  const snap = await fastify.prisma.crm.crmBkReviewSnapshot.findUnique({
    where: { id: snapshotId },
    include: { entries: true },
  });
  if (!snap) {
    throw Object.assign(new Error('Không tìm thấy Snapshot Review.'), { statusCode: 404 });
  }

  const targets = targetEntryId
    ? snap.entries.filter((e) => e.id === targetEntryId)
    : snap.entries.filter((e) => e.coachingStatus !== 'COMMITTED');

  let sentCount = 0;
  for (const entry of targets) {
    const ok = await sendBkReviewChatDm(
      fastify,
      entry.crmStaffId,
      `⏰ **Nhắc hoàn thành Review KPI (${snap.title})**\nBạn vẫn đang ở trạng thái \`${entry.coachingStatus}\`. Hãy vào tự đoán giải pháp, xem lý giải của AI Zorin AG và bấm **Tôi đã hiểu & Cam kết thực hiện** nhé:\n👉 /dashboard/telesale-review?snapshotId=${snap.id}`
    );
    if (ok) {
      sentCount++;
      await fastify.prisma.crm.crmBkReviewStaffEntry
        .update({ where: { id: entry.id }, data: { lastRemindedAt: new Date() } })
        .catch(() => {});
    }
  }
  return { sentCount };
}
