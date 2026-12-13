'use client';

import React from 'react';
import { Button, Select } from 'antd';
import { AlertTriangle, Plus, RefreshCw, Settings2 } from 'lucide-react';
import type { MosChatGoogleDriveAccountSummary } from '@mos-lab/shared';
import type { DriveEventTypeFilter } from '../hooks/usePortalGoogleDriveApp';
import { MosChatGoogleDriveIcon } from './MosChatGoogleDriveIcon';

export interface MosChatGoogleDriveTopBannerProps {
  isDark: boolean;
  isAdmin?: boolean;
  accounts: MosChatGoogleDriveAccountSummary[];
  needsReconnectAccounts: MosChatGoogleDriveAccountSummary[];
  oauthConfigured: boolean;
  loadingAccounts: boolean;
  onConnectAccount: () => void;
  onOpenAccountsModal: () => void;
}

export const MosChatGoogleDriveTopBanner: React.FC<MosChatGoogleDriveTopBannerProps> = ({
  isDark,
  isAdmin = false,
  accounts,
  needsReconnectAccounts,
  oauthConfigured,
  loadingAccounts,
  onConnectAccount,
  onOpenAccountsModal,
}) => {
  if (loadingAccounts && accounts.length === 0) return null;

  if (accounts.length === 0) {
    return (
      <div
        data-testid="gdrive-onboarding-banner"
        className="mx-3 mt-3 p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0"
        style={{
          background: isDark ? 'rgba(15, 157, 88, 0.08)' : '#f0fdf4',
          borderColor: isDark ? 'rgba(52, 211, 153, 0.28)' : '#bbf7d0',
        }}
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <MosChatGoogleDriveIcon size={22} />
          </div>
          <div>
            <div className="text-[13.5px] font-extrabold">Kết nối Google Drive vào mOS Chat</div>
            <div className="text-[12px] opacity-80 mt-0.5 leading-relaxed">
              Nhận thông báo khi có người chia sẻ file, duyệt yêu cầu xin quyền truy cập và trả lời bình luận
              Docs/Sheets ngay tại đây. Hỗ trợ gắn nhiều tài khoản <code>@wingslashes.com</code> &amp;{' '}
              <code>@gmail.com</code>.
            </div>
            {!oauthConfigured && (
              <div className="text-[11px] font-semibold text-amber-500 mt-1">
                {isAdmin ? (
                  <>
                    Lưu ý (Admin): Server chưa cấu hình <code>GOOGLE_DRIVE_CLIENT_SECRET</code> (hoặc{' '}
                    <code>GOOGLE_CLIENT_SECRET</code>) trong file <code>.env</code>.
                  </>
                ) : (
                  'Tính năng đang chờ quản trị viên hoàn tất cấu hình kết nối Google Drive trên máy chủ.'
                )}
              </div>
            )}
          </div>
        </div>
        <Button
          type="primary"
          icon={<Plus size={14} />}
          disabled={!oauthConfigured}
          onClick={onConnectAccount}
          className="shrink-0"
        >
          Kết nối Google Drive
        </Button>
      </div>
    );
  }

  if (needsReconnectAccounts.length > 0) {
    return (
      <div
        role="status"
        data-testid="gdrive-reconnect-banner"
        className="mx-3 mt-2 px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[12px] shrink-0"
        style={{
          background: isDark ? 'rgba(245, 158, 11, 0.14)' : '#fffbeb',
          borderColor: isDark ? 'rgba(245, 158, 11, 0.4)' : '#fde68a',
          color: isDark ? '#fcd34d' : '#92400e',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle size={15} className="shrink-0 text-amber-500" />
          <span className="truncate">
            Tài khoản <b>{needsReconnectAccounts.map((a) => a.googleEmail).join(', ')}</b> cần kết nối lại để tiếp tục
            đồng bộ. (Chế độ External Testing yêu cầu kết nối lại định kỳ sau 7 ngày)
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="small" type="primary" onClick={onConnectAccount}>
            Kết nối lại 1 chạm
          </Button>
          <Button size="small" onClick={onOpenAccountsModal}>
            Quản lý
          </Button>
        </div>
      </div>
    );
  }

  return null;
};

export interface MosChatGoogleDriveBottomBarProps {
  isDark: boolean;
  surfaceBg: string;
  borderColor: string;
  accounts: MosChatGoogleDriveAccountSummary[];
  eventTypeFilter: DriveEventTypeFilter;
  setEventTypeFilter: (f: DriveEventTypeFilter) => void;
  accountFilter: 'ALL' | number;
  setAccountFilter: (val: 'ALL' | number) => void;
  syncing: boolean;
  onSyncNow: () => void;
  onOpenAccountsModal: () => void;
}

const FILTER_CHIPS: Array<{ key: DriveEventTypeFilter; label: string }> = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'ACCESS_REQUEST', label: 'Chờ duyệt quyền' },
  { key: 'FILE_SHARED', label: 'Được share' },
  { key: 'COMMENT_MENTION', label: 'Comment/@mention' },
];

export const MosChatGoogleDriveBottomBar: React.FC<MosChatGoogleDriveBottomBarProps> = ({
  isDark,
  surfaceBg,
  borderColor,
  accounts,
  eventTypeFilter,
  setEventTypeFilter,
  accountFilter,
  setAccountFilter,
  syncing,
  onSyncNow,
  onOpenAccountsModal,
}) => (
  <div
    data-testid="gdrive-bottom-controls-bar"
    className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0"
    style={{ background: surfaceBg, borderTop: `1px solid ${borderColor}` }}
  >
    <div className="flex flex-wrap items-center gap-1.5">
      {FILTER_CHIPS.map((chip) => {
        const active = eventTypeFilter === chip.key;
        return (
          <button
            key={chip.key}
            type="button"
            onClick={() => setEventTypeFilter(chip.key)}
            className="px-2.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer transition-colors"
            style={{
              background: active
                ? isDark
                  ? 'rgba(16, 185, 129, 0.22)'
                  : '#d1fae5'
                : isDark
                  ? 'rgba(255, 255, 255, 0.06)'
                  : '#f1f5f9',
              color: active ? (isDark ? '#34d399' : '#065f46') : isDark ? '#cbd5e1' : '#475569',
              border: active ? '1px solid rgba(16, 185, 129, 0.45)' : `1px solid ${borderColor}`,
            }}
          >
            {chip.label}
          </button>
        );
      })}
    </div>

    <div className="flex flex-wrap items-center gap-1.5">
      {accounts.length >= 2 && (
        <Select
          size="small"
          value={accountFilter}
          onChange={(v) => setAccountFilter(v)}
          style={{ width: 190 }}
          options={[
            { value: 'ALL', label: `Tất cả tài khoản (${accounts.length})` },
            ...accounts.map((a) => ({ value: a.id, label: a.googleEmail })),
          ]}
        />
      )}
      <Button
        size="small"
        icon={<RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />}
        loading={syncing}
        onClick={onSyncNow}
      >
        Đồng bộ ngay
      </Button>
      <Button size="small" icon={<Settings2 size={12} />} onClick={onOpenAccountsModal}>
        <span className="tabular-nums">Tài khoản ({accounts.length})</span>
      </Button>
    </div>
  </div>
);
