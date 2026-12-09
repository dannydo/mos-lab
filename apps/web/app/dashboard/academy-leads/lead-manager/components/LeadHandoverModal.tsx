'use client';

import React from 'react';
import { Button, DatePicker, Input, InputNumber, Select, message } from 'antd';
import dayjs from 'dayjs';
import { Plus, Trash2, UserCheck } from 'lucide-react';
import type { AcademyCourse, AcademyLead, AcademyTalentInstructor } from '@mos-lab/shared';
import { AdaptiveModal, AppIcon, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { formatVND } from '~/lib/format-utils';

interface DraftCourseRow {
  key: string;
  courseId: number | null;
  courseName: string;
  instructorId: number | null;
  lessonsTotal: number;
  modelsTotal: number;
}

export interface LeadHandoverModalProps {
  open: boolean;
  lead: AcademyLead | null;
  courses: AcademyCourse[];
  instructors: AcademyTalentInstructor[];
  onClose: () => void;
  onSuccess: (studentId: number) => Promise<void> | void;
}

export function LeadHandoverModal({ open, lead, courses, instructors, onClose, onSuccess }: LeadHandoverModalProps) {
  const [rows, setRows] = React.useState<DraftCourseRow[]>([]);
  const [expectedStartDate, setExpectedStartDate] = React.useState<dayjs.Dayjs | null>(dayjs().add(2, 'day'));
  const [kitPackageNote, setKitPackageNote] = React.useState('');
  const [handoverNote, setHandoverNote] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!open || !lead) return;
    const fromAssessment = lead.latestAssessmentCourses || [];
    if (fromAssessment.length > 0) {
      setRows(
        fromAssessment.map((item, idx) => ({
          key: `assess-${idx}-${item.courseId ?? item.courseName}`,
          courseId: item.courseId,
          courseName: item.courseName,
          instructorId: item.instructorId ?? instructors[0]?.id ?? null,
          lessonsTotal: item.lessonCount,
          modelsTotal: item.lashModelCount,
        }))
      );
    } else {
      const matched = courses.find((c) => c.name === lead.course) || courses[0];
      setRows([
        {
          key: `init-${Date.now()}`,
          courseId: matched?.id ?? null,
          courseName: matched?.name || lead.course || 'Khóa học Academy',
          instructorId: instructors[0]?.id ?? null,
          lessonsTotal: matched?.lessonCount ?? 0,
          modelsTotal: matched?.lashModelCount ?? 0,
        },
      ]);
    }
    setExpectedStartDate(dayjs().add(2, 'day'));
    setKitPackageNote('');
    setHandoverNote(lead.note || '');
  }, [courses, instructors, lead, open]);

  if (!lead) return null;

  const handleSelectCourse = (key: string, courseId: number) => {
    const found = courses.find((c) => c.id === courseId);
    if (!found) return;
    setRows((prev) =>
      prev.map((row) =>
        row.key === key
          ? {
              ...row,
              courseId: found.id,
              courseName: found.name,
              lessonsTotal: found.lessonCount,
              modelsTotal: found.lashModelCount,
            }
          : row
      )
    );
  };

  const handleAddCourseRow = () => {
    const fallback = courses[0];
    setRows((prev) => [
      ...prev,
      {
        key: `extra-${Date.now()}`,
        courseId: fallback?.id ?? null,
        courseName: fallback?.name || 'Khóa học Academy',
        instructorId: instructors[0]?.id ?? null,
        lessonsTotal: fallback?.lessonCount ?? 0,
        modelsTotal: fallback?.lashModelCount ?? 0,
      },
    ]);
  };

  const isAddWave = Boolean(lead.studentId);

  const handleSubmit = async () => {
    if (rows.length === 0) {
      message.warning('Vui lòng chọn ít nhất một khóa học để bàn giao.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.academySales.handoverLead(lead.id, {
        expectedStartDate: expectedStartDate ? expectedStartDate.format('YYYY-MM-DD') : null,
        handoverNote: handoverNote.trim() || null,
        kitPackageNote: kitPackageNote.trim() || null,
        talentScoreSummary: lead.latestAssessmentScoreSummary || null,
        sourceAssessmentId: lead.latestAssessmentId ?? null,
        courses: rows.map((r) => ({
          courseId: r.courseId,
          courseName: r.courseName,
          instructorId: r.instructorId,
          lessonsTotal: r.lessonsTotal,
          modelsTotal: r.modelsTotal,
        })),
      });
      message.success(
        isAddWave
          ? `Đã bàn giao thêm khóa cho học viên ${lead.name}.`
          : `Đã bàn giao ${lead.name} sang Học viên (Chờ GV nhận lớp).`
      );
      if (res.data) await onSuccess(res.data.id);
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Không thể bàn giao học viên.');
    } finally {
      setSubmitting(false);
    }
  };

  const paid = lead.confirmedPaidVnd ?? lead.revenueVnd ?? 0;

  return (
    <AdaptiveModal
      intent="form"
      open={open}
      onCancel={onClose}
      title={
        isAddWave ? `Bàn giao thêm khóa cho Học viên · ${lead.name}` : `Bàn giao Học viên cho Giáo viên · ${lead.name}`
      }
      zIndex={1050}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onClose}>Hủy</Button>
          <Button
            type="primary"
            loading={submitting}
            icon={<AppIcon icon={UserCheck} className="w-4 h-4" />}
            onClick={() => void handleSubmit()}
          >
            {isAddWave ? 'Xác nhận bàn giao thêm khóa' : 'Xác nhận bàn giao cho Giáo viên'}
          </Button>
        </div>
      }
    >
      <div className="rounded-xl border border-amber-300/60 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 mb-4 text-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
          <strong className="text-slate-800 dark:text-slate-100">Thông tin tài chính &amp; Tố Chất đã xác nhận</strong>
          <StatusTag status="success" label={`Đã thu ${formatVND(paid)}`} />
        </div>
        <div className="text-slate-600 dark:text-slate-300 tabular-nums">
          {lead.latestAssessmentTotalVnd ? `Tổng học phí: ${formatVND(lead.latestAssessmentTotalVnd)} · ` : ''}
          {lead.latestAssessmentScoreSummary
            ? `Tố Chất: ${lead.latestAssessmentScoreSummary}`
            : 'Đã đủ điều kiện bàn giao'}
        </div>
        {isAddWave && (
          <div className="text-purple-700 dark:text-purple-300 mt-1.5 font-medium">
            Học viên đã có hồ sơ lớp học. Các khóa mới sẽ được gộp vào hồ sơ hiện tại và cộng dồn học phí, không tạo
            trùng học viên.
          </div>
        )}
      </div>

      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Phân công Giáo viên theo từng khóa ({rows.length})
        </span>
        {courses.length > 0 && (
          <Button size="small" icon={<AppIcon icon={Plus} className="w-3.5 h-3.5" />} onClick={handleAddCourseRow}>
            Thêm khóa (Combo)
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2 mb-4">
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50"
          >
            <div className="flex-1 min-w-0">
              {courses.length > 0 ? (
                <Select
                  size="small"
                  className="w-full"
                  showSearch
                  optionFilterProp="label"
                  value={row.courseId ?? undefined}
                  placeholder={row.courseName}
                  onChange={(val) => handleSelectCourse(row.key, Number(val))}
                  options={courses.map((c) => ({ value: c.id, label: c.name }))}
                  getPopupContainer={(n) => n.parentElement || document.body}
                />
              ) : (
                <Input
                  size="small"
                  value={row.courseName}
                  onChange={(e) =>
                    setRows((prev) => prev.map((r) => (r.key === row.key ? { ...r, courseName: e.target.value } : r)))
                  }
                />
              )}
              <div className="flex items-center gap-3 flex-wrap mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <label className="inline-flex items-center gap-1.5">
                  <span>Buổi:</span>
                  <InputNumber
                    size="small"
                    min={0}
                    precision={0}
                    className="w-20 tabular-nums"
                    value={row.lessonsTotal}
                    onChange={(val) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.key === row.key
                            ? { ...r, lessonsTotal: typeof val === 'number' ? Math.max(0, Math.round(val)) : 0 }
                            : r
                        )
                      )
                    }
                  />
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <span>Mẫu:</span>
                  <InputNumber
                    size="small"
                    min={0}
                    precision={0}
                    className="w-20 tabular-nums"
                    value={row.modelsTotal}
                    onChange={(val) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.key === row.key
                            ? { ...r, modelsTotal: typeof val === 'number' ? Math.max(0, Math.round(val)) : 0 }
                            : r
                        )
                      )
                    }
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:w-52">
              <Select
                size="small"
                className="flex-1"
                allowClear
                placeholder="Chọn Giáo viên"
                value={row.instructorId ?? undefined}
                onChange={(val) =>
                  setRows((prev) =>
                    prev.map((r) => (r.key === row.key ? { ...r, instructorId: val ? Number(val) : null } : r))
                  )
                }
                options={instructors.map((inst) => ({ value: inst.id, label: inst.displayName }))}
                getPopupContainer={(n) => n.parentElement || document.body}
              />
              {rows.length > 1 && (
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<AppIcon icon={Trash2} className="w-3.5 h-3.5" />}
                  onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Ngày nhập học dự kiến
          </label>
          <DatePicker
            className="w-full"
            format="DD/MM/YYYY"
            value={expectedStartDate}
            onChange={setExpectedStartDate}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Gói Kit / Mẫu bàn giao
          </label>
          <Input
            value={kitPackageNote}
            onChange={(e) => setKitPackageNote(e.target.value)}
            placeholder="VD: Đủ cốp + 6 mẫu thực hành"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
          Ghi chú bàn giao gửi Giáo viên
        </label>
        <Input.TextArea
          rows={3}
          value={handoverNote}
          onChange={(e) => setHandoverNote(e.target.value)}
          placeholder="Lịch học mong muốn, lưu ý tay nghề, ngày bay (nếu có)..."
        />
      </div>
    </AdaptiveModal>
  );
}
