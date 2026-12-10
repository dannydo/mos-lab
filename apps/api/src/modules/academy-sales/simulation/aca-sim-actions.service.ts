import type { FastifyInstance } from 'fastify';
import type {
  AcademyLead,
  AcademySimulationAttemptSummary,
  AcademyStudentDetail,
  AcademyTalentAssessment,
  ExecuteAcademySimulationActionRequest,
  ExecuteAcademySimulationActionResponse,
} from '@mos-lab/shared';
import { AcademySalesError } from '../sales/academy-sales-helpers.js';
import { AcademyTalentLadderConfigurationService } from '../academy-talent-ladder-configuration.service.js';
import {
  buildAcademyTalentQuote,
  calculateAcademyTalentPaymentStatus,
  formatIctDate,
  offerExpiry,
} from '../talent-assessment/talent-assessment-quote-and-validators.js';
import { assertSimWritable, type AcademySimContext } from './aca-sim-context.service.js';
import {
  buildSimAttemptFromState,
  findSandboxStudentForLead,
  getMergedAccessibleLead,
  loadLiveStudentDetail,
  loadMergedLeadAssessments,
} from './aca-sim-helpers.js';
import { resolvePresetCourseAndInstructor } from './aca-sim-presets.service.js';
import {
  allocateSimId,
  isSimDraftId,
  loadOrCreateSimWorkspace,
  resolveSimStore,
  withSimWorkspaceLock,
  type AcaSimStoreAdapter,
  type AcademySimWorkspaceState,
} from './aca-sim-store.service.js';

export { seedSimPresetPersona } from './aca-sim-presets.service.js';

async function resolveTargetLeadId(
  fastify: FastifyInstance,
  state: AcademySimWorkspaceState,
  input: { leadId?: number; studentId?: number | null }
): Promise<number> {
  if (input.leadId && input.leadId > 0) return input.leadId;
  if (input.studentId && input.studentId > 0) {
    const simStu = state.students[input.studentId];
    if (simStu) return simStu.leadId;
    if (!isSimDraftId(input.studentId)) {
      const liveStu = await loadLiveStudentDetail(fastify, input.studentId);
      if (liveStu) return liveStu.leadId;
    }
  }
  throw new AcademySalesError('Vui lòng chọn hồ sơ Lead hoặc Học viên để thao tác mô phỏng.', 400);
}

function clearEntitySandboxState(state: AcademySimWorkspaceState, leadId: number, studentId: number | null) {
  for (const [aIdStr, a] of Object.entries(state.assessments)) {
    if (a.leadId === leadId) delete state.assessments[Number(aIdStr)];
  }
  if (studentId) {
    delete state.students[studentId];
    if (!isSimDraftId(studentId) && !state.hiddenLiveStudentIds.includes(studentId)) {
      state.hiddenLiveStudentIds.push(studentId);
    }
  }
  const simStu = findSandboxStudentForLead(state, leadId);
  if (simStu) {
    delete state.students[simStu.id];
    if (!isSimDraftId(simStu.id) && !state.hiddenLiveStudentIds.includes(simStu.id)) {
      state.hiddenLiveStudentIds.push(simStu.id);
    }
  }
}

export async function listSimLeadAttempts(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  leadId: number,
  overrideStore?: AcaSimStoreAdapter
): Promise<{ data: AcademySimulationAttemptSummary[] }> {
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  return { data: state.attemptsByLead[leadId] || [] };
}

