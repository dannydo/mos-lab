'use client';

import React from 'react';
import { Button, DatePicker, Input, InputNumber, Popconfirm, Select, Tooltip } from 'antd';
import dayjs from 'dayjs';
import { CheckCircle2, Lock, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react';
import type {
  AcademyCourse,
  AcademyStudentCourseItem,
  AcademyStudentStatus,
  AcademyTalentInstructor,
  DeleteAcademyStudentCourseRequest,
  UpdateAcademyStudentCourseRequest,
} from '@mos-lab/shared';
import { AdaptiveModal, AppIcon, StatusTag } from '~/components/ui';
import { StudentCourseProgressStepper } from './StudentCourseProgressStepper';
import { StudentTuitionFields } from './StudentTuitionFields';
import {
  STUDENT_STATUS_LABELS,
  STUDENT_STATUS_OPTIONS,
  STUDENT_STATUS_TONES,
  formatShortDate,
  getCatalogCoursePrice,
} from './student-utils';

export interface StudentCourseCardProps {
  course: AcademyStudentCourseItem;
  courses: AcademyCourse[];
  instructors: AcademyTalentInstructor[];
  canEditCourse: boolean;
  canAssignInstructor: boolean;
  canAdjustTuition: boolean;
  canDelete: boolean;
  studentCoursesCount: number;
  tuitionTotalVnd: number;
  tuitionPaidVnd: number;
  busy: boolean;
  onUpdate: (patch: UpdateAcademyStudentCourseRequest) => Promise<boolean>;
  onConfirmCourse?: () => Promise<boolean>;
  onDelete: (dto?: DeleteAcademyStudentCourseRequest) => Promise<boolean>;
}

export function StudentCourseCard({
  course,
  courses,
  instructors,
  canEditCourse,
  canAssignInstructor,
  canAdjustTuition,
  canDelete,
  studentCoursesCount,
  tuitionTotalVnd,
  tuitionPaidVnd,
  busy,
  onUpdate,
  onConfirmCourse,
  onDelete,
}: StudentCourseCardProps) {
  const [editing, setEditing] = React.useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = React.useState(false);
  const [draftCourseId, setDraftCourseId] = React.useState<number | null>(course.courseId);
  const [draftCourseName, setDraftCourseName] = React.useState(course.courseName);
  const [draftLessonsTotal, setDraftLessonsTotal] = React.useState(course.lessonsTotal);
  const [draftModelsTotal, setDraftModelsTotal] = React.useState(course.modelsTotal);
  const [draftInstructorId, setDraftInstructorId] = React.useState<number | null>(course.instructorId);
  const [draftExpectedStartDate, setDraftExpectedStartDate] = React.useState<dayjs.Dayjs | null>(
    course.expectedStartDate ? dayjs(course.expectedStartDate) : null
  );
  const [draftKitPackageNote, setDraftKitPackageNote] = React.useState(course.kitPackageNote || '');
  const [draftHandoverNote, setDraftHandoverNote] = React.useState(course.handoverNote || '');
  const [draftTuitionTotalVnd, setDraftTuitionTotalVnd] = React.useState(tuitionTotalVnd);
  const [draftTuitionReason, setDraftTuitionReason] = React.useState('');
  const [rawSuggestedTuitionVnd, setRawSuggestedTuitionVnd] = React.useState<number | undefined>(undefined);
  const [deleteTuitionTotalVnd, setDeleteTuitionTotalVnd] = React.useState(tuitionTotalVnd);
  const [deleteTuitionReason, setDeleteTuitionReason] = React.useState('');
  const [deleteSuggestedRawVnd, setDeleteSuggestedRawVnd] = React.useState<number | undefined>(undefined);

  const openEditor = () => {
    setDraftCourseId(course.courseId);
    setDraftCourseName(course.courseName);
    setDraftLessonsTotal(course.lessonsTotal);
    setDraftModelsTotal(course.modelsTotal);
    setDraftInstructorId(course.instructorId);
    setDraftExpectedStartDate(course.expectedStartDate ? dayjs(course.expectedStartDate) : null);
    setDraftKitPackageNote(course.kitPackageNote || '');
    setDraftHandoverNote(course.handoverNote || '');
    setDraftTuitionTotalVnd(tuitionTotalVnd);
    setDraftTuitionReason('');
    setRawSuggestedTuitionVnd(undefined);
    setEditing(true);
  };

  const openDeleteModal = () => {
    const oldCatalog = course.courseId ? courses.find((item) => item.id === course.courseId) : null;
    const oldPrice = getCatalogCoursePrice(oldCatalog);
    const rawNext = oldPrice > 0 ? Math.max(0, tuitionTotalVnd - oldPrice) : undefined;
    setDeleteSuggestedRawVnd(rawNext);
    setDeleteTuitionTotalVnd(rawNext !== undefined ? Math.max(tuitionPaidVnd, rawNext) : tuitionTotalVnd);
    setDeleteTuitionReason('');
    setDeleteModalOpen(true);
  };

  const handleCatalogSelect = (nextId: number | undefined) => {
    if (!canAdjustTuition) return;
    if (!nextId) {
      setDraftCourseId(null);
      return;
    }
    const found = courses.find((item) => item.id === Number(nextId));
    if (!found) return;
    setDraftCourseId(found.id);
    setDraftCourseName(found.name);
    setDraftLessonsTotal(found.lessonCount);
    setDraftModelsTotal(found.lashModelCount);
    const newPrice = getCatalogCoursePrice(found);
    if (newPrice > 0) {
      const oldCatalog = course.courseId ? courses.find((item) => item.id === course.courseId) : null;
      const oldPrice = getCatalogCoursePrice(oldCatalog);
      const rawNext = studentCoursesCount <= 1 ? newPrice : Math.max(0, tuitionTotalVnd - oldPrice + newPrice);
      setRawSuggestedTuitionVnd(rawNext);
      setDraftTuitionTotalVnd(Math.max(tuitionPaidVnd, rawNext));
    }
  };

  const linkedCatalog = draftCourseId ? courses.find((item) => item.id === draftCourseId) : null;
  const savedCatalog = course.courseId ? courses.find((item) => item.id === course.courseId) : null;
  const isOverriddenFromCatalog = Boolean(
    savedCatalog &&
    (course.lessonsTotal !== savedCatalog.lessonCount ||
      course.modelsTotal !== savedCatalog.lashModelCount ||
      course.courseName !== savedCatalog.name)
  );
  const canRestoreCatalogDefaults = Boolean(
    linkedCatalog &&
    (draftCourseName.trim() !== linkedCatalog.name ||
      draftLessonsTotal !== linkedCatalog.lessonCount ||
      draftModelsTotal !== linkedCatalog.lashModelCount)
  );
  const willClampLessons = draftLessonsTotal > 0 && course.lessonsDone > draftLessonsTotal;
  const willClampModels = draftModelsTotal > 0 && course.modelsDone > draftModelsTotal;

  const tuitionChanged = canAdjustTuition && draftTuitionTotalVnd !== tuitionTotalVnd;
  const tuitionSaveBlocked = tuitionChanged && (draftTuitionTotalVnd < tuitionPaidVnd || !draftTuitionReason.trim());

  const handleSaveCustomize = async () => {
    const trimmedName = draftCourseName.trim();
    if (!trimmedName || tuitionSaveBlocked) return;
    const ok = await onUpdate({
      ...(canAdjustTuition ? { courseId: draftCourseId, courseName: trimmedName } : {}),
      lessonsTotal: Math.max(0, Math.round(draftLessonsTotal || 0)),
      modelsTotal: Math.max(0, Math.round(draftModelsTotal || 0)),
      ...(canAssignInstructor ? { instructorId: draftInstructorId } : {}),
      expectedStartDate: draftExpectedStartDate ? draftExpectedStartDate.format('YYYY-MM-DD') : null,
      kitPackageNote: draftKitPackageNote.trim() || null,
      handoverNote: draftHandoverNote.trim() || null,
      ...(tuitionChanged
        ? { tuitionTotalVnd: draftTuitionTotalVnd, tuitionAdjustmentReason: draftTuitionReason.trim() }
        : {}),
    });
    if (ok) setEditing(false);
  };

  const deleteTuitionChanged = canAdjustTuition && deleteTuitionTotalVnd !== tuitionTotalVnd;
  const deleteSaveBlocked =
    deleteTuitionChanged && (deleteTuitionTotalVnd < tuitionPaidVnd || !deleteTuitionReason.trim());

  const handleConfirmDeleteWithTuition = async () => {
    if (deleteSaveBlocked) return;
    const ok = await onDelete(
      deleteTuitionChanged
        ? { tuitionTotalVnd: deleteTuitionTotalVnd, tuitionAdjustmentReason: deleteTuitionReason.trim() }
        : undefined
    );
    if (ok) setDeleteModalOpen(false);
  };

  const hasPerCourseMeta = Boolean(course.expectedStartDate || course.kitPackageNote || course.handoverNote);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/50">
      <div className="flex items-start justify-between gap-2 flex-wrap mb-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm">{course.courseName}</span>
            {!course.courseId && (
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                Tùy chỉnh
              </span>
            )}
            {isOverriddenFromCatalog && (
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                Đã tùy chỉnh
              </span>
            )}
            {!canEditCourse && (
              <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <AppIcon icon={Lock} className="w-3 h-3" />
                GV khác phụ trách (chỉ xem)
              </span>
            )}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
            <span>Giáo viên:</span>
            {canEditCourse && canAssignInstructor ? (
              <Select
                size="small"
                className="min-w-[165px]"
                allowClear
                disabled={busy}
                value={course.instructorId ?? undefined}
                placeholder="Chọn Giáo viên"
                options={instructors.map((inst) => ({ value: inst.id, label: inst.displayName }))}
                getPopupContainer={(n) => n.parentElement || document.body}
                onChange={(val) => void onUpdate({ instructorId: val ? Number(val) : null })}
              />
            ) : (
              <strong>{course.instructorName || 'Chưa gán GV'}</strong>
            )}
          </div>
          {hasPerCourseMeta && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-2 flex-wrap tabular-nums">
              {course.expectedStartDate && (
                <span>
                  Nhập học: <strong>{formatShortDate(course.expectedStartDate)}</strong>
                </span>
              )}
              {course.kitPackageNote && (
                <span>
                  · Kit: <strong>{course.kitPackageNote}</strong>
                </span>
              )}
              {course.handoverNote && <span>· Ghi chú: {course.handoverNote}</span>}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {course.status === 'PENDING_TEACHER' && canEditCourse && onConfirmCourse && (
            <Button
              size="small"
              type="primary"
              loading={busy}
              icon={<AppIcon icon={CheckCircle2} className="w-3.5 h-3.5" />}
              onClick={() => void onConfirmCourse()}
            >
              Nhận lớp
            </Button>
          )}
          {canEditCourse ? (
            <Select
              size="small"
              value={course.status}
              disabled={busy}
              className="min-w-[135px]"
              options={STUDENT_STATUS_OPTIONS}
              getPopupContainer={(n) => n.parentElement || document.body}
              onChange={(nextStatus: AcademyStudentStatus) => void onUpdate({ status: nextStatus })}
            />
          ) : (
            <StatusTag status={STUDENT_STATUS_TONES[course.status]} label={STUDENT_STATUS_LABELS[course.status]} />
          )}
          {canEditCourse && (
            <Button
              size="small"
              type={editing ? 'primary' : 'default'}
              ghost={editing}
              disabled={busy}
              icon={<AppIcon icon={SlidersHorizontal} className="w-3.5 h-3.5" />}
              onClick={() => (editing ? setEditing(false) : openEditor())}
            >
              Tùy chỉnh
            </Button>
          )}
        </div>
      </div>

      {editing && canEditCourse && (
        <div className="mb-3 rounded-lg border border-purple-200/80 dark:border-purple-800/70 bg-white dark:bg-slate-950 p-3 flex flex-col gap-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Chọn khóa danh mục (tự điền buổi &amp; mẫu)
              </label>
              <Select
                size="small"
                className="w-full"
                showSearch
                allowClear={canAdjustTuition}
                disabled={!canAdjustTuition}
                optionFilterProp="label"
                placeholder="Chọn khóa để tự điền..."
                value={draftCourseId ?? undefined}
                options={courses.map((c) => ({ value: c.id, label: c.name }))}
                getPopupContainer={(n) => n.parentElement || document.body}
                onChange={(val) => handleCatalogSelect(val ? Number(val) : undefined)}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Tên khóa hiển thị (có thể sửa tay)
              </label>
              <Input
                size="small"
                disabled={!canAdjustTuition}
                value={draftCourseName}
                onChange={(e) => setDraftCourseName(e.target.value)}
                placeholder="Nhập tên khóa học..."
              />
            </div>
          </div>

          {!canAdjustTuition && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Chỉ Admin hoặc Quản lý Academy mới được đổi sang khóa học khác và điều chỉnh học phí.
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Tổng số buổi
              </label>
              <InputNumber
                size="small"
                min={0}
                precision={0}
                className="w-full tabular-nums"
                value={draftLessonsTotal}
                onChange={(val) => setDraftLessonsTotal(typeof val === 'number' ? val : 0)}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Tổng mẫu thật
              </label>
              <InputNumber
                size="small"
                min={0}
                precision={0}
                className="w-full tabular-nums"
                value={draftModelsTotal}
                onChange={(val) => setDraftModelsTotal(typeof val === 'number' ? val : 0)}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Giáo viên phụ trách
              </label>
              <Select
                size="small"
                className="w-full"
                allowClear={canAssignInstructor}
                disabled={!canAssignInstructor}
                placeholder="Chọn Giáo viên"
                value={draftInstructorId ?? undefined}
                options={instructors.map((inst) => ({ value: inst.id, label: inst.displayName }))}
                getPopupContainer={(n) => n.parentElement || document.body}
                onChange={(val) => setDraftInstructorId(val ? Number(val) : null)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Ngày nhập học dự kiến
              </label>
              <DatePicker
                size="small"
                className="w-full"
                format="DD/MM/YYYY"
                value={draftExpectedStartDate}
                onChange={setDraftExpectedStartDate}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Gói Kit / Mẫu
              </label>
              <Input
                size="small"
                value={draftKitPackageNote}
                onChange={(e) => setDraftKitPackageNote(e.target.value)}
                placeholder="VD: Đủ cốp + 6 mẫu"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Ghi chú khóa
              </label>
              <Input
                size="small"
                value={draftHandoverNote}
                onChange={(e) => setDraftHandoverNote(e.target.value)}
                placeholder="Lịch học, lưu ý tay nghề..."
              />
            </div>
          </div>

          {canRestoreCatalogDefaults && linkedCatalog && (
            <div>
              <Button
                size="small"
                type="link"
                className="px-0 h-auto text-xs"
                icon={<AppIcon icon={RotateCcw} className="w-3 h-3" />}
                onClick={() => {
                  setDraftCourseName(linkedCatalog.name);
                  setDraftLessonsTotal(linkedCatalog.lessonCount);
                  setDraftModelsTotal(linkedCatalog.lashModelCount);
                }}
              >
                Khôi phục mặc định khóa ({linkedCatalog.lessonCount} buổi · {linkedCatalog.lashModelCount} mẫu)
              </Button>
            </div>
          )}

          {(willClampLessons || willClampModels) && (
            <div className="text-[11px] text-amber-600 dark:text-amber-400 tabular-nums">
              Lưu ý: Số đã hoàn thành hiện tại ({course.lessonsDone} buổi · {course.modelsDone} mẫu) sẽ tự điều chỉnh
              không vượt quá tổng mới.
            </div>
          )}

          {canAdjustTuition && (
            <StudentTuitionFields
              currentTotalVnd={tuitionTotalVnd}
              paidVnd={tuitionPaidVnd}
              value={draftTuitionTotalVnd}
              onChange={setDraftTuitionTotalVnd}
              reason={draftTuitionReason}
              onReasonChange={setDraftTuitionReason}
              suggestedVnd={rawSuggestedTuitionVnd}
              suggestedLabel="Áp giá khóa mới"
              disabled={busy}
            />
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            {canDelete ? (
              canAdjustTuition ? (
                <Button
                  size="small"
                  danger
                  type="text"
                  disabled={busy}
                  icon={<AppIcon icon={Trash2} className="w-3.5 h-3.5" />}
                  onClick={openDeleteModal}
                >
                  Xóa khóa
                </Button>
              ) : (
                <Popconfirm
                  title="Xóa khóa học này khỏi hồ sơ học viên?"
                  description="Lịch sử nhật ký cũ vẫn được giữ lại."
                  okText="Xóa khóa"
                  cancelText="Hủy"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => void onDelete()}
                >
                  <Button
                    size="small"
                    danger
                    type="text"
                    disabled={busy}
                    icon={<AppIcon icon={Trash2} className="w-3.5 h-3.5" />}
                  >
                    Xóa khóa
                  </Button>
                </Popconfirm>
              )
            ) : (
              <Tooltip title="Học viên phải có ít nhất 1 khóa học.">
                <span>
                  <Button
                    size="small"
                    danger
                    type="text"
                    disabled
                    icon={<AppIcon icon={Trash2} className="w-3.5 h-3.5" />}
                  >
                    Xóa khóa
                  </Button>
                </span>
              </Tooltip>
            )}

            <div className="flex items-center gap-2">
              <Button size="small" disabled={busy} onClick={() => setEditing(false)}>
                Hủy
              </Button>
              <Button
                size="small"
                type="primary"
                loading={busy}
                disabled={!draftCourseName.trim() || tuitionSaveBlocked}
                onClick={() => void handleSaveCustomize()}
              >
                Lưu tùy chỉnh
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap tabular-nums">
        <StudentCourseProgressStepper
          label="Buổi học:"
          unitLabel="buổi"
          done={course.lessonsDone}
          total={course.lessonsTotal}
          busy={busy || !canEditCourse}
          primaryPlus
          onCommit={(nextDone) => onUpdate({ lessonsDone: nextDone })}
        />
        <StudentCourseProgressStepper
          label="Mẫu thật:"
          unitLabel="mẫu"
          done={course.modelsDone}
          total={course.modelsTotal}
          busy={busy || !canEditCourse}
          onCommit={(nextDone) => onUpdate({ modelsDone: nextDone })}
        />
      </div>

      <AdaptiveModal
        intent="confirm"
        open={deleteModalOpen}
        zIndex={1100}
        title={`Xóa khóa "${course.courseName}"?`}
        onCancel={() => setDeleteModalOpen(false)}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button disabled={busy} onClick={() => setDeleteModalOpen(false)}>
              Hủy
            </Button>
            <Button
              danger
              type="primary"
              loading={busy}
              disabled={deleteSaveBlocked}
              onClick={() => void handleConfirmDeleteWithTuition()}
            >
              Xác nhận xóa khóa
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            Lịch sử nhật ký cũ vẫn được giữ lại. Bạn có thể cập nhật lại tổng học phí ngay khi xóa khóa này.
          </div>
          <StudentTuitionFields
            currentTotalVnd={tuitionTotalVnd}
            paidVnd={tuitionPaidVnd}
            value={deleteTuitionTotalVnd}
            onChange={setDeleteTuitionTotalVnd}
            reason={deleteTuitionReason}
            onReasonChange={setDeleteTuitionReason}
            suggestedVnd={deleteSuggestedRawVnd}
            suggestedLabel="Trừ giá khóa đã xóa"
            disabled={busy}
          />
        </div>
      </AdaptiveModal>
    </div>
  );
}
