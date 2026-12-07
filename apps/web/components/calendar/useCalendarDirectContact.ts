'use client';

import { useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { App } from 'antd';
import type { MosCalendarAttendeeDto, MosChatConversation, MosChatVoiceCallSession } from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';

export interface UseCalendarDirectContactParams {
  conversations: MosChatConversation[];
  currentStaffId: number | null;
  startOrJoinVoiceCall: (conversationId: string) => Promise<MosChatVoiceCallSession | null>;
  onCloseContainers: (closeDrawer?: boolean) => void;
}

function extractApiErrorMessage(err: unknown): string | undefined {
  return (
    (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
    (err as { message?: string })?.message
  );
}

export function useCalendarDirectContact({
  conversations,
  currentStaffId,
  startOrJoinVoiceCall,
  onCloseContainers,
}: UseCalendarDirectContactParams) {
  const { message } = App.useApp();
  const router = useRouter();
  const createdDmIdByStaffRef = useRef<Map<number, string>>(new Map());

  const ensureDirectConversationId = useCallback(
    async (att: MosCalendarAttendeeDto): Promise<{ dmId: string | null; errorMessage?: string }> => {
      const peerId = Number(att.staffId);
      const cachedDmId = peerId > 0 ? createdDmIdByStaffRef.current.get(peerId) : undefined;
      if (cachedDmId) return { dmId: cachedDmId };

      const myId = Number(currentStaffId) || 0;
      const existing = conversations.find((c) => {
        if (c.type !== 'dm' || c.isSelf) return false;
        if (myId > 0 && peerId > 0 && Array.isArray(c.memberIds)) {
          const nums = c.memberIds.map(Number);
          if (nums.includes(myId) && nums.includes(peerId)) return true;
        }
        return Number(c.participantStaffId) === peerId;
      });
      if (existing) {
        if (peerId > 0) createdDmIdByStaffRef.current.set(peerId, existing.id);
        return { dmId: existing.id };
      }

      try {
        const res = await apiClient.chat.createConversation({
          type: 'dm',
          name: att.staffName,
          participantStaffId: peerId,
        });
        const createdId = res?.conversation?.id || null;
        if (createdId && peerId > 0) {
          createdDmIdByStaffRef.current.set(peerId, createdId);
        }
        return { dmId: createdId };
      } catch (err: unknown) {
        return { dmId: null, errorMessage: extractApiErrorMessage(err) };
      }
    },
    [conversations, currentStaffId]
  );

  const handleDirectChatAttendee = useCallback(
    async (att: MosCalendarAttendeeDto) => {
      message.loading({ key: 'cal-direct-chat', content: `Đang mở chat với ${att.staffName}...`, duration: 0 });
      try {
        const { dmId, errorMessage } = await ensureDirectConversationId(att);
        if (!dmId) {
          message.error(errorMessage || `Không thể mở cuộc trò chuyện với ${att.staffName}.`);
          return;
        }
        onCloseContainers(true);
        router.push(`/chat?convId=${encodeURIComponent(dmId)}`);
      } finally {
        message.destroy('cal-direct-chat');
      }
    },
    [ensureDirectConversationId, message, onCloseContainers, router]
  );

  const handleDirectVoiceCallAttendee = useCallback(
    async (att: MosCalendarAttendeeDto) => {
      message.loading({ key: 'cal-direct-voice', content: `Đang gọi mOS Voice tới ${att.staffName}...`, duration: 0 });
      try {
        const { dmId, errorMessage } = await ensureDirectConversationId(att);
        if (!dmId) {
          message.error(errorMessage || `Không thể khởi tạo cuộc gọi mOS Voice tới ${att.staffName}.`);
          return;
        }
        const call = await startOrJoinVoiceCall(dmId);
        if (!call) {
          message.error(`Không thể bắt đầu cuộc gọi mOS Voice tới ${att.staffName}.`);
          return;
        }
        onCloseContainers(false);
      } catch (err: unknown) {
        message.error(extractApiErrorMessage(err) || `Không thể khởi tạo cuộc gọi mOS Voice tới ${att.staffName}.`);
      } finally {
        message.destroy('cal-direct-voice');
      }
    },
    [ensureDirectConversationId, message, onCloseContainers, startOrJoinVoiceCall]
  );

  return {
    handleDirectChatAttendee,
    handleDirectVoiceCallAttendee,
  };
}
