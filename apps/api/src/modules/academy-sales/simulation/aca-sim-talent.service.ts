import type { FastifyInstance } from 'fastify';
import {
  type AcademyEnrollmentKind,
  type AcademyLead,
  type AcademyTalentAssessment,
  type AcademyTalentAssessmentActionResponse,
  type CreateAcademyTalentAssessmentRequest,
  type ListAcademyTalentAssessmentsResponse,
  type PreviewAcademyTalentAssessmentQuoteRequest,
  type PreviewAcademyTalentAssessmentQuoteResponse,
  type UpdateAcademyTalentAssessmentRequest,
} from '@mos-lab/shared';
import { AcademySalesError } from '../sales/academy-sales-helpers.js';
import { AcademyTalentLadderConfigurationService } from '../academy-talent-ladder-configuration.service.js';
import { resolveInstructorSelections } from '../talent-assessment/talent-assessment-instructors.service.js';
import {
  assertDepositIsValid,
  assertValidAcademyTalentCourseSelection,
  buildAcademyTalentQuote,
  calculateAcademyTalentPaymentStatus,
  describeCourses,
  formatIctDate,
  normalizeAddOnCourseIds,
  normalizeCourseIds,
  normalizeDeposit,
  normalizeInstructorIdsByCourse,
  normalizePaymentModeForCourses,
  normalizeSpecialDiscountInput,
  offerExpiry,
  parseOptionalAssessmentId,
  toScores,
} from '../talent-assessment/talent-assessment-quote-and-validators.js';
import {
  buildLiveAcademyTalentQuote,
  resolveAcademyTalentRecommendation,
  resolveCourseSnapshots,
} from '../talent-assessment/talent-assessment-workflow.service.js';
import { assertSimWritable, type AcademySimContext } from './aca-sim-context.service.js';
import { getMergedAccessibleLead, loadMergedLeadAssessments } from './aca-sim-helpers.js';
import {
  allocateSimId,
  isSimDraftId,
  loadOrCreateSimWorkspace,
  resolveSimStore,
  withSimWorkspaceLock,
  type AcaSimStoreAdapter,
  type AcademySimWorkspaceState,
} from './aca-sim-store.service.js';

export {
  getSimTalentPaymentTrace,
  listSimTalentPaymentManagement,
  recordSimTalentPayment,
} from './aca-sim-talent-payments.service.js';

function isSimAssessmentFullyPaid(a: AcademyTalentAssessment): boolean {
  const expected = Math.max(0, Math.round(Number(a.quote?.finalPriceVnd) || 0));
  const paid = Math.max(0, Math.round(Number(a.payment?.totalPaidVnd) || 0));
  return expected > 0 && paid >= expected;
}

export function canSimConfirmAndDiscount(ctx: AcademySimContext): boolean {
  if (ctx.isReadOnlyMentorView) return false;
  return ctx.effectiveRolePlay !== 'SALES' && ctx.effectiveRolePlay !== 'INSTRUCTOR';
}

async function resolveAccessibleSimAssessment(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  state: AcademySimWorkspaceState,
  assessmentId: number
): Promise<{ assessment: AcademyTalentAssessment; lead: AcademyLead }> {
  const inSim = state.assessments[assessmentId];
  if (inSim) {
    const lead = await getMergedAccessibleLead(fastify, ctx, state, inSim.leadId);
    return { assessment: inSim, lead };
  }
  if (!isSimDraftId(assessmentId) && !ctx.lockedToInstructor) {
    const row = await fastify.prisma.crm.crmAcademyTalentAssessment.findUnique({ where: { id: assessmentId } });
    if (row) {
      const hidden = state.hiddenLiveAssessmentIdsByLead[row.leadId] || [];
      if (!hidden.includes(row.id)) {
        const lead = await getMergedAccessibleLead(fastify, ctx, state, row.leadId);
        const mergedList = await loadMergedLeadAssessments(fastify, state, row.leadId);
        const found = mergedList.find((a) => a.id === assessmentId);
        if (found) return { assessment: found, lead };
      }
    }
  }
  throw new AcademySalesError('Không tìm thấy phiên Tố Chất trong Sandbox.', 404);
}

