'use client';

import { Avatar, Button } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { CheckCircle2, Plane } from 'lucide-react';
import type { AcademyStudent } from '@mos-lab/shared';
import { AppIcon, CopyPhoneButton, StatusTag } from '~/components/ui';
import { formatVND } from '~/lib/format-utils';
import { mapTaxonomyToneToStatus } from '../lead-manager/components/LeadTaxonomyConfigModal';
import { STUDENT_STATUS_LABELS, STUDENT_STATUS_TONES, formatShortDate } from './student-utils';

export function studentMobileCard(
  student: AcademyStudent,
  onOpen: (student: AcademyStudent) => void,
  onConfirmHandover: (student: AcademyStudent) => Promise<void>
) {
  return (
    <article className="w-full rounded-xl border border-inherit p-3 text-left">
      <button type="button" className="w-full text-left" onClick={() => onOpen(student)}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <strong>{student.name}</strong>
            <div className="mt-1 flex items-center gap-1 text-xs opacity-70 tabular-nums">
              <span>{student.phone || 'Chưa có SĐT'}</span>
              {student.phone && <CopyPhoneButton phone={student.phone} size="xs" as="span" />}
            </div>
          </div>
          <StatusTag status={STUDENT_STATUS_TONES[student.status]} label={STUDENT_STATUS_LABELS[student.status]} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {student.courses.map((course) => (
            <StatusTag
              key={course.id}
              status="processing"
              label={`${course.courseName}${course.instructorName ? ` · ${course.instructorName}` : ''}`}
            />
          ))}
        </div>
        <div className="mt-2 text-xs opacity-75 tabular-nums">
          Buổi: {student.totalLessonsDone}/{student.totalLessonsTotal} · Mẫu: {student.totalModelsDone}/
          {student.totalModelsTotal}
        </div>
      </button>
      {student.courses.some((c) => c.status === 'PENDING_TEACHER') && (
        <div className="mt-2.5 pt-2 border-t border-inherit">
          <Button
            size="small"
            type="primary"
            icon={<AppIcon icon={CheckCircle2} />}
            onClick={() => void onConfirmHandover(student)}
          >
            Xác nhận nhận lớp
          </Button>
        </div>
      )}
    </article>
  );
}

