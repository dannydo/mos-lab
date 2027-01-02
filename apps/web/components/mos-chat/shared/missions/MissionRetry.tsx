'use client';

import { useState } from 'react';
import { Button } from 'antd';
import type { MosChatMissionSummary } from '@mos-lab/shared';

type Props = {
  mission: MosChatMissionSummary;
  busy: boolean;
  onRetry: () => void;
};

export function MissionRetry({ mission, busy, onRetry }: Props) {
  const [reviewedJob, setReviewedJob] = useState<string | null>(null);
  const actions = mission.superAdminActions;
  const job = actions?.activeJobId;
  if (!job || !actions.canRetryImplementation || actions.executionPhase !== 'FAILED') return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {reviewedJob === job ? (
        <>
          <p className="w-full text-xs">
            Chạy thêm một lượt code/test cho #{mission.reportId} theo phương án đã duyệt? Commit và deploy cần duyệt
            riêng.
          </p>
          <Button
            type="primary"
            size="small"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              setReviewedJob(null);
              onRetry();
            }}
          >
            Duyệt chạy
          </Button>
          <Button
            size="small"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              setReviewedJob(null);
            }}
          >
            Để sau
          </Button>
        </>
      ) : (
        <>
          <Button
            type="primary"
            size="small"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              setReviewedJob(job);
            }}
          >
            Chạy tiếp code/test
          </Button>
          <a
            className="text-xs underline"
            href={`/dashboard/bug-reports?reportId=${mission.reportId}`}
            target="_blank"
            onClick={(event) => event.stopPropagation()}
            rel="noreferrer"
          >
            Xem lỗi và yêu cầu sửa lại
          </a>
        </>
      )}
    </div>
  );
}
