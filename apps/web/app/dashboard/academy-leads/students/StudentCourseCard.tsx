'use client';

import React from 'react';
import { Button, DatePicker, Input, InputNumber, Popconfirm, Select, Tooltip } from 'antd';
import dayjs from 'dayjs';
import { CheckCheck, CheckCircle2, Lock, Minus, Plus, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react';
import type {
  AcademyCourse,
  AcademyStudentCourseItem,
  AcademyStudentStatus,
  AcademyTalentInstructor,
  UpdateAcademyStudentCourseRequest,
} from '@mos-lab/shared';
import { AppIcon, StatusTag } from '~/components/ui';
import { STUDENT_STATUS_LABELS, STUDENT_STATUS_OPTIONS, STUDENT_STATUS_TONES, formatShortDate } from './student-utils';

interface ProgressStepperProps {
  label: string;
  unitLabel: string;
  done: number;
  total: number;
  busy: boolean;
  primaryPlus?: boolean;
  onCommit: (nextDone: number) => Promise<boolean> | void;
}

function ProgressStepper({ label, unitLabel, done, total, busy, primaryPlus = false, onCommit }: ProgressStepperProps) {
  const [draftValue, setDraftValue] = React.useState<number | null>(done);

  React.useEffect(() => {
    setDraftValue(done);
  }, [done]);

  const clampValue = (value: number) => {
    const rounded = Math.round(value);
    return Math.max(0, total > 0 ? Math.min(total, rounded) : rounded);
  };

  const commitDraft = () => {
    if (draftValue === null || !Number.isFinite(draftValue)) {
      setDraftValue(done);
      return;
    }
    const next = clampValue(draftValue);
    setDraftValue(next);
    if (next !== done) {
      void onCommit(next);
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs tabular-nums">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <Button
        size="small"
        type="text"
        disabled={busy || done <= 0}
        icon={<AppIcon icon={Minus} className="w-3 h-3" />}
        onClick={() => void onCommit(Math.max(0, done - 1))}
      />
      <InputNumber
        size="small"
        min={0}
        max={total > 0 ? total : undefined}
        precision={0}
        controls={false}
        disabled={busy}
        value={draftValue}
        aria-label={`${label} đã hoàn thành`}
        className="w-12 text-center tabular-nums"
        onChange={(val) => setDraftValue(typeof val === 'number' ? val : null)}
        onBlur={commitDraft}
        onPressEnter={commitDraft}
      />
      <strong className="text-slate-600 dark:text-slate-300">/ {total}</strong>
      <Button
        size="small"
        type={primaryPlus ? 'primary' : 'default'}
        disabled={busy || (total > 0 && done >= total)}
        icon={<AppIcon icon={Plus} className="w-3 h-3" />}
        onClick={() => void onCommit(clampValue(done + 1))}
      >
        1 {unitLabel}
      </Button>
      {total > 0 && done < total && (
        <Tooltip title={`Đánh dấu hoàn thành hết (${total}/${total} ${unitLabel})`}>
          <Button
            size="small"
            type="text"
            disabled={busy}
            className="text-emerald-600 dark:text-emerald-400 px-1.5"
            icon={<AppIcon icon={CheckCheck} className="w-3.5 h-3.5" />}
            onClick={() => void onCommit(total)}
          >
            Đủ
          </Button>
        </Tooltip>
      )}
    </div>
  );
}

export interface StudentCourseCardProps {
  course: AcademyStudentCourseItem;
  courses: AcademyCourse[];
  instructors: AcademyTalentInstructor[];
  canEditCourse: boolean;
  canAssignInstructor: boolean;
  canDelete: boolean;
  busy: boolean;
  onUpdate: (patch: UpdateAcademyStudentCourseRequest) => Promise<boolean>;
  onConfirmCourse?: () => Promise<boolean>;
  onDelete: () => Promise<boolean>;
}

export function StudentCourseCard({
  course,
  courses,
  instructors,
  canEditCourse,
  canAssignInstructor,
  canDelete,
  busy,
  onUpdate,
  onConfirmCourse,
  onDelete,
}: StudentCourseCardProps) {
  const [editing, setEditing] = React.useState(false);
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

  const openEditor = () => {
    setDraftCourseId(course.courseId);
    setDraftCourseName(course.courseName);
    setDraftLessonsTotal(course.lessonsTotal);
    setDraftModelsTotal(course.modelsTotal);
    setDraftInstructorId(course.instructorId);
    setDraftExpectedStartDate(course.expectedStartDate ? dayjs(course.expectedStartDate) : null);
    setDraftKitPackageNote(course.kitPackageNote || '');
    setDraftHandoverNote(course.handoverNote || '');
    setEditing(true);
  };

  const handleCatalogSelect = (nextId: number | undefined) => {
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

  const handleSaveCustomize = async () => {
    const trimmedName = draftCourseName.trim();
    if (!trimmedName) return;
    const ok = await onUpdate({
      courseId: draftCourseId,
      courseName: trimmedName,
      lessonsTotal: Math.max(0, Math.round(draftLessonsTotal || 0)),
      modelsTotal: Math.max(0, Math.round(draftModelsTotal || 0)),
      ...(canAssignInstructor ? { instructorId: draftInstructorId } : {}),
      expectedStartDate: draftExpectedStartDate ? draftExpectedStartDate.format('YYYY-MM-DD') : null,
      kitPackageNote: draftKitPackageNote.trim() || null,
      handoverNote: draftHandoverNote.trim() || null,
    });
    if (ok) setEditing(false);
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
                allowClear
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
                value={draftCourseName}
                onChange={(e) => setDraftCourseName(e.target.value)}
                placeholder="Nhập tên khóa học..."
              />
            </div>
          </div>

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

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            {canDelete ? (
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
                disabled={!draftCourseName.trim()}
                onClick={() => void handleSaveCustomize()}
              >
                Lưu tùy chỉnh
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap tabular-nums">
        <ProgressStepper
          label="Buổi học:"
          unitLabel="buổi"
          done={course.lessonsDone}
          total={course.lessonsTotal}
          busy={busy || !canEditCourse}
          primaryPlus
          onCommit={(nextDone) => onUpdate({ lessonsDone: nextDone })}
        />
        <ProgressStepper
          label="Mẫu thật:"
          unitLabel="mẫu"
          done={course.modelsDone}
          total={course.modelsTotal}
          busy={busy || !canEditCourse}
          onCommit={(nextDone) => onUpdate({ modelsDone: nextDone })}
        />
      </div>
    </div>
  );
}
