'use client';

import React from 'react';
import Link from 'next/link';
import { Button, Input, Select, message } from 'antd';
import { CheckCircle2, ExternalLink, MessageSquarePlus, Minus, Plus } from 'lucide-react';
import type {
  AcademyStudentActionResponse,
  AcademyStudentCourseItem,
  AcademyStudentDetail,
  AcademyStudentStatus,
  AcademyTalentInstructor,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { formatVND } from '~/lib/format-utils';
import { mapTaxonomyToneToStatus } from '../lead-manager/components/LeadTaxonomyConfigModal';
import {
  STUDENT_LOG_TYPE_LABELS,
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
  instructors: AcademyTalentInstructor[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function StudentDetailDrawer({
  open,
  studentId,
  canManage,
  instructors,
  onClose,
  onUpdated,
}: StudentDetailDrawerProps) {
  const [student, setStudent] = React.useState<AcademyStudentDetail | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [feedbackOpen, setFeedbackOpen] = React.useState(false);
  const [feedbackText, setFeedbackText] = React.useState('');
  const [logText, setLogText] = React.useState('');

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
      setLogText('');
      void loadDetail();
    }
  }, [loadDetail, open]);

  const applyMutation = async (key: string, fn: () => Promise<AcademyStudentActionResponse>, okMsg?: string) => {
    setBusyKey(key);
    try {
      const res = await fn();
      if (res.data) setStudent(res.data);
      if (okMsg) message.success(okMsg);
      await onUpdated();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Không thể cập nhật học viên.');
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
    if (!student) return;
    void applyMutation(`course-${course.id}`, () =>
      apiClient.academySales.updateStudentCourse(student.id, course.id, patch)
    );
  };

  const handleAddLog = () => {
    if (!student || !logText.trim()) return;
    void applyMutation(
      'log',
      () => apiClient.academySales.addStudentLog(student.id, { content: logText.trim(), logType: 'LESSON_NOTE' }),
      'Đã lưu nhật ký buổi học.'
    ).then(() => setLogText(''));
  };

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

            {student.status === 'PENDING_TEACHER' && (
              <div className="mt-3 flex flex-col gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    type="primary"
                    size="small"
                    loading={busyKey === 'confirm'}
                    icon={<AppIcon icon={CheckCircle2} className="w-3.5 h-3.5" />}
                    onClick={handleConfirmHandover}
                  >
                    Xác nhận nhận học viên
                  </Button>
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
              <strong className="text-sm">Các khóa đã đăng ký ({student.courses.length})</strong>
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

            <div className="flex flex-col gap-2.5">
              {student.courses.map((course) => (
                <div
                  key={course.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/50"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap mb-2.5">
                    <div>
                      <div className="font-semibold text-sm">{course.courseName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                        <span>Giáo viên:</span>
                        {canManage ? (
                          <Select
                            size="small"
                            className="min-w-[165px]"
                            allowClear
                            value={course.instructorId ?? undefined}
                            placeholder="Chọn Giáo viên"
                            options={instructors.map((inst) => ({ value: inst.id, label: inst.displayName }))}
                            getPopupContainer={(n) => n.parentElement || document.body}
                            onChange={(val) => handleCoursePatch(course, { instructorId: val ? Number(val) : null })}
                          />
                        ) : (
                          <strong>{course.instructorName || 'Chưa gán GV'}</strong>
                        )}
                      </div>
                    </div>

                    <Select
                      size="small"
                      value={course.status}
                      className="min-w-[135px]"
                      options={STUDENT_STATUS_OPTIONS}
                      getPopupContainer={(n) => n.parentElement || document.body}
                      onChange={(nextStatus: AcademyStudentStatus) => handleCoursePatch(course, { status: nextStatus })}
                    />
                  </div>

                  <div className="flex items-center gap-3 flex-wrap tabular-nums">
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Buổi học:</span>
                      <Button
                        size="small"
                        type="text"
                        disabled={busyKey === `course-${course.id}` || course.lessonsDone <= 0}
                        icon={<AppIcon icon={Minus} className="w-3 h-3" />}
                        onClick={() => handleCoursePatch(course, { lessonsDone: Math.max(0, course.lessonsDone - 1) })}
                      />
                      <strong>
                        {course.lessonsDone}/{course.lessonsTotal}
                      </strong>
                      <Button
                        size="small"
                        type="primary"
                        disabled={
                          busyKey === `course-${course.id}` ||
                          (course.lessonsTotal > 0 && course.lessonsDone >= course.lessonsTotal)
                        }
                        icon={<AppIcon icon={Plus} className="w-3 h-3" />}
                        onClick={() => handleCoursePatch(course, { lessonsDone: course.lessonsDone + 1 })}
                      >
                        1 buổi
                      </Button>
                    </div>

                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Mẫu thật:</span>
                      <Button
                        size="small"
                        type="text"
                        disabled={busyKey === `course-${course.id}` || course.modelsDone <= 0}
                        icon={<AppIcon icon={Minus} className="w-3 h-3" />}
                        onClick={() => handleCoursePatch(course, { modelsDone: Math.max(0, course.modelsDone - 1) })}
                      />
                      <strong>
                        {course.modelsDone}/{course.modelsTotal}
                      </strong>
                      <Button
                        size="small"
                        disabled={
                          busyKey === `course-${course.id}` ||
                          (course.modelsTotal > 0 && course.modelsDone >= course.modelsTotal)
                        }
                        icon={<AppIcon icon={Plus} className="w-3 h-3" />}
                        onClick={() => handleCoursePatch(course, { modelsDone: course.modelsDone + 1 })}
                      >
                        1 mẫu
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <strong className="text-sm block mb-2">Nhật ký buổi học (Giáo viên)</strong>
            <div className="flex gap-2 mb-3">
              <Input
                value={logText}
                onChange={(e) => setLogText(e.target.value)}
                placeholder="Ghi nhận tiến bộ tay nghề, lưu ý buổi học..."
                onPressEnter={handleAddLog}
              />
              <Button
                type="primary"
                loading={busyKey === 'log'}
                disabled={!logText.trim()}
                icon={<AppIcon icon={MessageSquarePlus} className="w-4 h-4" />}
                onClick={handleAddLog}
              >
                Ghi nhật ký
              </Button>
            </div>
            <div className="flex flex-col divide-y divide-slate-200/80 dark:divide-slate-800">
              {student.logs.map((log) => (
                <div key={log.id} className="py-2 text-xs">
                  <div className="flex items-center gap-2 flex-wrap mb-0.5">
                    <StatusTag status="default" label={STUDENT_LOG_TYPE_LABELS[log.logType] || log.logType} />
                    <strong className="text-slate-700 dark:text-slate-200">
                      {log.author?.displayName || 'Hệ thống'}
                    </strong>
                    <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                      · {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{log.content}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AdaptiveDrawer>
  );
}
