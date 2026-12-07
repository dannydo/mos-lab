'use client';

export const dynamic = 'force-dynamic';

import React, { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { StatePanel } from '../../../components/ui';

function CalendarRedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const qs = searchParams?.toString();
    router.replace(qs ? `/calendar?${qs}` : '/calendar');
  }, [router, searchParams]);

  return (
    <div className="py-16 flex items-center justify-center">
      <StatePanel kind="loading" title="Đang mở mOS Calendar..." />
    </div>
  );
}

export default function LegacyDashboardCalendarRedirectPage() {
  return (
    <Suspense
      fallback={
        <div className="py-16 flex items-center justify-center">
          <StatePanel kind="loading" title="Đang mở mOS Calendar..." />
        </div>
      }
    >
      <CalendarRedirectInner />
    </Suspense>
  );
}
