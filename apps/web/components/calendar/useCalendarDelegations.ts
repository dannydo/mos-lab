'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { App } from 'antd';
import {
  canCreateCalendarEvents,
  isAdminOrSuperAdminRole,
  type MosCalendarDelegationDto,
  type MosCalendarOccurrenceDto,
  type UpsertMosCalendarDelegationRequest,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';

export interface UseCalendarDelegationsParams {
  currentStaffId: number | null;
  userRole?: string | null;
  initialForStaffId?: number | null;
  onRefreshCalendar?: () => void;
}

export function useCalendarDelegations({
  currentStaffId,
  userRole,
  initialForStaffId = null,
  onRefreshCalendar,
}: UseCalendarDelegationsParams) {
  const { message } = App.useApp();
  const [myExecutives, setMyExecutives] = useState<MosCalendarDelegationDto[]>([]);
  const [mySecretaries, setMySecretaries] = useState<MosCalendarDelegationDto[]>([]);
  const [allDelegations, setAllDelegations] = useState<MosCalendarDelegationDto[]>([]);
  const [loadingDelegations, setLoadingDelegations] = useState(false);
  const [actingForStaffId, setActingForStaffId] = useState<number | null>(initialForStaffId);

  const isAdmin = isAdminOrSuperAdminRole(userRole);

  const fetchDelegations = useCallback(async () => {
    if (!currentStaffId) return;
    setLoadingDelegations(true);
    try {
      const res = await apiClient.calendar.listDelegations();
      const execs = res.myExecutives || [];
      setMyExecutives(execs);
      setMySecretaries(res.mySecretaries || []);
      setAllDelegations(res.allDelegations || []);
      setActingForStaffId((prev) => {
        if (!prev) return null;
        if (isAdmin) return prev;
        return execs.some((e) => e.executiveStaffId === prev) ? prev : null;
      });
    } catch {
      // ignore initial delegation fetch failure for restricted/test environments
    } finally {
      setLoadingDelegations(false);
    }
  }, [currentStaffId, isAdmin]);

  useEffect(() => {
    void fetchDelegations();
  }, [fetchDelegations]);

  useEffect(() => {
    if (initialForStaffId && Number.isFinite(initialForStaffId)) {
      setActingForStaffId(initialForStaffId);
    }
  }, [initialForStaffId]);

  const activeExecutive = useMemo(
    () => (actingForStaffId ? myExecutives.find((e) => e.executiveStaffId === actingForStaffId) || null : null),
    [myExecutives, actingForStaffId]
  );

  const canCreateCalendar = useMemo(
    () => canCreateCalendarEvents(userRole) || myExecutives.some((e) => e.canDirectBook || e.canPropose),
    [userRole, myExecutives]
  );

  const canMutateOccurrence = useCallback(
    (occ?: Pick<MosCalendarOccurrenceDto, 'canEdit' | 'isPrivateMaskedForDelegate'> | null): boolean => {
      if (!occ) return false;
      if (occ.isPrivateMaskedForDelegate) return false;
      if (typeof occ.canEdit === 'boolean') return occ.canEdit;
      return isAdmin;
    },
    [isAdmin]
  );

  const handleApproveProposal = useCallback(
    async (eventId: string, decision: 'APPROVE' | 'REJECT', note?: string | null): Promise<boolean> => {
      try {
        await apiClient.calendar.approveEvent(eventId, { decision, note: note ?? null });
        message.success(
          decision === 'APPROVE'
            ? 'Đã duyệt chốt lịch hẹn và gửi thông báo.'
            : 'Đã gửi phản hồi đổi giờ / từ chối cho Thư ký.'
        );
        onRefreshCalendar?.();
        return true;
      } catch (err) {
        const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        message.error(apiMsg || 'Không thể xử lý duyệt đề xuất lịch hẹn.');
        return false;
      }
    },
    [message, onRefreshCalendar]
  );

  const handleUpsertDelegation = useCallback(
    async (payload: UpsertMosCalendarDelegationRequest): Promise<boolean> => {
      try {
        await apiClient.calendar.upsertDelegation(payload);
        message.success('Đã lưu cấu hình ủy quyền Thư ký.');
        await fetchDelegations();
        return true;
      } catch (err) {
        const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        message.error(apiMsg || 'Không thể lưu ủy quyền Thư ký.');
        return false;
      }
    },
    [fetchDelegations, message]
  );

  const handleDeleteDelegation = useCallback(
    async (delegationId: number): Promise<boolean> => {
      try {
        await apiClient.calendar.deleteDelegation(delegationId);
        message.success('Đã xóa ủy quyền Thư ký.');
        await fetchDelegations();
        return true;
      } catch (err) {
        const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        message.error(apiMsg || 'Không thể xóa ủy quyền Thư ký.');
        return false;
      }
    },
    [fetchDelegations, message]
  );

  return {
    myExecutives,
    mySecretaries,
    allDelegations,
    loadingDelegations,
    actingForStaffId,
    setActingForStaffId,
    activeExecutive,
    canCreateCalendar,
    canMutateOccurrence,
    fetchDelegations,
    handleApproveProposal,
    handleUpsertDelegation,
    handleDeleteDelegation,
  };
}
