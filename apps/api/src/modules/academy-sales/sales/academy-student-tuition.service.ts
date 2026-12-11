import type { FastifyInstance } from 'fastify';
import type {
  AcademyTalentAssessmentQuote,
  AcademyTalentCourseSnapshot,
  AcademyTalentInvoiceSnapshot,
  SafeAny,
} from '@mos-lab/shared';
import { Prisma } from '../../../generated/crm-client/index.js';
import { AcademyWorkshopBonusService } from '../../academy-workshops/academy-workshop-bonus.service.js';
import {
  FALLBACK_AUTO_INSTRUCTOR,
  calculateAcademyTalentPaymentStatus,
  formatIctDate,
  normalizePaymentMode,
} from '../talent-assessment/talent-assessment-quote-and-validators.js';
import {
  AcademySalesError,
  canAdjustAcademyStudentTuition,
  parseJson,
  type AcademyActor,
} from './academy-sales-helpers.js';
import { resolveLiveTuition } from './academy-students-mappers.js';

export interface TuitionAdjustmentCheckResult {
  shouldAdjustTuition: boolean;
  current: { tuitionTotalVnd: number; tuitionPaidVnd: number; tuitionDebtVnd: number };
  nextTotalVnd: number;
  reason: string | null;
}

export function validateTuitionAdjustmentInput(
  actor: AcademyActor,
  student: SafeAny,
  input: { tuitionTotalVnd?: unknown; tuitionAdjustmentReason?: unknown }
): TuitionAdjustmentCheckResult {
  const current = resolveLiveTuition(student);
  if (input.tuitionTotalVnd === undefined || input.tuitionTotalVnd === null) {
    return {
      shouldAdjustTuition: false,
      current,
      nextTotalVnd: current.tuitionTotalVnd,
      reason: null,
    };
  }

  if (!canAdjustAcademyStudentTuition(actor)) {
    throw new AcademySalesError('Chỉ Admin hoặc Quản lý Academy mới được điều chỉnh học phí.', 403);
  }

  const nextTotalVnd = Number(input.tuitionTotalVnd);
  if (!Number.isInteger(nextTotalVnd) || nextTotalVnd < 0) {
    throw new AcademySalesError('Tổng học phí mới không hợp lệ.');
  }

  if (nextTotalVnd === current.tuitionTotalVnd) {
    return {
      shouldAdjustTuition: false,
      current,
      nextTotalVnd,
      reason: null,
    };
  }

  const reason = String(input.tuitionAdjustmentReason || '').trim();
  if (!reason) {
    throw new AcademySalesError('Vui lòng nhập lý do điều chỉnh học phí.');
  }

  if (nextTotalVnd < current.tuitionPaidVnd) {
    throw new AcademySalesError(
      `Không thể đặt học phí (${nextTotalVnd.toLocaleString('vi-VN')} đ) thấp hơn số tiền đã thực thu (${current.tuitionPaidVnd.toLocaleString('vi-VN')} đ).`,
      409
    );
  }

  return {
    shouldAdjustTuition: true,
    current,
    nextTotalVnd,
    reason,
  };
}

interface ParsedAssessmentRow {
  row: SafeAny;
  paidVnd: number;
  currentFinalPriceVnd: number;
  quote: AcademyTalentAssessmentQuote | null;
  invoiceSnapshot: AcademyTalentInvoiceSnapshot | null;
  isConfirmed: boolean;
}

function sumAssessmentPayments(row: SafeAny): number {
  const payments = Array.isArray(row.payments) ? row.payments : [];
  return payments.reduce((sum: number, p: SafeAny) => sum + Math.max(0, Math.round(Number(p.amountVnd) || 0)), 0);
}

