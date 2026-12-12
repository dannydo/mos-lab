'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Select, Space, Tabs, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Edit3,
  FileCheck2,
  Gift,
  Handshake,
  ListTodo,
  Plus,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  CC_CAMPAIGN_STATUS_LABELS,
  CC_CAMPAIGN_TYPE_LABELS,
  MARKETING_HEALTH_LABELS,
  MARKETING_LIFECYCLE_LABELS,
  MARKETING_LIFECYCLE_ORDER,
  type CcCampaignDto,
  type CcGiftMatrixTierDto,
  type MarketingCampaignDetailDto,
  type MarketingCampaignHealth,
  type MarketingCampaignLifecycleStage,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataTable, StatCard, StatePanel, StatusTag } from '~/components/ui';
import { useMaiAgentActions } from '~/context/MaiAgentContext';
import { apiClient } from '~/lib/api-client';
import { formatCompactVND } from '~/lib/format-utils';
import {
  CampaignActivityTab,
  CampaignAssetsTab,
  CampaignBudgetTab,
  CampaignTasksTab,
} from './MarketingCampaignDetailOpsTabs';

interface MarketingCampaignDetailDrawerProps {
  campaignId: number | null;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  onOpenEdit?: (campaign: CcCampaignDto) => void;
  onOpenLog?: (campaign: CcCampaignDto) => void;
}

