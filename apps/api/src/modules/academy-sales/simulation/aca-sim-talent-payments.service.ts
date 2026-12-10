import type { FastifyInstance } from 'fastify';
import {
  type AcademyTalentAssessment,
  type AcademyTalentAssessmentActionResponse,
  type AcademyTalentAssessmentStatus,
  type AcademyTalentPaymentManagementRow,
  type AcademyTalentPaymentManagementStatus,
  type AcademyTalentPaymentManagementSummary,
  type AcademyTalentPaymentRecord,
  type AcademyTalentPaymentTrace,
  type ListAcademyTalentPaymentManagementParams,
  type ListAcademyTalentPaymentManagementResponse,
  type RecordAcademyTalentPaymentRequest,
  removeVietnameseTones,
} from '@mos-lab/shared';
import { AcademySalesError, clampPagination, getAcademyIctMonthBounds } from '../sales/academy-sales-helpers.js';
import {
  calculateAcademyTalentPaymentStatus,
  describeCourses,
  normalizePaymentMethod,
} from '../talent-assessment/talent-assessment-quote-and-validators.js';
import { AcademyTalentAssessmentService } from '../academy-talent-assessment.service.js';
import { assertSimWritable, type AcademySimContext } from './aca-sim-context.service.js';
import {
  findSandboxStudentForLead,
  getMergedAccessibleLead,
  loadAllMergedLeadsForContext,
  loadMergedLeadAssessments,
} from './aca-sim-helpers.js';
import {
  allocateSimId,
  isSimDraftId,
  loadOrCreateSimWorkspace,
  resolveSimStore,
  withSimWorkspaceLock,
  type AcaSimStoreAdapter,
} from './aca-sim-store.service.js';

