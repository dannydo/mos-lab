'use client';

import React from 'react';
import Link from 'next/link';
import { Button, Input, Select, message } from 'antd';
import { BarChart3, CheckCircle2, ExternalLink, PencilLine, Plus, RotateCcw, Zap } from 'lucide-react';
import {
  checkAcademyGraduationEligibility,
  type AcademyCourse,
  type AcademyStudentActionResponse,
  type AcademyStudentCourseItem,
  type AcademyStudentDetail,
  type AcademyStudentStatus,
  type AcademyTalentInstructor,
  type CreateAcademyStudentCourseRequest,
  type DeleteAcademyStudentCourseRequest,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AdaptiveModal, AppIcon, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { formatVND } from '~/lib/format-utils';
import { mapTaxonomyToneToStatus } from '../lead-manager/components/LeadTaxonomyConfigModal';
import { useAcademySimulation } from '../simulation/AcademySimulationContext';
import { StudentAddCoursePanel } from './StudentAddCoursePanel';
import { StudentCourseCard } from './StudentCourseCard';
import { StudentLessonLogSection } from './StudentLessonLogSection';
import { StudentTuitionAdjustModal } from './StudentTuitionAdjustModal';
import {
  STUDENT_STATUS_LABELS,
  STUDENT_STATUS_OPTIONS,
  STUDENT_STATUS_TONES,
  formatDateTime,
  formatShortDate,
} from './student-utils';

export interface StudentDetailDrawerProps {
  open: boolean;
  studentId: number | null;
  canManage: boolean;
  canManageAllCourses: boolean;
  canAdjustTuition: boolean;
  currentInstructorId: number | null;
  courses: AcademyCourse[];
  instructors: AcademyTalentInstructor[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function StudentDetailDrawer({
  open,
  studentId,
  canManage,
  canManageAllCourses,
  canAdjustTuition,
  currentInstructorId,
  courses,
  instructors,
  onClose,
  onUpdated,
}: StudentDetailDrawerProps) {
  const [student, setStudent] = React.useState<AcademyStudentDetail | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [feedbackOpen, setFeedbackOpen] = React.useState(false);
  const [feedbackText, setFeedbackText] = React.useState('');
  const [addingCourse, setAddingCourse] = React.useState(false);
  const [tuitionModalOpen, setTuitionModalOpen] = React.useState(false);
  const [graduationPrompt, setGraduationPrompt] = React.useState<{
    mode: 'BLOCK' | 'CONFIRM';
    reasons: string[];
    resolve: (allowed: boolean) => void;
  } | null>(null);
  const {
    isSimulationMode,
    isReadOnlyMentorView,
    isBusy: simIsBusy,
    activeEntity: simActiveEntity,
    setActiveEntity: setSimActiveEntity,
    loadAttemptsForLead,
    refreshContext: refreshSimContext,
    openHistoryForEntity,
    executeSimAction,
    fastForwardActive,
  } = useAcademySimulation();

  const loadDetail = React.useCallback(async () => {
    if (!studentId) {
      setStudent(null);
      return;
    }
    setLoading(true);
    try {
      const detail = await apiClient.academySales.getStudent(studentId);
      setStudent(detail);
      if (isSimulationMode) {
        setSimActiveEntity({
          leadId: detail.leadId,
          studentId: detail.id,
          name: detail.name,
          attemptCount: detail.simulationAttemptCount,
          fastForwardUnlocked: detail.simulationFastForwardUnlocked,
        });
      }
    } catch {
      message.error('Không thể tải hồ sơ học viên Academy.');
    } finally {
      setLoading(false);
    }
  }, [isSimulationMode, setSimActiveEntity, studentId]);

  React.useEffect(() => {
    if (open) {
      setFeedbackOpen(false);
      setFeedbackText('');
      setAddingCourse(false);
      setTuitionModalOpen(false);
      void loadDetail();
    }
  }, [loadDetail, open]);

  const applyMutation = async (
    key: string,
    fn: () => Promise<AcademyStudentActionResponse>,
    okMsg?: string
  ): Promise<boolean> => {
    setBusyKey(key);
    try {
      const res = await fn();
      if (res.data) {
        setStudent(res.data);
        if (isSimulationMode && res.data.status === 'GRADUATED') {
          await loadAttemptsForLead(res.data.leadId);
          await refreshSimContext();
        }
      }
      if (okMsg) message.success(okMsg);
      await onUpdated();
      return true;
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Không thể cập nhật học viên.');
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  const guardGraduationTransition = async (targetCourseId?: number): Promise<boolean> => {
    if (!student) return false;
    const elig = checkAcademyGraduationEligibility({
      tuitionDebtVnd: student.tuitionDebtVnd,
      courses: student.courses,
      targetCourseId,
    });
    if (elig.eligible) return true;

    return new Promise<boolean>((resolve) => {
      setGraduationPrompt({
        mode: isSimulationMode ? 'BLOCK' : 'CONFIRM',
        reasons: elig.reasons,
        resolve,
      });
    });
  };

  const handleConfirmHandover = () => {
    if (!student) return;
    void applyMutation(
      'confirm',
      () => apiClient.academySales.confirmStudentHandover(student.id, { nextStatus: 'ENROLLED_WAITING' }),
      'Đã xác nhận nhận học viên vào lớp.'
    );
  };

  const handleSendFeedback = () => {
    if (!student || !feedbackText.trim()) return;
    void applyMutation(
      'feedback',
      () => apiClient.academySales.sendStudentFeedback(student.id, { feedback: feedbackText.trim() }),
      'Đã gửi phản hồi bàn giao cho Sales.'
    ).then(() => {
      setFeedbackOpen(false);
      setFeedbackText('');
    });
  };

  const handleCoursePatch = async (
    course: AcademyStudentCourseItem,
    patch: Parameters<typeof apiClient.academySales.updateStudentCourse>[2]
  ) => {
    if (!student) return false;
    if (patch.status === 'GRADUATED' && course.status !== 'GRADUATED') {
      const allowed = await guardGraduationTransition(course.id);
      if (!allowed) return false;
    }
    return applyMutation(`course-${course.id}`, () =>
      apiClient.academySales.updateStudentCourse(student.id, course.id, patch)
    );
  };

  const handleAddCourse = (dto: CreateAcademyStudentCourseRequest) => {
    if (!student) return Promise.resolve(false);
    return applyMutation(
      'add-course',
      () => apiClient.academySales.addStudentCourse(student.id, dto),
      'Đã thêm khóa học cho học viên.'
    );
  };

  const handleDeleteCourse = (course: AcademyStudentCourseItem, dto?: DeleteAcademyStudentCourseRequest) => {
    if (!student) return Promise.resolve(false);
    return applyMutation(
      `course-${course.id}`,
      () => apiClient.academySales.deleteStudentCourse(student.id, course.id, dto),
      'Đã xóa khóa học khỏi hồ sơ học viên.'
    );
  };

  const handleAdjustTuition = (dto: { tuitionTotalVnd: number; tuitionAdjustmentReason: string }) => {
    if (!student) return Promise.resolve(false);
    return applyMutation(
      'tuition',
      () => apiClient.academySales.updateStudent(student.id, dto),
      'Đã cập nhật học phí & đồng bộ phiếu thu.'
    );
  };

  const canEditSpecificCourse = (course: AcademyStudentCourseItem) => {
    if (!canManage) return false;
    if (canManageAllCourses) return true;
    return course.instructorId === null || course.instructorId === currentInstructorId;
  };

  const handleConfirmCourse = (courseId: number) => {
    if (!student) return Promise.resolve(false);
    return applyMutation(
      `course-${courseId}`,
      () =>
        apiClient.academySales.confirmStudentHandover(student.id, {
          studentCourseId: courseId,
          nextStatus: 'ENROLLED_WAITING',
        }),
      'Đã xác nhận nhận lớp cho khóa học.'
    );
  };

  const handleAddLog = (content: string, studentCourseId: number | null) => {
    if (!student || !content.trim()) return Promise.resolve(false);
    return applyMutation(
      'log',
      () =>
        apiClient.academySales.addStudentLog(student.id, {
          content: content.trim(),
          studentCourseId,
          logType: 'LESSON_NOTE',
        }),
      'Đã lưu nhật ký buổi học.'
    );
  };

  const pendingConfirmableCourses = student
    ? student.courses.filter((c) => c.status === 'PENDING_TEACHER' && canEditSpecificCourse(c))
    : [];
  const hasAnyPendingCourse = Boolean(student?.courses.some((c) => c.status === 'PENDING_TEACHER'));
  const editableActiveCourses = student
    ? student.courses.filter((c) => canEditSpecificCourse(c) && c.status !== 'GRADUATED')
    : [];
  const defaultLogCourseId = editableActiveCourses.length === 1 ? editableActiveCourses[0].id : null;

  return (
    <AdaptiveDrawer
      intent="detail"
      open={open}
      onClose={onClose}
      title={
        student ? (
          <div className="flex items-center gap-2 flex-wrap">
            <span>{student.name}</span>
            <StatusTag status={STUDENT_STATUS_TONES[student.status]} label={STUDENT_STATUS_LABELS[student.status]} />
            {student.leadCategory && (
              <StatusTag
                status={mapTaxonomyToneToStatus(student.leadCategory.tone)}
                label={student.leadCategory.name}
              />
            )}
          </div>
        ) : (
          'Hồ sơ Học viên Academy'
        )
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button type="primary" onClick={onClose}>
            Xong
          </Button>
        </div>
      }
    >
      {loading || !student ? (
        <StatePanel kind="loading" surface={false} minHeight={320} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {student.phone || 'Chưa có SĐT'} · Nguồn: <strong>{student.sourceName}</strong>
            {student.sourceDetail ? ` (${student.sourceDetail})` : ''}
            {student.flightDate ? ` · Bay ${formatShortDate(student.flightDate)}` : ''}
          </div>

          {isSimulationMode && (
            <div className="rounded-xl border border-pink-300/80 dark:border-pink-500/40 bg-pink-50/70 dark:bg-pink-950/25 p-2.5 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-pink-800 dark:text-pink-200 tabular-nums">
                🧪 Sandbox · PA #{Math.max(1, (simActiveEntity?.attemptCount || 0) + 1)}
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <Button
                  size="small"
                  icon={<AppIcon icon={BarChart3} className="w-3.5 h-3.5" />}
                  onClick={() =>
                    void openHistoryForEntity({
                      leadId: student.leadId,
                      studentId: student.id,
                      name: student.name,
                      attemptCount: student.simulationAttemptCount,
                      fastForwardUnlocked: student.simulationFastForwardUnlocked,
                    })
                  }
                >
                  So sánh PA
                </Button>
                {!isReadOnlyMentorView && (
                  <>
                    <Button
                      size="small"
                      disabled={simIsBusy}
                      icon={<AppIcon icon={RotateCcw} className="w-3.5 h-3.5" />}
                      onClick={async () => {
                        const ok = await executeSimAction({
                          action: 'SIM_REVERT_TO_PENDING_TEACHER',
                          leadId: student.leadId,
                          studentId: student.id,
                        });
                        if (ok) void loadDetail();
                      }}
                    >
                      Quay lại Chờ GV nhận
                    </Button>
                    {(simActiveEntity?.fastForwardUnlocked || student.simulationFastForwardUnlocked) && (
                      <Button
                        size="small"
                        type="primary"
                        disabled={simIsBusy}
                        icon={<AppIcon icon={Zap} className="w-3.5 h-3.5" />}
                        onClick={async () => {
                          const ok = await fastForwardActive('READY_FOR_GRADUATION');
                          if (ok) void loadDetail();
                        }}
                      >
                        Tua nhanh đủ ĐK Tốt nghiệp
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/75 dark:bg-amber-950/30 p-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
              <strong className="text-sm text-slate-800 dark:text-slate-100">
                Phiếu bàn giao từ Sales ({student.handedOverBy?.displayName || 'Sales Academy'})
              </strong>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatDateTime(student.handedOverAt)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs mb-2">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Ngày nhập học dự kiến: </span>
                <strong className="tabular-nums">{formatShortDate(student.expectedStartDate)}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Điểm Tố Chất: </span>
                <strong>{student.talentScoreSummary || 'Đạt chuẩn'}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Gói Kit / Mẫu: </span>
                <strong>{student.kitPackageNote || 'Theo quy chuẩn khóa'}</strong>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap tabular-nums">
                <span className="text-slate-500 dark:text-slate-400">Học phí: </span>
                <strong
                  className={
                    student.tuitionDebtVnd > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {student.tuitionDebtVnd > 0
                    ? `Đã thu ${formatVND(student.tuitionPaidVnd)} · Còn nợ ${formatVND(student.tuitionDebtVnd)}`
                    : `Đã đóng đủ ${formatVND(student.tuitionTotalVnd)}`}
                </strong>
                {student.tuitionDebtVnd > 0 && (
                  <Link
                    href="/dashboard/academy-leads/payments"
                    className="inline-flex items-center gap-0.5 text-purple-600 dark:text-purple-400 font-semibold hover:underline"
                  >
                    Thu học phí <AppIcon icon={ExternalLink} className="w-3 h-3" />
                  </Link>
                )}
                {canAdjustTuition && (
                  <Button
                    size="small"
                    type="link"
                    className="px-1 h-auto text-xs font-semibold"
                    icon={<AppIcon icon={PencilLine} className="w-3 h-3" />}
                    onClick={() => setTuitionModalOpen(true)}
                  >
                    Chỉnh học phí
                  </Button>
                )}
              </div>
            </div>

            {student.handoverNote && (
              <div className="text-xs pt-2 border-t border-dashed border-amber-300 dark:border-amber-800 text-slate-700 dark:text-slate-200">
                <strong>Ghi chú Sales:</strong> {student.handoverNote}
              </div>
            )}

            {student.teacherFeedback && (
              <div className="text-xs mt-1.5 text-rose-600 dark:text-rose-400">
                <strong>Phản hồi GV:</strong> {student.teacherFeedback}
              </div>
            )}

            {hasAnyPendingCourse && (
              <div className="mt-3 flex flex-col gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  {pendingConfirmableCourses.length > 0 && (
                    <Button
                      type="primary"
                      size="small"
                      loading={busyKey === 'confirm'}
                      icon={<AppIcon icon={CheckCircle2} className="w-3.5 h-3.5" />}
                      onClick={handleConfirmHandover}
                    >
                      {pendingConfirmableCourses.length > 1
                        ? `Xác nhận tất cả khóa chờ (${pendingConfirmableCourses.length})`
                        : 'Xác nhận nhận lớp'}
                    </Button>
                  )}
                  <Button size="small" onClick={() => setFeedbackOpen((prev) => !prev)}>
                    Phản hồi Sales bổ sung thông tin
                  </Button>
                </div>
                {feedbackOpen && (
                  <div className="flex gap-2 mt-1">
                    <Input
                      size="small"
                      value={feedbackText}
                      onChange={(e) => setFeedbackText(e.target.value)}
                      placeholder="Nhập thông tin cần Sales xác nhận lại..."
                    />
                    <Button
                      size="small"
                      type="primary"
                      loading={busyKey === 'feedback'}
                      disabled={!feedbackText.trim()}
                      onClick={handleSendFeedback}
                    >
                      Gửi Sales
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
              <div className="flex items-center gap-2 flex-wrap">
                <strong className="text-sm">Các khóa đã đăng ký ({student.courses.length})</strong>
                {canManage && (
                  <Button
                    size="small"
                    type={addingCourse ? 'default' : 'dashed'}
                    icon={<AppIcon icon={Plus} className="w-3.5 h-3.5" />}
                    onClick={() => setAddingCourse((prev) => !prev)}
                  >
                    {addingCourse ? 'Đóng' : 'Thêm khóa'}
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Trạng thái chung:</span>
                <Select
                  size="small"
                  value={student.status}
                  className="min-w-[145px]"
                  loading={busyKey === 'status'}
                  options={STUDENT_STATUS_OPTIONS}
                  getPopupContainer={(n) => n.parentElement || document.body}
                  onChange={async (nextStatus: AcademyStudentStatus) => {
                    if (nextStatus === 'GRADUATED' && student.status !== 'GRADUATED') {
                      const allowed = await guardGraduationTransition();
                      if (!allowed) return;
                    }
                    void applyMutation(
                      'status',
                      () => apiClient.academySales.updateStudent(student.id, { status: nextStatus }),
                      'Đã cập nhật trạng thái học viên.'
                    );
                  }}
                />
              </div>
            </div>

            {addingCourse && (
              <StudentAddCoursePanel
                courses={courses}
                instructors={instructors}
                canAssignInstructor={canManageAllCourses}
                canAdjustTuition={canAdjustTuition}
                tuitionTotalVnd={student.tuitionTotalVnd}
                tuitionPaidVnd={student.tuitionPaidVnd}
                defaultInstructorId={!canManageAllCourses ? currentInstructorId : null}
                busy={busyKey === 'add-course'}
                onSubmit={handleAddCourse}
                onCancel={() => setAddingCourse(false)}
              />
            )}

            <div className="flex flex-col gap-2.5">
              {student.courses.map((course) => (
                <StudentCourseCard
                  key={course.id}
                  course={course}
                  courses={courses}
                  instructors={instructors}
                  canEditCourse={canEditSpecificCourse(course)}
                  canAssignInstructor={canManageAllCourses}
                  canAdjustTuition={canAdjustTuition}
                  canDelete={student.courses.length > 1 && canEditSpecificCourse(course)}
                  studentCoursesCount={student.courses.length}
                  tuitionTotalVnd={student.tuitionTotalVnd}
                  tuitionPaidVnd={student.tuitionPaidVnd}
                  busy={busyKey === `course-${course.id}`}
                  onUpdate={(patch) => handleCoursePatch(course, patch)}
                  onConfirmCourse={() => handleConfirmCourse(course.id)}
                  onDelete={(dto) => handleDeleteCourse(course, dto)}
                />
              ))}
            </div>
          </div>

          <StudentLessonLogSection
            courses={student.courses}
            logs={student.logs}
            busy={busyKey === 'log'}
            defaultCourseId={defaultLogCourseId}
            onAddLog={handleAddLog}
          />
        </div>
      )}

      <AdaptiveModal
        intent="confirm"
        open={Boolean(graduationPrompt)}
        zIndex={1100}
        onCancel={() => {
          graduationPrompt?.resolve(false);
          setGraduationPrompt(null);
        }}
        title={
          graduationPrompt?.mode === 'BLOCK'
            ? 'Chưa đủ điều kiện Tốt nghiệp (Chế độ Mô phỏng)'
            : 'Nhắc nhở điều kiện Tốt nghiệp'
        }
        footer={
          graduationPrompt?.mode === 'BLOCK' ? (
            <div className="flex justify-end">
              <Button
                type="primary"
                onClick={() => {
                  graduationPrompt.resolve(false);
                  setGraduationPrompt(null);
                }}
              >
                Đã hiểu
              </Button>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <Button
                onClick={() => {
                  graduationPrompt?.resolve(false);
                  setGraduationPrompt(null);
                }}
              >
                Quay lại kiểm tra
              </Button>
              <Button
                type="primary"
                onClick={() => {
                  graduationPrompt?.resolve(true);
                  setGraduationPrompt(null);
                }}
              >
                Vẫn Tốt nghiệp
              </Button>
            </div>
          )
        }
      >
        <div className="text-xs space-y-2">
          <p className="m-0">
            {graduationPrompt?.mode === 'BLOCK'
              ? 'Trong Sandbox, học viên phải được Giáo viên nhận lớp, hoàn thành 100% buổi & mẫu và thu đủ 0đ công nợ trước khi Tốt nghiệp:'
              : 'Hồ sơ vẫn còn mục chưa hoàn tất theo chuẩn SOP:'}
          </p>
          <ul className="list-disc pl-4 space-y-1 m-0">
            {(graduationPrompt?.reasons || []).map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
          {graduationPrompt?.mode === 'CONFIRM' && (
            <p className="m-0 font-semibold">Bạn vẫn muốn chuyển sang Tốt nghiệp trên Live Mode?</p>
          )}
        </div>
      </AdaptiveModal>
      <StudentTuitionAdjustModal
        open={tuitionModalOpen}
        student={student}
        courses={courses}
        busy={busyKey === 'tuition'}
        onClose={() => setTuitionModalOpen(false)}
        onSubmit={handleAdjustTuition}
      />
    </AdaptiveDrawer>
  );
}