function buildFallbackQuote(finalPriceVnd: number): AcademyTalentAssessmentQuote {
  return {
    result: {
      totalScore: 0,
      tier: null,
      qualified: false,
      scholarshipPercent: 0,
      tierLabel: 'Điều chỉnh',
      summary: 'Điều chỉnh học phí từ hồ sơ học viên.',
    } as SafeAny,
    expiresAt: new Date().toISOString(),
    isExpired: false,
    effectiveScholarshipPercent: 0,
    materialRewardPercent: 0,
    sampleRewardPercent: 0,
    kitRewardPercent: 0,
    listPriceVnd: finalPriceVnd,
    promoPriceVnd: finalPriceVnd,
    scholarshipVnd: 0,
    finalPriceVnd,
    courseListPriceVnd: finalPriceVnd,
    coursePromoPriceVnd: finalPriceVnd,
    courseScholarshipVnd: 0,
    courseFinalPriceVnd: finalPriceVnd,
    sampleListPriceVnd: 0,
    sampleScholarshipVnd: 0,
    sampleFinalPriceVnd: 0,
    kitListPriceVnd: 0,
    kitScholarshipVnd: 0,
    kitFinalPriceVnd: 0,
    teacherSurchargeVnd: 0,
    recommendedCourseIds: [],
    recommendation: { title: 'Học phí Academy', summary: 'Đồng bộ từ hồ sơ học viên.' },
    suggestedDepositVnd: 0,
    dueNowVnd: finalPriceVnd,
    courses: [],
    addOns: [],
  };
}

function buildQuoteCoursesFromStudentCourses(
  coursesForAssessment: SafeAny[],
  existingQuoteCourses: AcademyTalentCourseSnapshot[],
  catalogMap: Map<number, SafeAny>,
  effectiveScholarshipPercent: number
): AcademyTalentCourseSnapshot[] {
  const existingByCourseId = new Map<number, AcademyTalentCourseSnapshot>();
  for (const item of existingQuoteCourses) {
    if (item.courseId > 0) existingByCourseId.set(item.courseId, item);
  }

  return coursesForAssessment.map((c) => {
    const cid = Number(c.courseId) || 0;
    const prev = cid > 0 ? existingByCourseId.get(cid) : undefined;
    const catalog = cid > 0 ? catalogMap.get(cid) : undefined;
    const listPriceVnd = Math.max(0, Math.round(Number(catalog?.listPriceVnd ?? prev?.listPriceVnd ?? 0)));
    const rawPromo = Math.max(0, Math.round(Number(catalog?.promoPriceVnd ?? prev?.promoPriceVnd ?? 0)));
    const promoPriceVnd = rawPromo > 0 ? rawPromo : listPriceVnd;
    return {
      courseId: cid,
      code: String(catalog?.code ?? prev?.code ?? ''),
      name: String(c.courseName || catalog?.name || prev?.name || 'Khóa học Academy').trim(),
      nameEn: catalog?.nameEn ?? prev?.nameEn ?? null,
      listPriceVnd,
      promoPriceVnd,
      kitName: catalog?.kitName ?? prev?.kitName ?? null,
      kitPriceVnd: Math.max(0, Math.round(Number(catalog?.kitPriceVnd ?? prev?.kitPriceVnd ?? 0))),
      samplePriceVnd: Math.max(0, Math.round(Number(catalog?.samplePriceVnd ?? prev?.samplePriceVnd ?? 0))),
      lessonCount: Math.max(0, Math.round(Number(c.lessonsTotal ?? catalog?.lessonCount ?? prev?.lessonCount ?? 0))),
      lashModelCount: Math.max(
        0,
        Math.round(Number(c.modelsTotal ?? catalog?.lashModelCount ?? prev?.lashModelCount ?? 0))
      ),
      scholarshipPercent: prev?.scholarshipPercent ?? effectiveScholarshipPercent,
      scholarshipVnd: prev?.scholarshipVnd ?? 0,
      finalPriceVnd: prev?.finalPriceVnd ?? promoPriceVnd,
      instructor: prev?.instructor ?? FALLBACK_AUTO_INSTRUCTOR,
      instructorSurchargeVnd: prev?.instructorSurchargeVnd ?? 0,
    };
  });
}

