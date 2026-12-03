import type { MutableRefObject } from 'react';
import type { OmiCallOutboundHotlineMode } from '@mos-lab/shared';
import { message } from 'antd';
import { pickNextTeamCallHotline } from './omicallRoutingUtils';
import { saveLastRotatedHotline } from './omicallStorage';
import {
  installPreparedMicrophonePatch,
  prepareMicrophoneForOmiCall,
  refreshOmiCallMediaDevices,
  unlockAudioPlayback,
} from './useSipConnection';

export interface PreparedOmiCallAudio {
  stream: MediaStream;
  patch: ReturnType<typeof installPreparedMicrophonePatch>;
}

/** Requests microphone permission, installs patch, and refreshes OmiCall audio devices. */
export async function prepareOmiCallAudioResources(
  refreshAudioDevices: () => Promise<void>,
  contextLabel: string
): Promise<PreparedOmiCallAudio | null> {
  let patch: ReturnType<typeof installPreparedMicrophonePatch> | null = null;
  try {
    const stream = await prepareMicrophoneForOmiCall();
    if (!stream) {
      message.error('Không chuẩn bị được microphone để thực hiện cuộc gọi.', 12);
      return null;
    }
    patch = installPreparedMicrophonePatch(stream);
    await refreshOmiCallMediaDevices();
    await refreshAudioDevices();
    await unlockAudioPlayback();
    return { stream, patch };
  } catch (err) {
    console.warn(`[OmiCallContext] Microphone preflight failed${contextLabel}:`, err);
    message.error((err as SafeAny)?.message || 'Vui lòng cấp quyền Microphone để thực hiện cuộc gọi.', 12);
    patch?.releaseIfUnused();
    return null;
  }
}

/** Resolves the outbound Team Call hotline number according to Admin or configured mode. */
export function resolveExplicitHotline(
  configuredMode: OmiCallOutboundHotlineMode | string,
  isAdmin: boolean,
  adminSelectedMode: string | undefined,
  lastRotatedHotlineRef?: MutableRefObject<string | null>
): string | null {
  const effectiveMode = isAdmin ? adminSelectedMode || configuredMode || 'ROTATE' : configuredMode;
  if (effectiveMode === 'ROTATE' || effectiveMode === '0967525290' || effectiveMode === '0968900390') {
    const picked = pickNextTeamCallHotline(effectiveMode, lastRotatedHotlineRef?.current);
    if (effectiveMode === 'ROTATE') {
      if (lastRotatedHotlineRef) lastRotatedHotlineRef.current = picked.number;
      saveLastRotatedHotline(picked.number);
    }
    return picked.number;
  }
  return effectiveMode && effectiveMode !== 'AUTO' ? effectiveMode : null;
}
