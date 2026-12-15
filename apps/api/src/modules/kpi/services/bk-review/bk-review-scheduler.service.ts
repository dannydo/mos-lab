import type { FastifyInstance } from 'fastify';
import type { BkReviewAutoScheduleConfig, BkReviewPeriodType } from '@mos-lab/shared';
import { formatIctYmd } from './bk-review-formulas.js';
import { sendBkReviewChatDm } from './bk-review-notify.service.js';
import { createBkReviewSnapshot } from './bk-review-snapshot.service.js';

export const BK_REVIEW_AUTO_SCHEDULE_KEY = 'BK_REVIEW_AUTO_SCHEDULE_CONFIG';

export const DEFAULT_AUTO_SCHEDULE: BkReviewAutoScheduleConfig = {
  enabled: true,
  dailyEnabled: true,
  dailyTimeIct: '07:30',
  weeklyEnabled: true,
  weeklyDayOfWeek: 1, // Monday
  weeklyTimeIct: '07:30',
  monthlyEnabled: true,
  monthlyDayOfMonth: 1, // 1st of month
  monthlyTimeIct: '07:30',
  monthlyLastDay: false,
  autoNotifyChat: true,
  autoNudgeEnabled: true,
  autoNudgeHours: 3,
  adminSummaryEnabled: true,
  adminSummaryAfterHours: 3,
  notifyAdminStaffIds: [1],
};

function normalizeTimeStr(raw: unknown, fallback = '07:30'): string {
  const str = String(raw || '').trim();
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(str);
  if (!match) return fallback;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export async function getAutoScheduleConfig(fastify: FastifyInstance): Promise<BkReviewAutoScheduleConfig> {
  try {
    const row = await fastify.prisma.crm.crmConfig.findUnique({ where: { key: BK_REVIEW_AUTO_SCHEDULE_KEY } });
    if (row?.value) {
      const parsed = JSON.parse(row.value) as Partial<BkReviewAutoScheduleConfig>;
      return {
        ...DEFAULT_AUTO_SCHEDULE,
        ...parsed,
        dailyTimeIct: normalizeTimeStr(parsed.dailyTimeIct, DEFAULT_AUTO_SCHEDULE.dailyTimeIct),
        weeklyTimeIct: normalizeTimeStr(parsed.weeklyTimeIct, DEFAULT_AUTO_SCHEDULE.weeklyTimeIct),
        monthlyTimeIct: normalizeTimeStr(parsed.monthlyTimeIct, DEFAULT_AUTO_SCHEDULE.monthlyTimeIct),
        notifyAdminStaffIds:
          Array.isArray(parsed.notifyAdminStaffIds) && parsed.notifyAdminStaffIds.length > 0
            ? parsed.notifyAdminStaffIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)
            : [...DEFAULT_AUTO_SCHEDULE.notifyAdminStaffIds],
      };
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
    dailyEnabled: cfg.dailyEnabled ?? current.dailyEnabled,
    dailyTimeIct: normalizeTimeStr(cfg.dailyTimeIct, current.dailyTimeIct),
    weeklyEnabled: cfg.weeklyEnabled ?? current.weeklyEnabled,
    weeklyDayOfWeek: Math.min(7, Math.max(0, Number(cfg.weeklyDayOfWeek ?? current.weeklyDayOfWeek))),
    weeklyTimeIct: normalizeTimeStr(cfg.weeklyTimeIct, current.weeklyTimeIct),
    monthlyEnabled: cfg.monthlyEnabled ?? current.monthlyEnabled,
    monthlyDayOfMonth: Math.min(28, Math.max(1, Number(cfg.monthlyDayOfMonth ?? current.monthlyDayOfMonth))),
    monthlyTimeIct: normalizeTimeStr(cfg.monthlyTimeIct, current.monthlyTimeIct),
    monthlyLastDay: cfg.monthlyLastDay ?? current.monthlyLastDay,
    autoNotifyChat: cfg.autoNotifyChat ?? current.autoNotifyChat,
    autoNudgeEnabled: cfg.autoNudgeEnabled ?? current.autoNudgeEnabled,
    autoNudgeHours: Math.min(48, Math.max(1, Number(cfg.autoNudgeHours ?? current.autoNudgeHours))),
    adminSummaryEnabled: cfg.adminSummaryEnabled ?? current.adminSummaryEnabled,
    adminSummaryAfterHours: Math.min(
      48,
      Math.max(1, Number(cfg.adminSummaryAfterHours ?? current.adminSummaryAfterHours))
    ),
    notifyAdminStaffIds:
      Array.isArray(cfg.notifyAdminStaffIds) && cfg.notifyAdminStaffIds.length > 0
        ? Array.from(new Set(cfg.notifyAdminStaffIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)))
        : current.notifyAdminStaffIds,
  };
  await fastify.prisma.crm.crmConfig.upsert({
    where: { key: BK_REVIEW_AUTO_SCHEDULE_KEY },
    update: { value: JSON.stringify(next), updatedAt: new Date() },
    create: { key: BK_REVIEW_AUTO_SCHEDULE_KEY, value: JSON.stringify(next) },
  });
  return next;
}

