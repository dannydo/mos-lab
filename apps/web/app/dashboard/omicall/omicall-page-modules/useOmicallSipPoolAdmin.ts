'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Form, message } from 'antd';
import type {
  OmiCallAccessMode,
  OmiCallSipPoolGroup,
  OmiCallSipPoolSlotPayload,
  OmiCallSipPoolStatusPayload,
} from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';

export interface OmicallSipPoolFormValues {
  extension: string;
  sipPassword?: string;
  phoneNumber?: string;
  poolGroup: OmiCallSipPoolGroup;
  allocationMode: OmiCallAccessMode;
  isActive: boolean;
}

interface ApiErrorPayload {
  response?: {
    data?: {
      message?: string;
    };
  };
}

export function useOmicallSipPoolAdmin(isAdmin: boolean, isConfigsTabActive: boolean) {
  const [slots, setSlots] = useState<OmiCallSipPoolSlotPayload[]>([]);
  const [summaryByGroup, setSummaryByGroup] = useState<Record<string, OmiCallSipPoolStatusPayload>>({});
  const [loadingPool, setLoadingPool] = useState(false);
  const [poolModalOpen, setPoolModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<OmiCallSipPoolSlotPayload | null>(null);
  const [poolForm] = Form.useForm<OmicallSipPoolFormValues>();
  const [submittingSlot, setSubmittingSlot] = useState(false);
  const [releasingSlotId, setReleasingSlotId] = useState<number | null>(null);
  const requestIdRef = useRef(0);

  useEffect(
    () => () => {
      requestIdRef.current += 1;
    },
    []
  );

  const fetchPoolAdmin = useCallback(
    async (silent = false) => {
      if (!isAdmin) return;
      const reqId = ++requestIdRef.current;
      if (!silent) setLoadingPool(true);
      try {
        const res = await apiClient.omicall.listPoolAdmin();
        if (reqId === requestIdRef.current) {
          setSlots(res.slots || []);
          setSummaryByGroup(res.summaryByGroup || {});
        }
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        console.error('[OmicallSipPoolAdmin] Failed to load pool:', err);
        if (!silent) {
          message.error('Không thể tải danh sách Kho SIP Pool');
        }
      } finally {
        if (reqId === requestIdRef.current && !silent) {
          setLoadingPool(false);
        }
      }
    },
    [isAdmin]
  );

  useEffect(() => {
    if (!isAdmin || !isConfigsTabActive) return;
    void fetchPoolAdmin(false);
    const timer = setInterval(() => {
      void fetchPoolAdmin(true);
    }, 10_000);
    return () => clearInterval(timer);
  }, [fetchPoolAdmin, isAdmin, isConfigsTabActive]);

  const handleOpenPoolModal = useCallback(
    (slot?: OmiCallSipPoolSlotPayload | null, defaultGroup: OmiCallSipPoolGroup = 'TELESALES_POOL') => {
      if (slot) {
        setEditingSlot(slot);
        poolForm.setFieldsValue({
          extension: slot.extension,
          sipPassword: '',
          phoneNumber: slot.phoneNumber || '',
          poolGroup: slot.poolGroup,
          allocationMode: slot.allocationMode,
          isActive: slot.isActive,
        });
      } else {
        setEditingSlot(null);
        poolForm.setFieldsValue({
          extension: '',
          sipPassword: '',
          phoneNumber: '',
          poolGroup: defaultGroup,
          allocationMode: 'SHARED_POOL',
          isActive: true,
        });
      }
      setPoolModalOpen(true);
    },
    [poolForm]
  );

  const closePoolModal = useCallback(() => {
    setPoolModalOpen(false);
  }, []);

  const handleSavePoolSlot = useCallback(async () => {
    try {
      const values = await poolForm.validateFields();
      setSubmittingSlot(true);
      await apiClient.omicall.savePoolSlot({
        ...(editingSlot ? { id: editingSlot.id } : {}),
        extension: values.extension.trim(),
        ...(values.sipPassword?.trim() ? { sipPassword: values.sipPassword.trim() } : {}),
        phoneNumber: values.phoneNumber?.trim() || null,
        poolGroup: values.poolGroup,
        allocationMode: values.allocationMode,
        isActive: values.isActive,
      });
      message.success(
        editingSlot
          ? `Đã cập nhật máy lẻ ${values.extension.trim()} trong Pool`
          : `Đã thêm máy lẻ ${values.extension.trim()} vào Pool`
      );
      setPoolModalOpen(false);
      await fetchPoolAdmin(false);
    } catch (err) {
      if ((err as SafeAny)?.errorFields) return;
      message.error((err as ApiErrorPayload)?.response?.data?.message || 'Lưu máy lẻ Pool thất bại');
    } finally {
      setSubmittingSlot(false);
    }
  }, [editingSlot, fetchPoolAdmin, poolForm]);

  const handleDeletePoolSlot = useCallback(
    async (slot: OmiCallSipPoolSlotPayload) => {
      try {
        await apiClient.omicall.deletePoolSlot(slot.id);
        message.success(`Đã xóa máy lẻ ${slot.extension} khỏi Pool`);
        await fetchPoolAdmin(false);
      } catch (err) {
        message.error((err as ApiErrorPayload)?.response?.data?.message || 'Xóa máy lẻ Pool thất bại');
      }
    },
    [fetchPoolAdmin]
  );

  const handleForceReleaseSlot = useCallback(
    async (slot: OmiCallSipPoolSlotPayload) => {
      setReleasingSlotId(slot.id);
      try {
        await apiClient.omicall.forceReleasePoolSlot(slot.id);
        message.success(`Đã thu hồi máy lẻ ${slot.extension} về Pool`);
        await fetchPoolAdmin(false);
      } catch (err) {
        message.error((err as ApiErrorPayload)?.response?.data?.message || 'Thu hồi máy lẻ thất bại');
      } finally {
        setReleasingSlotId(null);
      }
    },
    [fetchPoolAdmin]
  );

  return {
    slots,
    summaryByGroup,
    loadingPool,
    poolModalOpen,
    editingSlot,
    poolForm,
    submittingSlot,
    releasingSlotId,
    fetchPoolAdmin,
    handleOpenPoolModal,
    closePoolModal,
    handleSavePoolSlot,
    handleDeletePoolSlot,
    handleForceReleaseSlot,
  };
}
