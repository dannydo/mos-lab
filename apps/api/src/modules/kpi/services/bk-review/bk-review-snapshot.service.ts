import type { FastifyInstance } from 'fastify';
import type {
  BkReviewAiAnalysis,
  BkReviewAiStatus,
  BkReviewAutoScheduleConfig,
  BkReviewCoachingStatus,
  BkReviewCreateSnapshotDto,
  BkReviewOversightSummary,
  BkReviewPeriodType,
  BkReviewQaTurn,
  BkReviewSnapshotDto,
  BkReviewSnapshotListItem,
  BkReviewStaffMetrics,
  BkReviewTeamMetrics,
  SafeAny,
  TelesaleTargetConfigDto,
} from '@mos-lab/shared';
import {
  answerStaffFollowUpQuestion,
  generateGuessComparisonCoaching,
  generateSnapshotAiAnalysis,
} from './bk-review-ai.service.js';
import { formatIctYmd } from './bk-review-formulas.js';
import { computeLiveReviewBundle } from './bk-review-metrics.service.js';
import { computeCommitmentStreaksByStaff, computeStaffRankBadge } from './bk-review-gamification.js';
import { sendBkReviewChatDm } from './bk-review-notify.service.js';
import {
  redactStaffEntryForViewer,
  validateStaffGuessPayload,
  type RawStaffEntryRecord,
  type ViewerRedactionContext,
} from './bk-review-redaction.js';

const AUTO_SCHEDULE_KEY = 'BK_REVIEW_AUTO_SCHEDULE_CONFIG';

const DEFAULT_AUTO_SCHEDULE: BkReviewAutoScheduleConfig = {
  enabled: false,
  dailyTimeIct: '20:30',
  weeklyDayOfWeek: 0,
  monthlyLastDay: true,
  autoNotifyChat: true,
};

function computeOversightSummary(entries: RawStaffEntryRecord[]): BkReviewOversightSummary {
  const summary: BkReviewOversightSummary = {
    total: entries.length,
    notOpened: 0,
    pendingGuess: 0,
    comparing: 0,
    unlocked: 0,
    committed: 0,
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
        break;
      default:
        summary.notOpened++;
    }
  }
  return summary;
}

function serializeSnapshot(
  snap: {
    id: number;
    periodType: string;
    month: string;
    periodStart: string;
    periodEnd: string;
    cutoffDate: string;
    title: string;
    teamCode: string;
    teamName: string;
    configSnapshotJson: unknown;
    teamMetricsJson: unknown;
    teamAnalysisJson: unknown;
    aiStatus: string;
    aiSource: string | null;
    aiError: string | null;
    createdByStaffId: number | null;
    createdByName: string | null;
    createdAt: Date;
    entries: RawStaffEntryRecord[];
  },
  viewer: ViewerRedactionContext,
  streaksByStaff?: Map<number, number>
): BkReviewSnapshotDto {
  const oversightSummary = computeOversightSummary(snap.entries);
  const visibleEntries = viewer.isAdmin
    ? snap.entries
    : snap.entries.filter(
        (e) => e.crmStaffId === viewer.crmStaffId || (viewer.legacyStaffId && e.legacyStaffId === viewer.legacyStaffId)
      );

  return {
    id: snap.id,
    periodType: snap.periodType as BkReviewPeriodType,
    month: snap.month,
    periodStart: snap.periodStart,
    periodEnd: snap.periodEnd,
    cutoffDate: snap.cutoffDate,
    title: snap.title,
    teamCode: snap.teamCode,
    teamName: snap.teamName,
    configSnapshot: snap.configSnapshotJson as TelesaleTargetConfigDto,
    teamMetrics: snap.teamMetricsJson as BkReviewTeamMetrics,
    teamAnalysis: (snap.teamAnalysisJson as BkReviewAiAnalysis | null) || null,
    aiStatus: snap.aiStatus as BkReviewAiStatus,
    aiSource: (snap.aiSource as BkReviewSnapshotDto['aiSource']) || null,
    aiError: snap.aiError,
    createdByStaffId: snap.createdByStaffId,
    createdByName: snap.createdByName,
    createdAt: snap.createdAt.toISOString(),
    staffEntries: visibleEntries.map((e) => {
      const dto = redactStaffEntryForViewer(e, viewer);
      return {
        ...dto,
        commitmentStreak: streaksByStaff?.get(e.crmStaffId) ?? 0,
        rankBadge: computeStaffRankBadge(dto.metrics, dto.aiGuessComparison?.alignmentScore ?? null),
      };
    }),
    oversightSummary,
  };
}

