'use client';

import React from 'react';
import Link from 'next/link';
import { Button, Input, Select, message } from 'antd';
import { CheckCircle2, ExternalLink, Plus } from 'lucide-react';
import type {
  AcademyCourse,
  AcademyStudentActionResponse,
  AcademyStudentCourseItem,
  AcademyStudentDetail,
  AcademyStudentStatus,
  AcademyTalentInstructor,
  CreateAcademyStudentCourseRequest,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { formatVND } from '~/lib/format-utils';
import { mapTaxonomyToneToStatus } from '../lead-manager/components/LeadTaxonomyConfigModal';
import { StudentAddCoursePanel } from './StudentAddCoursePanel';
import { StudentCourseCard } from './StudentCourseCard';
import { StudentLessonLogSection } from './StudentLessonLogSection';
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

  const loadDetail = React.useCallback(async () => {
    if (!studentId) {
      setStudent(null);
      return;
    }
    setLoading(true);
    try {
      const detail = await apiClient.academySales.getStudent(studentId);
      setStudent(detail);
    } catch {
      message.error('Không thể tải hồ sơ học viên Academy.');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  React.useEffect(() => {
    if (open) {
      setFeedbackOpen(false);
      setFeedbackText('');
      setAddingCourse(false);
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
      if (res.data) setStudent(res.data);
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

  const handleCoursePatch = (
    course: AcademyStudentCourseItem,
    patch: Parameters<typeof apiClient.academySales.updateStudentCourse>[2]
  ) => {
    if (!student) return Promise.resolve(false);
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

  const handleDeleteCourse = (course: AcademyStudentCourseItem) => {
    if (!student) return Promise.resolve(false);
    return applyMutation(
      `course-${course.id}`,
      () => apiClient.academySales.deleteStudentCourse(student.id, course.id),
      'Đã xóa khóa học khỏi hồ sơ học viên.'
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
                  onChange={(nextStatus: AcademyStudentStatus) =>
                    void applyMutation(
                      'status',
                      () => apiClient.academySales.updateStudent(student.id, { status: nextStatus }),
                      'Đã cập nhật trạng thái học viên.'
                    )
                  }
                />
              </div>
            </div>

            {addingCourse && (
              <StudentAddCoursePanel
                courses={courses}
                instructors={instructors}
                canAssignInstructor={canManageAllCourses}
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
                  canDelete={student.courses.length > 1 && canEditSpecificCourse(course)}
                  busy={busyKey === `course-${course.id}`}
                  onUpdate={(patch) => handleCoursePatch(course, patch)}
                  onConfirmCourse={() => handleConfirmCourse(course.id)}
                  onDelete={() => handleDeleteCourse(course)}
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
    </AdaptiveDrawer>
  );
}
