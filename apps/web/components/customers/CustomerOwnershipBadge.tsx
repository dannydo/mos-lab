'use client';

import React from 'react';
import dayjs from 'dayjs';
import { Tooltip } from 'antd';
import { Clock, Layers, UserCheck, UserX } from 'lucide-react';
import type { Customer, CustomerOwnershipInfo } from '@mos-lab/shared';
import { StatusTag, type StatusType } from '~/components/ui';

export interface CustomerOwnershipBadgeProps {
  ownership?: CustomerOwnershipInfo | null;
  assignedStaff?: Customer['assignedStaff'];
  fallbackName?: string | null;
  size?: 'compact' | 'default';
  prefix?: boolean;
  showAssignedDate?: boolean;
  className?: string;
}

function resolveEffectiveOwnership(
  ownership?: CustomerOwnershipInfo | null,
  assignedStaff?: Customer['assignedStaff'],
  fallbackName?: string | null
): CustomerOwnershipInfo {
  if (ownership) return ownership;

  if (assignedStaff) {
    const isPending =
      assignedStaff.status === 'PENDING_ACCEPT' || assignedStaff.displayName?.includes('(Chờ xác nhận)');
    const cleanName = assignedStaff.displayName?.replace(/\s*\(Chờ xác nhận\)$/, '') || assignedStaff.displayName;
    return {
      status: isPending ? 'PENDING_ACCEPT' : 'ASSIGNED',
      staffId: assignedStaff.id,
      staffName: cleanName,
      staffUsername: assignedStaff.username,
      assignedAt: assignedStaff.assignedAt || null,
    };
  }

  const trimmedFallback = fallbackName?.trim();
  if (trimmedFallback && trimmedFallback !== 'Chưa phân bổ') {
    return {
      status: 'ASSIGNED',
      staffName: trimmedFallback,
    };
  }

  return { status: 'UNASSIGNED' };
}

function formatAssignedMeta(assignedAt?: string | null): { dateStr: string; daysDiff: number } | null {
  if (!assignedAt) return null;
  const parsed = dayjs(assignedAt);
  if (!parsed.isValid()) return null;
  return {
    dateStr: parsed.format('DD/MM/YYYY'),
    daysDiff: Math.max(0, dayjs().diff(parsed, 'day')),
  };
}

export const CustomerOwnershipBadge: React.FC<CustomerOwnershipBadgeProps> = React.memo(
  ({
    ownership,
    assignedStaff,
    fallbackName,
    size = 'default',
    prefix = false,
    showAssignedDate = false,
    className = '',
  }) => {
    const resolved = resolveEffectiveOwnership(ownership, assignedStaff, fallbackName);
    const isCompact = size === 'compact';
    const assignedMeta = formatAssignedMeta(resolved.assignedAt);

    let status: StatusType = 'default';
    let label = '';
    let tooltip = '';
    let icon: React.ReactNode = null;

    switch (resolved.status) {
      case 'ASSIGNED': {
        const staffLabel = resolved.staffName || 'BK';
        status = 'cyan';
        icon = <UserCheck className="h-3 w-3" />;
        label = prefix ? `BK phụ trách: ${staffLabel}` : staffLabel;
        if (showAssignedDate && assignedMeta && !isCompact) {
          label = `${label} · ${assignedMeta.daysDiff} ngày`;
        }
        tooltip = assignedMeta
          ? `Đang phân bổ chính thức cho BK ${staffLabel} (từ ${assignedMeta.dateStr} · ${assignedMeta.daysDiff} ngày)`
          : `Đang phân bổ chính thức cho BK ${staffLabel}`;
        break;
      }
      case 'PENDING_ACCEPT': {
        const staffLabel = resolved.staffName || 'BK';
        status = 'gold';
        icon = <Clock className="h-3 w-3" />;
        label = isCompact ? `Chờ ${staffLabel} xác nhận` : `Chờ ${staffLabel} xác nhận nhận data`;
        tooltip = assignedMeta
          ? `Đang chờ BK ${staffLabel} xác nhận nhận data (tạo ngày ${assignedMeta.dateStr})`
          : `Đang chờ BK ${staffLabel} xác nhận nhận data`;
        break;
      }
      case 'SHARED_POOL_CLAIMED': {
        const staffLabel = resolved.staffName || 'BK';
        const campaignLabel = resolved.campaignName || 'Shared Pool';
        status = 'purple';
        icon = <Layers className="h-3 w-3" />;
        label = isCompact ? `Claim: ${staffLabel}` : `${staffLabel} đang Claim · ${campaignLabel}`;
        tooltip = `Đang được BK ${staffLabel} Claim chăm sóc trong chiến dịch ${campaignLabel}`;
        break;
      }
      case 'SHARED_POOL_AVAILABLE': {
        const campaignLabel = resolved.campaignName || 'Shared Pool';
        status = 'processing';
        icon = <Layers className="h-3 w-3" />;
        label = isCompact ? `Shared Pool · ${campaignLabel}` : `Shared Pool · ${campaignLabel} (Chưa Claim)`;
        tooltip = `Khách hàng thuộc chiến dịch Shared Pool ${campaignLabel} và chưa có người Claim`;
        break;
      }
      case 'UNASSIGNED':
      default: {
        status = 'default';
        icon = <UserX className="h-3 w-3" />;
        label = isCompact ? 'Chưa phân bổ' : 'Chưa phân bổ (Pool chung)';
        tooltip = 'Khách hàng hiện chưa được phân bổ cho BK nào (Pool chung)';
        break;
      }
    }

    const sizeClass = isCompact ? 'max-w-full truncate px-2 py-0.5 text-[10px]' : 'max-w-full truncate';

    return (
      <Tooltip title={tooltip}>
        <span className={`inline-flex max-w-full items-center ${className}`}>
          <StatusTag status={status} icon={icon} label={label} className={sizeClass} />
        </span>
      </Tooltip>
    );
  }
);

CustomerOwnershipBadge.displayName = 'CustomerOwnershipBadge';
