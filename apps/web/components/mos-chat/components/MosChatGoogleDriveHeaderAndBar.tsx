'use client';

import React from 'react';
import { Button, Select } from 'antd';
import { AlertTriangle, CheckCircle2, Plus, RefreshCw, Settings2 } from 'lucide-react';
import type { MosChatGoogleDriveAccountSummary, MosChatGoogleDriveOAuthMode } from '@mos-lab/shared';
import type { DriveEventTypeFilter } from '../hooks/usePortalGoogleDriveApp';
import { MosChatGoogleDriveIcon } from './MosChatGoogleDriveIcon';

export interface MosChatGoogleDriveTopBannerProps {
  isDark: boolean;
  isAdmin?: boolean;
  accounts: MosChatGoogleDriveAccountSummary[];
  needsReconnectAccounts: MosChatGoogleDriveAccountSummary[];
  missingScopeAccounts?: MosChatGoogleDriveAccountSummary[];
  oauthConfigured: boolean;
  workspaceOAuthConfigured?: boolean;
  personalOAuthConfigured?: boolean;
  workspaceDomain?: string;
  realtimePushConfigured?: boolean;
  hasMessages?: boolean;
  loadingAccounts: boolean;
  onConnectAccount: (mode?: MosChatGoogleDriveOAuthMode) => void;
  onOpenAccountsModal: () => void;
}

export const MosChatGoogleDriveTopBanner: React.FC<MosChatGoogleDriveTopBannerProps> = ({
  isDark,
  isAdmin = false,
  accounts,
  needsReconnectAccounts,
  missingScopeAccounts = [],
  oauthConfigured,
  workspaceOAuthConfigured = false,
  personalOAuthConfigured = true,
  workspaceDomain = 'wingslashes.com',
  realtimePushConfigured = false,
  hasMessages = true,
  loadingAccounts,
  onConnectAccount,
  onOpenAccountsModal,
}) => {
  if (loadingAccounts && accounts.length === 0) return null;

  const bothModesConfigured = Boolean(workspaceOAuthConfigured && personalOAuthConfigured);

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
              Docs/Sheets ngay tại đây. Hỗ trợ gắn nhiều tài khoản <code>@{workspaceDomain}</code> &amp;{' '}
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
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {bothModesConfigured ? (
            <>
              <Button type="primary" icon={<Plus size={14} />} onClick={() => onConnectAccount('workspace')}>
                Kết nối @{workspaceDomain}
              </Button>
              <Button icon={<Plus size={14} />} onClick={() => onConnectAccount('personal')}>
                Gmail cá nhân
              </Button>
            </>
          ) : workspaceOAuthConfigured ? (
            <Button type="primary" icon={<Plus size={14} />} onClick={() => onConnectAccount('workspace')}>
              Kết nối @{workspaceDomain}
            </Button>
          ) : (
            <Button
              type="primary"
              icon={<Plus size={14} />}
              disabled={!oauthConfigured}
              onClick={() => onConnectAccount('personal')}
            >
              Kết nối Google Drive
            </Button>
          )}
        </div>
      </div>
    );
  }

  const hasPersonalReconnect = needsReconnectAccounts.some((a) => a.oauthClientMode !== 'workspace');
  const hasWorkspaceAccount = accounts.some((a) => a.oauthClientMode === 'workspace');
  const firstMissing = missingScopeAccounts[0];
  const missingScopeLabels = (firstMissing?.missingRequiredScopes || []).map((s) =>
    s.includes('gmail') ? 'Gmail' : 'Google Drive'
  );

  return (
    <div className="flex flex-col gap-2 shrink-0">
      {needsReconnectAccounts.length > 0 && (
        <div
          role="status"
          data-testid="gdrive-reconnect-banner"
          className="mx-3 mt-2 px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[12px]"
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
              đồng bộ.
              {hasPersonalReconnect ? ' (Chế độ External Testing yêu cầu kết nối lại định kỳ sau 7 ngày)' : ''}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="small"
              type="primary"
              onClick={() => onConnectAccount(needsReconnectAccounts[0]?.oauthClientMode)}
            >
              Kết nối lại 1 chạm
            </Button>
            <Button size="small" onClick={onOpenAccountsModal}>
              Quản lý
            </Button>
          </div>
        </div>
      )}

      {missingScopeAccounts.length > 0 && (
        <div
          role="status"
          data-testid="gdrive-missing-scope-banner"
          className="mx-3 mt-2 px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[12px]"
          style={{
            background: isDark ? 'rgba(245, 158, 11, 0.14)' : '#fffbeb',
            borderColor: isDark ? 'rgba(245, 158, 11, 0.4)' : '#fde68a',
            color: isDark ? '#fcd34d' : '#92400e',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={15} className="shrink-0 text-amber-500" />
            <span className="truncate">
              Tài khoản <b>{firstMissing?.googleEmail}</b> chưa được cấp đủ quyền ({missingScopeLabels.join(', ')}) —
              vui lòng kết nối lại và bấm <b>Select all</b> ở màn hình Google.
            </span>
          </div>
          <Button size="small" type="primary" onClick={() => onConnectAccount(firstMissing?.oauthClientMode)}>
            Cấp đủ quyền (Select all)
          </Button>
        </div>
      )}

      {!hasMessages && (
        <div
          data-testid="gdrive-empty-connected-state"
          className="mx-3 mt-2 p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            background: isDark ? 'rgba(15, 23, 42, 0.45)' : '#f8fafc',
            borderColor: isDark ? 'rgba(148, 163, 184, 0.2)' : '#e2e8f0',
          }}
        >
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 size={18} className="text-emerald-500 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[13px] font-bold">
                Đã kết nối {accounts.map((a) => a.googleEmail).join(', ')} (
                {realtimePushConfigured ? 'Real-time Push đang bật' : 'Polling tự động'})
              </div>
              <div className="text-[12px] opacity-75 mt-0.5 leading-relaxed">
                Chưa có chia sẻ file, yêu cầu xin quyền hoặc bình luận mới trong 7 ngày qua. Khi có thông báo mới từ
                Google Drive / Docs / Sheets, thẻ tương tác sẽ xuất hiện tại đây.
              </div>
            </div>
          </div>
          {workspaceOAuthConfigured && !hasWorkspaceAccount && (
            <Button size="small" type="primary" icon={<Plus size={13} />} onClick={() => onConnectAccount('workspace')}>
              Kết nối @{workspaceDomain}
            </Button>
          )}
        </div>
      )}
    </div>
  );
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
