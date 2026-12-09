'use client';

import React from 'react';
import { Button, Input, Select } from 'antd';
import { MessageSquarePlus } from 'lucide-react';
import type { AcademyStudentCourseItem, AcademyStudentLogItem } from '@mos-lab/shared';
import { AppIcon, StatusTag } from '~/components/ui';
import { STUDENT_LOG_TYPE_LABELS, formatDateTime } from './student-utils';

export interface StudentLessonLogSectionProps {
  courses: AcademyStudentCourseItem[];
  logs: AcademyStudentLogItem[];
  busy: boolean;
  defaultCourseId: number | null;
  onAddLog: (content: string, studentCourseId: number | null) => Promise<boolean>;
}

export function StudentLessonLogSection({
  courses,
  logs,
  busy,
  defaultCourseId,
  onAddLog,
}: StudentLessonLogSectionProps) {
  const [logText, setLogText] = React.useState('');
  const [selectedCourseId, setSelectedCourseId] = React.useState<number | null>(defaultCourseId);
  const [filterCourseId, setFilterCourseId] = React.useState<number | 'ALL' | 'GENERAL'>('ALL');

  React.useEffect(() => {
    setSelectedCourseId(defaultCourseId);
    setFilterCourseId('ALL');
    setLogText('');
  }, [defaultCourseId, courses.length]);

  const courseNameMap = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const c of courses) map.set(c.id, c.courseName);
    return map;
  }, [courses]);

  const filteredLogs = React.useMemo(() => {
    if (filterCourseId === 'ALL') return logs;
    if (filterCourseId === 'GENERAL') return logs.filter((log) => !log.studentCourseId);
    return logs.filter((log) => log.studentCourseId === filterCourseId);
  }, [filterCourseId, logs]);

  const handleSubmit = async () => {
    const trimmed = logText.trim();
    if (!trimmed) return;
    const ok = await onAddLog(trimmed, selectedCourseId);
    if (ok) setLogText('');
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <strong className="text-sm">Nhật ký buổi học (Giáo viên)</strong>
        {courses.length > 1 && (
          <div className="flex items-center gap-1 flex-wrap">
            <Button
              size="small"
              type={filterCourseId === 'ALL' ? 'primary' : 'default'}
              onClick={() => setFilterCourseId('ALL')}
            >
              Tất cả ({logs.length})
            </Button>
            <Button
              size="small"
              type={filterCourseId === 'GENERAL' ? 'primary' : 'default'}
              onClick={() => setFilterCourseId('GENERAL')}
            >
              Chung
            </Button>
            {courses.map((course) => (
              <Button
                key={course.id}
                size="small"
                type={filterCourseId === course.id ? 'primary' : 'default'}
                onClick={() => setFilterCourseId(course.id)}
              >
                {course.courseName}
              </Button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        {courses.length > 0 && (
          <Select
            className="w-full sm:w-52 shrink-0"
            value={selectedCourseId ?? 0}
            options={[
              { value: 0, label: 'Chung cả học viên' },
              ...courses.map((c) => ({ value: c.id, label: c.courseName })),
            ]}
            getPopupContainer={(n) => n.parentElement || document.body}
            onChange={(val) => setSelectedCourseId(val ? Number(val) : null)}
          />
        )}
        <Input
          value={logText}
          onChange={(e) => setLogText(e.target.value)}
          placeholder="Ghi nhận tiến bộ tay nghề, lưu ý buổi học..."
          onPressEnter={() => void handleSubmit()}
        />
        <Button
          type="primary"
          loading={busy}
          disabled={!logText.trim()}
          icon={<AppIcon icon={MessageSquarePlus} className="w-4 h-4" />}
          onClick={() => void handleSubmit()}
        >
          Ghi nhật ký
        </Button>
      </div>

      <div className="flex flex-col divide-y divide-slate-200/80 dark:divide-slate-800">
        {filteredLogs.length === 0 ? (
          <div className="py-3 text-xs text-slate-400 dark:text-slate-500">Chưa có nhật ký nào trong mục này.</div>
        ) : (
          filteredLogs.map((log) => {
            const linkedName =
              log.courseName || (log.studentCourseId ? courseNameMap.get(log.studentCourseId) || null : null);
            return (
              <div key={log.id} className="py-2 text-xs">
                <div className="flex items-center gap-2 flex-wrap mb-0.5">
                  <StatusTag status="default" label={STUDENT_LOG_TYPE_LABELS[log.logType] || log.logType} />
                  {linkedName && <StatusTag status="processing" label={linkedName} />}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {log.author?.displayName || 'Hệ thống'}
                  </strong>
                  <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                    · {formatDateTime(log.createdAt)}
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-300">{log.content}</div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
