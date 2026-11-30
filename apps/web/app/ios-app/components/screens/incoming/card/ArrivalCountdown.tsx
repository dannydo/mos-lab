'use client';

import React, { useEffect, useState } from 'react';
import type { BookingItem } from '../../../../state/mockData';
import { formatArrivalCountdownInMins, formatTime24h, getBookingCompletionInfo } from '../incomingBookingHelpers';

const subscribers = new Set<() => void>();
let sharedNow = new Date();
let sharedTimer: ReturnType<typeof setInterval> | null = null;

function subscribeClock(listener: () => void): () => void {
  subscribers.add(listener);
  if (!sharedTimer && typeof window !== 'undefined') {
    sharedTimer = setInterval(() => {
      sharedNow = new Date();
      subscribers.forEach((cb) => cb());
    }, 10_000);
  }
  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0 && sharedTimer) {
      clearInterval(sharedTimer);
      sharedTimer = null;
    }
  };
}

function useSharedCountdownNow(nowOverride?: Date): Date {
  const [tickNow, setTickNow] = useState<Date>(() => nowOverride ?? sharedNow);

  useEffect(() => {
    if (nowOverride) return undefined;
    return subscribeClock(() => setTickNow(sharedNow));
  }, [nowOverride]);

  return nowOverride ?? tickNow;
}

export const ArrivalCountdownCell: React.FC<{
  timeStr?: string;
  dateOffset: number;
  isDark: boolean;
  nowOverride?: Date;
}> = React.memo(({ timeStr, dateOffset, isDark, nowOverride }) => {
  const now = useSharedCountdownNow(nowOverride);
  const countdown = formatArrivalCountdownInMins(timeStr, dateOffset, now, isDark);

  return (
    <>
      <span className="text-[14px] font-black tabular-nums leading-tight text-[var(--mos-accent)]">
        {formatTime24h(timeStr)}
      </span>
      <div
        className={`mt-1 text-[11.5px] font-extrabold tabular-nums tracking-tight leading-tight ${countdown.colorClass}`}
        title={
          countdown.diffMins !== null
            ? countdown.diffMins >= 0
              ? `Khách sẽ đến trong ${countdown.diffMins} phút`
              : `Khách trễ ${Math.abs(countdown.diffMins)} phút`
            : undefined
        }
      >
        {countdown.text}
      </div>
    </>
  );
});
ArrivalCountdownCell.displayName = 'ArrivalCountdownCell';

export const ServicingCompletionCell: React.FC<{
  booking: BookingItem;
  isDark: boolean;
  nowOverride?: Date;
}> = React.memo(({ booking, isDark, nowOverride }) => {
  const now = useSharedCountdownNow(nowOverride);
  const completionInfo = getBookingCompletionInfo(booking, now, isDark);

  return (
    <div className="mt-1 flex flex-col items-end leading-tight">
      <span className="text-[12.5px] font-black tabular-nums leading-tight text-[var(--mos-accent)]">
        Xong {completionInfo.completionTimeStr}
      </span>
      <span className={`mt-0.5 text-[10.5px] tabular-nums tracking-tight leading-none ${completionInfo.colorClass}`}>
        {completionInfo.shortCountdownText}
      </span>
    </div>
  );
});
ServicingCompletionCell.displayName = 'ServicingCompletionCell';