export function MarketingCampaignDetailDrawer({
  campaignId,
  open,
  onClose,
  onChanged,
  onOpenEdit,
  onOpenLog,
}: MarketingCampaignDetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<MarketingCampaignDetailDto | null>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [transitioning, setTransitioning] = useState(false);
  const { setMaiActiveContext, clearActiveCampaignContext, openSidebar } = useMaiAgentActions();

  const loadDetail = useCallback(async () => {
    if (!campaignId) return;
    setLoading(true);
    try {
      const res = await apiClient.ccCampaigns.getDetail(campaignId);
      setDetail(res.detail);
    } catch {
      message.error('Không thể tải chi tiết chiến dịch.');
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    if (open && campaignId) {
      setActiveTab('overview');
      void loadDetail();
    } else if (!open) {
      clearActiveCampaignContext();
    }
  }, [open, campaignId, loadDetail, clearActiveCampaignContext]);

  useEffect(() => {
    if (!open || !detail?.campaign) return;
    setMaiActiveContext({
      module: 'marketing-hub',
      moduleLabel: 'Marketing & Sales Hub',
      activeCampaignId: detail.campaign.id,
      activeCampaignCode: detail.campaign.code,
      activeCampaignName: detail.campaign.name,
      activeCampaignLifecycle: detail.campaign.lifecycleStage || 'PLANNING',
      activeCampaignHealth: detail.campaign.healthStatus || 'ON_TRACK',
      activeDrawerTab: activeTab,
      workspaceSnapshot: {
        launchReadinessReady: detail.launchReadiness.ready,
        missingRequirementsCount: detail.launchReadiness.missingRequirements.length,
        tasksCount: detail.tasks.length,
        assetsCount: detail.assets.length,
        budgetItemsCount: detail.budgetItems.length,
      },
    });
  }, [open, detail, activeTab, setMaiActiveContext]);

  useEffect(() => {
    if (!open || !campaignId) return;
    const handleRefresh = () => {
      void loadDetail();
    };
    window.addEventListener('mos-marketing-hub:refresh', handleRefresh);
    return () => window.removeEventListener('mos-marketing-hub:refresh', handleRefresh);
  }, [open, campaignId, loadDetail]);

  const handleLifecycleChange = async (nextStage: MarketingCampaignLifecycleStage) => {
    if (!detail) return;
    setTransitioning(true);
    try {
      await apiClient.ccCampaigns.transitionLifecycle(detail.campaign.id, { lifecycleStage: nextStage });
      message.success(`Đã chuyển sang giai đoạn ${MARKETING_LIFECYCLE_LABELS[nextStage]}.`);
      await loadDetail();
      onChanged();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      message.error(msg || 'Không thể chuyển giai đoạn chiến dịch.');
    } finally {
      setTransitioning(false);
    }
  };

  const handleHealthChange = async (healthStatus: MarketingCampaignHealth) => {
    if (!detail) return;
    setTransitioning(true);
    try {
      await apiClient.ccCampaigns.transitionLifecycle(detail.campaign.id, { healthStatus });
      message.success('Đã cập nhật trạng thái sức khỏe chiến dịch.');
      await loadDetail();
      onChanged();
    } catch {
      message.error('Không thể cập nhật trạng thái sức khỏe.');
    } finally {
      setTransitioning(false);
    }
  };

  const handleClone = async () => {
    if (!detail) return;
    try {
      await apiClient.ccCampaigns.clone(detail.campaign.id);
      message.success('Đã nhân bản chiến dịch thành bản nháp mới!');
      onChanged();
    } catch {
      message.error('Không thể nhân bản chiến dịch.');
    }
  };

  const tierColumns: ColumnsType<CcGiftMatrixTierDto> = [
    {
      title: 'Mốc thanh toán',
      dataIndex: 'thresholdAmount',
      key: 'thresholdAmount',
      render: (amt: number, rec) => (
        <span className="font-bold text-amber-600 dark:text-amber-400 tabular-nums">
          {rec.thresholdLabel || formatCompactVND(amt)} ({amt.toLocaleString('vi-VN')}đ)
        </span>
      ),
    },
    {
      title: 'Nhóm Khách còn gói (Renew)',
      dataIndex: 'existingPackageGiftLabel',
      key: 'existingPackageGiftLabel',
      render: (v: string, rec) => (
        <div>
          <div className="font-medium">{v}</div>
          <div className="text-[11px] text-slate-500">
            {rec.existingGiftCardTier || '—'} · {rec.existingBuddyTicketCount} Ticket · {rec.existingVoucherLabel || '—'}
          </div>
        </div>
      ),
    },
    {
      title: 'Nhóm Khách lẻ (Mở gói)',
      dataIndex: 'walkInGiftLabel',
      key: 'walkInGiftLabel',
      render: (v: string, rec) => (
        <div>
          <div className="font-medium">{v}</div>
          <div className="text-[11px] text-slate-500">
            {rec.walkInGiftCardTier || '—'} · {rec.walkInBuddyTicketCount} Ticket · {rec.walkInVoucherLabel || '—'}
          </div>
        </div>
      ),
    },
  ];

  const c = detail?.campaign;

  return (
    <AdaptiveDrawer
      open={open}
      onClose={onClose}
      width={1060}
      zIndex={1040}
      title={
        c ? (
          <div className="flex flex-wrap items-center gap-2">
            <AppIcon
              icon={c.campaignType === 'COUNTER_GIFT_MATRIX' ? Gift : Handshake}
              size="action"
              className="text-amber-500"
            />
            <span className="font-bold">{c.name}</span>
            <StatusTag status="purple" label={`Policy v${c.policyVersion || 1}`} />
            <StatusTag status="processing" label={CC_CAMPAIGN_TYPE_LABELS[c.campaignType]} />
          </div>
        ) : (
          'Chi tiết Chiến dịch'
        )
      }
      extra={
        c ? (
          <Space wrap>
            <Button
              size="small"
              data-testid="drawer-ask-mai-btn"
              icon={<AppIcon icon={Sparkles} size="disclosure" className="text-amber-500" />}
              onClick={openSidebar}
            >
              Ask MAI
            </Button>
            <Button size="small" icon={<AppIcon icon={Copy} size="disclosure" />} onClick={() => void handleClone()}>
              Nhân bản
            </Button>
            {onOpenEdit ? (
              <Button size="small" icon={<AppIcon icon={Edit3} size="disclosure" />} onClick={() => onOpenEdit(c)}>
                Sửa Plan
              </Button>
            ) : null}
            {onOpenLog ? (
              <Button type="primary" size="small" icon={<AppIcon icon={Plus} size="disclosure" />} onClick={() => onOpenLog(c)}>
                Nhập phát sinh
              </Button>
            ) : null}
          </Space>
        ) : null
      }
    >
      {loading && !detail ? (
        <StatePanel kind="loading" title="Đang tải không gian làm việc chiến dịch..." />
      ) : !detail || !c ? (
        <StatePanel kind="empty" title="Không có dữ liệu chiến dịch" />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 p-3 bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Lifecycle:</span>
              <Select<MarketingCampaignLifecycleStage>
                size="small"
                loading={transitioning}
                value={c.lifecycleStage || 'PLANNING'}
                onChange={(val) => void handleLifecycleChange(val)}
                className="w-56"
                options={MARKETING_LIFECYCLE_ORDER.map((stage) => ({
                  value: stage,
                  label: MARKETING_LIFECYCLE_LABELS[stage],
                  disabled: stage === 'LIVE' && !detail.launchReadiness.ready,
                }))}
              />
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 ml-2">Health:</span>
              <Select<MarketingCampaignHealth>
                size="small"
                loading={transitioning}
                value={c.healthStatus || 'ON_TRACK'}
                onChange={(val) => void handleHealthChange(val)}
                className="w-40"
                options={Object.entries(MARKETING_HEALTH_LABELS).map(([k, v]) => ({ value: k, label: v }))}
              />
              <StatusTag status="default" label={CC_CAMPAIGN_STATUS_LABELS[c.status]} />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Owner: <strong className="text-slate-900 dark:text-slate-100">{c.ownerName || '—'}</strong> · Mã: {c.code}
            </div>
          </div>

          {!detail.launchReadiness.ready ? (
            <Alert
              type="warning"
              showIcon
              icon={<AppIcon icon={AlertTriangle} size="disclosure" />}
              message="Chưa đủ điều kiện chuyển sang LIVE (Launch Readiness Gate)"
              description={detail.launchReadiness.missingRequirements.join(' · ')}
            />
          ) : (
            <Alert
              type="success"
              showIcon
              icon={<AppIcon icon={CheckCircle2} size="disclosure" />}
              message="Đủ điều kiện khởi chạy (Launch Readiness Passed)"
            />
          )}

          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: 'overview',
                label: 'Overview',
                children: (
                  <div className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <StatCard
                        title="Doanh thu thực đạt"
                        value={formatCompactVND(c.metrics.totalRevenue)}
                        subValue={`Target: ${formatCompactVND(c.metrics.targetRevenue)} (${c.metrics.targetCompletionPct}%)`}
                      />
                      <StatCard
                        title="Ngân sách đã chi"
                        value={formatCompactVND(c.budgetSpent || 0)}
                        subValue={`Dự toán: ${formatCompactVND(c.budgetPlanned || 0)}`}
                      />
                      <StatCard
                        title="Tasks hoàn thành"
                        value={`${c.taskStats?.done ?? 0} / ${c.taskStats?.total ?? 0}`}
                        subValue={`Quá hạn: ${c.taskStats?.overdue ?? 0}`}
                      />
                      <StatCard
                        title="Tài liệu / Phát sinh"
                        value={`${detail.assets.length} tài liệu`}
                        subValue={`${detail.logs.length} lượt ghi nhận`}
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs rounded-xl border border-slate-200 dark:border-white/10 p-4">
                      <div>
                        <div className="text-slate-500 mb-1">Mục tiêu kinh doanh</div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">{c.businessGoal || c.description || '—'}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1">Đối tác & Kênh triển khai</div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {detail.partner ? `${detail.partner.name} · ` : ''}
                          {(c.channels || []).join(', ') || 'Chưa cấu hình kênh'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1">Chi nhánh áp dụng</div>
                        <div className="font-medium">{(c.branchCodes || []).join(', ') || 'Toàn hệ thống'}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1">Timeline</div>
                        <div className="font-medium tabular-nums">
                          {c.startDate || '...'} → {c.endDate || '...'}
                        </div>
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                key: 'plan',
                label: 'Plan & Ma trận',
                children: c.counterConfig ? (
                  <div className="flex flex-col gap-3">
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      Quy tắc: <strong>{c.counterConfig.ruleMode}</strong> (Áp dụng mốc cao nhất, không cộng dồn) ·{' '}
                      {c.counterConfig.campaignMessage}
                    </div>
                    <DataTable
                      rowKey={(r) => String(r.thresholdAmount)}
                      size="small"
                      dataSource={c.counterConfig.tiers}
                      columns={tierColumns}
                      pagination={false}
                    />
                  </div>
                ) : (
                  <div className="text-xs rounded-xl border border-slate-200 dark:border-white/10 p-4 space-y-2">
                    <div>
                      <strong>Đối tác:</strong> {c.partnerConfig?.partnerName || detail.partner?.name || '—'}
                    </div>
                    <div>
                      <strong>Ưu đãi:</strong> {c.partnerConfig?.offerSummary || '—'}
                    </div>
                    <div>
                      <strong>Nội dung gửi mail / thông điệp:</strong> {c.partnerConfig?.emailContent || '—'}
                    </div>
                  </div>
                ),
              },
              {
                key: 'tasks',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <AppIcon icon={ListTodo} size="disclosure" /> Tasks ({detail.tasks.length})
                  </span>
                ),
                children: <CampaignTasksTab detail={detail} onRefresh={() => { void loadDetail(); onChanged(); }} />,
              },
              {
                key: 'assets',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <AppIcon icon={FileCheck2} size="disclosure" /> Assets ({detail.assets.length})
                  </span>
                ),
                children: <CampaignAssetsTab detail={detail} onRefresh={() => { void loadDetail(); onChanged(); }} />,
              },
              {
                key: 'execution',
                label: `Execution (${detail.logs.length})`,
                children: (
                  <DataTable
                    rowKey="id"
                    size="small"
                    dataSource={detail.logs}
                    pagination={{ pageSize: 8 }}
                    columns={[
                      { title: 'Ngày', dataIndex: 'occurredAt', key: 'occurredAt', width: 110 },
                      { title: 'Khách hàng', dataIndex: 'customerName', key: 'customerName', render: (v) => v || '—' },
                      {
                        title: 'Quà / Hoạt động',
                        key: 'summary',
                        render: (_, row) => row.resolvedGiftSummary || row.partnerActivityType || '—',
                      },
                      {
                        title: 'Doanh thu',
                        dataIndex: 'revenueAmount',
                        key: 'revenueAmount',
                        align: 'right',
                        render: (v: number) => <span className="tabular-nums font-semibold">{formatCompactVND(v)}</span>,
                      },
                    ]}
                  />
                ),
              },
              {
                key: 'budget',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <AppIcon icon={Wallet} size="disclosure" /> Budget ({detail.budgetItems.length})
                  </span>
                ),
                children: <CampaignBudgetTab detail={detail} onRefresh={() => { void loadDetail(); onChanged(); }} />,
              },
              {
                key: 'analytics',
                label: 'Analytics',
                children: (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <StatCard title="% Đạt Target" value={`${c.metrics.targetCompletionPct}%`} />
                    <StatCard title="Quà tại quầy" value={`${c.metrics.totalGiftsIssued}`} />
                    <StatCard title="Reach Đối tác" value={`${c.metrics.totalReach}`} />
                    <StatCard title="Quy đổi Đối tác" value={`${c.metrics.totalConversions}`} />
                  </div>
                ),
              },
              {
                key: 'activity',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <AppIcon icon={Activity} size="disclosure" /> Activity
                  </span>
                ),
                children: <CampaignActivityTab activities={detail.activities} />,
              },
            ]}
          />
        </div>
      )}
    </AdaptiveDrawer>
  );
}
