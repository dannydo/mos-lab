'use client';

import '../../components/layout/dashboard-antd-overrides.css';
import React, { Suspense, useEffect, useState } from 'react';
import nextDynamic from 'next/dynamic';
import { App as AntdApp } from 'antd';
import { CalendarAppShell } from '../../components/calendar/CalendarAppShell';
import type { CalendarTopBarCurrentUser } from '../../components/calendar/CalendarTopBar';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { OmiCallProvider, useOmiCall } from '../../context/OmiCallContext';
import { apiClient } from '../../lib/api-client';

const OmiCallWidget = nextDynamic(() => import('../../components/OmiCallWidget'), { ssr: false });
const CallLogModal = nextDynamic(() => import('../../components/CallLogModal'), { ssr: false });

export const dynamic = 'force-dynamic';

function StandaloneCalendarContent() {
  const [currentUser, setCurrentUser] = useState<CalendarTopBarCurrentUser | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const token = window.localStorage.getItem('mos_token');
      if (!token) {
        window.location.replace('/login');
        return;
      }
      const raw = window.localStorage.getItem('mos_user') || window.localStorage.getItem('user');
      if (raw) {
        setCurrentUser(JSON.parse(raw));
      }
      if (typeof apiClient?.auth?.me === 'function') {
        void Promise.resolve(apiClient.auth.me())
          .then((freshUser) => {
            if (freshUser?.id) {
              setCurrentUser((prev) => {
                const merged = { ...(prev || {}), ...freshUser };
                try {
                  window.localStorage.setItem('mos_user', JSON.stringify(merged));
                  window.dispatchEvent(new Event('mos_user_updated'));
                } catch {
                  // ignore storage errors
                }
                return merged;
              });
            }
          })
          .catch(() => {});
      }
    } catch {
      // ignore invalid local user snapshot
    }
  }, []);

  return <CalendarAppShell currentUser={currentUser} />;
}

function GatedCalendarCallControls() {
  const {
    canAccessOmiCall,
    isAdmin,
    adminOmiCallEnabled,
    callState,
    omicallReady,
    floatingLauncherVisible,
    isCallLogModalOpen,
  } = useOmiCall();

  if (!canAccessOmiCall && !isCallLogModalOpen) {
    return null;
  }

  const shouldRenderWidget =
    canAccessOmiCall &&
    !(isAdmin && !adminOmiCallEnabled && callState === 'idle') &&
    (callState !== 'idle' || omicallReady || floatingLauncherVisible);

  return (
    <>
      {shouldRenderWidget ? <OmiCallWidget /> : null}
      {isCallLogModalOpen ? <CallLogModal /> : null}
    </>
  );
}

export default function StandaloneCalendarPage() {
  return (
    <ErrorBoundary fallback={<div className="p-8 text-center text-neutral-400">Không thể tải mOS Calendar</div>}>
      <AntdApp>
        <OmiCallProvider>
          <Suspense
            fallback={
              <div className="h-[100dvh] w-screen flex items-center justify-center bg-white dark:bg-[#0b0f17] text-sm text-neutral-500">
                Đang mở mOS Calendar...
              </div>
            }
          >
            <StandaloneCalendarContent />
          </Suspense>
          <GatedCalendarCallControls />
        </OmiCallProvider>
      </AntdApp>
    </ErrorBoundary>
  );
}
