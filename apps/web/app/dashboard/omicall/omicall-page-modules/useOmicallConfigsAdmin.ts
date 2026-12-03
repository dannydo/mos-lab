'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Form, message } from 'antd';
import type { OmiCallAccessMode, OmiCallOutboundHotlineMode, OmiCallSipPoolGroup } from '@mos-lab/shared';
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
      const defaultGroup: OmiCallSipPoolGroup =
        staff.poolGroup ||
        (staff.role === 'admin' || staff.role === 'super_admin'
          ? 'ADMIN'
          : staff.isCskhTeam
            ? 'CSKH'
            : 'TELESALES_POOL');
      const defaultMode: OmiCallAccessMode = staff.accessMode || (staff.extension ? 'DEDICATED' : 'SHARED_POOL');

      configForm.setFieldsValue({
        accessMode: defaultMode,
        poolGroup: defaultGroup,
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
      const accessMode = values.accessMode || 'SHARED_POOL';

      const payload: {
        staffId: number;
        extension?: string | null;
        phoneNumber: string | null;
        sipPassword?: string;
        isEnabled: boolean;
        outboundHotlineMode: OmiCallOutboundHotlineMode;
        accessMode: OmiCallAccessMode;
        poolGroup: OmiCallSipPoolGroup | null;
      } = {
        staffId: selectedStaffForConfig.staffId,
        extension: accessMode === 'DEDICATED' ? (values.extension || '').trim() : null,
        phoneNumber: values.phoneNumber ? values.phoneNumber.trim() : null,
        isEnabled: Boolean(values.isEnabled),
        outboundHotlineMode: (values.outboundHotlineMode || 'ROTATE') as OmiCallOutboundHotlineMode,
        accessMode,
        poolGroup: values.poolGroup || 'TELESALES_POOL',
      };

      if (accessMode === 'DEDICATED' && values.sipPassword && values.sipPassword.trim()) {
        payload.sipPassword = values.sipPassword.trim();
      }

      await apiClient.omicall.saveConfig(payload);
      message.success(`Đã cập nhật cấu hình OmiCall cho ${selectedStaffForConfig.displayName}`);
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

  const handleToggleStaffAccess = useCallback(async (record: OmicallConfigRow, nextEnabled: boolean) => {
    const hasDedicated = record.accessMode === 'DEDICATED' && Boolean(record.extension && record.hasSipPassword);
    const targetMode: OmiCallAccessMode = hasDedicated ? 'DEDICATED' : 'SHARED_POOL';
    const targetGroup: OmiCallSipPoolGroup =
      record.poolGroup ||
      (record.role === 'admin' || record.role === 'super_admin'
        ? 'ADMIN'
        : record.isCskhTeam
          ? 'CSKH'
          : 'TELESALES_POOL');

    setTogglingStaffId(record.staffId);
    try {
      await apiClient.omicall.updateConfigAccess(record.staffId, {
        isEnabled: nextEnabled,
        accessMode: targetMode,
        poolGroup: targetGroup,
      });
      setConfigs((prev) =>
        prev.map((row) =>
          row.staffId === record.staffId
            ? { ...row, isEnabled: nextEnabled, accessMode: targetMode, poolGroup: targetGroup }
            : row
        )
      );
      message.success(
        nextEnabled
          ? `Đã bật quyền gọi OmiCall (${targetMode === 'SHARED_POOL' ? targetGroup : `Ext ${record.extension}`}) cho ${record.displayName}`
          : `Đã tắt quyền gọi OmiCall của ${record.displayName}`
      );
    } catch (err) {
      message.error((err as ApiErrorPayload)?.response?.data?.message || 'Cập nhật trạng thái OmiCall thất bại');
    } finally {
      setTogglingStaffId(null);
    }
  }, []);

  const handleChangeHotlineMode = useCallback(async (record: OmicallConfigRow, mode: OmiCallOutboundHotlineMode) => {
    const targetMode: OmiCallAccessMode =
      record.accessMode === 'DEDICATED' && record.extension ? 'DEDICATED' : 'SHARED_POOL';
    setTogglingStaffId(record.staffId);
    try {
      await apiClient.omicall.updateConfigAccess(record.staffId, {
        outboundHotlineMode: mode,
        accessMode: targetMode,
        poolGroup: record.poolGroup || 'TELESALES_POOL',
      });
      setConfigs((prev) =>
        prev.map((row) =>
          row.staffId === record.staffId ? { ...row, outboundHotlineMode: mode, accessMode: targetMode } : row
        )
      );
      message.success(`Đã cập nhật đầu số gọi ra cho ${record.displayName}`);
    } catch (err) {
      message.error((err as ApiErrorPayload)?.response?.data?.message || 'Cập nhật đầu số gọi ra thất bại');
    } finally {
      setTogglingStaffId(null);
    }
  }, []);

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
