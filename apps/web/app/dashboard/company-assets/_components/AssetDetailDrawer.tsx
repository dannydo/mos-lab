'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Lock, Monitor, RefreshCw, ShieldCheck, Terminal, Wifi, WifiOff } from 'lucide-react';
import type { AssetHandoverDto, CompanyAssetDetailDto, FleetJobDto, FleetJobType } from '@mos-lab/shared';
import { canRunFleetRemoteOps } from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataTable, SectionCard, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import {
  ASSET_CATEGORY_LABELS,
  ASSET_STATUS_META,
  FLEET_JOB_STATUS_META,
  FLEET_JOB_TYPE_LABELS,
  HANDOVER_ACTION_META,
} from './asset-labels';
import { AssetLoginGuideCard } from './AssetLoginGuideCard';

interface AssetDetailDrawerProps {
  assetId: number | null;
  userRole?: string | null;
  onClose: () => void;
  onOpenHandover: (asset: CompanyAssetDetailDto) => void;
  onRefreshParent: () => void;
}

export function AssetDetailDrawer({
  assetId,
  userRole,
  onClose,
  onOpenHandover,
  onRefreshParent,
}: AssetDetailDrawerProps) {
  const [detail, setDetail] = useState<CompanyAssetDetailDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [jobLoading, setJobLoading] = useState<string | null>(null);
  const isAdminOps = canRunFleetRemoteOps(userRole);

  const loadDetail = useCallback(async () => {
    if (!assetId) return;
    setLoading(true);
    try {
      const data = await apiClient.companyAssets.getDetail(assetId);
      setDetail(data);
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không tải được chi tiết tài sản');
    } finally {
      setLoading(false);
    }
  }, [assetId]);

  useEffect(() => {
    if (assetId) void loadDetail();
    else setDetail(null);
  }, [assetId, loadDetail]);

  const queueRemoteJob = async (jobType: FleetJobType) => {
    if (!detail) return;
    setJobLoading(jobType);
    try {
      await apiClient.companyAssets.createJob({ assetId: detail.id, jobType });
      message.success(`Đã đưa lệnh "${FLEET_JOB_TYPE_LABELS[jobType]}" vào hàng đợi Zorin AG Bridge`);
      await loadDetail();
      onRefreshParent();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không thể gửi lệnh');
    } finally {
      setJobLoading(null);
    }
  };

  const handoverCols: ColumnsType<AssetHandoverDto> = [
    {
      title: 'Thời điểm',
      dataIndex: 'happenedAt',
      key: 'happenedAt',
      width: 145,
      render: (val: string) => (
        <span className="tabular-nums text-xs text-slate-600 dark:text-slate-300">
          {new Date(val).toLocaleString('vi-VN')}
        </span>
      ),
    },
    {
      title: 'Nghiệp vụ',
      dataIndex: 'action',
      key: 'action',
      width: 140,
      render: (action: AssetHandoverDto['action']) => (
        <StatusTag status={HANDOVER_ACTION_META[action].tag} label={HANDOVER_ACTION_META[action].label} />
      ),
    },
    {
      title: 'Giao / Nhận',
      key: 'parties',
      render: (_, r) => (
        <div className="text-xs">
          <span>{r.fromStaff?.displayName || r.fromDepartment || 'Kho công ty'}</span>
          <span className="mx-1 text-slate-400">→</span>
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            {r.toStaff?.displayName || r.toDepartment || 'Kho công ty'}
          </span>
        </div>
      ),
    },
    {
      title: 'Tình trạng & Ghi chú',
      key: 'notes',
      render: (_, r) => (
        <div className="text-xs text-slate-600 dark:text-slate-300">
          {r.conditionNote || '—'}
          {r.notes ? <div className="text-slate-400">{r.notes}</div> : null}
        </div>
      ),
    },
  ];

  const jobCols: ColumnsType<FleetJobDto> = [
    {
      title: 'Lệnh',
      dataIndex: 'jobType',
      key: 'jobType',
      render: (jt: FleetJobDto['jobType']) => <span className="text-xs font-medium">{FLEET_JOB_TYPE_LABELS[jt]}</span>,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 130,
      render: (st: FleetJobDto['status']) => (
        <StatusTag status={FLEET_JOB_STATUS_META[st].tag} label={FLEET_JOB_STATUS_META[st].label} />
      ),
    },
    {
      title: 'Tạo lúc',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 140,
      render: (val: string) => <span className="tabular-nums text-xs">{new Date(val).toLocaleString('vi-VN')}</span>,
    },
  ];

  return (
    <AdaptiveDrawer
      open={Boolean(assetId)}
      onClose={onClose}
      intent="detail"
      title={detail ? `${detail.assetCode} · ${detail.name}` : 'Chi tiết tài sản'}
      extra={
        detail ? (
          <Button type="primary" size="small" onClick={() => onOpenHandover(detail)}>
            Bàn giao / Thu hồi
          </Button>
        ) : null
      }
    >
      {loading && !detail ? (
        <StatePanel kind="loading" title="Đang tải hồ sơ tài sản..." />
      ) : !detail ? (
        <StatePanel kind="empty" title="Chưa có dữ liệu" />
      ) : (
        <div className="space-y-4">
          <SectionCard title="Thông tin chung">
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <div>
                <div className="text-xs text-slate-400">Loại tài sản</div>
                <div className="font-medium">{ASSET_CATEGORY_LABELS[detail.category]}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Trạng thái</div>
                <div className="mt-0.5">
                  <StatusTag
                    status={ASSET_STATUS_META[detail.status].tag}
                    label={ASSET_STATUS_META[detail.status].label}
                  />
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Người đang giữ</div>
                <div className="font-semibold">{detail.currentCustodian?.displayName || 'Tại kho / Dùng chung'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Hãng / Model</div>
                <div>{[detail.brand, detail.model].filter(Boolean).join(' · ') || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Serial / IMEI</div>
                <div className="tabular-nums">{detail.serialNumber || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Vị trí / Bộ phận</div>
                <div>{detail.location || detail.currentDepartment || '—'}</div>
              </div>
            </div>
          </SectionCard>

          {detail.isFleetManaged ? (
            <SectionCard title="Trạng thái & Điều khiển Office Fleet">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <StatusTag
                    status={detail.fleetOnline ? 'success' : 'default'}
                    icon={<AppIcon icon={detail.fleetOnline ? Wifi : WifiOff} size="sm" />}
                    label={detail.fleetOnline ? 'Đang Online (Tailscale)' : 'Đang Offline / Ngủ'}
                  />
                  <span className="tabular-nums text-xs text-slate-500">
                    Host: <strong>{detail.fleetHostname}</strong> · IP: {detail.tailscaleIp || '—'} · OS:{' '}
                    {detail.osInfo || '—'}
                  </span>
                </div>
              </div>

              {detail.fleetMetrics ? (
                <div className="mb-3 grid grid-cols-3 gap-2 rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-700">
                  <div>
                    <span className="text-slate-400">CPU: </span>
                    <span className="font-semibold tabular-nums">{detail.fleetMetrics.cpuPct ?? '—'}%</span>
                  </div>
                  <div>
                    <span className="text-slate-400">RAM: </span>
                    <span className="font-semibold tabular-nums">{detail.fleetMetrics.memPct ?? '—'}%</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Ổ đĩa: </span>
                    <span className="font-semibold tabular-nums">{detail.fleetMetrics.diskPct ?? '—'}%</span>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button
                  size="small"
                  icon={<AppIcon icon={RefreshCw} size="sm" />}
                  loading={jobLoading === 'SYNC_STAFF'}
                  onClick={() => queueRemoteJob('SYNC_STAFF')}
                >
                  Đồng bộ tài khoản nhân viên
                </Button>
                {isAdminOps ? (
                  <>
                    <Button
                      size="small"
                      icon={<AppIcon icon={Lock} size="sm" />}
                      loading={jobLoading === 'LOCK_SCREEN'}
                      onClick={() => queueRemoteJob('LOCK_SCREEN')}
                    >
                      Khoá màn hình
                    </Button>
                    <Button
                      size="small"
                      icon={<AppIcon icon={ShieldCheck} size="sm" />}
                      loading={jobLoading === 'PROVISION'}
                      onClick={() => queueRemoteJob('PROVISION')}
                    >
                      Cài chuẩn máy
                    </Button>
                    <Button
                      size="small"
                      icon={<AppIcon icon={Monitor} size="sm" />}
                      loading={jobLoading === 'WEEKLY_UPDATE'}
                      onClick={() => queueRemoteJob('WEEKLY_UPDATE')}
                    >
                      Cập nhật OS & Chrome
                    </Button>
                    <Button
                      size="small"
                      icon={<AppIcon icon={Terminal} size="sm" />}
                      loading={jobLoading === 'AUDIT'}
                      onClick={() => queueRemoteJob('AUDIT')}
                    >
                      Kiểm tra hệ thống
                    </Button>
                  </>
                ) : (
                  <span className="self-center text-xs text-slate-400">
                    Các lệnh kỹ thuật từ xa chỉ dành cho Admin / Super Admin.
                  </span>
                )}
              </div>
            </SectionCard>
          ) : null}

          <AssetLoginGuideCard detail={detail} />

          <SectionCard title="Lịch sử bàn giao & thu hồi">
            <DataTable
              rowKey="id"
              columns={handoverCols}
              dataSource={detail.handovers}
              pagination={false}
              size="small"
            />
          </SectionCard>

          {detail.isFleetManaged ? (
            <SectionCard title="Lệnh Fleet gần đây trên máy này">
              <DataTable rowKey="id" columns={jobCols} dataSource={detail.recentJobs} pagination={false} size="small" />
            </SectionCard>
          ) : null}
        </div>
      )}
    </AdaptiveDrawer>
  );
}
