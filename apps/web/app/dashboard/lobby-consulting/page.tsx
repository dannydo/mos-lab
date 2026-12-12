'use client';

export const dynamic = 'force-dynamic';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { canAccessIosConsultationApp } from '@mos-lab/shared';
import { StatePanel } from '../../../components/ui';

function LobbyConsultingRedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    try {
      const rawUser = typeof window !== 'undefined' ? window.localStorage.getItem('mos_user') : null;
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        const role = String(parsed?.role || '').trim();
        const teamCodes = Array.isArray(parsed?.teamCodes) ? parsed.teamCodes : undefined;
        const isTrainingMentee = Boolean(parsed?.isTrainingMentee);
        if (role && !canAccessIosConsultationApp(role, teamCodes, isTrainingMentee)) {
          setForbidden(true);
          return;
        }
      }
    } catch {
      // Fall through to /ios-app session auth guard
    }
    const qs = searchParams?.toString();
    router.replace(qs ? `/ios-app?${qs}` : '/ios-app');
  }, [router, searchParams]);

  if (forbidden) {
    return (
      <div className="p-6">
        <StatePanel
          kind="error"
          title="Không có quyền truy cập Tư vấn tại sảnh"
          description="Phân hệ Tư vấn tại sảnh (iOS-App) chỉ mở cho CVL, CVLL, CC, Admin / Super Admin hoặc CV đang trong kỳ Training Mentorship."
        />
      </div>
    );
  }

  return (
    <div className="py-16 flex items-center justify-center">
      <StatePanel kind="loading" title="Đang mở Tư vấn tại sảnh (iOS-App)..." />
    </div>
  );
}

export default function LobbyConsultingRedirectPage() {
  return (
    <Suspense
      fallback={
        <div className="py-16 flex items-center justify-center">
          <StatePanel kind="loading" title="Đang mở Tư vấn tại sảnh (iOS-App)..." />
        </div>
      }
    >
      <LobbyConsultingRedirectInner />
    </Suspense>
  );
}
