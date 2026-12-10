'use client';

import React from 'react';
import { Checkbox, Segmented, Select } from 'antd';
import { Lock, Package, Sparkles, UserCheck } from 'lucide-react';
import {
  isAcademyBuomCourse,
  removeVietnameseTones,
  resolveAcademyCourseSelectionKind,
  type AcademyCourse,
  type AcademyTalentInstructor,
} from '@mos-lab/shared';
import { AppIcon, SearchField, StatePanel, StatusTag } from '~/components/ui';
import { formatVND } from '~/lib/format-utils';

export interface DirectEnrollmentCoursePickerProps {
  courses: AcademyCourse[];
  instructors: AcademyTalentInstructor[];
  selectedCourseIds: number[];
  selectedSampleCourseIds: number[];
  selectedKitCourseIds: number[];
  selectedInstructorIdsByCourse: Record<string, number>;
  buomUnlocked: boolean;
  disabled?: boolean;
  onToggleCourse: (courseId: number) => void;
  onToggleAddOn: (courseId: number, kind: 'SAMPLE' | 'KIT') => void;
  onSelectCourseInstructor: (courseId: number, instructorId: number) => void;
}

export function DirectEnrollmentCoursePicker({
  courses,
  instructors,
  selectedCourseIds,
  selectedSampleCourseIds,
  selectedKitCourseIds,
  selectedInstructorIdsByCourse,
  buomUnlocked,
  disabled = false,
  onToggleCourse,
  onToggleAddOn,
  onSelectCourseInstructor,
}: DirectEnrollmentCoursePickerProps) {
  const [marketFilter, setMarketFilter] = React.useState<'ALL' | 'DOMESTIC' | 'OVERSEAS'>('ALL');
  const [search, setSearch] = React.useState('');

  const activeCourses = React.useMemo(() => {
    const q = removeVietnameseTones(search.trim());
    return courses
      .filter((c) => c.isActive)
      .filter((c) => marketFilter === 'ALL' || c.market === marketFilter)
      .filter((c) => {
        if (!q) return true;
        return removeVietnameseTones(`${c.name} ${c.code} ${c.tag || ''}`).includes(q);
      });
  }, [courses, marketFilter, search]);

  const instructorOptions = React.useMemo(
    () => [
      { value: 0, label: 'Tự động phân bổ (Phụ phí 0%)' },
      ...instructors
        .filter((inst) => inst.isActive && inst.code !== 'auto')
        .map((inst) => ({
          value: inst.id,
          label: `${inst.displayName}${inst.surchargePercent > 0 ? ` (+${inst.surchargePercent}%)` : ' (0%)'}`,
        })),
    ],
    [instructors]
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            1. Chọn Khóa học / Combo &amp; Tùy chọn đi kèm
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Combo sẽ thay thế các khóa lẻ; các khóa lẻ có thể cộng dồn nhiều khóa trên cùng một phiếu.
          </p>
        </div>
        <Segmented
          size="small"
          value={marketFilter}
          onChange={(val) => setMarketFilter(val as 'ALL' | 'DOMESTIC' | 'OVERSEAS')}
          options={[
            { label: 'Tất cả', value: 'ALL' },
            { label: 'Trong nước', value: 'DOMESTIC' },
            { label: 'Hải ngoại', value: 'OVERSEAS' },
          ]}
        />
      </div>

      <SearchField
        behavior="filter"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Tìm tên khóa học, mã khóa…"
        allowClear
      />

      {activeCourses.length === 0 ? (
        <StatePanel
          kind="empty"
          title="Không tìm thấy khóa học phù hợp"
          description="Thử đổi bộ lọc thị trường hoặc từ khóa tìm kiếm."
        />
      ) : (
        <div className="flex flex-col gap-2.5 max-h-[56vh] overflow-y-auto pr-1">
          {activeCourses.map((course) => {
            const isSelected = selectedCourseIds.includes(course.id);
            const isBuom = isAcademyBuomCourse(course);
            const buomLocked = isBuom && !buomUnlocked;
            const isCombo = resolveAcademyCourseSelectionKind(course) === 'COMBO';
            const displayPrice = course.promoPriceVnd > 0 ? course.promoPriceVnd : course.listPriceVnd;
            const hasListDiscount = course.listPriceVnd > displayPrice;
            const sampleChecked = selectedSampleCourseIds.includes(course.id);
            const kitChecked = selectedKitCourseIds.includes(course.id);
            const chosenInstructorId = selectedInstructorIdsByCourse[String(course.id)] ?? 0;

            return (
              <div
                key={course.id}
                className={`rounded-xl border p-3 transition-colors ${
                  isSelected
                    ? 'border-emerald-500/80 bg-emerald-50/50 dark:bg-emerald-950/25 dark:border-emerald-700'
                    : buomLocked
                      ? 'border-slate-200/70 dark:border-slate-800/70 bg-slate-50/50 dark:bg-slate-900/30 opacity-75'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div
                  className={`flex items-start justify-between gap-3 ${
                    disabled || buomLocked ? 'cursor-not-allowed' : 'cursor-pointer'
                  }`}
                  onClick={() => {
                    if (!disabled && !buomLocked) onToggleCourse(course.id);
                  }}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Checkbox
                      checked={isSelected}
                      disabled={disabled || buomLocked}
                      aria-label={`Chọn khóa ${course.name}`}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggleCourse(course.id)}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">{course.name}</span>
                        {isCombo && <StatusTag status="purple" label="Combo" />}
                        {course.market === 'OVERSEAS' && <StatusTag status="cyan" label="Hải ngoại" />}
                        {isBuom && (
                          <StatusTag
                            status={buomUnlocked ? 'gold' : 'default'}
                            label={buomUnlocked ? 'Đã mở khóa' : 'Khóa Tố Chất'}
                          />
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {course.lessonCount} buổi · {course.lashModelCount} mẫu thực hành
                        {course.tag ? ` · ${course.tag}` : ''}
                      </div>
                      {buomLocked && (
                        <div className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                          <AppIcon icon={Lock} className="w-3 h-3" />
                          Khóa Bướm cần thi Tố Chất đạt Thiên Thần Bóng Tối (35+ sợi/5p).
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="font-bold text-sm text-emerald-700 dark:text-emerald-400">
                      {formatVND(displayPrice)}
                    </div>
                    {hasListDiscount && (
                      <div className="text-[11px] text-slate-400 line-through">{formatVND(course.listPriceVnd)}</div>
                    )}
                  </div>
                </div>

                {isSelected && (
                  <div className="mt-3 pt-2.5 border-t border-emerald-200/70 dark:border-emerald-900/60 flex flex-col gap-2">
                    <div className="flex flex-wrap gap-3">
                      {course.samplePriceVnd > 0 && (
                        <Checkbox
                          checked={sampleChecked}
                          disabled={disabled}
                          onChange={() => onToggleAddOn(course.id, 'SAMPLE')}
                        >
                          <span className="inline-flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                            <AppIcon icon={Sparkles} className="w-3.5 h-3.5 text-amber-500" />
                            Mẫu thực hành (+{formatVND(course.samplePriceVnd)})
                          </span>
                        </Checkbox>
                      )}
                      {course.kitPriceVnd > 0 && (
                        <Checkbox
                          checked={kitChecked}
                          disabled={disabled}
                          onChange={() => onToggleAddOn(course.id, 'KIT')}
                        >
                          <span className="inline-flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                            <AppIcon icon={Package} className="w-3.5 h-3.5 text-indigo-500" />
                            {course.kitName || 'Bộ đồ nghề'} (+{formatVND(course.kitPriceVnd)})
                          </span>
                        </Checkbox>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 shrink-0">
                        <AppIcon icon={UserCheck} className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Giáo viên:
                      </span>
                      <Select
                        size="small"
                        className="flex-1"
                        disabled={disabled || isBuom}
                        value={isBuom ? 0 : chosenInstructorId}
                        options={instructorOptions}
                        onChange={(val) => onSelectCourseInstructor(course.id, Number(val) || 0)}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
