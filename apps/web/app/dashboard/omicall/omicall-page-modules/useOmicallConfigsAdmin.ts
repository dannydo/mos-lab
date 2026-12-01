'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Form, message } from 'antd';
import type { OmiCallOutboundHotlineMode } from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import type { OmicallConfigRow, OmicallExtensionFormValues } from './omicallPageTypes';

interface ApiErrorPayload {
  response?: {
    data?: {
      message?: string;
    };
  };
}

/**
 * Manages Admin OmiCall extension configuration, 1-click per-staff manual enablement,
 * and outbound Team Call hotline routing mode on `/dashboard/omicall`.
 */
export function useOmicallConfigsAdmin(isAdmin: boolean) {
  const [configs, setConfigs] = useState<OmicallConfigRow[]>([]);
  const [loadingConfigs, setLoadingConfigs] = useState(false);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [configForm] = Form.useForm<OmicallExtensionFormValues>();
  const [selectedStaffForConfig, setSelectedStaffForConfig] = useState<OmicallConfigRow | null>(null);
  const [submittingConfig, setSubmittingConfig] = useState(false);
  const [togglingStaffId, setTogglingStaffId] = useState<number | null>(null);
  const requestIdRef = useRef(0);

  useEffect(
    () => () => {
      requestIdRef.current += 1;
    },
    []
  );

  const fetchConfigs = useCallback(async () => {
    if (!isAdmin) return;
    const requestId = ++requestIdRef.current;
    setLoadingConfigs(true);
    try {
      const data = (await apiClient.omicall.getConfigs()) as OmicallConfigRow[];
      if (requestId === requestIdRef.current) {
        setConfigs(data || []);
      }
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      console.error('[OmicallLogsPage] Failed to fetch extensions configurations:', err);
      message.error('Không thể tải cấu hình máy lẻ extension');
    } finally {
      if (requestId === requestIdRef.current) {
        setLoadingConfigs(false);
      }
    }
  }, [isAdmin]);

  const handleOpenConfigModal = useCallback(
    (staff: OmicallConfigRow, options?: { presetEnabled?: boolean }) => {
      setSelectedStaffForConfig(staff);
      configForm.setFieldsValue({
        extension: staff.extension || '',
        sipPassword: '',
        phoneNumber: staff.phoneNumber || '',
        isEnabled: options?.presetEnabled !== undefined ? options.presetEnabled : Boolean(staff.isEnabled),
        outboundHotlineMode: staff.outboundHotlineMode || 'ROTATE',
      });
      setConfigModalOpen(true);
    },
    [configForm]
  );

  const closeConfigModal = useCallback(() => {
    setConfigModalOpen(false);
  }, []);

  const handleSaveConfig = useCallback(async () => {
    if (!selectedStaffForConfig) return;
    try {
      const values = await configForm.validateFields();
      setSubmittingConfig(true);

      const payload: {
        staffId: number;
        extension: string;
        phoneNumber: string | null;
        sipPassword?: string;
        isEnabled: boolean;
        outboundHotlineMode: OmiCallOutboundHotlineMode;
      } = {
        staffId: selectedStaffForConfig.staffId,
        extension: values.extension.trim(),
        phoneNumber: values.phoneNumber ? values.phoneNumber.trim() : null,
        isEnabled: Boolean(values.isEnabled),
        outboundHotlineMode: (values.outboundHotlineMode || 'ROTATE') as OmiCallOutboundHotlineMode,
      };

      if (values.sipPassword && values.sipPassword.trim()) {
        payload.sipPassword = values.sipPassword.trim();
      }

      await apiClient.omicall.saveConfig(payload);
      message.success(`Đã cập nhật máy lẻ cho ${selectedStaffForConfig.displayName}`);
      setConfigModalOpen(false);
      await fetchConfigs();
    } catch (err) {
      console.error('[OmicallLogsPage] Failed to save extension config:', err);
      message.error((err as ApiErrorPayload)?.response?.data?.message || 'Lưu cấu hình máy lẻ thất bại');
    } finally {
      setSubmittingConfig(false);
    }
  }, [configForm, fetchConfigs, selectedStaffForConfig]);

  const handleDeleteConfig = useCallback(
    async (staffId: number, displayName: string) => {
      try {
        await apiClient.omicall.deleteConfig(staffId);
        message.success(`Đã gỡ cấu hình máy lẻ của ${displayName}`);
        await fetchConfigs();
      } catch (err) {
        console.error('[OmicallLogsPage] Failed to delete extension config:', err);
        message.error((err as ApiErrorPayload)?.response?.data?.message || 'Gỡ cấu hình máy lẻ thất bại');
      }
    },
    [fetchConfigs]
  );

  const handleToggleStaffAccess = useCallback(
    async (record: OmicallConfigRow, nextEnabled: boolean) => {
      if (nextEnabled && (!record.extension || !record.hasSipPassword)) {
        message.info(`Vui lòng nhập mã máy lẻ và mật khẩu SIP cho ${record.displayName} trước khi bật.`);
        handleOpenConfigModal(record, { presetEnabled: true });
        return;
      }

      setTogglingStaffId(record.staffId);
      try {
        await apiClient.omicall.updateConfigAccess(record.staffId, { isEnabled: nextEnabled });
        setConfigs((prev) =>
          prev.map((row) => (row.staffId === record.staffId ? { ...row, isEnabled: nextEnabled } : row))
        );
        message.success(
          nextEnabled
            ? `Đã bật quyền gọi OmiCall cho ${record.displayName}`
            : `Đã tắt quyền gọi OmiCall của ${record.displayName}`
        );
      } catch (err) {
        message.error((err as ApiErrorPayload)?.response?.data?.message || 'Cập nhật trạng thái OmiCall thất bại');
      } finally {
        setTogglingStaffId(null);
      }
    },
    [handleOpenConfigModal]
  );

  const handleChangeHotlineMode = useCallback(
    async (record: OmicallConfigRow, mode: OmiCallOutboundHotlineMode) => {
      if (!record.extension) {
        handleOpenConfigModal(record);
        return;
      }
      setTogglingStaffId(record.staffId);
      try {
        await apiClient.omicall.updateConfigAccess(record.staffId, { outboundHotlineMode: mode });
        setConfigs((prev) =>
          prev.map((row) => (row.staffId === record.staffId ? { ...row, outboundHotlineMode: mode } : row))
        );
        message.success(`Đã cập nhật đầu số gọi ra cho ${record.displayName}`);
      } catch (err) {
        message.error((err as ApiErrorPayload)?.response?.data?.message || 'Cập nhật đầu số gọi ra thất bại');
      } finally {
        setTogglingStaffId(null);
      }
    },
    [handleOpenConfigModal]
  );

  return {
    configs,
    loadingConfigs,
    configModalOpen,
    configForm,
    selectedStaffForConfig,
    submittingConfig,
    togglingStaffId,
    fetchConfigs,
    handleOpenConfigModal,
    closeConfigModal,
    handleSaveConfig,
    handleDeleteConfig,
    handleToggleStaffAccess,
    handleChangeHotlineMode,
  };
}
