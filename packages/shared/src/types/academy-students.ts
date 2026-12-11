import type { ActionResponse, PageQuery, PageResponse } from './api.js';

export const ACADEMY_STUDENT_STATUSES = [
  'PENDING_TEACHER',
  'ENROLLED_WAITING',
  'ACTIVE',
  'GRADUATED',
  'PAUSED',
] as const;

export type AcademyStudentStatus = (typeof ACADEMY_STUDENT_STATUSES)[number];

export type AcademyStudentLogType =
  | 'HANDOVER'
  | 'CONFIRMED'
  | 'FEEDBACK'
  | 'INSTRUCTOR_CHANGED'
  | 'COURSE_UPDATED'
  | 'TUITION_UPDATED'
  | 'LESSON_NOTE'
  | 'STATUS_CHANGE';

export type AcademyTaxonomyTone = 'default' | 'blue' | 'purple' | 'emerald' | 'amber' | 'rose' | 'cyan';

export interface AcademyStudentStaffRef {
  id: number;
  displayName: string;
  email?: string | null;
}

export interface AcademyLeadTaxonomyOption {
  id: number;
  code: string;
  name: string;
  tone: AcademyTaxonomyTone;
  sortOrder: number;
  isActive: boolean;
}

export interface UpsertAcademyLeadTaxonomyRequest {
  name: string;
  code?: string;
  tone?: AcademyTaxonomyTone;
  sortOrder?: number;
  isActive?: boolean;
}

export interface AcademyLeadTaxonomyStat {
  id: number | null;
  name: string;
  tone: string;
  total: number;
  converted: number;
  conversionRate: number;
}

export interface AcademyLeadHandoverCoursePreview {
  courseId: number | null;
  courseName: string;
  instructorId: number | null;
  lessonCount: number;
  lashModelCount: number;
}

export interface AcademyStudentCourseItem {
  id: number;
  studentId: number;
  courseId: number | null;
  courseName: string;
  instructorId: number | null;
  instructorName: string | null;
  status: AcademyStudentStatus;
  lessonsDone: number;
  lessonsTotal: number;
  modelsDone: number;
  modelsTotal: number;
  expectedStartDate?: string | null;
  kitPackageNote?: string | null;
  handoverNote?: string | null;
  sourceAssessmentId?: number | null;
  handedOverAt?: string | null;
  handedOverBy?: AcademyStudentStaffRef | null;
  confirmedAt?: string | null;
  confirmedBy?: AcademyStudentStaffRef | null;
  sortOrder: number;
}

export interface AcademyStudentLogItem {
  id: number;
  studentId: number;
  studentCourseId: number | null;
  courseName?: string | null;
  logType: AcademyStudentLogType;
  content: string;
  author: AcademyStudentStaffRef | null;
  createdAt: string;
}

export interface AcademyStudent {
  id: number;
  leadId: number;
  name: string;
  phone: string | null;
  avatarUrl: string | null;
  flightDate: string | null;
  sourceName: string;
  sourceDetail: string | null;
  leadSource: AcademyLeadTaxonomyOption | null;
  leadCategory: AcademyLeadTaxonomyOption | null;
  status: AcademyStudentStatus;
  expectedStartDate: string | null;
  handedOverAt: string;
  handedOverBy: AcademyStudentStaffRef | null;
  confirmedAt: string | null;
  confirmedBy: AcademyStudentStaffRef | null;
  handoverNote: string | null;
  kitPackageNote: string | null;
  talentScoreSummary: string | null;
  teacherFeedback: string | null;
  tuitionTotalVnd: number;
  tuitionPaidVnd: number;
  tuitionDebtVnd: number;
  sourceAssessmentId: number | null;
  courses: AcademyStudentCourseItem[];
  totalLessonsDone: number;
  totalLessonsTotal: number;
  totalModelsDone: number;
  totalModelsTotal: number;
  isSimulationDraft?: boolean;
  isSimulationModified?: boolean;
  simulationAttemptCount?: number;
  simulationFastForwardUnlocked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AcademyStudentDetail extends AcademyStudent {
  logs: AcademyStudentLogItem[];
}

export interface AcademyStudentSummary {
  total: number;
  pendingTeacherCount: number;
  enrolledWaitingCount: number;
  activeCount: number;
  graduatedCount: number;
  pausedCount: number;
  debtStudentCount: number;
  totalDebtVnd: number;
}

export interface ListAcademyStudentsParams extends PageQuery {
  search?: string;
  status?: AcademyStudentStatus | 'ALL';
  instructorId?: number | 'ALL';
  courseId?: number | 'ALL';
  categoryId?: number | 'ALL';
  tuitionStatus?: 'ALL' | 'PAID' | 'DEBT';
  mineOnly?: boolean;
}

export type ListAcademyStudentsResponse = PageResponse<AcademyStudent, AcademyStudentSummary> & {
  currentInstructorId: number | null;
};

export interface HandoverAcademyLeadRequest {
  expectedStartDate?: string | null;
  handoverNote?: string | null;
  kitPackageNote?: string | null;
  talentScoreSummary?: string | null;
  sourceAssessmentId?: number | null;
  courses: Array<{
    courseId?: number | null;
    courseName: string;
    instructorId?: number | null;
    lessonsTotal?: number;
    modelsTotal?: number;
    expectedStartDate?: string | null;
    kitPackageNote?: string | null;
    handoverNote?: string | null;
  }>;
}

export interface ConfirmAcademyStudentHandoverRequest {
  studentCourseId?: number | null;
  nextStatus?: 'ENROLLED_WAITING' | 'ACTIVE';
  note?: string | null;
}

export interface SendAcademyStudentFeedbackRequest {
  feedback: string;
}

export interface UpdateAcademyStudentRequest {
  status?: AcademyStudentStatus;
  expectedStartDate?: string | null;
  handoverNote?: string | null;
  kitPackageNote?: string | null;
  tuitionTotalVnd?: number;
  tuitionAdjustmentReason?: string | null;
}

export interface CreateAcademyStudentCourseRequest {
  courseId?: number | null;
  courseName?: string;
  instructorId?: number | null;
  status?: AcademyStudentStatus;
  lessonsDone?: number;
  lessonsTotal?: number;
  modelsDone?: number;
  modelsTotal?: number;
  expectedStartDate?: string | null;
  kitPackageNote?: string | null;
  handoverNote?: string | null;
  tuitionTotalVnd?: number;
  tuitionAdjustmentReason?: string | null;
}

export interface UpdateAcademyStudentCourseRequest {
  courseId?: number | null;
  courseName?: string;
  instructorId?: number | null;
  status?: AcademyStudentStatus;
  lessonsDone?: number;
  lessonsTotal?: number;
  modelsDone?: number;
  modelsTotal?: number;
  expectedStartDate?: string | null;
  kitPackageNote?: string | null;
  handoverNote?: string | null;
  tuitionTotalVnd?: number;
  tuitionAdjustmentReason?: string | null;
}

export interface DeleteAcademyStudentCourseRequest {
  tuitionTotalVnd?: number;
  tuitionAdjustmentReason?: string | null;
}

export interface CreateAcademyStudentLogRequest {
  content: string;
  studentCourseId?: number | null;
  logType?: AcademyStudentLogType;
}

export type AcademyStudentActionResponse = ActionResponse<AcademyStudentDetail>;
export type AcademyLeadTaxonomyActionResponse = ActionResponse<AcademyLeadTaxonomyOption>;
