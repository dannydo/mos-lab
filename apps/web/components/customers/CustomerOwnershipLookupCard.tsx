'use client';

import React from 'react';
import { Avatar, Button } from 'antd';
import { ArrowRight, ExternalLink, Lock, Phone, ShieldAlert, User } from 'lucide-react';
import type { CustomerOwnershipLookupItem } from '@mos-lab/shared';
import { CopyPhoneButton, StatusTag } from '~/components/ui';
import { resolveCustomerAvatarUrl } from '~/lib/customer-avatar';
import { CustomerOwnershipBadge } from './CustomerOwnershipBadge';

export interface CustomerOwnershipLookupCardProps {
  items: CustomerOwnershipLookupItem[];
  loading?: boolean;
  title?: string;
  subtitle?: string;
  isMaskedRole?: boolean;
  compact?: boolean;
  onOpenCustomer?: (item: CustomerOwnershipLookupItem) => void;
  onOpenCampaign?: (campaignUrl: string) => void;
}

export const CustomerOwnershipLookupCard: React.FC<CustomerOwnershipLookupCardProps> = ({
  items,
  loading = false,
  title = 'Tra cứu chủ sở hữu theo số điện thoại',
  subtitle,
  isMaskedRole = false,
  compact = false,
  onOpenCustomer,
  onOpenCampaign,
}) => {
  if (!loading && items.length === 0) return null;

  return (
    <div
      className={`rounded-xl border border-amber-500/30 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-950/20 ${
        compact ? 'p-2.5' : 'p-3.5'
      }`}
    >
      <div className="mb-2 flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{title}</div>
          {subtitle && <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">{subtitle}</div>}
        </div>
      </div>

      {loading ? (
        <div className="py-2 text-xs text-slate-500 dark:text-slate-400">Đang kiểm tra chủ sở hữu SĐT...</div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const avatarSrc = resolveCustomerAvatarUrl(item.avatar, item.id);
            const displayPhone = item.matchedPhone || item.phone || '';
            const canCopy = !isMaskedRole && Boolean(displayPhone) && !displayPhone.includes('*');

            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200/90 bg-white px-3 py-2.5 shadow-2xs dark:border-slate-700/80 dark:bg-slate-900/80"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <Avatar
                    size={compact ? 34 : 38}
                    src={avatarSrc}
                    alt={item.name ? `Avatar ${item.name}` : 'Avatar khách hàng'}
                    icon={<User className="h-4 w-4" />}
                    className="shrink-0 border border-slate-200 bg-amber-500/15 text-amber-600 dark:border-slate-700 dark:text-amber-400"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.name || 'Khách chưa có tên'}
                      </span>
                      {item.isDeleted && <StatusTag status="error" label="Đã xóa" className="text-[10px]" />}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                      <Phone className="h-3 w-3 shrink-0 text-amber-500" />
                      <span>{displayPhone || 'Chưa có SĐT'}</span>
                      {item.isMatchedPhoneDisabled && (
                        <StatusTag status="warning" label="Số cũ / đã khóa" className="text-[10px]" />
                      )}
                      {canCopy && <CopyPhoneButton phone={displayPhone} size="xs" as="span" />}
                    </div>

                    <div className="pt-0.5">
                      <CustomerOwnershipBadge
                        ownership={item.ownership}
                        size={compact ? 'compact' : 'default'}
                        prefix
                        showAssignedDate
                      />
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {item.canOpenProfile && onOpenCustomer && (
                    <Button
                      type="primary"
                      size="small"
                      icon={<ExternalLink className="h-3.5 w-3.5" />}
                      onClick={() => onOpenCustomer(item)}
                      className="rounded-lg text-xs font-semibold"
                    >
                      Mở hồ sơ
                    </Button>
                  )}
                  {item.canOpenCampaign && item.campaignUrl && onOpenCampaign && (
                    <Button
                      type="default"
                      size="small"
                      icon={<ArrowRight className="h-3.5 w-3.5" />}
                      onClick={() => onOpenCampaign(item.campaignUrl!)}
                      className="rounded-lg border-blue-500/40 text-xs font-semibold text-blue-600 dark:text-blue-400"
                    >
                      Vào chiến dịch Claim
                    </Button>
                  )}
                  {!(item.canOpenProfile && onOpenCustomer) &&
                    !(item.canOpenCampaign && item.campaignUrl && onOpenCampaign) && (
                      <span
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        title="Khách hàng không thuộc phạm vi phân bổ của bạn"
                      >
                        <Lock className="h-3 w-3" />
                        Đã khóa hồ sơ
                      </span>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