export function getIctClockParts(now: Date): {
  ymd: string;
  hour: number;
  minute: number;
  dayOfWeek: number; // 0 = Sun, 1 = Mon .. 6 = Sat
  dayOfMonth: number;
} {
  const ymd = formatIctYmd(now);
  const [y, m, d] = ymd.split('-').map(Number);
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hour12: false }).format(now)
  );
  const minute = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', minute: '2-digit' }).format(now)
  );
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { ymd, hour: hour === 24 ? 0 : hour, minute, dayOfWeek: utcDay, dayOfMonth: d };
}

function isPastScheduledTime(hour: number, minute: number, targetHhMm: string): boolean {
  const [h, m] = normalizeTimeStr(targetHhMm).split(':').map(Number);
  return hour > h || (hour === h && minute >= m);
}

/**
 * Pure helper computing the cutoff date & month for Auto-Draft periods in Asia/Ho_Chi_Minh.
 */
export function computePeriodDraftTarget(
  periodType: BkReviewPeriodType,
  todayIctYmd: string
): { cutoffDate: string; month: string } {
  const [y, m, d] = todayIctYmd.split('-').map(Number);
  const baseUtc = new Date(Date.UTC(y, m - 1, d));

  if (periodType === 'DAILY') {
    const yesterday = new Date(baseUtc.getTime() - 86_400_000);
    const cutoffDate = yesterday.toISOString().slice(0, 10);
    return { cutoffDate, month: cutoffDate.slice(0, 7) };
  }

  if (periodType === 'WEEKLY') {
    // Target Sunday of previous ISO week
    const dow = baseUtc.getUTCDay(); // 0 = Sun, 1 = Mon .. 6 = Sat
    const daysSinceSunday = dow === 0 ? 7 : dow;
    const prevSunday = new Date(baseUtc.getTime() - daysSinceSunday * 86_400_000);
    const cutoffDate = prevSunday.toISOString().slice(0, 10);
    return { cutoffDate, month: cutoffDate.slice(0, 7) };
  }

  // MONTHLY: target last day of previous calendar month
  const lastDayPrevMonth = new Date(Date.UTC(y, m - 1, 0));
  const cutoffDate = lastDayPrevMonth.toISOString().slice(0, 10);
  return { cutoffDate, month: cutoffDate.slice(0, 7) };
}

async function runAutoDraftCycle(fastify: FastifyInstance, cfg: BkReviewAutoScheduleConfig, now: Date): Promise<void> {
  if (!cfg.enabled) return;
  const clock = getIctClockParts(now);

  const candidates: Array<{ enabled: boolean; periodType: BkReviewPeriodType; matched: boolean }> = [
    {
      enabled: cfg.dailyEnabled,
      periodType: 'DAILY',
      matched: isPastScheduledTime(clock.hour, clock.minute, cfg.dailyTimeIct),
    },
    {
      enabled: cfg.weeklyEnabled,
      periodType: 'WEEKLY',
      matched:
        cfg.weeklyDayOfWeek % 7 === clock.dayOfWeek && isPastScheduledTime(clock.hour, clock.minute, cfg.weeklyTimeIct),
    },
    {
      enabled: cfg.monthlyEnabled,
      periodType: 'MONTHLY',
      matched:
        cfg.monthlyDayOfMonth === clock.dayOfMonth && isPastScheduledTime(clock.hour, clock.minute, cfg.monthlyTimeIct),
    },
  ];

  for (const job of candidates) {
    if (!job.enabled || !job.matched) continue;
    const target = computePeriodDraftTarget(job.periodType, clock.ymd);
    const existing = await fastify.prisma.crm.crmBkReviewSnapshot.findFirst({
      where:
        job.periodType === 'MONTHLY'
          ? { periodType: 'MONTHLY', month: target.month }
          : { periodType: job.periodType, cutoffDate: target.cutoffDate },
      select: { id: true },
    });
    if (existing) continue;

    await createBkReviewSnapshot(
      fastify,
      {
        periodType: job.periodType,
        date: target.cutoffDate,
        month: target.month,
        publishStatus: 'DRAFT',
        autoNotifyChat: false,
      },
      { crmStaffId: 1, displayName: 'Auto-Draft Zorin AG' }
    );
  }
}

