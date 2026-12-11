'use client';

import React from 'react';
import { Button } from 'antd';
import type { AcademyCourse, AcademyStudentDetail } from '@mos-lab/shared';
import { AdaptiveModal } from '~/components/ui';
import { StudentTuitionFields } from './StudentTuitionFields';
import { getCatalogCoursePrice } from './student-utils';

export interface StudentTuitionAdjustModalProps {
  open: boolean;
  student: AcademyStudentDetail | null;
  courses: AcademyCourse[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (dto: { tuitionTotalVnd: number; tuitionAdjustmentReason: string }) => Promise<boolean>;
}

export function StudentTuitionAdjustModal({
  open,
  student,
  courses,
  busy,
  onClose,
  onSubmit,
}: StudentTuitionAdjustModalProps) {
  const [draftTotalVnd, setDraftTotalVnd] = React.useState(0);
  const [reason, setReason] = React.useState('');

  React.useEffect(() => {
    if (open && student) {
      setDraftTotalVnd(student.tuitionTotalVnd);
      setReason('');
    }
  }, [open, student]);

  const catalogReferenceVnd = React.useMemo(() => {
    if (!student) return undefined;
    let sum = 0;
    let hasCatalogMatch = false;
    for (const sc of student.courses) {
      const matched = sc.courseId ? courses.find((c) => c.id === sc.courseId) : null;
      const price = getCatalogCoursePrice(matched);
      if (price > 0) {
        sum += price;
        hasCatalogMatch = true;
      }
    }
    return hasCatalogMatch ? sum : undefined;
  }, [courses, student]);

  const isChanged = Boolean(student && draftTotalVnd !== student.tuitionTotalVnd);
  const canSave = Boolean(student && isChanged && draftTotalVnd >= student.tuitionPaidVnd && reason.trim().length > 0);

  const handleSave = async () => {
    if (!canSave) return;
    const ok = await onSubmit({
      tuitionTotalVnd: draftTotalVnd,
      tuitionAdjustmentReason: reason.trim(),
    });
    if (ok) onClose();
  };

  return (
    <AdaptiveModal
      intent="form"
      open={open}
      zIndex={1100}
      title={student ? `Điều chỉnh học phí · ${student.name}` : 'Điều chỉnh học phí'}
      onCancel={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button type="primary" loading={busy} disabled={!canSave} onClick={() => void handleSave()}>
            Lưu học phí mới
          </Button>
        </div>
      }
    >
      {student && (
        <div className="flex flex-col gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            Các khóa hiện tại: <strong>{student.courses.map((c) => c.courseName).join(', ')}</strong>
          </div>
          <StudentTuitionFields
            currentTotalVnd={student.tuitionTotalVnd}
            paidVnd={student.tuitionPaidVnd}
            value={draftTotalVnd}
            onChange={setDraftTotalVnd}
            reason={reason}
            onReasonChange={setReason}
            suggestedVnd={catalogReferenceVnd}
            suggestedLabel="Áp giá khóa hiện tại"
            disabled={busy}
          />
        </div>
      )}
    </AdaptiveModal>
  );
}
