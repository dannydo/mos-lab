'use client';

export const dynamic = 'force-dynamic';

import React, { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { StatePanel } from '../../components/ui';

function StandaloneLobbyConsultingInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const qs = searchParams?.toString();
    router.replace(qs ? `/ios-app?${qs}` : '/ios-app');
  }, [router, searchParams]);

  return (
    <div className="min-h-[100dvh] flex items-center justify-center p-6">
      <StatePanel kind="loading" title="Đang mở Tư vấn tại sảnh (iOS-App)..." />
    </div>
  );
}

export default function StandaloneLobbyConsultingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] flex items-center justify-center p-6">
          <StatePanel kind="loading" title="Đang mở Tư vấn tại sảnh (iOS-App)..." />
        </div>
      }
    >
      <StandaloneLobbyConsultingInner />
    </Suspense>
  );
}