async function runAutoNudgeAndAdminSummary(
  fastify: FastifyInstance,
  cfg: BkReviewAutoScheduleConfig,
  now: Date
): Promise<void> {
  const cutoffRecent = new Date(now.getTime() - 48 * 3600_000);
  const recentPublished = await fastify.prisma.crm.crmBkReviewSnapshot.findMany({
    where: { publishStatus: 'PUBLISHED', publishedAt: { gte: cutoffRecent, lte: now } },
    include: { entries: true },
  });

  for (const snap of recentPublished) {
    const pubAt = snap.publishedAt || snap.createdAt;
    const hoursSincePublish = (now.getTime() - pubAt.getTime()) / 3600_000;

    // 1. One-time gentle Auto-Nudge for staff not yet committed
    if (cfg.autoNudgeEnabled && hoursSincePublish >= cfg.autoNudgeHours) {
      for (const entry of snap.entries) {
        if (entry.coachingStatus !== 'COMMITTED' && !entry.autoNudgedAt) {
          const ok = await sendBkReviewChatDm(
            fastify,
            entry.crmStaffId,
            `⏰ **Nhắc nhẹ hoàn thành Review BK (${snap.title})**\nBạn vẫn đang ở trạng thái \`${entry.coachingStatus}\`. Hãy vào đoán giải pháp để mở khóa AI Zorin AG & bấm **Tôi đã hiểu & Cam kết thực hiện** nhé:\n👉 /dashboard/telesale-review?snapshotId=${snap.id}`
          );
          if (ok) {
            await fastify.prisma.crm.crmBkReviewStaffEntry
              .update({
                where: { id: entry.id },
                data: { autoNudgedAt: new Date(), lastRemindedAt: new Date() },
              })
              .catch(() => {});
          }
        }
      }
    }

    // 2. Milestone DM #2: One-time deadline summary to configured Admins
    if (cfg.adminSummaryEnabled && !snap.deadlineSummarySentAt && hoursSincePublish >= cfg.adminSummaryAfterHours) {
      const pendingApproval = snap.entries.filter(
        (e) => e.coachingStatus === 'COMMITTED' && e.adminReviewStatus === 'PENDING'
      ).length;
      const approved = snap.entries.filter((e) => e.adminReviewStatus === 'APPROVED').length;
      const notCommitted = snap.entries.filter((e) => e.coachingStatus !== 'COMMITTED').map((e) => e.staffName);

      const summaryMsg = `📊 **Tóm tắt Review BK sau hạn (${snap.title})**\n• Chờ Admin duyệt: **${pendingApproval}** bài • Đã duyệt: **${approved}/${snap.entries.length}**\n• Chưa cam kết (${notCommitted.length}): ${notCommitted.length ? notCommitted.join(', ') : 'Không còn ai 🎉'}\n👉 /dashboard/bk?tab=review&snapshotId=${snap.id}`;

      const adminIds = cfg.notifyAdminStaffIds.length ? cfg.notifyAdminStaffIds : [1];
      await Promise.all(adminIds.map((staffId) => sendBkReviewChatDm(fastify, staffId, summaryMsg)));
      await fastify.prisma.crm.crmBkReviewSnapshot
        .update({ where: { id: snap.id }, data: { deadlineSummarySentAt: new Date() } })
        .catch(() => {});
    }
  }
}

export function startBkReviewScheduler(fastify: FastifyInstance): void {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;

  let running = false;
  const checkAndRun = async () => {
    if (running) return;
    running = true;
    try {
      const cfg = await getAutoScheduleConfig(fastify);
      const now = new Date();
      await runAutoDraftCycle(fastify, cfg, now);
      await runAutoNudgeAndAdminSummary(fastify, cfg, now);
    } catch (err) {
      fastify.log?.warn?.({ err }, '[BkReviewScheduler] Cycle check failed');
    } finally {
      running = false;
    }
  };

  const initialTimer = setTimeout(checkAndRun, 30_000);
  initialTimer.unref();
  const intervalTimer = setInterval(checkAndRun, 10 * 60 * 1000);
  intervalTimer.unref();

  fastify.addHook('onClose', async () => {
    clearTimeout(initialTimer);
    clearInterval(intervalTimer);
  });
}