export async function recordSimTalentPayment(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  assessmentId: number,
  input: RecordAcademyTalentPaymentRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyTalentAssessmentActionResponse> {
  assertSimWritable(ctx);
  if (ctx.effectiveRolePlay === 'SALES' || ctx.effectiveRolePlay === 'INSTRUCTOR') {
    throw new AcademySalesError(
      'Vai trò Sales/Giáo viên không được trực tiếp xác nhận khoản thu; vui lòng chuyển sang Quản lý/Tự động để đối soát thu phí.',
      403
    );
  }
  const amountVnd = Math.round(Number(input.amountVnd) || 0);
  if (amountVnd <= 0) throw new AcademySalesError('Số tiền thực tế đã nhận phải lớn hơn 0đ.');
  const store = resolveSimStore(fastify, overrideStore);

  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    let existing = state.assessments[assessmentId];
    if (!existing && !isSimDraftId(assessmentId) && !ctx.lockedToInstructor) {
      const row = await fastify.prisma.crm.crmAcademyTalentAssessment.findUnique({ where: { id: assessmentId } });
      if (row) {
        const list = await loadMergedLeadAssessments(fastify, state, row.leadId);
        existing = list.find((a) => a.id === assessmentId)!;
      }
    }
    if (!existing) throw new AcademySalesError('Không tìm thấy phiên Tố Chất trong Sandbox.', 404);
    const lead = await getMergedAccessibleLead(fastify, ctx, state, existing.leadId);

    if (!existing.invoice) {
      throw new AcademySalesError('Vui lòng in phiếu học phí trước khi xác nhận khoản thu.', 409);
    }
    if (existing.payment.remainingVnd <= 0) {
      throw new AcademySalesError('Phiếu học phí này đã thu đủ 100%.', 409);
    }
    if (amountVnd > existing.payment.remainingVnd) {
      throw new AcademySalesError(
        `Số tiền thu vượt quá phần còn lại (${existing.payment.remainingVnd.toLocaleString('vi-VN')}đ).`,
        400
      );
    }

    const nowIso = new Date().toISOString();
    const record: AcademyTalentPaymentRecord = {
      id: allocateSimId(state),
      amountVnd,
      method: normalizePaymentMethod(input.method),
      receivedAt: input.receivedAt || nowIso,
      reference: input.reference?.trim() || null,
      note: input.note?.trim() || '[Mô phỏng] Xác nhận thu học phí Sandbox',
      confirmedBy: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
      createdAt: nowIso,
    };

    const nextPayments = [record, ...(existing.payment.payments || [])];
    const totalPaidVnd = nextPayments.reduce((sum, p) => sum + p.amountVnd, 0);
    const finalPriceVnd = existing.quote.finalPriceVnd;
    const remainingVnd = Math.max(0, finalPriceVnd - totalPaidVnd);
    const payStatus = calculateAcademyTalentPaymentStatus(
      existing.paymentMode,
      totalPaidVnd,
      finalPriceVnd,
      existing.depositVnd
    );
    const nextStatus: AcademyTalentAssessmentStatus =
      payStatus === 'PAID' ? 'PAID' : payStatus === 'DEPOSIT_RECEIVED' ? 'DEPOSIT_RECEIVED' : 'PRINTED';

    const updated: AcademyTalentAssessment = {
      ...existing,
      status: nextStatus,
      updatedAt: nowIso,
      payment: { status: payStatus, totalPaidVnd, remainingVnd, payments: nextPayments },
    };
    state.assessments[assessmentId] = updated;

    const leadPatch = {
      status: 'WON' as const,
      isHot: false,
      hotMarkedAt: null,
      revenueVnd: Math.max(lead.revenueVnd || 0, totalPaidVnd),
      updatedAt: nowIso,
    };
    if (isSimDraftId(lead.id)) state.customLeads[lead.id] = { ...lead, ...leadPatch };
    else state.leadOverrides[lead.id] = { ...(state.leadOverrides[lead.id] || {}), ...leadPatch };

    const linkedStudent = findSandboxStudentForLead(state, lead.id);
    if (linkedStudent) {
      const nextTotal = Math.max(linkedStudent.tuitionTotalVnd, finalPriceVnd);
      const nextPaid = Math.max(linkedStudent.tuitionPaidVnd, totalPaidVnd);
      state.students[linkedStudent.id] = {
        ...linkedStudent,
        tuitionTotalVnd: nextTotal,
        tuitionPaidVnd: nextPaid,
        tuitionDebtVnd: Math.max(0, nextTotal - nextPaid),
        updatedAt: nowIso,
      };
    }

    state.leadActivities[lead.id] = [
      {
        id: allocateSimId(state),
        leadId: lead.id,
        type: 'PAYMENT_RECEIVED',
        content: `[Mô phỏng] Đã xác nhận thu ${amountVnd.toLocaleString('vi-VN')}đ (${record.method === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}).`,
        metadata: { simulation: true, assessmentId, amountVnd },
        actor: record.confirmedBy,
        occurredAt: nowIso,
        createdAt: nowIso,
      },
      ...(state.leadActivities[lead.id] || []),
    ];

    await store.saveWorkspace(ctx.targetStaffId, state);
    return { success: true, data: updated, message: 'Đã xác nhận khoản thu học phí mô phỏng.' };
  });
}

