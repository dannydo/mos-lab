import { Dispatch, MutableRefObject, SetStateAction, useCallback, useState } from 'react';
import { message } from 'antd';
import { apiClient } from '../../lib/api-client';
import type { CurrentCall, DialpadOpenTrigger, DialpadPresetCustomer } from './types';

interface UseOmiCallDialpadControllerParams {
  canUseDialpad: boolean;
  isAdmin: boolean;
  adminOmiCallEnabled: boolean;
  isSharedPoolMode: boolean;
  omicallReady: boolean;
  setAdminOmiCallEnabled: (enabled: boolean) => void;
  setOmicallReady: (ready: boolean) => void;
  setFloatingLauncherVisible: (visible: boolean) => void;
  currentCallRef: MutableRefObject<CurrentCall | null>;
  setCurrentCall: Dispatch<SetStateAction<CurrentCall | null>>;
  openCallLogModal: (info: { legacyUserId: number; customerName: string; planId?: number | null }) => void;
}

export function useOmiCallDialpadController({
  canUseDialpad,
  isAdmin,
  adminOmiCallEnabled,
  isSharedPoolMode,
  omicallReady,
  setAdminOmiCallEnabled,
  setOmicallReady,
  setFloatingLauncherVisible,
  currentCallRef,
  setCurrentCall,
  openCallLogModal,
}: UseOmiCallDialpadControllerParams) {
  const [dialpadOpenTrigger, setDialpadOpenTrigger] = useState<DialpadOpenTrigger | null>(null);

  const openDialpad = useCallback(
    (customer?: DialpadPresetCustomer | null) => {
      if (!canUseDialpad) {
        message.warning('Chỉ nhân sự Telesales / CSKH được bật OmiCall thật mới sử dụng được Dialpad.');
        return;
      }
      if (isAdmin && !adminOmiCallEnabled) {
        setAdminOmiCallEnabled(true);
      }
      if (!isSharedPoolMode && !omicallReady) {
        setOmicallReady(true);
      }
      setFloatingLauncherVisible(true);
      setDialpadOpenTrigger({
        customer: customer || null,
        requestId: Date.now(),
      });
    },
    [
      adminOmiCallEnabled,
      canUseDialpad,
      isAdmin,
      isSharedPoolMode,
      omicallReady,
      setAdminOmiCallEnabled,
      setFloatingLauncherVisible,
      setOmicallReady,
    ]
  );

  const clearDialpadTrigger = useCallback(() => {
    setDialpadOpenTrigger(null);
  }, []);

  const attachCustomerToCurrentCall = useCallback(
    (customer: DialpadPresetCustomer) => {
      const active = currentCallRef.current;
      if (!active) return;

      const updated: CurrentCall = {
        ...active,
        legacyUserId: customer.id,
        name: customer.name,
        avatar: customer.avatar || null,
        dialSource: active.dialSource || 'DIALPAD',
      };
      currentCallRef.current = updated;
      setCurrentCall(updated);

      void apiClient.omicall
        ?.recordCallIntent?.({
          phone: updated.phone,
          callUuid: updated.callUuid || undefined,
          legacyUserId: customer.id,
          dialSource: updated.dialSource || 'DIALPAD',
        })
        ?.catch?.(() => {});

      openCallLogModal({
        legacyUserId: customer.id,
        customerName: customer.name,
        planId: updated.planId || null,
      });
    },
    [currentCallRef, openCallLogModal, setCurrentCall]
  );

  return {
    dialpadOpenTrigger,
    openDialpad,
    clearDialpadTrigger,
    attachCustomerToCurrentCall,
  };
}
