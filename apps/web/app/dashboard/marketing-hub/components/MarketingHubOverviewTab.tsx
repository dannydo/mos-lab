'use client';

import React, { useEffect } from 'react';
import { Button, Progress } from 'antd';
import { AlertTriangle, CheckCircle2, Crown, FolderKanban, Handshake, ListTodo, Target, Wallet } from 'lucide-react';
import {
  MARKETING_HEALTH_LABELS,
  MARKETING_LIFECYCLE_LABELS,
  MARKETING_LIFECYCLE_ORDER,
  type MarketingHubOverviewResponse,
} from '@mos-lab/shared';
import { AppIcon, SectionCard, StatCard, StatePanel, StatusTag } from '~/components/ui';
import { useMaiAgentActions } from '~/context/MaiAgentContext';
import { formatCompactVND } from '~/lib/format-utils';

interface MarketingHubOverviewTabProps {
  overview: MarketingHubOverviewResponse | null;
  loading: boolean;
  onOpenCampaign: (campaignId: number) => void;
  onSwitchTab: (tab: string) => void;
}

export function MarketingHubOverviewTab({
  overview,
  loading,
  onOpenCampaign,
  onSwitchTab,
}: MarketingHubOverviewTabProps) {
  const { setMaiActiveContext } = useMaiAgentActions();

  useEffect(() => {
    if (!overview) return;
    setMaiActiveContext({
      module: 'marketing-hub',
      moduleLabel: 'Marketing & Sales Hub',
      activeTab: 'overview',
      workspaceSnapshot: {
        projectOwner: overview.projectOwner,
        totalCampaigns: overview.totalCampaigns,
        liveCampaigns: overview.liveCampaigns,
        openTasks: overview.openTasks,
        overdueTasks: overview.overdueTasks,
        atRiskCampaigns: overview.byHealth.AT_RISK,
        blockedCampaigns: overview.byHealth.BLOCKED,
      },
    });
  }, [overview, setMaiActiveContext]);

  if (loading && !overview) {
    return <StatePanel kind="loading" title="Đang tải tổng quan Marketing & Sales Hub..." />;
  }
  if (!overview) {
    return <StatePanel kind="empty" title="Chưa có dữ liệu tổng quan Marketing & Sales Hub" />;
  }

  const revPct =
    overview.totalTargetRevenue > 0
      ? Math.round((overview.totalActualRevenue / overview.totalTargetRevenue) * 1000) / 10
      : 0;
  const budgetPct =
    overview.totalBudgetPlanned > 0
      ? Math.round((overview.totalBudgetSpent / overview.totalBudgetPlanned) * 1000) / 10
      : 0;

  return (
    <div className="flex flex-col gap-4">
      <SectionCard bodyPadding="14px 18px">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AppIcon icon={Crown} size="lg" className="text-amber-500" />
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Marketing & Sales Hub — Project Owner: {overview.projectOwner}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Điều phối chiến dịch đa kênh, đối tác liên kết, tài liệu thiết kế, ngân sách & thực thi tại quầy CC
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="small" onClick={() => onSwitchTab('campaigns')}>
              Xem tất cả Chiến dịch
            </Button>
            <Button size="small" onClick={() => onSwitchTab('partnerships')}>
              Quản lý Đối tác
            </Button>
          </div>
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-[var(--mos-density-gap)]">
        <StatCard
          title="Chiến dịch đang chạy / Tổng số"
          value={`${overview.liveCampaigns} / ${overview.totalCampaigns}`}
          subValue={`AT RISK: ${overview.byHealth.AT_RISK} · BLOCKED: ${overview.byHealth.BLOCKED}`}
          icon={<AppIcon icon={Target} size="md" />}
        />
        <StatCard
          title="Doanh thu Thực đạt / Target"
          value={formatCompactVND(overview.totalActualRevenue)}
          subValue={`Target: ${formatCompactVND(overview.totalTargetRevenue)}`}
          trendText={overview.totalTargetRevenue > 0 ? `${revPct}%` : undefined}
          trendTone={
            overview.totalTargetRevenue > 0 && overview.totalActualRevenue >= overview.totalTargetRevenue
              ? 'success'
              : 'neutral'
          }
          icon={<AppIcon icon={FolderKanban} size="md" />}
        />
        <StatCard
          title="Đối tác (Partnerships)"
          value={`${overview.activePartners} / ${overview.totalPartners}`}
          subValue={`${overview.totalAssets} tài liệu trong Asset Library`}
          icon={<AppIcon icon={Handshake} size="md" />}
        />
        <StatCard
          title="Ngân sách Thực chi / Dự toán"
          value={formatCompactVND(overview.totalBudgetSpent)}
          subValue={`Dự toán: ${formatCompactVND(overview.totalBudgetPlanned)} (${budgetPct}%)`}
          icon={<AppIcon icon={Wallet} size="md" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Pipeline Vòng đời Chiến dịch (Lifecycle)">
          <div className="flex flex-col gap-2.5">
            {MARKETING_LIFECYCLE_ORDER.map((stage) => {
              const count = overview.byLifecycle[stage] || 0;
              const pct = overview.totalCampaigns > 0 ? Math.round((count / overview.totalCampaigns) * 100) : 0;
              return (
                <div key={stage} className="grid grid-cols-12 items-center gap-2 text-xs">
                  <div className="col-span-5 font-medium text-slate-700 dark:text-slate-200 truncate">
                    {MARKETING_LIFECYCLE_LABELS[stage]}
                  </div>
                  <div className="col-span-5">
                    <Progress percent={pct} size="small" showInfo={false} />
                  </div>
                  <div className="col-span-2 text-right font-bold tabular-nums">{count}</div>
                </div>
              );
            })}
          </div>
        </SectionCard>

        <SectionCard
          title="Sức khỏe & Cột mốc sắp tới (Milestones)"
          extra={
            <div className="flex flex-wrap gap-1.5">
              <StatusTag
                status="success"
                label={`${MARKETING_HEALTH_LABELS.ON_TRACK}: ${overview.byHealth.ON_TRACK}`}
              />
              <StatusTag status="warning" label={`${MARKETING_HEALTH_LABELS.AT_RISK}: ${overview.byHealth.AT_RISK}`} />
              <StatusTag status="error" label={`${MARKETING_HEALTH_LABELS.BLOCKED}: ${overview.byHealth.BLOCKED}`} />
            </div>
          }
        >
          {overview.upcomingMilestones.length === 0 ? (
            <div className="text-xs text-slate-500 py-4 flex items-center gap-2">
              <AppIcon icon={CheckCircle2} size="disclosure" className="text-emerald-500" />
              Không có milestone tồn đọng. Open tasks hiện tại: {overview.openTasks} (Quá hạn: {overview.overdueTasks}).
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {overview.upcomingMilestones.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AppIcon
                      icon={m.isLaunchBlocker ? AlertTriangle : ListTodo}
                      size="disclosure"
                      className={m.isLaunchBlocker ? 'text-rose-500' : 'text-sky-500'}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{m.title}</div>
                      <div className="text-slate-500 truncate">
                        {m.campaignName} · Hạn: {m.dueDate || 'Chưa đặt'}
                      </div>
                    </div>
                  </div>
                  <Button size="small" onClick={() => onOpenCampaign(m.campaignId)}>
                    Mở
                  </Button>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