function toSnapshotBasesFromAssessment(assessment: AcademyTalentAssessment) {
  return (assessment.quote?.courses || []).map((c) => ({
    courseId: c.courseId,
    code: c.code,
    name: c.name,
    nameEn: c.nameEn,
    listPriceVnd: c.listPriceVnd,
    promoPriceVnd: c.promoPriceVnd,
    kitName: c.kitName,
    kitPriceVnd: c.kitPriceVnd,
    samplePriceVnd: c.samplePriceVnd,
    lessonCount: c.lessonCount,
    lashModelCount: c.lashModelCount,
  }));
}

export async function listSimAssessmentsForLead(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  leadId: number,
  overrideStore?: AcaSimStoreAdapter
): Promise<ListAcademyTalentAssessmentsResponse> {
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  await getMergedAccessibleLead(fastify, ctx, state, leadId);
  const data = await loadMergedLeadAssessments(fastify, state, leadId);
  return { data, latest: data[0] ?? null };
}

export async function previewSimTalentQuote(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  leadId: number,
  input: PreviewAcademyTalentAssessmentQuoteRequest = {},
  overrideStore?: AcaSimStoreAdapter
): Promise<PreviewAcademyTalentAssessmentQuoteResponse> {
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  await getMergedAccessibleLead(fastify, ctx, state, leadId);
  const assessmentId = parseOptionalAssessmentId(input.assessmentId);
  const existing = assessmentId
    ? (await resolveAccessibleSimAssessment(fastify, ctx, state, assessmentId)).assessment
    : null;
  if (existing && existing.leadId !== leadId) {
    throw new AcademySalesError('Phiên Tố Chất không thuộc lead Academy này.', 404);
  }
  if (existing && isSimAssessmentFullyPaid(existing)) {
    throw new AcademySalesError('Phiếu học phí đã thanh toán đủ và được khóa để giữ đúng đối soát.', 409);
  }

  const now = new Date();
  const tiers = await AcademyTalentLadderConfigurationService.getCalculationTiers(fastify);
  const quote = await buildLiveAcademyTalentQuote(
    fastify,
    input,
    {
      source: existing ? existing.scores : {},
      expiresAt: existing?.quote?.expiresAt || offerExpiry(now),
      fallbackSelectedCourseIds: existing?.selectedCourseIds || [],
      fallbackCourseBases: existing ? toSnapshotBasesFromAssessment(existing) : [],
      fallbackSelectedSampleCourseIds: existing?.selectedSampleCourseIds || [],
      fallbackSelectedKitCourseIds: existing?.selectedKitCourseIds || [],
      fallbackSelectedInstructorIdsByCourse: existing?.selectedInstructorIdsByCourse || {},
      fallbackPaymentMode: existing?.paymentMode || 'THINKING',
      fallbackDepositVnd: existing?.depositVnd || 0,
      fallbackEnrollmentKind: existing?.quote?.enrollmentKind,
      fallbackSpecialDiscount: existing?.quote?.specialDiscount ?? null,
      canApplySpecialDiscount: canSimConfirmAndDiscount(ctx),
      approver: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
      tiers,
    },
    now
  );
  return { data: quote };
}

