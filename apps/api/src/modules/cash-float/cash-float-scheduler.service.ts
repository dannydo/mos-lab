import type { FastifyInstance } from 'fastify';
import { notifyManagersCashFloatOverdue, sendCashFloatChatDm } from './cash-float-chat-notify.service.js';
import { createOrRefreshSweepRequest } from './cash-float-sweep.service.js';
import { formatVnYmd } from './cash-float-wallet.service.js';

export function isLastDayOfVnMonth(now: Date = new Date()): boolean {
  const vnToday = formatVnYmd(now);
  const vnTomorrow = formatVnYmd(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  return vnToday.slice(0, 7) !== vnTomorrow.slice(0, 7);
}

export async function runDailyCutoffSweeps(
  fastify: FastifyInstance,
  now: Date = new Date()
): Promise<{ createdCount: number; sweepIds: number[] }> {
  const isMonthEnd = isLastDayOfVnMonth(now);
  const activeWallets = await fastify.prisma.crm.crmStaffCashWallet.findMany({
    where: { status: 'ACTIVE' },
    orderBy: { id: 'asc' },
  });

  const sweepIds: number[] = [];
  for (const w of activeWallets) {
    const qualifiesThreshold = w.currentBalance >= w.sweepThresholdAmount;
    const qualifiesMonthEnd = isMonthEnd && w.currentBalance > w.baseFloatAmount;
    if (!qualifiesThreshold && !qualifiesMonthEnd) continue;

    const existingOpen = await fastify.prisma.crm.crmStaffCashSweepRequest.findFirst({
      where: {
        walletId: w.id,
        status: { in: ['PENDING', 'AI_VERIFIED', 'NEEDS_REVIEW', 'OVERDUE'] },
      },
      select: { id: true },
    });
    if (existingOpen) continue;

    const triggerType = qualifiesThreshold ? 'THRESHOLD_2M' : 'MONTH_END';
    const created = await createOrRefreshSweepRequest(fastify, w.id, triggerType, now);
    sweepIds.push(created.id);
  }

  return { createdCount: sweepIds.length, sweepIds };
}

export async function runSweepReminders(
  fastify: FastifyInstance,
  now: Date = new Date()
): Promise<{ remindedCount: number }> {
  const openSweeps = await fastify.prisma.crm.crmStaffCashSweepRequest.findMany({
    where: {
      status: { in: ['PENDING', 'NEEDS_REVIEW', 'REJECTED'] },
    },
    orderBy: { dueAt: 'asc' },
  });

  let remindedCount = 0;
  for (const sweep of openSweeps) {
    const dueVnTime = new Date(sweep.dueAt.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ');
    await sendCashFloatChatDm(
      fastify,
      sweep.staffId,
      `💰 **Nhắc nộp quỹ tiền mặt (${sweep.referenceCode})**: Bạn cần chuyển khoản **${sweep.requiredAmount.toLocaleString('vi-VN')}đ** về tài khoản công ty trước **21:00 (${dueVnTime})**.\n👉 Mở '/ios-app' -> mục **Ví Quỹ Tiền Mặt** để quét mã VietQR động và tải ảnh biên lai xác nhận tự động.`
    );
    await fastify.prisma.crm.crmStaffCashSweepRequest.update({
      where: { id: sweep.id },
      data: {
        reminderCount: sweep.reminderCount + 1,
        lastRemindedAt: now,
      },
    });
    remindedCount += 1;
  }

  return { remindedCount };
}

export async function runOverdueEscalations(
  fastify: FastifyInstance,
  now: Date = new Date()
): Promise<{ markedOverdueCount: number; finalEscalatedCount: number }> {
  const pastDueSweeps = await fastify.prisma.crm.crmStaffCashSweepRequest.findMany({
    where: {
      status: { in: ['PENDING', 'NEEDS_REVIEW', 'REJECTED', 'OVERDUE'] },
      dueAt: { lt: now },
    },
  });

  let markedOverdueCount = 0;
  let finalEscalatedCount = 0;
  const fortyEightHoursMs = 48 * 60 * 60 * 1000;

  for (const sweep of pastDueSweeps) {
    const isPast48h = now.getTime() - sweep.dueAt.getTime() >= fortyEightHoursMs;
    if (sweep.status !== 'OVERDUE' || !sweep.escalatedAt) {
      await fastify.prisma.crm.crmStaffCashSweepRequest.update({
        where: { id: sweep.id },
        data: {
          status: 'OVERDUE',
          escalatedAt: sweep.escalatedAt || now,
        },
      });
      await sendCashFloatChatDm(
        fastify,
        sweep.staffId,
        `🚨 **Quá hạn nộp quỹ (${sweep.referenceCode})**: Khoản **${sweep.requiredAmount.toLocaleString('vi-VN')}đ** đã quá hạn 21:00. Vui lòng chuyển khoản qua VietQR trên '/ios-app' ngay để tránh ảnh hưởng đối soát!`
      );
      await notifyManagersCashFloatOverdue(
        fastify,
        `🚨 **Cảnh báo quá hạn nộp quỹ**: **${sweep.staffName}** chưa nộp **${sweep.requiredAmount.toLocaleString('vi-VN')}đ** (Mã \`${sweep.referenceCode}\`).`
      );
      markedOverdueCount += 1;
    } else if (isPast48h && !sweep.finalEscalatedAt) {
      await fastify.prisma.crm.crmStaffCashSweepRequest.update({
        where: { id: sweep.id },
        data: { finalEscalatedAt: now },
      });
      await notifyManagersCashFloatOverdue(
        fastify,
        `⛔ **Cảnh báo quá hạn > 48h**: **${sweep.staffName}** chưa hoàn tất nộp quỹ **${sweep.requiredAmount.toLocaleString('vi-VN')}đ** (\`${sweep.referenceCode}\`). Đề nghị Quản lý/Kế toán làm việc trực tiếp.`
      );
      finalEscalatedCount += 1;
    }
  }

  return { markedOverdueCount, finalEscalatedCount };
}

export function startCashFloatScheduler(fastify: FastifyInstance): void {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;

  const lastSlotKey = {
    cutoff: '',
    morning: '',
    evening: '',
    overdue: '',
  };

  const tick = async () => {
    const now = new Date();
    const vnDate = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const ymd = vnDate.toISOString().slice(0, 10);
    const hour = vnDate.getUTCHours();
    const minute = vnDate.getUTCMinutes();

    try {
      if (hour === 23 && minute >= 59 && lastSlotKey.cutoff !== ymd) {
        lastSlotKey.cutoff = ymd;
        await runDailyCutoffSweeps(fastify, now);
      }
      if (hour === 9 && minute === 0 && lastSlotKey.morning !== ymd) {
        lastSlotKey.morning = ymd;
        await runSweepReminders(fastify, now);
      }
      if (hour === 18 && minute === 0 && lastSlotKey.evening !== ymd) {
        lastSlotKey.evening = ymd;
        await runSweepReminders(fastify, now);
      }
      if (hour === 21 && minute >= 5 && lastSlotKey.overdue !== ymd) {
        lastSlotKey.overdue = ymd;
        await runOverdueEscalations(fastify, now);
      }
    } catch (err) {
      fastify.log.warn({ err }, '[cash-float] Scheduler tick failed');
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, 60_000);
  timer.unref();

  fastify.addHook('onClose', async () => {
    clearInterval(timer);
  });
}