function computeNextPricesForAssessments(
  confirmed: ParsedAssessmentRow[],
  primaryTarget: ParsedAssessmentRow,
  nextTuitionTotalVnd: number
): Map<number, number> {
  const result = new Map<number, number>();
  for (const item of confirmed) {
    result.set(item.row.id, item.currentFinalPriceVnd);
  }
  const currentAssessmentsTotal = confirmed.reduce((sum, item) => sum + item.currentFinalPriceVnd, 0);
  const delta = nextTuitionTotalVnd - currentAssessmentsTotal;

  if (delta >= 0) {
    result.set(primaryTarget.row.id, primaryTarget.currentFinalPriceVnd + delta);
    return result;
  }

  let remainingCut = -delta;
  const ordered = [primaryTarget, ...confirmed.filter((item) => item.row.id !== primaryTarget.row.id)];
  for (const item of ordered) {
    if (remainingCut <= 0) break;
    const maxCut = Math.max(0, item.currentFinalPriceVnd - item.paidVnd);
    const cut = Math.min(maxCut, remainingCut);
    if (cut > 0) {
      result.set(item.row.id, item.currentFinalPriceVnd - cut);
      remainingCut -= cut;
    }
  }
  return result;
}

export interface SyncStudentTuitionParams {
  actor: AcademyActor;
  student: SafeAny;
  coursesAfterMutation: SafeAny[];
  preferredAssessmentId?: number | null;
  nextTuitionTotalVnd?: number;
  reason?: string | null;
  syncCourseSnapshots?: boolean;
  studentCourseIdForLog?: number | null;
  logTuitionChange?: boolean;
}