export async function listSimTalentPaymentManagement(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  params: ListAcademyTalentPaymentManagementParams,
  overrideStore?: AcaSimStoreAdapter
): Promise<ListAcademyTalentPaymentManagementResponse> {
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  const page = clampPagination(params.page, 1, 100000);
  const limit = clampPagination(params.limit, 20, 100);
  const { month, start, end } = getAcademyIctMonthBounds(params.month);
  const status: AcademyTalentPaymentManagementStatus = params.status || 'ALL';

  const liveRows: AcademyTalentPaymentManagementRow[] = [];
  if (!ctx.lockedToInstructor) {
    for (let livePage = 1; livePage <= 5; livePage += 1) {
      const batch = await AcademyTalentAssessmentService.listPaymentManagement(fastify, ctx.targetActor, {
        page: livePage,
        limit: 100,
        month,
        status: 'ALL',
      });
      liveRows.push(...batch.data);
      if (liveRows.length >= batch.total || batch.data.length < 100) break;
    }
  }

  const allLeads = await loadAllMergedLeadsForContext(fastify, ctx, state);
  const leadMap = new Map(allLeads.map((l) => [l.id, l]));
  const hiddenAssessmentIds = new Set(Object.values(state.hiddenLiveAssessmentIdsByLead).flat());

  const rowMap = new Map<number, AcademyTalentPaymentManagementRow>();
  for (const row of liveRows) {
    if (!hiddenAssessmentIds.has(row.assessmentId)) rowMap.set(row.assessmentId, row);
  }

  for (const a of Object.values(state.assessments)) {
    const invoiceNumber = a.invoice?.documentNumber;
    if (!invoiceNumber || a.quote.finalPriceVnd <= 0) continue;
    const lead = leadMap.get(a.leadId);
    if (!lead) continue;
    const mode = a.invoice?.snapshot?.paymentMode === 'FULL' || a.paymentMode === 'FULL' ? 'FULL' : 'DEPOSIT';
    rowMap.set(a.id, {
      assessmentId: a.id,
      lead: { id: lead.id, name: lead.name, phone: lead.phone },
      invoiceNumber,
      issuedAt: a.invoice?.printedAt || a.invoice?.snapshot?.issuedAt || null,
      courseLabel: describeCourses(a.quote) || 'Học phí Academy',
      paymentMode: mode,
      paymentStatus: a.payment.status,
      tuitionVnd: a.quote.finalPriceVnd,
      requiredDepositVnd: a.depositVnd || a.quote.suggestedDepositVnd || 0,
      totalPaidVnd: a.payment.totalPaidVnd,
      remainingVnd: a.payment.remainingVnd,
      paymentCount: a.payment.payments.length,
      latestPayment: a.payment.payments[0] || null,
      payments: a.payment.payments,
    });
  }

  const allRows = Array.from(rowMap.values()).sort((a, b) =>
    String(b.issuedAt || '').localeCompare(String(a.issuedAt || ''))
  );

  let confirmedRevenueVnd = 0;
  let confirmedBankTransferVnd = 0;
  let confirmedCashVnd = 0;
  for (const row of allRows) {
    for (const p of row.payments) {
      const d = new Date(p.receivedAt);
      if (!Number.isFinite(d.getTime()) || d < start || d > end) continue;
      confirmedRevenueVnd += p.amountVnd;
      if (p.method === 'CASH') confirmedCashVnd += p.amountVnd;
      else confirmedBankTransferVnd += p.amountVnd;
    }
  }

  const summary: AcademyTalentPaymentManagementSummary = {
    month,
    confirmedRevenueVnd,
    confirmedBankTransferVnd,
    confirmedCashVnd,
    depositFollowUpVnd: allRows
      .filter((r) => r.paymentStatus === 'DEPOSIT_RECEIVED')
      .reduce((s, r) => s + r.totalPaidVnd, 0),
    depositFollowUpCount: allRows.filter((r) => r.paymentStatus === 'DEPOSIT_RECEIVED').length,
    outstandingFollowUpVnd: allRows
      .filter((r) => r.paymentStatus === 'DEPOSIT_RECEIVED' || r.paymentStatus === 'PARTIALLY_PAID')
      .reduce((s, r) => s + r.remainingVnd, 0),
    outstandingFollowUpCount: allRows.filter(
      (r) => r.paymentStatus === 'DEPOSIT_RECEIVED' || r.paymentStatus === 'PARTIALLY_PAID'
    ).length,
    paidInFullCount: allRows.filter((r) => r.paymentStatus === 'PAID').length,
  };

  const q = removeVietnameseTones(String(params.search || '').trim());
  const filtered = allRows.filter((row) => {
    if (status === 'FOLLOW_UP' && row.paymentStatus !== 'DEPOSIT_RECEIVED' && row.paymentStatus !== 'PARTIALLY_PAID') {
      return false;
    }
    if (status !== 'ALL' && status !== 'FOLLOW_UP' && row.paymentStatus !== status) return false;
    if (q) {
      const hay = removeVietnameseTones(
        [row.lead.name, row.lead.phone, row.invoiceNumber, row.courseLabel].filter(Boolean).join(' ')
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const startIdx = (page - 1) * limit;
  return { data: filtered.slice(startIdx, startIdx + limit), total: filtered.length, page, limit, summary };
}

export async function getSimTalentPaymentTrace(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  assessmentId: number,
  overrideStore?: AcaSimStoreAdapter
): Promise<{ data: AcademyTalentPaymentTrace }> {
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  const simA = state.assessments[assessmentId];
  if (!simA) {
    if (isSimDraftId(assessmentId)) throw new AcademySalesError('Không tìm thấy dấu vết phiếu học phí mô phỏng.', 404);
    return AcademyTalentAssessmentService.getPaymentTrace(fastify, ctx.targetActor, assessmentId);
  }
  const lead = await getMergedAccessibleLead(fastify, ctx, state, simA.leadId);
  const quote = simA.invoice?.snapshot?.quote || simA.quote;
  const docNum = simA.invoice?.documentNumber || `SIM-${assessmentId}`;
  return {
    data: {
      assessmentId: simA.id,
      learner: {
        id: lead.id,
        name: lead.name,
        phone: lead.phone,
        email: lead.email,
        source: lead.source,
        createdAt: lead.createdAt,
      },
      invoice: {
        documentNumber: docNum,
        revision: 1,
        issuedAt: simA.invoice?.printedAt || simA.updatedAt,
        paymentMode: simA.paymentMode === 'FULL' ? 'FULL' : 'DEPOSIT',
        totalTuitionVnd: quote.finalPriceVnd,
      },
      promotion: {
        tierKey: quote.result.tier?.key || null,
        tierLabel: quote.result.tier?.title || null,
        qualified: quote.result.qualified,
        scholarshipPercent: quote.effectiveScholarshipPercent,
        scholarshipVnd: quote.scholarshipVnd,
        catalogListPriceVnd: quote.listPriceVnd,
        catalogPromoPriceVnd: quote.promoPriceVnd,
        finalPriceVnd: quote.finalPriceVnd,
        offerExpiresAt: quote.expiresAt,
        isExpired: quote.isExpired,
        policyAudit: null,
      },
      actors: [
        { role: 'ASSESSMENT_EVALUATOR', label: 'Người đánh giá Tố Chất', staff: simA.evaluator, recordedName: null },
        ...(simA.invoice?.printedBy
          ? [
              {
                role: 'INVOICE_ISSUER' as const,
                label: 'Người lập hoặc in phiếu',
                staff: simA.invoice.printedBy,
                recordedName: null,
              },
            ]
          : []),
        ...(quote.specialDiscount && quote.specialDiscount.amountVnd > 0 && quote.specialDiscount.approvedBy
          ? [
              {
                role: 'PROMOTION_QUOTE_EDITOR' as const,
                label: 'Người điều chỉnh báo giá/ưu đãi',
                staff: quote.specialDiscount.approvedBy,
                recordedName: null,
              },
            ]
          : []),
      ],
      events: (state.leadActivities[lead.id] || []).map((act) => ({
        id: act.id,
        type:
          act.type === 'PAYMENT_RECEIVED'
            ? 'PAYMENT_CONFIRMED'
            : act.type === 'INVOICE_PRINTED'
              ? 'INVOICE_ISSUED'
              : 'ASSESSMENT_CREATED',
        occurredAt: act.occurredAt,
        summary: act.content || 'Thao tác mô phỏng',
        actor: act.actor,
      })),
      reviewFlags:
        quote.specialDiscount && quote.specialDiscount.amountVnd > 0
          ? [
              {
                code: 'SPECIAL_DISCOUNT' as const,
                message: `Giảm giá đặc biệt -${quote.specialDiscount.amountVnd.toLocaleString('vi-VN')} đ (${quote.specialDiscount.reason}).`,
              },
            ]
          : [],
    },
  };
}
