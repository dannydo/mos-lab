'use client';

import React from 'react';
import { Alert, Button, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { CheckCircle2, Copy, KeyRound } from 'lucide-react';
import type { AssetLoginAccountDto, CompanyAssetDetailDto } from '@mos-lab/shared';
import { AppIcon, DataTable, SectionCard, StatusTag } from '~/components/ui';

interface AssetLoginGuideCardProps {
  detail: CompanyAssetDetailDto;
}

function CopyTextButton({ value, label }: { value: string; label: string }) {
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      message.success(`Đã sao chép ${label}`);
    } catch {
      message.error('Không thể sao chép vào clipboard');
    }
  };
  return (
    <Button size="small" type="text" icon={<AppIcon icon={Copy} size="sm" />} onClick={() => void handleCopy()}>
      Chép
    </Button>
  );
}

export function AssetLoginGuideCard({ detail }: AssetLoginGuideCardProps) {
  if (!detail.isFleetManaged) return null;

  const accounts = detail.loginAccounts || [];
  const custodianAccount = accounts.find((a) => a.isCustodian) || null;
  const lastSucceededSync = detail.recentJobs.find((j) => j.jobType === 'SYNC_STAFF' && j.status === 'SUCCEEDED');
  const lastSyncFailed =
    !lastSucceededSync && detail.recentJobs.some((j) => j.jobType === 'SYNC_STAFF' && j.status === 'FAILED');

  const columns: ColumnsType<AssetLoginAccountDto> = [
    {
      title: 'Nhân sự',
      key: 'displayName',
      render: (_, r) => (
        <div className="text-xs">
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {r.displayName}
            {r.isCustodian ? <span className="ml-1.5 text-amber-500">(Người giữ máy)</span> : null}
          </div>
          <div className="text-slate-400">OS user: {r.osUsername}</div>
        </div>
      ),
    },
    {
      title: 'Email đăng nhập',
      dataIndex: 'loginEmail',
      key: 'loginEmail',
      render: (email: string) => (
        <div className="flex items-center gap-1 text-xs">
          <span className="font-mono">{email}</span>
          <CopyTextButton value={email} label="email" />
        </div>
      ),
    },
    {
      title: 'Mật khẩu lần đầu (SĐT)',
      key: 'initialPassword',
      width: 175,
      render: (_, r) =>
        r.initialPassword ? (
          <div className="flex items-center gap-1 text-xs">
            <span className="font-mono font-semibold tabular-nums">{r.initialPassword}</span>
            <CopyTextButton value={r.initialPassword} label="SĐT mật khẩu" />
          </div>
        ) : (
          <span className="text-xs text-slate-400">Chưa có SĐT</span>
        ),
    },
    {
      title: 'Trạng thái',
      key: 'state',
      width: 120,
      render: (_, r) =>
        r.state === 'present' ? (
          <StatusTag status="success" label="Sẵn sàng" />
        ) : (
          <StatusTag status="warning" label={r.reason === 'NO_ACCESS_RULE' ? 'Chưa phân quyền' : 'Đang khoá'} />
        ),
    },
  ];

  return (
    <SectionCard title="Hướng dẫn & Tài khoản đăng nhập máy này">
      <div className="space-y-3">
        {lastSucceededSync ? (
          <Alert
            type="success"
            showIcon
            icon={<AppIcon icon={CheckCircle2} size="sm" />}
            message={`Đã đồng bộ tài khoản thành công lúc ${new Date(
              lastSucceededSync.completedAt || lastSucceededSync.createdAt
            ).toLocaleString('vi-VN')} — Có thể đăng nhập ngay`}
          />
        ) : (
          <Alert
            type={lastSyncFailed ? 'error' : 'warning'}
            showIcon
            message={
              lastSyncFailed
                ? 'Lệnh đồng bộ gần nhất bị lỗi — Bấm "Đồng bộ tài khoản nhân viên" ở trên và chờ 1–2 phút'
                : 'Chưa ghi nhận đồng bộ thành công trên máy này — Bấm "Đồng bộ tài khoản nhân viên" và chờ 1–2 phút'
            }
          />
        )}

        {custodianAccount ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
              <AppIcon icon={KeyRound} size="sm" />
              <span>Thông tin đăng nhập cho người đang giữ máy: {custodianAccount.displayName}</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5 dark:border-slate-700">
                <div>
                  <div className="text-slate-400">Tên trên màn hình Zorin / OS User</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {custodianAccount.displayName} ({custodianAccount.osUsername})
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5 dark:border-slate-700">
                <div className="min-w-0">
                  <div className="text-slate-400">Email đăng nhập Chrome / mOS</div>
                  <div className="truncate font-mono font-semibold">{custodianAccount.loginEmail}</div>
                </div>
                <CopyTextButton value={custodianAccount.loginEmail} label="email" />
              </div>
              <div className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 sm:col-span-2">
                <div>
                  <div className="text-slate-400">Mật khẩu lần đầu (Số điện thoại trên mOS)</div>
                  <div className="font-mono text-sm font-bold tabular-nums">
                    {custodianAccount.initialPassword || 'Chưa có SĐT (hãy bổ sung trong Danh sách nhân sự)'}
                  </div>
                </div>
                {custodianAccount.initialPassword ? (
                  <CopyTextButton value={custodianAccount.initialPassword} label="mật khẩu lần đầu" />
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        <div className="rounded-lg border border-slate-200 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:text-slate-300">
          <div className="mb-1 font-semibold text-slate-800 dark:text-slate-100">3 bước đăng nhập cho nhân viên:</div>
          <div>
            1. Tại màn hình chờ Zorin, bấm chọn đúng tên/email của mình (nếu vừa mới đồng bộ hãy đợi xong lệnh Đồng bộ).
          </div>
          <div>
            2. Nhập <strong>Số điện thoại 10 số</strong> làm mật khẩu lần đầu → hệ thống yêu cầu đặt mật khẩu mới (tối
            thiểu 8 ký tự, chữ thường/số đều được).
          </div>
          <div>
            3. Vào desktop, Chrome tự mở sẵn trang đăng nhập đúng Email công việc (chỉ cần nhập mật khẩu Gmail của bạn
            để đồng bộ hồ sơ).
          </div>
        </div>

        <DataTable
          rowKey="osUsername"
          columns={columns}
          dataSource={accounts}
          pagination={false}
          size="small"
          locale={{ emptyText: 'Chưa có tài khoản nhân viên nào được phân quyền cho máy này.' }}
        />
      </div>
    </SectionCard>
  );
}