export async function syncStudentTuitionAndAssessmentsInTx(
  tx: Prisma.TransactionClient,
  params: SyncStudentTuitionParams
): Promise<{ assessmentIdsBecamePaid: number[] }> {
  const {
    actor,
    student,
    coursesAfterMutation,
    preferredAssessmentId,
    nextTuitionTotalVnd,
    reason,
    syncCourseSnapshots = false,
    studentCourseIdForLog = null,
    logTuitionChange = false,
  } = params;

  const current = resolveLiveTuition(student);
  const assessmentIdsBecamePaid: number[] = [];
  const now = new Date();

  if (syncCourseSnapshots && typeof (tx as SafeAny).crmAcademyLead?.update === 'function') {
    const courseNames = coursesAfterMutation
      .map((c) => String(c.courseName || '').trim())
      .filter(Boolean)
      .join(', ');
    await tx.crmAcademyLead.update({
      where: { id: student.leadId },
      data: { course: courseNames || null },
    });
  }

  if (nextTuitionTotalVnd === undefined && !syncCourseSnapshots) {
    return { assessmentIdsBecamePaid };
  }

  const rawAssessments: SafeAny[] =
    typeof (tx as SafeAny).crmAcademyTalentAssessment?.findMany === 'function'
      ? await tx.crmAcademyTalentAssessment.findMany({
          where: { leadId: student.leadId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          include: { payments: { select: { amountVnd: true } } },
        })
      : Array.isArray(student.lead?.talentAssessments)
        ? student.lead.talentAssessments
        : [];

  const linkedIds = new Set(
    [student.sourceAssessmentId, ...coursesAfterMutation.map((c) => c.sourceAssessmentId)]
      .map((id) => Number(id))
      .filter((id) => Number.isInteger(id) && id > 0)
  );

  const parsed: ParsedAssessmentRow[] = rawAssessments.map((row) => {
    const invoiceSnapshot = parseJson<AcademyTalentInvoiceSnapshot | null>(row.invoiceSnapshotJson, null);
    const savedQuote = parseJson<AcademyTalentAssessmentQuote | null>(row.quoteSnapshotJson, null);
    const quote = savedQuote || invoiceSnapshot?.quote || null;
    const paidVnd = sumAssessmentPayments(row);
    const currentFinalPriceVnd = Math.max(0, Math.round(Number(quote?.finalPriceVnd) || 0));
    const isConfirmed =
      row.status === 'DEPOSIT_RECEIVED' || row.status === 'PAID' || paidVnd > 0 || linkedIds.has(Number(row.id));
    return { row, paidVnd, currentFinalPriceVnd, quote, invoiceSnapshot, isConfirmed };
  });

  const confirmed = parsed.filter((item) => item.isConfirmed);
  const primaryTarget =
    (preferredAssessmentId && confirmed.find((item) => item.row.id === preferredAssessmentId)) ||
    (student.sourceAssessmentId && confirmed.find((item) => item.row.id === student.sourceAssessmentId)) ||
    confirmed.find((item) => item.currentFinalPriceVnd > item.paidVnd) ||
    confirmed[0] ||
    null;

  if (primaryTarget && typeof (tx as SafeAny).crmAcademyTalentAssessment?.update === 'function') {
    const nextPriceMap =
      nextTuitionTotalVnd !== undefined
        ? computeNextPricesForAssessments(confirmed, primaryTarget, nextTuitionTotalVnd)
        : new Map<number, number>(confirmed.map((item) => [item.row.id, item.currentFinalPriceVnd]));

    const catalogIds = Array.from(
      new Set(coursesAfterMutation.map((c) => Number(c.courseId)).filter((id) => Number.isInteger(id) && id > 0))
    );
    const catalogRows: SafeAny[] =
      syncCourseSnapshots && catalogIds.length > 0 && typeof (tx as SafeAny).crmAcademyCourse?.findMany === 'function'
        ? await tx.crmAcademyCourse.findMany({ where: { id: { in: catalogIds } } })
        : [];
    const catalogMap = new Map<number, SafeAny>(catalogRows.map((c) => [c.id, c]));

    for (const item of confirmed) {
      const nextPrice = nextPriceMap.get(item.row.id) ?? item.currentFinalPriceVnd;
      const priceChanged = nextPrice !== item.currentFinalPriceVnd;
      const shouldUpdateCourseSnapshot = syncCourseSnapshots && item.row.id === primaryTarget.row.id;

      if (!priceChanged && !shouldUpdateCourseSnapshot) continue;

      const baseQuote: AcademyTalentAssessmentQuote = item.quote ? { ...item.quote } : buildFallbackQuote(nextPrice);

      let nextCourses = Array.isArray(baseQuote.courses) ? [...baseQuote.courses] : [];
      let nextSelectedCourseIds: number[] | undefined;

      if (shouldUpdateCourseSnapshot) {
        const linkedCourses = coursesAfterMutation.filter((c) => c.sourceAssessmentId === item.row.id);
        const coursesForSnapshot =
          confirmed.length === 1 || linkedCourses.length === 0 ? coursesAfterMutation : linkedCourses;
        nextCourses = buildQuoteCoursesFromStudentCourses(
          coursesForSnapshot,
          nextCourses,
          catalogMap,
          baseQuote.effectiveScholarshipPercent || 0
        );
        nextSelectedCourseIds = coursesForSnapshot
          .map((c) => Number(c.courseId))
          .filter((id) => Number.isInteger(id) && id > 0);
      }

      const nextQuote: AcademyTalentAssessmentQuote = {
        ...baseQuote,
        finalPriceVnd: nextPrice,
        courses: nextCourses,
      };

      const nextDepositVnd = Math.min(Math.max(0, Math.round(Number(item.row.depositVnd) || 0)), nextPrice);
      const paymentMode = normalizePaymentMode(item.row.paymentMode, 'DEPOSIT');
      const paymentStatus = calculateAcademyTalentPaymentStatus(paymentMode, item.paidVnd, nextPrice, nextDepositVnd);

      let nextStatus: string;
      if (nextPrice === 0 || item.paidVnd >= nextPrice) {
        nextStatus = 'PAID';
      } else if (paymentStatus === 'DEPOSIT_RECEIVED') {
        nextStatus = 'DEPOSIT_RECEIVED';
      } else if (item.row.invoiceNumber || item.invoiceSnapshot) {
        nextStatus = 'PRINTED';
      } else {
        nextStatus = 'QUOTED';
      }

      const updateData: Prisma.CrmAcademyTalentAssessmentUpdateInput = {
        status: nextStatus,
        depositVnd: nextDepositVnd,
        quoteSnapshotJson: JSON.stringify(nextQuote),
        ...(nextSelectedCourseIds !== undefined ? { selectedCourseIds: JSON.stringify(nextSelectedCourseIds) } : {}),
      };

      let nextInvoiceNumber: string | null = item.row.invoiceNumber ? String(item.row.invoiceNumber) : null;
      if (item.row.invoiceSnapshotJson || item.row.invoiceNumber) {
        const nextRevision = Math.max(0, Math.round(Number(item.row.invoiceRevision) || 0)) + 1;
        const baseDoc = (
          nextInvoiceNumber || `WA-${formatIctDate(now)}-${String(item.row.id).padStart(6, '0')}`
        ).replace(/-R\d+$/, '');
        nextInvoiceNumber = nextRevision > 1 ? `${baseDoc}-R${nextRevision}` : baseDoc;
        const nextInvoiceSnapshot: AcademyTalentInvoiceSnapshot = {
          documentNumber: nextInvoiceNumber,
          paymentMode: item.invoiceSnapshot?.paymentMode || (paymentMode === 'FULL' ? 'FULL' : 'DEPOSIT'),
          depositVnd: nextDepositVnd,
          quote: nextQuote,
          issuedAt: now.toISOString(),
        };
        updateData.invoiceNumber = nextInvoiceNumber;
        updateData.invoiceRevision = nextRevision;
        updateData.invoiceSnapshotJson = JSON.stringify(nextInvoiceSnapshot);
      }

      await tx.crmAcademyTalentAssessment.update({
        where: { id: item.row.id },
        data: updateData,
      });

      if (item.row.status !== 'PAID' && nextStatus === 'PAID') {
        assessmentIdsBecamePaid.push(item.row.id);
      }

      if (priceChanged && typeof (tx as SafeAny).crmAcademyLeadActivity?.create === 'function') {
        const docLabel = nextInvoiceNumber || `#${item.row.id}`;
        await tx.crmAcademyLeadActivity.create({
          data: {
            leadId: student.leadId,
            activityType: 'TALENT_ASSESSMENT',
            content: `Điều chỉnh học phí phiếu ${docLabel}: ${item.currentFinalPriceVnd.toLocaleString('vi-VN')} đ → ${nextPrice.toLocaleString('vi-VN')} đ.${reason ? ` Lý do: ${reason}` : ''}`,
            metadata: JSON.stringify({
              assessmentId: item.row.id,
              action: 'tuition_adjusted',
              previousTuitionVnd: item.currentFinalPriceVnd,
              nextTuitionVnd: nextPrice,
              reason: reason || null,
            }),
            actorStaffId: actor.id,
            occurredAt: now,
          },
        });
      }
    }
  }

  if (nextTuitionTotalVnd !== undefined && typeof (tx as SafeAny).crmAcademyStudent?.update === 'function') {
    await tx.crmAcademyStudent.update({
      where: { id: student.id },
      data: {
        tuitionTotalVnd: nextTuitionTotalVnd,
        tuitionPaidVnd: current.tuitionPaidVnd,
      },
    });
  }

  if (
    logTuitionChange &&
    nextTuitionTotalVnd !== undefined &&
    typeof (tx as SafeAny).crmAcademyStudentLog?.create === 'function'
  ) {
    const nextDebtVnd = Math.max(0, nextTuitionTotalVnd - current.tuitionPaidVnd);
    await tx.crmAcademyStudentLog.create({
      data: {
        studentId: student.id,
        studentCourseId: studentCourseIdForLog,
        logType: 'TUITION_UPDATED',
        content: `Điều chỉnh học phí: ${current.tuitionTotalVnd.toLocaleString('vi-VN')} đ → ${nextTuitionTotalVnd.toLocaleString('vi-VN')} đ (Đã thu ${current.tuitionPaidVnd.toLocaleString('vi-VN')} đ · Còn nợ ${nextDebtVnd.toLocaleString('vi-VN')} đ). Lý do: ${reason}`,
        authorStaffId: actor.id,
      },
    });
  }

  return { assessmentIdsBecamePaid };
}

export async function reconcileBonusesAfterTuitionSync(
  fastify: FastifyInstance,
  assessmentIdsBecamePaid: number[]
): Promise<void> {
  if (!assessmentIdsBecamePaid.length) return;
  if (typeof fastify.prisma?.crm?.crmAcademyInstructorBonus?.upsert !== 'function') return;
  for (const assessmentId of assessmentIdsBecamePaid) {
    await AcademyWorkshopBonusService.reconcileForAssessment(fastify, assessmentId);
  }
}
