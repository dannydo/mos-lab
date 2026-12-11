'use client';

import React from 'react';
import { Button, InputNumber, Tooltip } from 'antd';
import { CheckCheck, Minus, Plus } from 'lucide-react';
import { AppIcon } from '~/components/ui';

export interface StudentCourseProgressStepperProps {
  label: string;
  unitLabel: string;
  done: number;
  total: number;
  busy: boolean;
  primaryPlus?: boolean;
  onCommit: (nextDone: number) => Promise<boolean> | void;
}

export function StudentCourseProgressStepper({
  label,
  unitLabel,
  done,
  total,
  busy,
  primaryPlus = false,
  onCommit,
}: StudentCourseProgressStepperProps) {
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
