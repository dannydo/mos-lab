'use client';

import React from 'react';
import { Typography } from 'antd';

const { Text } = Typography;

export interface TodayBookingNotesCellProps {
  bookingNote?: string | null;
  ccNote?: string | null;
  ccNoteStaffName?: string | null;
  ccNoteAuthorRole?: 'CVL' | 'CVLL' | 'CC' | null;
  status?: string | null;
  isMobile?: boolean;
}

export const TodayBookingNotesCell: React.FC<TodayBookingNotesCellProps> = ({
  bookingNote,
  ccNote,
  ccNoteStaffName,
  ccNoteAuthorRole,
  status,
  isMobile = false,
}) => {
  const cleanBookingNote = String(bookingNote || '').trim();
  const isCompleted = status === 'completed';
  const cleanCcNote = isCompleted ? String(ccNote || '').trim() : '';
  const isCvlAuthor = ccNoteAuthorRole === 'CVL' || ccNoteAuthorRole === 'CVLL';
  const authorBadgeLabel = ccNoteAuthorRole === 'CVLL' ? 'Ghi chú CVLL' : 'Ghi chú CVL';

  if (!cleanBookingNote && !cleanCcNote) {
    return isMobile ? null : <Text type="secondary">-</Text>;
  }

  return (
    <div
      className={
        isMobile
          ? 'mt-1 flex flex-col gap-1.5 text-xs'
          : 'max-h-36 min-w-[180px] max-w-[280px] overflow-y-auto overscroll-contain touch-pan-y pr-1 flex flex-col gap-1.5 text-xs'
      }
    >
      {cleanBookingNote && (
        <div className="whitespace-pre-line break-words leading-snug text-slate-700 dark:text-slate-200">
          {cleanBookingNote}
        </div>
      )}

      {cleanCcNote && (
        <div
          className={`rounded-md border px-2 py-1.5 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200 ${
            isCvlAuthor
              ? 'border-amber-300/80 bg-amber-50/75 dark:border-amber-500/35 dark:bg-amber-950/25'
              : 'border-indigo-200/80 bg-indigo-50/75 dark:border-indigo-500/30 dark:bg-indigo-950/35'
          }`}
        >
          <div className="mb-0.5 flex flex-wrap items-center justify-between gap-1">
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                isCvlAuthor
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/25 dark:text-amber-300'
                  : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-300'
              }`}
            >
              {isCvlAuthor ? authorBadgeLabel : 'Ghi chú CC / Tư vấn viên'}
            </span>
            {ccNoteStaffName && (
              <span
                className={`text-[10px] font-medium ${
                  isCvlAuthor
                    ? 'text-amber-800/85 dark:text-amber-300/85'
                    : 'text-indigo-700/80 dark:text-indigo-300/80'
                }`}
              >
                {ccNoteStaffName}
              </span>
            )}
          </div>
          <div className="whitespace-pre-line break-words select-text">{cleanCcNote}</div>
        </div>
      )}
    </div>
  );
};
