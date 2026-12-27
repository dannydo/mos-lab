import {
  SHAMPOO_MINUTES,
  type ShampooCare,
  type ShampooMinutes,
  type ShampooStep,
  type ShampooUpdate,
} from '@mos-lab/shared';
import type { CrmDarkShampooSession, Prisma, PrismaClient } from '../../../generated/crm-client/index.js';
import { calculatePilotFinancials } from '../../pilot/service/pilot-core.js';

const templates: Record<ShampooMinutes, string[]> = {
  30: ['Làm sạch da đầu', 'Gội và xả', 'Sấy tóc'],
  60: ['Làm sạch da đầu', 'Massage da đầu', 'Gội và xả', 'Sấy tóc'],
  90: ['Làm sạch da đầu', 'Massage da đầu', 'Gội và xả', 'Ủ dưỡng tóc', 'Sấy tóc'],
};

export function initialSteps(minutes: ShampooMinutes) {
  return templates[minutes].map((name) => ({ name, startedAt: null, finishedAt: null }));
}

export const emptyCare: ShampooCare = {
  scalp: '',
  hair: '',
  beforePhoto: '',
  afterPhoto: '',
  materials: '',
  revenue: 0,
  materialCost: 0,
  technicianCost: 0,
  rating: null,
  feedback: '',
  followUp: '',
};

function isPhoto(value: string) {
  if (value === '') return true;
  if (!value.startsWith('data:image/jpeg;base64,/9j/')) return false;
  const encoded = value.substring('data:image/jpeg;base64,'.length);
  const bytes = Buffer.from(encoded, 'base64');
  return bytes.toString('base64') === encoded && bytes.at(-2) === 255 && bytes.at(-1) === 217;
}

// Store the SOP snapshot at booking so later changes do not rewrite past visits.
export function sessionChanges(
  session: CrmDarkShampooSession,
  { action, care }: ShampooUpdate,
  now: Date
): Prisma.CrmDarkShampooSessionUpdateInput | string {
  if (session.status === 'CANCELLED') return 'Ca đã hủy.';
  if (session.status === 'COMPLETED') {
    if (action !== 'SAVE' || !care) return 'Ca đã hoàn tất.';
    return { rating: care.rating, feedback: care.feedback, followUp: care.followUp };
  }
  const steps = session.steps as unknown as ShampooStep[];
  if (action === 'CANCEL') {
    return {
      status: 'CANCELLED',
      steps: steps.map((step) => ({
        ...step,
        finishedAt: step.startedAt && !step.finishedAt ? now.toISOString() : step.finishedAt,
      })),
    };
  }
  if (session.status === 'BOOKED') {
    if (action !== 'CHECK_IN') return 'Cần check-in trước khi thực hiện.';
    return { status: 'CHECKED_IN', checkedInAt: now };
  }
  if (!care || action === 'CHECK_IN') return 'Thiếu thông tin chăm sóc hoặc thao tác không hợp lệ.';
  if (!isPhoto(care.beforePhoto) || !isPhoto(care.afterPhoto)) return 'Ảnh JPEG không hợp lệ.';
  if ((action !== 'SAVE' || session.status === 'IN_PROGRESS') && (!care.scalp.trim() || !care.hair.trim())) {
    return 'Cần đánh giá da đầu và tóc trước khi bắt đầu SOP.';
  }
  if (action === 'SAVE') return care;
  const current = steps.findIndex((step) => !step.finishedAt);
  if (action === 'COMPLETE') {
    if (current !== -1 || session.status !== 'IN_PROGRESS') return 'Cần hoàn thành tất cả công đoạn.';
    return { ...care, status: 'COMPLETED', completedAt: now };
  }
  if (current === -1) return 'Đã hoàn thành SOP.';
  const timestamp = now.toISOString();
  const updated = steps.map((step) => ({ ...step }));
  let next = current;
  if (updated[current].startedAt) {
    updated[current].finishedAt = timestamp;
    next++;
  }
  if (updated[next]) updated[next].startedAt = timestamp;
  return { ...care, status: 'IN_PROGRESS', steps: updated };
}

export async function shampooMetrics(crm: PrismaClient) {
  const totals = await crm.crmDarkShampooSession.groupBy({
    by: ['minutes'],
    where: { status: 'COMPLETED' },
    _sum: { revenue: true, materialCost: true, technicianCost: true },
    _count: { _all: true },
    _avg: { rating: true },
  });
  return SHAMPOO_MINUTES.map((minutes) => {
    const group = totals.find((row) => row.minutes === minutes);
    const { revenue, totalDirectCost, contributionMargin } = calculatePilotFinancials({
      revenue: group?._sum.revenue ?? 0,
      materialCost: group?._sum.materialCost ?? 0,
      technicianCost: group?._sum.technicianCost ?? 0,
    });
    return {
      minutes,
      completed: group?._count._all ?? 0,
      revenue,
      totalDirectCost,
      contributionMargin,
      csat: group?._avg.rating ?? null,
    };
  });
}
