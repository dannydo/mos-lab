'use client';

import React from 'react';
import { Button, DatePicker, Input, InputNumber, Select } from 'antd';
import type dayjs from 'dayjs';
import { Plus } from 'lucide-react';
import type { AcademyCourse, AcademyTalentInstructor, CreateAcademyStudentCourseRequest } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';
import { StudentTuitionFields } from './StudentTuitionFields';
import { getCatalogCoursePrice } from './student-utils';

export interface StudentAddCoursePanelProps {
  courses: AcademyCourse[];
  instructors: AcademyTalentInstructor[];
  canAssignInstructor?: boolean;
  canAdjustTuition?: boolean;
  tuitionTotalVnd?: number;
  tuitionPaidVnd?: number;
  defaultInstructorId?: number | null;
  busy: boolean;
  onSubmit: (dto: CreateAcademyStudentCourseRequest) => Promise<boolean>;
  onCancel: () => void;
}

export function StudentAddCoursePanel({
  courses,
  instructors,
  canAssignInstructor = true,
  canAdjustTuition = false,
  tuitionTotalVnd = 0,
  tuitionPaidVnd = 0,
  defaultInstructorId = null,
  busy,
  onSubmit,
  onCancel,
}: StudentAddCoursePanelProps) {
  const defaultCourse = courses[0] ?? null;
  const defaultAddedPrice = getCatalogCoursePrice(defaultCourse);
  const [courseId, setCourseId] = React.useState<number | null>(defaultCourse?.id ?? null);
  const [courseName, setCourseName] = React.useState(defaultCourse?.name ?? '');
  const [instructorId, setInstructorId] = React.useState<number | null>(
    defaultInstructorId ?? instructors[0]?.id ?? null
  );
  const [lessonsTotal, setLessonsTotal] = React.useState<number>(defaultCourse?.lessonCount ?? 0);
  const [lessonsDone, setLessonsDone] = React.useState<number>(0);
  const [modelsTotal, setModelsTotal] = React.useState<number>(defaultCourse?.lashModelCount ?? 0);
  const [modelsDone, setModelsDone] = React.useState<number>(0);
  const [expectedStartDate, setExpectedStartDate] = React.useState<dayjs.Dayjs | null>(null);
  const [kitPackageNote, setKitPackageNote] = React.useState('');
  const [handoverNote, setHandoverNote] = React.useState('');
  const [draftTuitionTotalVnd, setDraftTuitionTotalVnd] = React.useState<number>(
    defaultAddedPrice > 0 ? Math.max(tuitionPaidVnd, tuitionTotalVnd + defaultAddedPrice) : tuitionTotalVnd
  );
  const [draftTuitionReason, setDraftTuitionReason] = React.useState('');
  const [suggestedTuitionVnd, setSuggestedTuitionVnd] = React.useState<number | undefined>(
    defaultAddedPrice > 0 ? tuitionTotalVnd + defaultAddedPrice : undefined
  );

  const handleSelectCourse = (nextId: number | undefined) => {
    if (!nextId) {
      setCourseId(null);
      setSuggestedTuitionVnd(undefined);
      return;
    }
    const found = courses.find((item) => item.id === Number(nextId));
    if (!found) return;
    setCourseId(found.id);
    setCourseName(found.name);
    setLessonsTotal(found.lessonCount);
    setModelsTotal(found.lashModelCount);
    const addedPrice = getCatalogCoursePrice(found);
    if (canAdjustTuition && addedPrice > 0) {
      const nextSuggested = tuitionTotalVnd + addedPrice;
      setSuggestedTuitionVnd(nextSuggested);
      setDraftTuitionTotalVnd(Math.max(tuitionPaidVnd, nextSuggested));
    }
    if (found.lessonCount > 0 && lessonsDone > found.lessonCount) {
      setLessonsDone(found.lessonCount);
    }
    if (found.lashModelCount > 0 && modelsDone > found.lashModelCount) {
      setModelsDone(found.lashModelCount);
    }
  };

  const tuitionChanged = canAdjustTuition && draftTuitionTotalVnd !== tuitionTotalVnd;
  const tuitionSaveBlocked = tuitionChanged && (draftTuitionTotalVnd < tuitionPaidVnd || !draftTuitionReason.trim());

  const handleSubmit = async () => {
    const trimmedName = courseName.trim();
    if (!trimmedName || tuitionSaveBlocked) return;
    const ok = await onSubmit({
      courseId,
      courseName: trimmedName,
      instructorId,
      lessonsTotal: Math.max(0, Math.round(lessonsTotal || 0)),
      lessonsDone: Math.max(0, Math.round(lessonsDone || 0)),
      modelsTotal: Math.max(0, Math.round(modelsTotal || 0)),
      modelsDone: Math.max(0, Math.round(modelsDone || 0)),
      expectedStartDate: expectedStartDate ? expectedStartDate.format('YYYY-MM-DD') : null,
      kitPackageNote: kitPackageNote.trim() || null,
      handoverNote: handoverNote.trim() || null,
      ...(tuitionChanged
        ? { tuitionTotalVnd: draftTuitionTotalVnd, tuitionAdjustmentReason: draftTuitionReason.trim() }
        : {}),
    });
    if (ok) onCancel();
  };

  return (
    <div className="mb-2.5 rounded-xl border border-purple-300/80 dark:border-purple-800/70 bg-purple-50/50 dark:bg-purple-950/20 p-3 flex flex-col gap-2.5">
      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Thêm khóa học mới cho học viên</div>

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
            placeholder="Chọn khóa học hoặc bỏ trống để nhập tay..."
            value={courseId ?? undefined}
            options={courses.map((c) => ({ value: c.id, label: c.name }))}
            getPopupContainer={(n) => n.parentElement || document.body}
            onChange={(val) => handleSelectCourse(val ? Number(val) : undefined)}
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
            Tên khóa học
          </label>
          <Input
            size="small"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            placeholder="VD: Nối Mi 1-1 Kèm Riêng..."
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Tổng buổi</label>
          <InputNumber
            size="small"
            min={0}
            precision={0}
            className="w-full tabular-nums"
            value={lessonsTotal}
            onChange={(val) => {
              const nextTotal = typeof val === 'number' ? Math.max(0, Math.round(val)) : 0;
              setLessonsTotal(nextTotal);
              if (nextTotal > 0 && lessonsDone > nextTotal) setLessonsDone(nextTotal);
            }}
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Đã học</label>
          <InputNumber
            size="small"
            min={0}
            max={lessonsTotal > 0 ? lessonsTotal : undefined}
            precision={0}
            className="w-full tabular-nums"
            value={lessonsDone}
            onChange={(val) => setLessonsDone(typeof val === 'number' ? Math.max(0, Math.round(val)) : 0)}
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Tổng mẫu</label>
          <InputNumber
            size="small"
            min={0}
            precision={0}
            className="w-full tabular-nums"
            value={modelsTotal}
            onChange={(val) => {
              const nextTotal = typeof val === 'number' ? Math.max(0, Math.round(val)) : 0;
              setModelsTotal(nextTotal);
              if (nextTotal > 0 && modelsDone > nextTotal) setModelsDone(nextTotal);
            }}
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Mẫu đã làm</label>
          <InputNumber
            size="small"
            min={0}
            max={modelsTotal > 0 ? modelsTotal : undefined}
            precision={0}
            className="w-full tabular-nums"
            value={modelsDone}
            onChange={(val) => setModelsDone(typeof val === 'number' ? Math.max(0, Math.round(val)) : 0)}
          />
        </div>

        <div className="col-span-2 sm:col-span-1">
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Giáo viên</label>
          <Select
            size="small"
            className="w-full"
            allowClear={canAssignInstructor}
            disabled={!canAssignInstructor}
            placeholder="Chọn GV"
            value={instructorId ?? undefined}
            options={instructors.map((inst) => ({ value: inst.id, label: inst.displayName }))}
            getPopupContainer={(n) => n.parentElement || document.body}
            onChange={(val) => setInstructorId(val ? Number(val) : null)}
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
            value={expectedStartDate}
            onChange={setExpectedStartDate}
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
            Gói Kit / Mẫu
          </label>
          <Input
            size="small"
            value={kitPackageNote}
            onChange={(e) => setKitPackageNote(e.target.value)}
            placeholder="VD: Đủ cốp + 6 mẫu"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
            Ghi chú khóa
          </label>
          <Input
            size="small"
            value={handoverNote}
            onChange={(e) => setHandoverNote(e.target.value)}
            placeholder="Lưu ý tay nghề, lịch học..."
          />
        </div>
      </div>

      {canAdjustTuition && (
        <StudentTuitionFields
          currentTotalVnd={tuitionTotalVnd}
          paidVnd={tuitionPaidVnd}
          value={draftTuitionTotalVnd}
          onChange={setDraftTuitionTotalVnd}
          reason={draftTuitionReason}
          onReasonChange={setDraftTuitionReason}
          suggestedVnd={suggestedTuitionVnd}
          suggestedLabel="Cộng thêm giá khóa mới"
          disabled={busy}
        />
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button size="small" disabled={busy} onClick={onCancel}>
          Hủy
        </Button>
        <Button
          size="small"
          type="primary"
          loading={busy}
          disabled={!courseName.trim() || tuitionSaveBlocked}
          icon={<AppIcon icon={Plus} className="w-3.5 h-3.5" />}
          onClick={() => void handleSubmit()}
        >
          Thêm khóa
        </Button>
      </div>
    </div>
  );
}
