'use client';

import React, { useState } from 'react';
import { Button, Popconfirm, Select, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Eye, Lock, Play, RefreshCw, ShieldCheck, Terminal, XCircle } from 'lucide-react';
import {
  canRunFleetRemoteOps,
  type CompanyAssetDto,
  type FleetAgentStatusDto,
  type FleetJobDto,
  type FleetJobType,
} from '@mos-lab/shared';
import { AdaptiveModal, AppIcon, DataTable, SectionCard, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { FLEET_JOB_STATUS_META, FLEET_JOB_TYPE_LABELS } from './asset-labels';

interface FleetJobsTabProps {
  jobs: FleetJobDto[];
  agents: FleetAgentStatusDto[];
  fleetAssets: CompanyAssetDto[];
  userRole?: string | null;
  loading: boolean;
  onRefresh: () => void;
}

export function FleetJobsTab({ jobs, agents, fleetAssets, userRole, loading, onRefresh }: FleetJobsTabProps) {
  const [selectedAssetId, setSelectedAssetId] = useState<number | undefined>(undefined);
  const [submittingType, setSubmittingType] = useState<string | null>(null);
  const [logModalJob, setLogModalJob] = useState<FleetJobDto | null>(null);
  const isAdminOps = canRunFleetRemoteOps(userRole);

  const dispatchJob = async (jobType: FleetJobType) => {
    setSubmittingType(jobType);
    try {
      await apiClient.companyAssets.createJob({
        assetId: selectedAssetId ?? null,
        jobType,
      });
      message.success(`Đã xếp hàng lệnh "${FLEET_JOB_TYPE_LABELS[jobType]}"`);
      onRefresh();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không thể tạo lệnh');
    } finally {
      setSubmittingType(null);
    }
  };

  const handleCancel = async (jobId: number) => {
    try {
      await apiClient.companyAssets.cancelJob(jobId);
      message.success('Đã huỷ lệnh');
      onRefresh();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không thể huỷ lệnh');
    }
  };

  const columns: ColumnsType<FleetJobDto> = [
    {
      title: 'ID',
      dataIndex: 'id',
      key: 'id',
      width: 70,
      render: (id: number) => <span className="tabular-nums font-medium">#{id}</span>,
    },
    {
      title: 'Lệnh thực thi',
      dataIndex: 'jobType',
      key: 'jobType',
      width: 220,
      render: (jt: FleetJobDto['jobType']) => <span className="font-medium">{FLEET_JOB_TYPE_LABELS[jt]}</span>,
    },
    {
      title: 'Máy mục tiêu',
      key: 'target',
      width: 170,
      render: (_, r) => r.targetHostname || 'Toàn đội máy',
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 145,
      render: (st: FleetJobDto['status']) => (
        <StatusTag status={FLEET_JOB_STATUS_META[st].tag} label={FLEET_JOB_STATUS_META[st].label} />
      ),
    },
    {
      title: 'Người yêu cầu',
      key: 'requestedBy',
      width: 150,
      render: (_, r) => r.requestedBy?.displayName || 'Hệ thống',
    },
    {
      title: 'Tóm tắt / Thời gian',
      key: 'summary',
      render: (_, r) => (
        <div className="text-xs">
          <div>{r.resultSummary || '—'}</div>
          <div className="tabular-nums text-slate-400">{new Date(r.createdAt).toLocaleString('vi-VN')}</div>
        </div>
      ),
    },
    {
      title: '',
      key: 'actions',
      width: 110,
      align: 'right',
      render: (_, r) => (
        <div className="flex justify-end gap-1">
          {r.outputLog ? (
            <Button
              size="small"
              type="text"
              icon={<AppIcon icon={Eye} size="sm" />}
              onClick={() => setLogModalJob(r)}
            />
          ) : null}
          {['PENDING', 'RUNNING'].includes(r.status) ? (
            <Popconfirm title="Huỷ lệnh này?" onConfirm={() => void handleCancel(r.id)}>
              <Button size="small" type="text" danger icon={<AppIcon icon={XCircle} size="sm" />} />
            </Popconfirm>
          ) : null}
        </div>
      ),
    },
  ];

  const primaryAgent = agents[0];

  return (
    <div className="space-y-4">
      <SectionCard
        title="Trạng thái Zorin AG Bridge & Điều khiển nhanh"
        extra={
          primaryAgent ? (
            <StatusTag
              status={primaryAgent.isHealthy ? 'success' : 'warning'}
              label={
                primaryAgent.isHealthy
                  ? `Bridge Online (${primaryAgent.agentName} · ${new Date(primaryAgent.lastHeartbeatAt).toLocaleTimeString('vi-VN')})`
                  : `Bridge chậm nhịp (${new Date(primaryAgent.lastHeartbeatAt).toLocaleString('vi-VN')})`
              }
            />
          ) : (
            <StatusTag status="default" label="Chưa nhận nhịp tim Bridge" />
          )
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <Select
            allowClear
            className="min-w-60"
            placeholder="Mục tiêu: Toàn đội máy văn phòng"
            value={selectedAssetId}
            onChange={(val) => setSelectedAssetId(val)}
            options={fleetAssets.map((a) => ({
              value: a.id,
              label: `${a.assetCode} · ${a.fleetHostname || a.name}`,
            }))}
          />
          <Button
            icon={<AppIcon icon={RefreshCw} size="sm" />}
            loading={submittingType === 'SYNC_STAFF'}
            onClick={() => void dispatchJob('SYNC_STAFF')}
          >
            Đồng bộ nhân sự
          </Button>
          {isAdminOps ? (
            <>
              <Button
                icon={<AppIcon icon={Lock} size="sm" />}
                loading={submittingType === 'LOCK_SCREEN'}
                onClick={() => void dispatchJob('LOCK_SCREEN')}
              >
                Khoá màn hình
              </Button>
              <Button
                icon={<AppIcon icon={Play} size="sm" />}
                loading={submittingType === 'WEEKLY_UPDATE'}
                onClick={() => void dispatchJob('WEEKLY_UPDATE')}
              >
                Cập nhật phần mềm
              </Button>
              <Button
                icon={<AppIcon icon={ShieldCheck} size="sm" />}
                loading={submittingType === 'PROVISION'}
                onClick={() => void dispatchJob('PROVISION')}
              >
                Cài chuẩn máy
              </Button>
              <Button
                icon={<AppIcon icon={Terminal} size="sm" />}
                loading={submittingType === 'AUDIT'}
                onClick={() => void dispatchJob('AUDIT')}
              >
                Audit hệ thống
              </Button>
            </>
          ) : (
            <span className="text-xs text-slate-400">
              Vai trò HR chỉ được chạy Đồng bộ nhân sự; các lệnh IT từ xa do Admin thực hiện.
            </span>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Nhật ký hàng đợi lệnh (Ansible / Zorin AG)">
        <DataTable rowKey="id" columns={columns} dataSource={jobs} loading={loading} pagination={{ pageSize: 15 }} />
      </SectionCard>

      <AdaptiveModal
        open={Boolean(logModalJob)}
        onCancel={() => setLogModalJob(null)}
        title={logModalJob ? `Log lệnh #${logModalJob.id} · ${FLEET_JOB_TYPE_LABELS[logModalJob.jobType]}` : 'Log'}
        intent="detail"
        footer={null}
      >
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-100">
          {logModalJob?.outputLog || 'Không có log'}
        </pre>
      </AdaptiveModal>
    </div>
  );
}