async function enrichEntryGamification(
  fastify: FastifyInstance,
  entry: RawStaffEntryRecord,
  viewer: ViewerRedactionContext
) {
  const dto = redactStaffEntryForViewer(entry, viewer);
  const streaks = await computeCommitmentStreaksByStaff(fastify, [entry.crmStaffId]);
  return {
    ...dto,
    commitmentStreak: streaks.get(entry.crmStaffId) || 0,
    rankBadge: computeStaffRankBadge(dto.metrics, dto.aiGuessComparison?.alignmentScore ?? null),
  };
}

export async function getAutoScheduleConfig(fastify: FastifyInstance): Promise<BkReviewAutoScheduleConfig> {
  try {
    const row = await fastify.prisma.crm.crmConfig.findUnique({ where: { key: AUTO_SCHEDULE_KEY } });
    if (row?.value) {
      return { ...DEFAULT_AUTO_SCHEDULE, ...(JSON.parse(row.value) as Partial<BkReviewAutoScheduleConfig>) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_AUTO_SCHEDULE };
}

export async function saveAutoScheduleConfig(
  fastify: FastifyInstance,
  cfg: Partial<BkReviewAutoScheduleConfig>
): Promise<BkReviewAutoScheduleConfig> {
  const current = await getAutoScheduleConfig(fastify);
  const next: BkReviewAutoScheduleConfig = {
    enabled: cfg.enabled ?? current.enabled,
    dailyTimeIct: cfg.dailyTimeIct || current.dailyTimeIct,
    weeklyDayOfWeek: Number(cfg.weeklyDayOfWeek ?? current.weeklyDayOfWeek),
    monthlyLastDay: cfg.monthlyLastDay ?? current.monthlyLastDay,
    autoNotifyChat: cfg.autoNotifyChat ?? current.autoNotifyChat,
  };
  await fastify.prisma.crm.crmConfig.upsert({
    where: { key: AUTO_SCHEDULE_KEY },
    update: { value: JSON.stringify(next), updatedAt: new Date() },
    create: { key: AUTO_SCHEDULE_KEY, value: JSON.stringify(next) },
  });
  return next;
}

export async function runSnapshotAiBackground(fastify: FastifyInstance, snapshotId: number): Promise<void> {
  try {
    const snap = await fastify.prisma.crm.crmBkReviewSnapshot.findUnique({
      where: { id: snapshotId },
      include: { entries: true },
    });
    if (!snap) return;

    await fastify.prisma.crm.crmBkReviewSnapshot.update({
      where: { id: snapshotId },
      data: { aiStatus: 'ANALYZING_WIN_AG', aiError: null },
    });

    const teamMetrics = snap.teamMetricsJson as unknown as BkReviewTeamMetrics;
    const staffMetricsList = snap.entries.map((e) => e.metricsJson as unknown as BkReviewStaffMetrics);

    const result = await generateSnapshotAiAnalysis(fastify, {
      title: snap.title,
      periodType: snap.periodType,
      teamMetrics,
      staffMetricsList,
    });

    const finalAiStatus: BkReviewAiStatus =
      result.aiSource === 'WIN_AG' ? 'READY' : result.aiSource === 'GEMINI_FALLBACK' ? 'FALLBACK_GEMINI' : 'READY';

    await fastify.prisma.crm.$transaction([
      fastify.prisma.crm.crmBkReviewSnapshot.update({
        where: { id: snapshotId },
        data: {
          teamAnalysisJson: JSON.parse(JSON.stringify(result.teamAnalysis)),
          aiStatus: finalAiStatus,
          aiSource: result.aiSource,
          aiError: null,
        },
      }),
      ...snap.entries.map((entry) => {
        const staffAi = result.staffAnalyses.get(entry.legacyStaffId);
        return fastify.prisma.crm.crmBkReviewStaffEntry.update({
          where: { id: entry.id },
          data: {
            aiAnalysisJson: staffAi ? JSON.parse(JSON.stringify(staffAi)) : undefined,
            aiStatus: finalAiStatus,
            aiSource: result.aiSource,
          },
        });
      }),
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    fastify.log?.error?.({ err, snapshotId }, '[BkReview] Async snapshot AI generation failed');
    await fastify.prisma.crm.crmBkReviewSnapshot
      .update({
        where: { id: snapshotId },
        data: { aiStatus: 'FAILED', aiError: msg.slice(0, 500) },
      })
      .catch(() => {});
  }
}

export async function createBkReviewSnapshot(
  fastify: FastifyInstance,
  input: BkReviewCreateSnapshotDto,
  actor: { crmStaffId: number; displayName: string }
): Promise<BkReviewSnapshotDto> {
  const bundle = await computeLiveReviewBundle(fastify, {
    periodType: input.periodType,
    date: input.date,
    month: input.month,
    teamCode: input.teamCode,
  });

  const title = (input.title || '').trim() || bundle.bounds.title;
  const created = await fastify.prisma.crm.crmBkReviewSnapshot.create({
    data: {
      periodType: bundle.bounds.periodType,
      month: bundle.bounds.month,
      periodStart: bundle.bounds.periodStart,
      periodEnd: bundle.bounds.periodEnd,
      cutoffDate: bundle.bounds.cutoffDate,
      title,
      teamCode: bundle.config.teamCode || 'BK_TELESALES',
      teamName: bundle.config.teamName || 'Telesales',
      configSnapshotJson: JSON.parse(JSON.stringify(bundle.config)),
      teamMetricsJson: JSON.parse(JSON.stringify(bundle.teamMetrics)),
      teamAnalysisJson: JSON.parse(JSON.stringify(bundle.teamFallbackAnalysis)),
      aiStatus: 'ANALYZING_WIN_AG',
      aiSource: null,
      createdByStaffId: actor.crmStaffId,
      createdByName: actor.displayName,
      entries: {
        create: bundle.staffEntries.map((item) => ({
          crmStaffId: item.metrics.crmStaffId,
          legacyStaffId: item.metrics.legacyStaffId,
          staffName: item.metrics.staffName,
          avatarUrl: item.metrics.avatarUrl || null,
          staffTag: item.metrics.staffTag,
          metricsJson: JSON.parse(JSON.stringify(item.metrics)),
          aiAnalysisJson: JSON.parse(JSON.stringify(item.fallbackAnalysis)),
          aiStatus: 'ANALYZING_WIN_AG',
          coachingStatus: 'NOT_OPENED',
        })),
      },
    },
    include: { entries: true },
  });

  if (input.autoNotifyChat) {
    Promise.all(
      created.entries.map((entry) =>
        sendBkReviewChatDm(
          fastify,
          entry.crmStaffId,
          `📊 **Chốt số liệu Review BK (${title})**\n• KPI: **${entry.metricsJson ? (entry.metricsJson as SafeAny).doneActual : 0}/${entry.metricsJson ? (entry.metricsJson as SafeAny).kpiDoneTarget : 0} Done**\n• Hãy mở trang Review, tự đề xuất giải pháp cải thiện để mở khóa phân tích của AI Win AG & cam kết hành động nhé:\n👉 /dashboard/telesale-review?snapshotId=${created.id}`
        )
      )
    )
      .then(() =>
        fastify.prisma.crm.crmBkReviewSnapshot
          .update({ where: { id: created.id }, data: { notifySentAt: new Date() } })
          .catch(() => {})
      )
      .catch(() => {});
  }

  // Kick off Win AG AI analysis asynchronously so the HTTP response returns immediately
  void runSnapshotAiBackground(fastify, created.id);

  const streaks = await computeCommitmentStreaksByStaff(
    fastify,
    created.entries.map((e) => e.crmStaffId)
  );
  return serializeSnapshot(created, { isAdmin: true, crmStaffId: actor.crmStaffId }, streaks);
}

export async function listBkReviewSnapshots(
  fastify: FastifyInstance,
  params: { periodType?: BkReviewPeriodType; month?: string; limit?: number },
  viewer: ViewerRedactionContext
): Promise<BkReviewSnapshotListItem[]> {
  const where: SafeAny = {};
  if (params.periodType) where.periodType = params.periodType;
  if (params.month) where.month = params.month;

  const rows = await fastify.prisma.crm.crmBkReviewSnapshot.findMany({
    where,
    orderBy: [{ cutoffDate: 'desc' }, { id: 'desc' }],
    take: Math.min(50, Math.max(1, params.limit || 20)),
    include: { entries: true },
  });

  return rows.map((snap) => {
    const myEntry = snap.entries.find(
      (e) => e.crmStaffId === viewer.crmStaffId || (viewer.legacyStaffId && e.legacyStaffId === viewer.legacyStaffId)
    );
    return {
      id: snap.id,
      periodType: snap.periodType as BkReviewPeriodType,
      month: snap.month,
      periodStart: snap.periodStart,
      periodEnd: snap.periodEnd,
      cutoffDate: snap.cutoffDate,
      title: snap.title,
      teamCode: snap.teamCode,
      teamName: snap.teamName,
      aiStatus: snap.aiStatus as BkReviewAiStatus,
      aiSource: (snap.aiSource as BkReviewSnapshotListItem['aiSource']) || null,
      createdByName: snap.createdByName,
      createdAt: snap.createdAt.toISOString(),
      oversightSummary: computeOversightSummary(snap.entries),
      myCoachingStatus: myEntry ? (myEntry.coachingStatus as BkReviewCoachingStatus) : null,
    };
  });
}

export async function getBkReviewSnapshotById(
  fastify: FastifyInstance,
  snapshotId: number,
  viewer: ViewerRedactionContext
): Promise<BkReviewSnapshotDto | null> {
  const snap = await fastify.prisma.crm.crmBkReviewSnapshot.findUnique({
    where: { id: snapshotId },
    include: { entries: { orderBy: { id: 'asc' } } },
  });
  if (!snap) return null;
  const streaks = await computeCommitmentStreaksByStaff(
    fastify,
    snap.entries.map((e) => e.crmStaffId)
  );
  return serializeSnapshot(snap, viewer, streaks);
}

async function assertEntryAccess(
  fastify: FastifyInstance,
  entryId: number,
  viewer: ViewerRedactionContext
): Promise<RawStaffEntryRecord> {
  const entry = await fastify.prisma.crm.crmBkReviewStaffEntry.findUnique({ where: { id: entryId } });
  if (!entry) {
    throw Object.assign(new Error('Không tìm thấy bản ghi Review cá nhân.'), { statusCode: 404 });
  }
  const isOwner =
    entry.crmStaffId === viewer.crmStaffId || (viewer.legacyStaffId && entry.legacyStaffId === viewer.legacyStaffId);
  if (!viewer.isAdmin && !isOwner) {
    throw Object.assign(new Error('Bạn không có quyền thao tác trên bài Review của nhân sự khác.'), {
      statusCode: 403,
    });
  }
  return entry;
}

export async function markEntryOpened(fastify: FastifyInstance, entryId: number, viewer: ViewerRedactionContext) {
  const entry = await assertEntryAccess(fastify, entryId, viewer);
  if (entry.openedAt) {
    return enrichEntryGamification(fastify, entry, viewer);
  }
  const updated = await fastify.prisma.crm.crmBkReviewStaffEntry.update({
    where: { id: entryId },
    data: {
      openedAt: new Date(),
      coachingStatus: entry.coachingStatus === 'NOT_OPENED' ? 'PENDING_GUESS' : entry.coachingStatus,
    },
  });
  return enrichEntryGamification(fastify, updated, viewer);
}

export async function submitStaffGuess(
  fastify: FastifyInstance,
  entryId: number,
  payload: { solutions: unknown; reasoning: unknown },
  viewer: ViewerRedactionContext
) {
  const entry = await assertEntryAccess(fastify, entryId, viewer);
  const validation = validateStaffGuessPayload(payload.solutions, payload.reasoning);
  if (!validation.ok) {
    throw Object.assign(new Error(validation.error), { statusCode: 400 });
  }

  const now = new Date();
  const updated = await fastify.prisma.crm.crmBkReviewStaffEntry.update({
    where: { id: entryId },
    data: {
      openedAt: entry.openedAt || now,
      staffGuessSolutionsJson: validation.solutions,
      staffGuessReasoning: validation.reasoning,
      staffGuessSubmittedAt: now,
      coachingStatus: 'COMPARING',
    },
  });

  // Run Win AG coaching comparison asynchronously so submit returns immediately with unlocked AI solutions
  void (async () => {
    try {
      const comparison = await generateGuessComparisonCoaching(fastify, {
        staffMetrics: updated.metricsJson as unknown as BkReviewStaffMetrics,
        aiAnalysis: updated.aiAnalysisJson as unknown as BkReviewAiAnalysis,
        staffGuessSolutions: validation.solutions,
        staffGuessReasoning: validation.reasoning,
      });
      await fastify.prisma.crm.crmBkReviewStaffEntry.update({
        where: { id: entryId },
        data: {
          aiGuessComparisonJson: JSON.parse(JSON.stringify(comparison)),
          coachingStatus: updated.committedAt ? 'COMMITTED' : 'UNLOCKED',
        },
      });
    } catch (err) {
      fastify.log?.warn?.({ err, entryId }, '[BkReview] Async guess comparison failed');
      await fastify.prisma.crm.crmBkReviewStaffEntry
        .update({
          where: { id: entryId },
          data: { coachingStatus: updated.committedAt ? 'COMMITTED' : 'UNLOCKED' },
        })
        .catch(() => {});
    }
  })();

  return enrichEntryGamification(fastify, updated, viewer);
}

export async function askEntryAiFollowUp(
  fastify: FastifyInstance,
  entryId: number,
  question: string,
  viewer: ViewerRedactionContext
) {
  const entry = await assertEntryAccess(fastify, entryId, viewer);
  if (!entry.staffGuessSubmittedAt && !viewer.isAdmin) {
    throw Object.assign(new Error('Vui lòng nộp giải pháp của bạn trước khi hỏi thêm AI.'), { statusCode: 400 });
  }
  const cleanQ = String(question || '').trim();
  if (cleanQ.length < 5) {
    throw Object.assign(new Error('Câu hỏi quá ngắn (tối thiểu 5 ký tự).'), { statusCode: 400 });
  }

  const currentHistory = Array.isArray(entry.qaHistoryJson) ? (entry.qaHistoryJson as unknown as BkReviewQaTurn[]) : [];
  if (currentHistory.length >= 5) {
    throw Object.assign(new Error('Đã đạt giới hạn 5 lượt hỏi đáp AI cho bản Review này.'), { statusCode: 400 });
  }

  const turn = await answerStaffFollowUpQuestion(fastify, {
    staffMetrics: entry.metricsJson as unknown as BkReviewStaffMetrics,
    aiAnalysis: entry.aiAnalysisJson as unknown as BkReviewAiAnalysis,
    staffGuessSolutions: Array.isArray(entry.staffGuessSolutionsJson)
      ? (entry.staffGuessSolutionsJson as string[])
      : [],
    qaHistory: currentHistory,
    question: cleanQ,
  });

  const nextHistory = [...currentHistory, turn];
  const updated = await fastify.prisma.crm.crmBkReviewStaffEntry.update({
    where: { id: entryId },
    data: { qaHistoryJson: JSON.parse(JSON.stringify(nextHistory)) },
  });

  return enrichEntryGamification(fastify, updated, viewer);
}

export async function commitStaffEntryPlan(
  fastify: FastifyInstance,
  entryId: number,
  committedActions: unknown,
  viewer: ViewerRedactionContext
) {
  const entry = await assertEntryAccess(fastify, entryId, viewer);
  if (!entry.staffGuessSubmittedAt && !viewer.isAdmin) {
    throw Object.assign(new Error('Bạn cần tự đoán giải pháp và xem phân tích AI trước khi cam kết.'), {
      statusCode: 400,
    });
  }
  const actions = Array.isArray(committedActions)
    ? committedActions.map((a) => String(a || '').trim()).filter(Boolean)
    : [];
  if (actions.length === 0) {
    throw Object.assign(new Error('Vui lòng chọn ít nhất 1 hành động cam kết thực hiện.'), { statusCode: 400 });
  }

  const updated = await fastify.prisma.crm.crmBkReviewStaffEntry.update({
    where: { id: entryId },
    data: {
      committedActionsJson: actions.slice(0, 5),
      committedAt: new Date(),
      coachingStatus: 'COMMITTED',
    },
  });

  return enrichEntryGamification(fastify, updated, viewer);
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
      `⏰ **Nhắc hoàn thành Review KPI (${snap.title})**\nBạn vẫn đang ở trạng thái \`${entry.coachingStatus}\`. Hãy vào tự đoán giải pháp, xem lý giải của AI Win AG và bấm **Tôi đã hiểu & Cam kết thực hiện** nhé:\n👉 /dashboard/telesale-review?snapshotId=${snap.id}`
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

export function startBkReviewScheduler(fastify: FastifyInstance): void {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;

  const checkAndRun = async () => {
    try {
      const cfg = await getAutoScheduleConfig(fastify);
      if (!cfg.enabled) return;

      const now = new Date();
      const ictHour = Number(
        new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hour12: false }).format(now)
      );
      const ictMinute = Number(
        new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', minute: '2-digit' }).format(now)
      );
      const [cfgH, cfgM] = String(cfg.dailyTimeIct || '20:30')
        .split(':')
        .map(Number);

      if (ictHour < cfgH || (ictHour === cfgH && ictMinute < cfgM)) return;

      const todayIct = formatIctYmd(now);
      const existingDaily = await fastify.prisma.crm.crmBkReviewSnapshot.findFirst({
        where: { periodType: 'DAILY', cutoffDate: todayIct },
        select: { id: true },
      });
      if (!existingDaily) {
        await createBkReviewSnapshot(
          fastify,
          { periodType: 'DAILY', date: todayIct, autoNotifyChat: cfg.autoNotifyChat },
          { crmStaffId: 1, displayName: 'Auto Scheduler' }
        );
      }
    } catch (err) {
      fastify.log?.warn?.({ err }, '[BkReviewScheduler] Hourly check failed');
    }
  };

  const timer = setInterval(checkAndRun, 30 * 60 * 1000);
  timer.unref();
  fastify.addHook('onClose', async () => {
    clearInterval(timer);
  });
}