export async function executeAcademySimAction(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  body: ExecuteAcademySimulationActionRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<ExecuteAcademySimulationActionResponse> {
  const store = resolveSimStore(fastify, overrideStore);

  if (body.action === 'SIM_REVIEW_ATTEMPT') {
    if (!ctx.canInspectOthers && ctx.isReadOnlyMentorView) {
      throw new AcademySalesError('Bạn không có quyền chấm bài nhận xét phương án.', 403);
    }
    const leadId = Number(body.leadId || 0);
    const attemptId = String(body.attemptId || '').trim();
    if (!leadId || !attemptId) throw new AcademySalesError('Thiếu leadId hoặc attemptId để nhận xét.', 400);

    return withSimWorkspaceLock(ctx.targetStaffId, async () => {
      const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
      const list = state.attemptsByLead[leadId] || [];
      const found = list.find((a) => a.attemptId === attemptId);
      if (!found) throw new AcademySalesError('Không tìm thấy phương án để ghi nhận xét.', 404);
      const nextList = list.map((a) =>
        a.attemptId === attemptId
          ? {
              ...a,
              mentorReviewNote: body.mentorReviewNote?.trim() || null,
              mentorReviewerName: ctx.actorStaffName,
              mentorReviewedAt: new Date().toISOString(),
            }
          : a
      );
      state.attemptsByLead[leadId] = nextList;
      await store.saveWorkspace(ctx.targetStaffId, state);
      return {
        success: true,
        message: 'Đã lưu nhận xét chấm bài cho phương án.',
        data: { leadId, attempts: nextList },
      };
    });
  }

  assertSimWritable(ctx);

  if (body.action === 'SIM_CLEAR_MY_SANDBOX') {
    return withSimWorkspaceLock(ctx.targetStaffId, async () => {
      await store.deleteWorkspace(ctx.targetStaffId);
      return { success: true, message: 'Đã dọn trắng toàn bộ dữ liệu Sandbox của bạn.', data: {} };
    });
  }

  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const leadId = await resolveTargetLeadId(fastify, state, body);
    const lead = await getMergedAccessibleLead(fastify, ctx, state, leadId);
    const assessments = await loadMergedLeadAssessments(fastify, state, leadId);
    const student =
      findSandboxStudentForLead(state, leadId) ||
      (lead.studentId && !state.hiddenLiveStudentIds.includes(lead.studentId)
        ? await loadLiveStudentDetail(fastify, lead.studentId)
        : null);
    const { courseBases, chosenInst, bonusMap } = await resolvePresetCourseAndInstructor(
      fastify,
      ctx.effectiveInstructorId
    );
    const existingAttempts = state.attemptsByLead[leadId] || [];
    const now = new Date();
    const nowIso = now.toISOString();
    const actorRef = { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null };

    if (body.action === 'SIM_SAVE_ATTEMPT') {
      const snap = buildSimAttemptFromState({
        attemptNumber: existingAttempts.length + 1,
        lead,
        student,
        assessment: assessments[0] ?? null,
        actorStaffId: ctx.actorStaffId,
        actorStaffName: ctx.actorStaffName,
        rolePlay: ctx.effectiveRolePlay,
        sourceAction: 'SIM_SAVE_ATTEMPT',
        courseBonusById: bonusMap,
        notes: body.notes,
      });
      const nextAttempts = [...existingAttempts, snap];
      state.attemptsByLead[leadId] = nextAttempts;
      await store.saveWorkspace(ctx.targetStaffId, state);
      return {
        success: true,
        message: `Đã lưu Phương án #${snap.attemptNumber}.`,
        data: {
          leadId,
          studentId: student?.id ?? null,
          attemptSnapshot: snap,
          attempts: nextAttempts,
          simulationAttemptCount: nextAttempts.length,
          simulationFastForwardUnlocked: nextAttempts.length >= 1,
        },
      };
    }

    if (body.action === 'SIM_UPDATE_ATTEMPT') {
      const attemptId = String(body.attemptId || '').trim();
      const nextAttempts = existingAttempts.map((a) =>
        a.attemptId === attemptId ? { ...a, notes: body.notes ?? a.notes } : a
      );
      state.attemptsByLead[leadId] = nextAttempts;
      await store.saveWorkspace(ctx.targetStaffId, state);
      return { success: true, message: 'Đã cập nhật ghi chú phương án.', data: { leadId, attempts: nextAttempts } };
    }

    if (body.action === 'SIM_REVERT_TO_TALENT') {
      const snap = buildSimAttemptFromState({
        attemptNumber: existingAttempts.length + 1,
        lead,
        student,
        assessment: assessments[0] ?? null,
        actorStaffId: ctx.actorStaffId,
        actorStaffName: ctx.actorStaffName,
        rolePlay: ctx.effectiveRolePlay,
        sourceAction: 'SIM_REVERT_TO_TALENT',
        courseBonusById: bonusMap,
      });
      state.attemptsByLead[leadId] = [...existingAttempts, snap];

      if (student) {
        delete state.students[student.id];
        if (!isSimDraftId(student.id) && !state.hiddenLiveStudentIds.includes(student.id)) {
          state.hiddenLiveStudentIds.push(student.id);
        }
      }
      const latestAssessment = assessments[0];
      if (latestAssessment) {
        state.assessments[latestAssessment.id] = {
          ...latestAssessment,
          status: 'QUOTED',
          payment: {
            status: 'UNPAID',
            totalPaidVnd: 0,
            remainingVnd: latestAssessment.quote.finalPriceVnd,
            payments: [],
          },
          invoice: null,
          updatedAt: nowIso,
        };
      }
      const leadPatch: Partial<AcademyLead> = {
        status: 'TESTED',
        revenueVnd: 0,
        studentId: null,
        studentStatus: null,
        updatedAt: nowIso,
      };
      if (isSimDraftId(leadId)) state.customLeads[leadId] = { ...lead, ...leadPatch };
      else state.leadOverrides[leadId] = { ...(state.leadOverrides[leadId] || {}), ...leadPatch };

      await store.saveWorkspace(ctx.targetStaffId, state);
      return {
        success: true,
        message: 'Đã lưu PA và quay lại bước Tố Chất & Báo giá.',
        data: {
          leadId,
          studentId: null,
          attemptSnapshot: snap,
          attempts: state.attemptsByLead[leadId],
          simulationAttemptCount: state.attemptsByLead[leadId].length,
          simulationFastForwardUnlocked: true,
          nextRoute: 'lead-manager',
        },
      };
    }

    if (body.action === 'SIM_REVERT_TO_PENDING_TEACHER') {
      if (!student) {
        throw new AcademySalesError('Học viên chưa được bàn giao sang lớp để hoàn tác về Chờ GV nhận.', 400);
      }
      const snap = buildSimAttemptFromState({
        attemptNumber: existingAttempts.length + 1,
        lead,
        student,
        assessment: assessments[0] ?? null,
        actorStaffId: ctx.actorStaffId,
        actorStaffName: ctx.actorStaffName,
        rolePlay: ctx.effectiveRolePlay,
        sourceAction: 'SIM_REVERT_TO_PENDING_TEACHER',
        courseBonusById: bonusMap,
      });
      state.attemptsByLead[leadId] = [...existingAttempts, snap];

      const resetStudent: AcademyStudentDetail = {
        ...student,
        status: 'PENDING_TEACHER',
        confirmedAt: null,
        confirmedBy: null,
        courses: student.courses.map((c) => ({
          ...c,
          status: 'PENDING_TEACHER',
          lessonsDone: 0,
          modelsDone: 0,
          confirmedAt: null,
          confirmedBy: null,
        })),
        totalLessonsDone: 0,
        totalModelsDone: 0,
        updatedAt: nowIso,
        logs: [
          {
            id: allocateSimId(state),
            studentId: student.id,
            studentCourseId: null,
            courseName: null,
            logType: 'STATUS_CHANGE',
            content: '[Mô phỏng] Hoàn tác hồ sơ học viên về trạng thái Chờ GV nhận lớp.',
            author: actorRef,
            createdAt: nowIso,
          },
          ...student.logs,
        ],
      };
      state.students[student.id] = resetStudent;
      await store.saveWorkspace(ctx.targetStaffId, state);
      return {
        success: true,
        message: 'Đã lưu PA và đưa học viên về Chờ GV nhận lớp.',
        data: {
          leadId,
          studentId: student.id,
          attemptSnapshot: snap,
          attempts: state.attemptsByLead[leadId],
          simulationAttemptCount: state.attemptsByLead[leadId].length,
          simulationFastForwardUnlocked: true,
          nextRoute: 'students',
        },
      };
    }

    if (body.action === 'SIM_RESET_ENTITY') {
      let snap: AcademySimulationAttemptSummary | null = null;
      if (assessments.length > 0 || student) {
        snap = buildSimAttemptFromState({
          attemptNumber: existingAttempts.length + 1,
          lead,
          student,
          assessment: assessments[0] ?? null,
          actorStaffId: ctx.actorStaffId,
          actorStaffName: ctx.actorStaffName,
          rolePlay: ctx.effectiveRolePlay,
          sourceAction: 'SIM_RESET_ENTITY',
          courseBonusById: bonusMap,
        });
        state.attemptsByLead[leadId] = [...existingAttempts, snap];
      }
      clearEntitySandboxState(state, leadId, student?.id ?? null);
      if (isSimDraftId(leadId)) {
        state.customLeads[leadId] = {
          ...lead,
          status: 'NEW',
          revenueVnd: 0,
          confirmedPaidVnd: 0,
          studentId: null,
          studentStatus: null,
          latestAssessmentId: null,
          latestAssessmentTotalVnd: 0,
          latestAssessmentScoreSummary: null,
          latestAssessmentCourses: [],
          updatedAt: nowIso,
        };
      } else {
        delete state.leadOverrides[leadId];
        delete state.leadActivities[leadId];
      }
      await store.saveWorkspace(ctx.targetStaffId, state);
      return {
        success: true,
        message: 'Đã reset hồ sơ mô phỏng về trạng thái gốc.',
        data: {
          leadId,
          studentId: null,
          attemptSnapshot: snap,
          attempts: state.attemptsByLead[leadId] || [],
          simulationAttemptCount: (state.attemptsByLead[leadId] || []).length,
          simulationFastForwardUnlocked: (state.attemptsByLead[leadId] || []).length >= 1,
          nextRoute: 'lead-manager',
        },
      };
    }

    if (body.action === 'SIM_FAST_FORWARD') {
      if (existingAttempts.length < 1) {
        throw new AcademySalesError(
          'Lần tập đầu tiên (PA #1) bắt buộc đi qua đầy đủ quy trình SOP chuẩn (Tố Chất → Thu cọc → Bàn giao → Tốt nghiệp) trước khi mở khóa Tua nhanh.',
          400
        );
      }
      const target = body.fastForwardTarget || 'READY_FOR_HANDOVER';
      const tiers = await AcademyTalentLadderConfigurationService.getCalculationTiers(fastify);
      let assessment = assessments[0] ?? null;

      if (!assessment) {
        const scores = {
          eyeScore: 3,
          handScore: 3,
          strands5Min: 12,
          errorRoot: 1,
          errorSkin: 0,
          errorStickies: 1,
          errorDirection: 1,
        };
        const selectedCourse = courseBases[0];
        const quote = buildAcademyTalentQuote(scores, offerExpiry(now), [selectedCourse], now, {
          paymentMode: 'DEPOSIT',
          depositVnd: 2_000_000,
          tiers,
        });
        const newAId = allocateSimId(state);
        const docNum = `SIM-WA-${formatIctDate(now)}-${String(newAId % 1_000_000).padStart(6, '0')}`;
        assessment = {
          id: newAId,
          leadId,
          status: 'PRINTED',
          scores,
          quote,
          selectedCourseIds: [selectedCourse.courseId],
          selectedSampleCourseIds: [],
          selectedKitCourseIds: [],
          selectedInstructorIdsByCourse: chosenInst ? { [String(selectedCourse.courseId)]: chosenInst.id } : {},
          paymentMode: 'DEPOSIT',
          depositVnd: Math.min(2_000_000, quote.finalPriceVnd),
          payment: { status: 'UNPAID', totalPaidVnd: 0, remainingVnd: quote.finalPriceVnd, payments: [] },
          notes: '[Tua nhanh PA #2+]',
          evaluator: actorRef,
          createdAt: nowIso,
          updatedAt: nowIso,
          invoice: {
            documentNumber: docNum,
            printedAt: nowIso,
            printCount: 1,
            printedBy: actorRef,
            snapshot: {
              documentNumber: docNum,
              paymentMode: 'DEPOSIT',
              depositVnd: Math.min(2_000_000, quote.finalPriceVnd),
              quote,
              issuedAt: nowIso,
            },
          },
        };
      }

      const finalPrice = assessment.quote.finalPriceVnd;
      const requiredPaid =
        target === 'READY_FOR_GRADUATION'
          ? finalPrice
          : Math.min(finalPrice, Math.max(assessment.depositVnd || 2_000_000, assessment.payment.totalPaidVnd));
      const additionalPay = Math.max(0, requiredPaid - assessment.payment.totalPaidVnd);
      const nextPayments =
        additionalPay > 0
          ? [
              {
                id: allocateSimId(state),
                amountVnd: additionalPay,
                method: 'BANK_TRANSFER' as const,
                receivedAt: nowIso,
                reference: 'SIM-FF-PAY',
                note: '[Mô phỏng · Tua nhanh]',
                confirmedBy: actorRef,
                createdAt: nowIso,
              },
              ...assessment.payment.payments,
            ]
          : assessment.payment.payments;
      const totalPaid = nextPayments.reduce((s, p) => s + p.amountVnd, 0);
      const remaining = Math.max(0, finalPrice - totalPaid);
      const payStatus = calculateAcademyTalentPaymentStatus(
        assessment.paymentMode === 'THINKING' ? 'DEPOSIT' : assessment.paymentMode,
        totalPaid,
        finalPrice,
        assessment.depositVnd
      );
      const docNum =
        assessment.invoice?.documentNumber ||
        `SIM-WA-${formatIctDate(now)}-${String(assessment.id % 1_000_000).padStart(6, '0')}`;
      const updatedAssessment: AcademyTalentAssessment = {
        ...assessment,
        status: payStatus === 'PAID' ? 'PAID' : 'DEPOSIT_RECEIVED',
        payment: { status: payStatus, totalPaidVnd: totalPaid, remainingVnd: remaining, payments: nextPayments },
        invoice: assessment.invoice || {
          documentNumber: docNum,
          printedAt: nowIso,
          printCount: 1,
          printedBy: actorRef,
          snapshot: {
            documentNumber: docNum,
            paymentMode: assessment.paymentMode === 'FULL' ? 'FULL' : 'DEPOSIT',
            depositVnd: assessment.depositVnd,
            quote: assessment.quote,
            issuedAt: nowIso,
          },
        },
        updatedAt: nowIso,
      };
      state.assessments[updatedAssessment.id] = updatedAssessment;

      let nextStudentId = student?.id ?? null;
      if (target === 'READY_FOR_GRADUATION') {
        const sId = student?.id ?? allocateSimId(state);
        nextStudentId = sId;
        const baseCourses = student?.courses.length
          ? student.courses
          : updatedAssessment.quote.courses.map((c, idx) => ({
              id: allocateSimId(state),
              studentId: sId,
              courseId: c.courseId,
              courseName: c.name,
              instructorId: chosenInst?.id ?? null,
              instructorName: chosenInst?.displayName ?? null,
              status: 'ACTIVE' as const,
              lessonsDone: Math.max(1, c.lessonCount || 8),
              lessonsTotal: Math.max(1, c.lessonCount || 8),
              modelsDone: Math.max(1, c.lashModelCount || 4),
              modelsTotal: Math.max(1, c.lashModelCount || 4),
              expectedStartDate: nowIso,
              kitPackageNote: 'Đủ cốp',
              handoverNote: null,
              sourceAssessmentId: updatedAssessment.id,
              handedOverAt: nowIso,
              handedOverBy: actorRef,
              confirmedAt: nowIso,
              confirmedBy: actorRef,
              sortOrder: idx,
            }));
        const completedCourses = baseCourses.map((c) => ({
          ...c,
          status: 'ACTIVE' as const,
          lessonsDone: c.lessonsTotal,
          modelsDone: c.modelsTotal,
          confirmedAt: c.confirmedAt || nowIso,
          confirmedBy: c.confirmedBy || actorRef,
        }));
        state.students[sId] = {
          ...(student || {
            id: sId,
            leadId,
            name: lead.name,
            phone: lead.phone,
            avatarUrl: lead.avatarUrl,
            flightDate: lead.flightDate,
            sourceName: lead.source,
            sourceDetail: lead.sourceDetail ?? null,
            leadSource: lead.leadSource ?? null,
            leadCategory: lead.leadCategory ?? null,
            expectedStartDate: nowIso,
            handedOverAt: nowIso,
            handedOverBy: actorRef,
            handoverNote: lead.note ?? null,
            kitPackageNote: 'Đủ cốp',
            talentScoreSummary: lead.latestAssessmentScoreSummary ?? null,
            teacherFeedback: null,
            sourceAssessmentId: updatedAssessment.id,
            createdAt: nowIso,
            logs: [],
          }),
          status: 'ACTIVE',
          confirmedAt: student?.confirmedAt || nowIso,
          confirmedBy: student?.confirmedBy || actorRef,
          tuitionTotalVnd: finalPrice,
          tuitionPaidVnd: totalPaid,
          tuitionDebtVnd: 0,
          courses: completedCourses,
          totalLessonsDone: completedCourses.reduce((s, c) => s + c.lessonsDone, 0),
          totalLessonsTotal: completedCourses.reduce((s, c) => s + c.lessonsTotal, 0),
          totalModelsDone: completedCourses.reduce((s, c) => s + c.modelsDone, 0),
          totalModelsTotal: completedCourses.reduce((s, c) => s + c.modelsTotal, 0),
          isSimulationDraft: isSimDraftId(sId),
          isSimulationModified: true,
          updatedAt: nowIso,
        };
      }

      const leadPatch: Partial<AcademyLead> = {
        status: 'WON',
        revenueVnd: totalPaid,
        ...(nextStudentId ? { studentId: nextStudentId, studentStatus: 'ACTIVE' as const } : {}),
        updatedAt: nowIso,
      };
      if (isSimDraftId(leadId)) state.customLeads[leadId] = { ...lead, ...leadPatch };
      else state.leadOverrides[leadId] = { ...(state.leadOverrides[leadId] || {}), ...leadPatch };

      await store.saveWorkspace(ctx.targetStaffId, state);
      return {
        success: true,
        message:
          target === 'READY_FOR_GRADUATION'
            ? 'Đã tua nhanh đến trạng thái Đủ điều kiện Tốt nghiệp (đủ buổi/mẫu & 0đ nợ).'
            : 'Đã tua nhanh đến trạng thái Đã thu cọc · Sẵn sàng bàn giao GV.',
        data: {
          leadId,
          studentId: nextStudentId,
          attempts: state.attemptsByLead[leadId] || [],
          simulationAttemptCount: existingAttempts.length,
          simulationFastForwardUnlocked: true,
          nextRoute: target === 'READY_FOR_GRADUATION' ? 'students' : 'lead-manager',
        },
      };
    }

    if (body.action === 'SIM_APPLY_ATTEMPT') {
      const attemptId = String(body.attemptId || '').trim();
      const targetAttempt = existingAttempts.find((a) => a.attemptId === attemptId);
      if (!targetAttempt) throw new AcademySalesError('Không tìm thấy phương án để nạp lại.', 404);
      const latestA = assessments[0];
      if (latestA) {
        state.assessments[latestA.id] = { ...latestA, notes: targetAttempt.notes ?? latestA.notes, updatedAt: nowIso };
      }
      await store.saveWorkspace(ctx.targetStaffId, state);
      return {
        success: true,
        message: `Đã nạp ngữ cảnh PA #${targetAttempt.attemptNumber} vào bàn làm việc.`,
        data: { leadId, studentId: student?.id ?? null, attempts: existingAttempts },
      };
    }

    throw new AcademySalesError('Hành động mô phỏng không được hỗ trợ.', 400);
  });
}
