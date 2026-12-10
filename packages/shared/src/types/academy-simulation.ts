import type { ActionResponse } from './api.js';
import type { AcademyLeadStatus } from './academy-sales.js';
import type { AcademyStudentStatus } from './academy-students.js';
import type { AcademyTalentPaymentMode } from './academy-talent-assessment.js';

export const ACA_SIM_DRAFT_ID_START = 900_000_000;

export type AcademySimulationPresetMode = 'full' | 'sales' | 'teaching';

export type AcademySimulationRolePlay = 'AUTO' | 'SALES' | 'INSTRUCTOR';

export type AcademySimulationPersonaId = 'OVERSEAS_URGENT' | 'COMBO_DEPOSIT_HANDOVER' | 'TEACHER_FEEDBACK_CASE';

export type AcademySimulationFastForwardTarget = 'READY_FOR_HANDOVER' | 'READY_FOR_GRADUATION';

export type AcademySimulationActionType =
  | 'SIM_REVERT_TO_TALENT'
  | 'SIM_REVERT_TO_PENDING_TEACHER'
  | 'SIM_RESET_ENTITY'
  | 'SIM_FAST_FORWARD'
  | 'SIM_SAVE_ATTEMPT'
  | 'SIM_UPDATE_ATTEMPT'
  | 'SIM_APPLY_ATTEMPT'
  | 'SIM_REVIEW_ATTEMPT'
  | 'SIM_CLEAR_MY_SANDBOX';

export interface AcademySimulationChecklistItem {
  id: string;
  label: string;
  note: string;
  checked: boolean;
}

export interface AcademySimulationMenteeOption {
  staffId: number;
  displayName: string;
  email: string | null;
  instructorId: number | null;
  roleLabel: string;
  activeAttemptsCount: number;
  draftLeadsCount: number;
}

export interface AcademySimulationAttemptSummary {
  attemptId: string;
  attemptNumber: number;
  leadId: number;
  studentId: number | null;
  leadName: string;
  actorStaffId: number;
  actorStaffName: string;
  rolePlayAtSnapshot: AcademySimulationRolePlay;
  sourceAction:
    'GRADUATED' | 'SIM_SAVE_ATTEMPT' | 'SIM_REVERT_TO_TALENT' | 'SIM_REVERT_TO_PENDING_TEACHER' | 'SIM_RESET_ENTITY';
  leadStatus: AcademyLeadStatus;
  studentStatus: AcademyStudentStatus | null;
  talentTierTitle: string | null;
  scholarshipPercent: number;
  strands5Min: number;
  courseNames: string[];
  paymentMode: AcademyTalentPaymentMode;
  tuitionTotalVnd: number;
  tuitionPaidVnd: number;
  tuitionDebtVnd: number;
  estimatedTeacherBonusVnd: number;
  lessonsDone: number;
  lessonsTotal: number;
  modelsDone: number;
  modelsTotal: number;
  notes?: string | null;
  mentorReviewNote?: string | null;
  mentorReviewerName?: string | null;
  mentorReviewedAt?: string | null;
  createdAt: string;
}

export interface AcademySimulationContextResponse {
  actorStaffId: number;
  actorStaffName: string;
  targetStaffId: number;
  targetStaffName: string;
  isReadOnlyMentorView: boolean;
  canInspectOthers: boolean;
  canSwitchRolePlay: boolean;
  lockedToInstructor: boolean;
  effectiveRolePlay: AcademySimulationRolePlay;
  effectiveInstructorId: number | null;
  mentees: AcademySimulationMenteeOption[];
  draftLeadCount: number;
  overrideCount: number;
}

export interface SeedAcademySimulationPresetRequest {
  personaId: AcademySimulationPersonaId;
}

export interface SeedAcademySimulationPresetResponse {
  success: true;
  personaId: AcademySimulationPersonaId;
  leadId: number;
  studentId: number | null;
  recommendedRoute: 'lead-manager' | 'payments' | 'students';
  message: string;
}

export interface ExecuteAcademySimulationActionRequest {
  action: AcademySimulationActionType;
  leadId?: number;
  studentId?: number | null;
  attemptId?: string;
  fastForwardTarget?: AcademySimulationFastForwardTarget;
  notes?: string | null;
  mentorReviewNote?: string | null;
  targetStaffId?: number;
}

export type ExecuteAcademySimulationActionResponse = ActionResponse<{
  leadId?: number;
  studentId?: number | null;
  attemptSnapshot?: AcademySimulationAttemptSummary | null;
  attempts?: AcademySimulationAttemptSummary[];
  simulationAttemptCount?: number;
  simulationFastForwardUnlocked?: boolean;
  nextRoute?: 'lead-manager' | 'payments' | 'students';
}>;

export interface AcademyGraduationEligibilityInput {
  tuitionDebtVnd: number;
  courses: Array<{
    id?: number;
    courseName: string;
    status: string;
    lessonsDone: number;
    lessonsTotal: number;
    modelsDone: number;
    modelsTotal: number;
  }>;
  targetCourseId?: number;
}

export interface AcademyGraduationEligibilityResult {
  eligible: boolean;
  reasons: string[];
  missingLessons: number;
  missingModels: number;
  tuitionDebtVnd: number;
}

/**
 * Evaluates whether a student (or a specific course row) satisfies the full
 * Academy graduation SOP: confirmed by teacher, 100% lessons & models done,
 * and zero remaining tuition debt.
 */
export function checkAcademyGraduationEligibility(
  input: AcademyGraduationEligibilityInput
): AcademyGraduationEligibilityResult {
  const coursesToCheck =
    typeof input.targetCourseId === 'number'
      ? input.courses.filter((course) => course.id === input.targetCourseId)
      : input.courses;

  const reasons: string[] = [];
  let missingLessons = 0;
  let missingModels = 0;

  if (coursesToCheck.length === 0) {
    reasons.push('Học viên chưa có khóa học nào để xét tốt nghiệp.');
  }

  for (const course of coursesToCheck) {
    if (course.status === 'PENDING_TEACHER') {
      reasons.push(`Khóa "${course.courseName}" đang Chờ Giáo viên xác nhận nhận lớp.`);
    }
    const courseMissingLessons = course.lessonsTotal > 0 ? Math.max(0, course.lessonsTotal - course.lessonsDone) : 0;
    const courseMissingModels = course.modelsTotal > 0 ? Math.max(0, course.modelsTotal - course.modelsDone) : 0;
    if (courseMissingLessons > 0) {
      missingLessons += courseMissingLessons;
      reasons.push(`Khóa "${course.courseName}" chưa đủ buổi học (${course.lessonsDone}/${course.lessonsTotal} buổi).`);
    }
    if (courseMissingModels > 0) {
      missingModels += courseMissingModels;
      reasons.push(
        `Khóa "${course.courseName}" chưa đủ mẫu thực hành (${course.modelsDone}/${course.modelsTotal} mẫu).`
      );
    }
  }

  const debt = Math.max(0, Math.round(Number(input.tuitionDebtVnd) || 0));
  if (debt > 0) {
    reasons.push(`Học viên còn công nợ học phí ${debt.toLocaleString('vi-VN')}đ (cần thu đủ 0đ nợ).`);
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    missingLessons,
    missingModels,
    tuitionDebtVnd: debt,
  };
}
