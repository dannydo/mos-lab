'use client';

import React from 'react';
import dayjs from 'dayjs';
import { Button, Modal, Popconfirm, Tag } from 'antd';
import { CheckCircle2, Plus, RefreshCw, Trash2, Wifi } from 'lucide-react';
import type { MosChatGoogleDriveAccountSummary, MosChatGoogleDriveOAuthMode } from '@mos-lab/shared';
import { MosChatGoogleDriveIcon } from './MosChatGoogleDriveIcon';

export interface MosChatGoogleDriveAccountsModalProps {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  isAdmin?: boolean;
  accounts: MosChatGoogleDriveAccountSummary[];
  oauthConfigured: boolean;
  workspaceOAuthConfigured?: boolean;
  personalOAuthConfigured?: boolean;
  workspaceDomain?: string;
  realtimePushConfigured: boolean;
  syncing: boolean;
  onConnectAccount: (mode?: MosChatGoogleDriveOAuthMode) => void;
  onDisconnectAccount: (accountId: number, email?: string) => void;
  onSyncAccount: (accountId?: number) => void;
}

export const MosChatGoogleDriveAccountsModal: React.FC<MosChatGoogleDriveAccountsModalProps> = ({
  open,
  onClose,
  isDark,
  isAdmin = false,
  accounts,
  oauthConfigured,
  workspaceOAuthConfigured = false,
  personalOAuthConfigured = true,
  workspaceDomain = 'wingslashes.com',
  realtimePushConfigured,
  syncing,
  onConnectAccount,
  onDisconnectAccount,
  onSyncAccount,
}) => (
  <Modal
    className="mos-chat-theme-scope"
    open={open}
    onCancel={onClose}
    footer={null}
    width={540}
    zIndex={1380}
    destroyOnClose
    title={
      <div className="flex items-center gap-2 text-[14.5px] font-extrabold">
        <MosChatGoogleDriveIcon size={18} />
        <span>Quản lý tài khoản Google Drive đã kết nối</span>
      </div>
    }
  >
    <div className="space-y-3 pt-2">
      <div
        className="p-2.5 rounded-xl text-[12px] flex items-center justify-between gap-2 border"
        style={{
          background: isDark ? 'rgba(255, 255, 255, 0.04)' : '#f8fafc',
          borderColor: isDark ? 'rgba(148, 163, 184, 0.2)' : '#e2e8f0',
        }}
      >
        <div className="flex items-center gap-2">
          <Wifi size={14} className={realtimePushConfigured ? 'text-emerald-500' : 'text-amber-500'} />
          <span>
            Chế độ đồng bộ:{' '}
            <b>{realtimePushConfigured ? 'Real-time Push + Polling dự phòng' : 'Polling tự động theo cursor'}</b>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {workspaceOAuthConfigured && personalOAuthConfigured ? (
            <>
              <Button
                size="small"
                type="primary"
                icon={<Plus size={13} />}
                onClick={() => onConnectAccount('workspace')}
              >
                @{workspaceDomain}
              </Button>
              <Button size="small" icon={<Plus size={13} />} onClick={() => onConnectAccount('personal')}>
                Gmail
              </Button>
            </>
          ) : (
            <Button
              size="small"
              type="primary"
              icon={<Plus size={13} />}
              disabled={!oauthConfigured}
              onClick={() => onConnectAccount(workspaceOAuthConfigured ? 'workspace' : 'personal')}
            >
              Thêm tài khoản
            </Button>
          )}
        </div>
      </div>

      {!oauthConfigured && (
        <div className="p-2.5 rounded-xl text-[11.5px] bg-amber-500/10 border border-amber-500/30 text-amber-500">
          {isAdmin ? (
            <>
              Server chưa cấu hình <code>GOOGLE_DRIVE_CLIENT_ID</code> / <code>GOOGLE_DRIVE_CLIENT_SECRET</code> (hoặc{' '}
              <code>GOOGLE_CLIENT_ID</code> / <code>GOOGLE_CLIENT_SECRET</code>) nên chưa thể mở luồng OAuth mới.
            </>
          ) : (
            'Quản trị viên chưa hoàn tất cấu hình kết nối Google Drive trên máy chủ.'
          )}
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="py-8 text-center text-[12.5px] opacity-75">
          Chưa có tài khoản Google nào được kết nối. Bấm <b>Thêm tài khoản</b> để nhận thông báo Drive.
        </div>
      ) : (
        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
          {accounts.map((acc) => {
            const isNeedsReconnect = acc.status === 'NEEDS_RECONNECT';
            return (
              <div
                key={acc.id}
                className="p-3 rounded-xl border flex items-center justify-between gap-3"
                style={{
                  background: isDark ? 'rgba(15, 23, 42, 0.6)' : '#ffffff',
                  borderColor: isNeedsReconnect
                    ? 'rgba(245, 158, 11, 0.5)'
                    : isDark
                      ? 'rgba(148, 163, 184, 0.2)'
                      : '#e2e8f0',
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-[13px] truncate">{acc.googleEmail}</span>
                    {isNeedsReconnect ? (
                      <Tag color="warning">Cần kết nối lại</Tag>
                    ) : (
                      <Tag color="success" icon={<CheckCircle2 size={10} className="inline mr-1" />}>
                        Đang hoạt động
                      </Tag>
                    )}
                    {acc.oauthClientMode === 'workspace' ? <Tag color="cyan">Workspace</Tag> : <Tag>Personal</Tag>}
                    {(acc.missingRequiredScopes?.length || 0) > 0 && <Tag color="warning">Thiếu quyền</Tag>}
                    {(acc.gmailWatchActive || acc.driveWatchActive) && <Tag color="blue">Push Active</Tag>}
                  </div>
                  <div className="text-[11px] opacity-70 mt-1 tabular-nums">
                    Đồng bộ lần cuối:{' '}
                    {acc.lastSyncedAt ? dayjs(acc.lastSyncedAt).format('HH:mm DD/MM/YYYY') : 'Chưa đồng bộ'}
                  </div>
                  {acc.lastError && <div className="text-[11px] text-amber-500 mt-0.5 truncate">{acc.lastError}</div>}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isNeedsReconnect ? (
                    <Button size="small" type="primary" onClick={() => onConnectAccount(acc.oauthClientMode)}>
                      Kết nối lại
                    </Button>
                  ) : (
                    <Button
                      size="small"
                      icon={<RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />}
                      loading={syncing}
                      onClick={() => onSyncAccount(acc.id)}
                    />
                  )}
                  <Popconfirm
                    title={`Ngắt kết nối ${acc.googleEmail}?`}
                    description="Lịch sử tin nhắn đã nhận trong mOS Chat vẫn được giữ lại."
                    okText="Ngắt kết nối"
                    cancelText="Huỷ"
                    onConfirm={() => onDisconnectAccount(acc.id, acc.googleEmail)}
                  >
                    <Button size="small" danger icon={<Trash2 size={12} />} />
                  </Popconfirm>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  </Modal>
);
