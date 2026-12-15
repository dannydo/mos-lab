'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Select, Tabs, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ArrowLeftRight, Edit3, Laptop, Plus, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import {
  COMPANY_ASSET_CATEGORIES,
  COMPANY_ASSET_STATUSES,
  type CompanyAssetDto,
  type CompanyAssetsSummaryDto,
  type FleetAccessRuleDto,
  type FleetAgentStatusDto,
  type FleetJobDto,
  type SafeAny,
  type Staff,
  type Team,
} from '@mos-lab/shared';
import { AppIcon, DataTable, FeaturePage, MetricGrid, SearchField, SectionCard, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { ASSET_CATEGORY_LABELS, ASSET_STATUS_META } from './_components/asset-labels';
import { AssetDetailDrawer } from './_components/AssetDetailDrawer';
import { AssetFormModal } from './_components/AssetFormModal';
import { AssetHandoverModal } from './_components/AssetHandoverModal';
import { FleetAccessTab } from './_components/FleetAccessTab';
import { FleetJobsTab } from './_components/FleetJobsTab';

export default function CompanyAssetsPage() {
  const [userRole, setUserRole] = useState<string>('');
  const [summary, setSummary] = useState<CompanyAssetsSummaryDto | null>(null);
  const [assets, setAssets] = useState<CompanyAssetDto[]>([]);
  const [rules, setRules] = useState<FleetAccessRuleDto[]>([]);
  const [jobs, setJobs] = useState<FleetJobDto[]>([]);
  const [agents, setAgents] = useState<FleetAgentStatusDto[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);

  const [categoryFilter, setCategoryFilter] = useState<string | undefined>(undefined);
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<CompanyAssetDto | null>(null);
  const [handoverAsset, setHandoverAsset] = useState<CompanyAssetDto | null>(null);
  const [detailAssetId, setDetailAssetId] = useState<number | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('mos_user');
      if (raw) {
        const parsed = JSON.parse(raw) as SafeAny;
        setUserRole(String(parsed?.role || ''));
      }
    } catch {
      // Ignore storage error
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [summaryRes, assetsRes, rulesRes, jobsRes, agentsRes, staffRes, teamsRes] = await Promise.all([
        apiClient.companyAssets.getSummary(),
        apiClient.companyAssets.list({
          category: categoryFilter,
          status: statusFilter,
          keyword: keyword.trim() || undefined,
        }),
        apiClient.companyAssets.listAccessRules(),
        apiClient.companyAssets.listJobs(),
        apiClient.companyAssets.getBridgeStatus(),
        apiClient.staff.list(),
        apiClient.teams.list().catch(() => ({ teams: [] })),
      ]);
      setSummary(summaryRes);
      setAssets(assetsRes);
      setRules(rulesRes);
      setJobs(jobsRes);
      setAgents(agentsRes);
      setStaffList(staffRes);
      setTeams(teamsRes.teams || []);
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không tải được dữ liệu tài sản công ty');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, statusFilter, keyword]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const fleetAssets = useMemo(() => assets.filter((a) => a.isFleetManaged), [assets]);

  const metricItems = useMemo(
    () => [
      { key: 'total', title: 'Tổng tài sản', value: summary?.totalAssets ?? 0, format: 'number' as const },
      { key: 'in-use', title: 'Đang bàn giao', value: summary?.inUseCount ?? 0, format: 'number' as const },
      { key: 'available', title: 'Sẵn sàng tại kho', value: summary?.availableCount ?? 0, format: 'number' as const },
      {
        key: 'fleet-online',
        title: 'Máy IT Online / Tổng Fleet',
        value: `${summary?.fleetOnlineCount ?? 0} / ${summary?.fleetManagedCount ?? 0}`,
      },
    ],
    [summary]
  );

  const assetColumns: ColumnsType<CompanyAssetDto> = [
    {
      title: 'Mã TS',
      dataIndex: 'assetCode',
      key: 'assetCode',
      width: 120,
      render: (code: string) => <span className="font-semibold tabular-nums">{code}</span>,
    },
    {
      title: 'Tên tài sản & Thiết bị',
      key: 'name',
      render: (_, r) => (
        <div>
          <div className="font-semibold text-slate-900 dark:text-slate-100">{r.name}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {ASSET_CATEGORY_LABELS[r.category]}
            {r.serialNumber ? ` · SN: ${r.serialNumber}` : ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 135,
      render: (st: CompanyAssetDto['status']) => (
        <StatusTag status={ASSET_STATUS_META[st].tag} label={ASSET_STATUS_META[st].label} />
      ),
    },
    {
      title: 'Người giữ / Vị trí',
      key: 'custodian',
      width: 190,
      render: (_, r) => (
        <div className="text-xs">
          <div className="font-medium">{r.currentCustodian?.displayName || 'Tại kho / Dùng chung'}</div>
          <div className="text-slate-400">{r.currentDepartment || r.location || '—'}</div>
        </div>
      ),
    },
    {
      title: 'Office Fleet',
      key: 'fleet',
      width: 170,
      render: (_, r) =>
        r.isFleetManaged ? (
          <div className="space-y-1">
            <StatusTag
              status={r.fleetOnline ? 'success' : 'default'}
              icon={<AppIcon icon={r.fleetOnline ? Wifi : WifiOff} size="sm" />}
              label={r.fleetOnline ? 'Online' : 'Offline'}
            />
            <div className="tabular-nums text-[11px] text-slate-400">{r.tailscaleIp || r.fleetHostname}</div>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Thủ công</span>
        ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 160,
      align: 'right',
      render: (_, r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="small" icon={<AppIcon icon={ArrowLeftRight} size="sm" />} onClick={() => setHandoverAsset(r)}>
            Giao/Trả
          </Button>
          <Button
            size="small"
            type="text"
            icon={<AppIcon icon={Edit3} size="sm" />}
            onClick={() => {
              setEditingAsset(r);
              setFormOpen(true);
            }}
          />
        </div>
      ),
    },
  ];

  return (
    <FeaturePage
      title="Tài Sản Công Ty & Thiết Bị IT"
      subtitle="Quản lý vòng đời tài sản, bàn giao nhân sự và kết nối đồng bộ máy văn phòng qua Zorin AG Bridge"
      icon={<AppIcon icon={Laptop} size="lg" className="text-indigo-500" />}
      headerActions={
        <div className="flex flex-wrap gap-2">
          <Button icon={<AppIcon icon={RefreshCw} size="sm" />} onClick={() => void loadAll()} loading={loading}>
            Làm mới
          </Button>
          <Button
            type="primary"
            icon={<AppIcon icon={Plus} size="sm" />}
            onClick={() => {
              setEditingAsset(null);
              setFormOpen(true);
            }}
          >
            Thêm tài sản
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <MetricGrid items={metricItems} columns={4} />

        <Tabs
          defaultActiveKey="assets"
          items={[
            {
              key: 'assets',
              label: `Danh mục tài sản (${assets.length})`,
              children: (
                <SectionCard>
                  <div className="mb-4 flex flex-wrap items-center gap-3">
                    <div className="min-w-60 flex-1">
                      <SearchField
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                        placeholder="Tìm theo mã TS, tên máy, serial, chi nhánh..."
                      />
                    </div>
                    <Select
                      allowClear
                      className="w-48"
                      placeholder="Loại tài sản"
                      value={categoryFilter}
                      onChange={setCategoryFilter}
                      options={COMPANY_ASSET_CATEGORIES.map((c) => ({
                        value: c,
                        label: ASSET_CATEGORY_LABELS[c],
                      }))}
                    />
                    <Select
                      allowClear
                      className="w-44"
                      placeholder="Trạng thái"
                      value={statusFilter}
                      onChange={setStatusFilter}
                      options={COMPANY_ASSET_STATUSES.map((st) => ({
                        value: st,
                        label: ASSET_STATUS_META[st].label,
                      }))}
                    />
                  </div>

                  <DataTable
                    rowKey="id"
                    columns={assetColumns}
                    dataSource={assets}
                    loading={loading}
                    pagination={{ pageSize: 20 }}
                    onRow={(record) => ({
                      onClick: () => setDetailAssetId(record.id),
                      className: 'cursor-pointer',
                    })}
                  />
                </SectionCard>
              ),
            },
            {
              key: 'fleet-access',
              label: `Phân quyền đăng nhập máy (${rules.length})`,
              children: (
                <FleetAccessTab
                  rules={rules}
                  fleetAssets={fleetAssets}
                  staffList={staffList}
                  teams={teams}
                  loading={loading}
                  onRefresh={() => void loadAll()}
                />
              ),
            },
            {
              key: 'fleet-jobs',
              label: `Lệnh & Nhật ký IT (${jobs.length})`,
              children: (
                <FleetJobsTab
                  jobs={jobs}
                  agents={agents}
                  fleetAssets={fleetAssets}
                  userRole={userRole}
                  loading={loading}
                  onRefresh={() => void loadAll()}
                />
              ),
            },
          ]}
        />
      </div>

      <AssetFormModal
        open={formOpen}
        editingAsset={editingAsset}
        onClose={() => {
          setFormOpen(false);
          setEditingAsset(null);
        }}
        onSaved={() => void loadAll()}
      />

      <AssetHandoverModal
        open={Boolean(handoverAsset)}
        asset={handoverAsset}
        staffList={staffList}
        onClose={() => setHandoverAsset(null)}
        onSaved={() => void loadAll()}
      />

      <AssetDetailDrawer
        assetId={detailAssetId}
        userRole={userRole}
        onClose={() => setDetailAssetId(null)}
        onOpenHandover={(asset) => setHandoverAsset(asset)}
        onRefreshParent={() => void loadAll()}
      />
    </FeaturePage>
  );
}