export function buildStudentColumns({
  confirmingId,
  onOpenStudent,
  onConfirmHandover,
}: {
  confirmingId: number | null;
  onOpenStudent: (student: AcademyStudent) => void;
  onConfirmHandover: (student: AcademyStudent) => Promise<void>;
}): ColumnsType<AcademyStudent> {
  return [
    {
      key: 'student',
      title: 'Học viên',
      width: 245,
      render: (_, student) => (
        <div className="flex items-start gap-2.5">
          <Avatar
            size={34}
            src={student.avatarUrl}
            className="shrink-0 font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-200 dark:border-purple-800"
          >
            {student.name ? student.name.charAt(0).toUpperCase() : 'H'}
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-sm truncate">{student.name}</div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              <span>{student.phone || 'Chưa có SĐT'}</span>
              {student.phone && (
                <span onClick={(e) => e.stopPropagation()}>
                  <CopyPhoneButton phone={student.phone} size="xs" as="span" />
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 flex-wrap mt-1">
              {student.leadCategory && (
                <StatusTag
                  status={mapTaxonomyToneToStatus(student.leadCategory.tone)}
                  label={student.leadCategory.name}
                />
              )}
              {student.flightDate && (
                <StatusTag
                  status="purple"
                  icon={<AppIcon icon={Plane} className="w-2.5 h-2.5" />}
                  label={`Bay ${formatShortDate(student.flightDate)}`}
                />
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'courses',
      title: 'Khóa học & Giáo viên đứng lớp',
      width: 280,
      render: (_, student) => (
        <div className="flex flex-col gap-1">
          {student.courses.map((course) => (
            <div key={course.id} className="flex items-center gap-1.5 flex-wrap">
              <StatusTag status={STUDENT_STATUS_TONES[course.status]} label={course.courseName} />
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {course.instructorName || 'Chưa gán GV'}
              </span>
            </div>
          ))}
        </div>
      ),
    },
    {
      key: 'status',
      title: 'Trạng thái',
      width: 135,
      render: (_, student) => (
        <StatusTag status={STUDENT_STATUS_TONES[student.status]} label={STUDENT_STATUS_LABELS[student.status]} />
      ),
    },
    {
      key: 'progress',
      title: 'Tiến độ (Buổi · Mẫu)',
      width: 220,
      render: (_, student) => {
        const activeCourses = student.courses.filter((c) => c.status !== 'GRADUATED');
        const graduatedCount = student.courses.length - activeCourses.length;
        const coursesToShow = activeCourses.length > 0 ? activeCourses : student.courses;
        return (
          <div className="flex flex-col gap-1.5 text-xs tabular-nums">
            {coursesToShow.map((course) => {
              const pct = course.lessonsTotal
                ? Math.min(100, Math.round((course.lessonsDone / course.lessonsTotal) * 100))
                : 0;
              return (
                <div key={course.id} className="flex flex-col gap-0.5">
                  {student.courses.length > 1 && (
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-[200px]">
                      {course.courseName}
                    </span>
                  )}
                  <div className="flex items-center gap-1.5">
                    <progress
                      max={100}
                      value={pct}
                      className={`w-12 h-1.5 block rounded-full overflow-hidden appearance-none [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:rounded-full ${
                        pct >= 100 || course.status === 'GRADUATED'
                          ? '[&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500'
                          : '[&::-webkit-progress-value]:bg-blue-500 [&::-moz-progress-bar]:bg-blue-500'
                      }`}
                    />
                    <span className="whitespace-nowrap">
                      <strong>
                        {course.lessonsDone}/{course.lessonsTotal}
                      </strong>{' '}
                      buổi ·{' '}
                      <strong>
                        {course.modelsDone}/{course.modelsTotal}
                      </strong>{' '}
                      mẫu
                    </span>
                  </div>
                </div>
              );
            })}
            {activeCourses.length > 0 && graduatedCount > 0 && (
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                ✓ Tốt nghiệp {graduatedCount} khóa
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'tuition',
      title: 'Học phí (Thu học phí)',
      width: 160,
      render: (_, student) => (
        <div className="tabular-nums">
          {student.tuitionDebtVnd <= 0 ? (
            <>
              <StatusTag status="success" label="Đã đóng đủ" />
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {formatVND(student.tuitionTotalVnd)}
              </div>
            </>
          ) : (
            <>
              <StatusTag status="error" label={`Còn nợ ${formatVND(student.tuitionDebtVnd)}`} />
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Đã thu {formatVND(student.tuitionPaidVnd)}
              </div>
            </>
          )}
        </div>
      ),
    },
    {
      key: 'handover',
      title: 'Bàn giao từ Sales',
      width: 165,
      render: (_, student) => (
        <div className="text-xs">
          <div className="font-medium text-slate-700 dark:text-slate-200 truncate">
            {student.handedOverBy?.displayName || 'Sales Academy'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Nhập học: {formatShortDate(student.expectedStartDate)}
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      title: 'Tác vụ',
      width: 155,
      align: 'right',
      render: (_, student) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          {student.courses.some((c) => c.status === 'PENDING_TEACHER') ? (
            <Button
              size="small"
              type="primary"
              loading={confirmingId === student.id}
              icon={<AppIcon icon={CheckCircle2} className="w-3.5 h-3.5" />}
              onClick={() => void onConfirmHandover(student)}
            >
              Nhận lớp
            </Button>
          ) : (
            <Button size="small" onClick={() => onOpenStudent(student)}>
              Chi tiết
            </Button>
          )}
        </div>
      ),
    },
  ];
}