export async function createSimTalentAssessment(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  leadId: number,
  input: CreateAcademyTalentAssessmentRequest = {},
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyTalentAssessmentActionResponse> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const lead = await getMergedAccessibleLead(fastify, ctx, state, leadId);
    const now = new Date();
    const nowIso = now.toISOString();
    const scores = toScores({}, input);
    const selectedCourseIds = normalizeCourseIds(input.selectedCourseIds);
    const selectedSampleCourseIds = normalizeAddOnCourseIds(input.selectedSampleCourseIds, selectedCourseIds);
    const selectedKitCourseIds = normalizeAddOnCourseIds(input.selectedKitCourseIds, selectedCourseIds);
    const selectedInstructorIdsByCourse = normalizeInstructorIdsByCourse(
      input.selectedInstructorIdsByCourse,
      selectedCourseIds
    );
    const courseBases = await resolveCourseSnapshots(fastify, selectedCourseIds);
    const instructorSelections = await resolveInstructorSelections(
      fastify,
      selectedCourseIds,
      selectedInstructorIdsByCourse
    );
    const paymentMode = normalizePaymentModeForCourses(input.paymentMode, 'THINKING', selectedCourseIds);
    const enrollmentKind: AcademyEnrollmentKind = input.enrollmentKind === 'DIRECT' ? 'DIRECT' : 'TALENT';
    const specialDiscountInput =
      normalizeSpecialDiscountInput(input.specialDiscount, canSimConfirmAndDiscount(ctx), {
        id: ctx.actorStaffId,
        displayName: ctx.actorStaffName,
        email: ctx.actor.email ?? null,
      }) ?? null;
    const expiry = offerExpiry(now);
    const tiers = await AcademyTalentLadderConfigurationService.getCalculationTiers(fastify);
    assertValidAcademyTalentCourseSelection(scores, courseBases, instructorSelections, tiers);
    const recommendation = await resolveAcademyTalentRecommendation(fastify, scores, tiers);
    const prelimQuote = buildAcademyTalentQuote(scores, expiry, courseBases, now, {
      ...recommendation,
      enrollmentKind,
      specialDiscountInput,
      paymentMode,
      selectedSampleCourseIds,
      selectedKitCourseIds,
      instructorSelections,
      tiers,
    });
    const depositVnd =
      paymentMode === 'FULL'
        ? prelimQuote.finalPriceVnd
        : paymentMode === 'DEPOSIT'
          ? normalizeDeposit(input.depositVnd, prelimQuote.suggestedDepositVnd)
          : 0;
    const quote = buildAcademyTalentQuote(scores, expiry, courseBases, now, {
      ...recommendation,
      enrollmentKind,
      specialDiscountInput,
      paymentMode,
      depositVnd,
      selectedSampleCourseIds,
      selectedKitCourseIds,
      instructorSelections,
      tiers,
    });
    assertDepositIsValid(paymentMode, depositVnd, quote);

    const id = allocateSimId(state);
    const assessment: AcademyTalentAssessment = {
      id,
      leadId,
      status: selectedCourseIds.length ? 'QUOTED' : 'DRAFT',
      scores,
      quote,
      selectedCourseIds,
      selectedSampleCourseIds,
      selectedKitCourseIds,
      selectedInstructorIdsByCourse,
      paymentMode,
      depositVnd,
      payment: { status: 'UNPAID', totalPaidVnd: 0, remainingVnd: quote.finalPriceVnd, payments: [] },
      notes: input.notes?.trim() || null,
      evaluator: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
      createdAt: nowIso,
      updatedAt: nowIso,
      invoice: null,
    };

    state.assessments[id] = assessment;
    const shouldMoveToTested =
      enrollmentKind !== 'DIRECT' && (lead.status === 'NEW' || lead.status === 'WARM' || lead.status === 'SCHEDULED');
    const leadPatch: Partial<AcademyLead> = {
      ...(shouldMoveToTested ? { status: 'TESTED' } : {}),
      ...(describeCourses(quote) ? { course: describeCourses(quote) } : {}),
      updatedAt: nowIso,
    };
    if (isSimDraftId(leadId)) state.customLeads[leadId] = { ...lead, ...leadPatch };
    else state.leadOverrides[leadId] = { ...(state.leadOverrides[leadId] || {}), ...leadPatch };

    state.leadActivities[leadId] = [
      {
        id: allocateSimId(state),
        leadId,
        type: 'TALENT_ASSESSMENT',
        content:
          enrollmentKind === 'DIRECT'
            ? `[Mô phỏng] Lập phiếu đăng ký khóa học trực tiếp: ${describeCourses(quote) || 'chưa chọn'}.`
            : `[Mô phỏng] Lưu đánh giá Tố Chất (${quote.result.tier?.title || 'Đánh giá'}, ${scores.strands5Min} sợi/5p).`,
        metadata: { simulation: true, assessmentId: id, action: 'created', enrollmentKind },
        actor: assessment.evaluator,
        occurredAt: nowIso,
        createdAt: nowIso,
      },
      ...(state.leadActivities[leadId] || []),
    ];

    await store.saveWorkspace(ctx.targetStaffId, state);
    return { success: true, data: assessment, message: 'Đã lưu phiên Tố Chất mô phỏng.' };
  });
}

