'use client';
import { useCallback } from 'react';
import { App, Modal } from 'antd';
import { validMissionBrief, type CreateMosChatMissionRequest } from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';
import { MissionBriefEditor } from './MissionBriefEditor';

export function useMissionDispatch() {
  const { modal } = App.useApp();
  const confirmBrief = useCallback(
    async (payload: CreateMosChatMissionRequest & { revisionId?: number }) => {
      let brief = await apiClient.chat.analyzeMission(payload);
      const accepted = await new Promise<boolean>((resolve) => {
        const dialog = (modal?.confirm ?? Modal.confirm)({
          title: 'Duyệt yêu cầu · Cổng 1',
          icon: null,
          width: 600,
          zIndex: 3200,
          styles: { body: { maxHeight: '70dvh', overflow: 'auto' } },
          okText: 'Duyệt và giao triển khai',
          cancelText: 'Trở lại',
          okButtonProps: { disabled: !validMissionBrief(brief) },
          content: <MissionBriefEditor brief={brief} onChange={change} />,
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        });
        function change(next: typeof brief) {
          brief = next;
          dialog.update({
            content: <MissionBriefEditor brief={next} onChange={change} />,
            okButtonProps: { disabled: !validMissionBrief(next) },
          });
        }
      });
      return accepted ? brief : null;
    },
    [modal]
  );
  const dispatchMission = useCallback(
    async (payload: CreateMosChatMissionRequest) => {
      const brief = await confirmBrief(payload);
      if (!brief) return null;
      return apiClient.chat.createMission({ ...payload, brief });
    },
    [confirmBrief]
  );
  return { dispatchMission, confirmBrief };
}
