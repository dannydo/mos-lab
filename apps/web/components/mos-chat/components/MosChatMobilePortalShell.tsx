'use client';

import '../mos-chat.css';
import React from 'react';
import type { SafeAny } from '@mos-lab/shared';
import { MosChatProvider } from '../context/MosChatContext';
import { MosChatMobileApp } from '../mobile/MosChatMobileApp';
import type { MosChatActiveSubtab } from '../types/mos-chat-types';
import { useMosChatVoiceCall } from '../utils/useMosChatVoiceCall';
import { MosChatVoiceCallWidget } from './MosChatVoiceCallWidget';

export interface MosChatMobilePortalShellProps {
  open: boolean;
  standalone?: boolean;
  onClose: () => void;
  currentUser?: SafeAny;
  onUnreadCountChange?: (unreadCount: number, activeTaskCount: number) => void;
  targetNavigation?: {
    conversationId?: string;
    messageId?: string;
    timestamp?: number;
    openTab?: MosChatActiveSubtab;
    taskId?: string;
    aiSessionId?: string;
  } | null;
  isDark: boolean;
  surfaceBg: string;
  textColor: string;
}

/**
 * Lightweight mobile portal shell that mounts ONLY the mobile MosChatProvider + MosChatMobileApp,
 * avoiding running the full desktop portal state wiring & polling in parallel.
 */
export const MosChatMobilePortalShell: React.FC<MosChatMobilePortalShellProps> = ({
  open,
  standalone = false,
  onClose,
  currentUser,
  onUnreadCountChange,
  targetNavigation,
  isDark,
  surfaceBg,
  textColor,
}) => {
  const voiceCall = useMosChatVoiceCall({
    currentStaffId: currentUser?.id ?? null,
    enabled: Boolean(currentUser?.id && (open || standalone)),
  });

  return (
    <>
      {!standalone && (
        <div
          aria-hidden="true"
          data-testid="mos-chat-backdrop"
          onClick={() => onClose?.()}
          className={`fixed inset-0 transition-opacity duration-300 ${
            open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
          style={{
            background: 'rgba(0, 0, 0, 0.5)',
            zIndex: 1190,
          }}
        />
      )}

      <section
        aria-label="mOS Google Chat Workspace"
        className="mos-chat-theme-scope"
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: '100vw',
          maxWidth: '100vw',
          background: surfaceBg,
          color: textColor,
          boxShadow: standalone ? 'none' : 'var(--mos-shadow)',
          display: 'flex',
          zIndex: standalone ? 100 : 1200,
          transform: standalone || open ? 'translateX(0)' : 'translateX(104%)',
          transition: 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <div className="w-full h-full flex flex-col relative bg-slate-950">
          <MosChatProvider
            currentUser={currentUser}
            initialConvId={targetNavigation?.conversationId}
            onUnreadCountChange={onUnreadCountChange}
          >
            <MosChatMobileApp
              standalone={false}
              onClose={onClose}
              initialNavTarget={targetNavigation}
              onStartVoiceCall={(cid) => void voiceCall.startOrJoinVoiceCall(cid)}
            />
          </MosChatProvider>
        </div>
      </section>

      <MosChatVoiceCallWidget
        currentCall={voiceCall.currentCall}
        incomingCall={voiceCall.incomingCall}
        isMuted={voiceCall.isMuted}
        isSpeakerMuted={voiceCall.isSpeakerMuted}
        durationSec={voiceCall.durationSec}
        speakingStaffIds={voiceCall.speakingStaffIds}
        audioWarning={voiceCall.audioWarning}
        isConnecting={voiceCall.isConnecting}
        isDark={isDark}
        onAcceptIncoming={(callId) => void voiceCall.acceptIncomingCall(callId)}
        onDeclineIncoming={(callId) => void voiceCall.declineIncomingCall(callId)}
        onToggleMute={() => void voiceCall.toggleMute()}
        onToggleSpeakerMute={voiceCall.toggleSpeakerMute}
        onEndCall={() => void voiceCall.endCurrentCall()}
      />
    </>
  );
};