export async function updateSimTalentAssessment(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  assessmentId: number,
  input: UpdateAcademyTalentAssessmentRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyTalentAssessmentActionResponse> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const { assessment: existing, lead } = await resolveAccessibleSimAssessment(fastify, ctx, state, assessmentId);
    if (isSimAssessmentFullyPaid(existing)) {
      throw new AcademySalesError('Phiếu học phí đã thanh toán đủ và được khóa để giữ đúng đối soát.', 409);
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const scores = toScores(existing.scores, input);
    const selectedCourseIds =
      input.selectedCourseIds === undefined ? existing.selectedCourseIds : normalizeCourseIds(input.selectedCourseIds);
    const selectedSampleCourseIds =
      input.selectedSampleCourseIds === undefined
        ? normalizeAddOnCourseIds(existing.selectedSampleCourseIds, selectedCourseIds)
        : normalizeAddOnCourseIds(input.selectedSampleCourseIds, selectedCourseIds);
    const selectedKitCourseIds =
      input.selectedKitCourseIds === undefined
        ? normalizeAddOnCourseIds(existing.selectedKitCourseIds, selectedCourseIds)
        : normalizeAddOnCourseIds(input.selectedKitCourseIds, selectedCourseIds);
    const selectedInstructorIdsByCourse =
      input.selectedInstructorIdsByCourse === undefined
        ? normalizeInstructorIdsByCourse(existing.selectedInstructorIdsByCourse, selectedCourseIds)
        : normalizeInstructorIdsByCourse(input.selectedInstructorIdsByCourse, selectedCourseIds);
    const courseBases =
      input.selectedCourseIds === undefined
        ? toSnapshotBasesFromAssessment(existing)
        : await resolveCourseSnapshots(fastify, selectedCourseIds);
    const instructorSelections = await resolveInstructorSelections(
      fastify,
      selectedCourseIds,
      selectedInstructorIdsByCourse
    );
    const paymentMode = normalizePaymentModeForCourses(input.paymentMode, existing.paymentMode, selectedCourseIds);
    const enrollmentKind: AcademyEnrollmentKind =
      input.enrollmentKind === 'DIRECT' || existing.quote?.enrollmentKind === 'DIRECT' ? 'DIRECT' : 'TALENT';
    const normalizedSpecialDiscount = normalizeSpecialDiscountInput(
      input.specialDiscount,
      canSimConfirmAndDiscount(ctx),
      { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null }
    );
    const specialDiscountInput =
      normalizedSpecialDiscount === undefined ? (existing.quote?.specialDiscount ?? null) : normalizedSpecialDiscount;
    const tiers = await AcademyTalentLadderConfigurationService.getCalculationTiers(fastify);
    assertValidAcademyTalentCourseSelection(scores, courseBases, instructorSelections, tiers);
    const recommendation = await resolveAcademyTalentRecommendation(fastify, scores, tiers);
    const prelimQuote = buildAcademyTalentQuote(scores, existing.quote.expiresAt, courseBases, now, {
      ...recommendation,
      enrollmentKind,
      specialDiscountInput,
      paymentMode,
      selectedSampleCourseIds,
      selectedKitCourseIds,
      instructorSelections,
      tiers,
    });
    const depositVnd =
      paymentMode === 'FULL'
        ? prelimQuote.finalPriceVnd
        : paymentMode === 'DEPOSIT'
          ? normalizeDeposit(input.depositVnd, existing.depositVnd || prelimQuote.suggestedDepositVnd)
          : 0;
    const quote = buildAcademyTalentQuote(scores, existing.quote.expiresAt, courseBases, now, {
      ...recommendation,
      enrollmentKind,
      specialDiscountInput,
      paymentMode,
      depositVnd,
      selectedSampleCourseIds,
      selectedKitCourseIds,
      instructorSelections,
      tiers,
    });
    assertDepositIsValid(paymentMode, depositVnd, quote);

    const totalPaidVnd = existing.payment?.totalPaidVnd || 0;
    const remainingVnd = Math.max(0, quote.finalPriceVnd - totalPaidVnd);
    const payStatus = calculateAcademyTalentPaymentStatus(paymentMode, totalPaidVnd, quote.finalPriceVnd, depositVnd);
    const nextStatus =
      payStatus === 'PAID'
        ? 'PAID'
        : payStatus === 'DEPOSIT_RECEIVED'
          ? 'DEPOSIT_RECEIVED'
          : existing.invoice
            ? 'PRINTED'
            : selectedCourseIds.length
              ? 'QUOTED'
              : 'DRAFT';

    const updated: AcademyTalentAssessment = {
      ...existing,
      status: nextStatus,
      scores,
      quote,
      selectedCourseIds,
      selectedSampleCourseIds,
      selectedKitCourseIds,
      selectedInstructorIdsByCourse,
      paymentMode,
      depositVnd,
      payment: { status: payStatus, totalPaidVnd, remainingVnd, payments: existing.payment?.payments || [] },
      notes: input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
      updatedAt: nowIso,
    };
    state.assessments[assessmentId] = updated;

    if (describeCourses(quote)) {
      const leadPatch: Partial<AcademyLead> = { course: describeCourses(quote), updatedAt: nowIso };
      if (isSimDraftId(lead.id)) state.customLeads[lead.id] = { ...lead, ...leadPatch };
      else state.leadOverrides[lead.id] = { ...(state.leadOverrides[lead.id] || {}), ...leadPatch };
    }

    await store.saveWorkspace(ctx.targetStaffId, state);
    return { success: true, data: updated, message: 'Đã cập nhật phiên Tố Chất mô phỏng.' };
  });
}

export async function printSimTalentInvoice(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  assessmentId: number,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyTalentAssessmentActionResponse> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const { assessment: existing, lead } = await resolveAccessibleSimAssessment(fastify, ctx, state, assessmentId);
    if (!existing.selectedCourseIds.length) {
      throw new AcademySalesError('Vui lòng chọn ít nhất một khóa học trước khi in phiếu.');
    }
    if (existing.paymentMode === 'THINKING') {
      throw new AcademySalesError('Vui lòng chọn hình thức thanh toán trước khi in phiếu.');
    }
    const now = new Date();
    const nowIso = now.toISOString();
    const printCount = (existing.invoice?.printCount || 0) + 1;
    const documentNumber =
      existing.invoice?.documentNumber ||
      `SIM-WA-${formatIctDate(now)}-${String(assessmentId % 1_000_000).padStart(6, '0')}`;

    const invoiceMode = existing.paymentMode === 'FULL' ? 'FULL' : 'DEPOSIT';
    const nextStatus =
      existing.payment.status === 'PAID'
        ? 'PAID'
        : existing.payment.status === 'DEPOSIT_RECEIVED'
          ? 'DEPOSIT_RECEIVED'
          : 'PRINTED';

    const updated: AcademyTalentAssessment = {
      ...existing,
      status: nextStatus,
      updatedAt: nowIso,
      invoice: {
        documentNumber,
        printedAt: nowIso,
        printCount,
        printedBy: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
        snapshot: {
          documentNumber,
          paymentMode: invoiceMode,
          depositVnd: existing.depositVnd,
          quote: existing.quote,
          issuedAt: existing.invoice?.snapshot?.issuedAt || nowIso,
        },
      },
    };
    state.assessments[assessmentId] = updated;

    const courseText = describeCourses(existing.quote);
    if (courseText) {
      const leadPatch: Partial<AcademyLead> = { course: courseText, updatedAt: nowIso };
      if (isSimDraftId(lead.id)) state.customLeads[lead.id] = { ...lead, ...leadPatch };
      else state.leadOverrides[lead.id] = { ...(state.leadOverrides[lead.id] || {}), ...leadPatch };
    }
    state.leadActivities[lead.id] = [
      {
        id: allocateSimId(state),
        leadId: lead.id,
        type: 'INVOICE_PRINTED',
        content: `[Mô phỏng] In phiếu học phí ${documentNumber}.`,
        metadata: { simulation: true, assessmentId, documentNumber },
        actor: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
        occurredAt: nowIso,
        createdAt: nowIso,
      },
      ...(state.leadActivities[lead.id] || []),
    ];

    await store.saveWorkspace(ctx.targetStaffId, state);
    return { success: true, data: updated, message: 'Đã xuất phiếu học phí mô phỏng.' };
  });
}
