'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Popconfirm, Segmented, Select, Space, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import {
  BarChart3,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Gift,
  Handshake,
  MailCheck,
  Plus,
  RefreshCw,
  Target,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CC_CAMPAIGN_STATUS_LABELS,
  CC_CAMPAIGN_TYPE_LABELS,
  CC_PARTNER_EMAIL_STATUS_LABELS,
  MARKETING_HEALTH_LABELS,
  MARKETING_LIFECYCLE_LABELS,
  type CcCampaignDto,
  type CcCampaignReportResponse,
  type CcCampaignStatus,
  type CcCampaignType,
  type CcGiftMatrixTierDto,
  type CcPartnerEmailStatus,
} from '@mos-lab/shared';
import {
  AppIcon,
  CollapsibleSearchField,
  DataTable,
  SectionCard,
  StatCard,
  StatePanel,
  StatusTag,
} from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { formatCompactVND } from '~/lib/format-utils';
import { MarketingCampaignDetailDrawer } from '../../marketing-hub/components/MarketingCampaignDetailDrawer';
import { CcCampaignLogDrawer } from './cc-campaign-tab/CcCampaignLogDrawer';
import { CcCampaignPlanDrawer } from './cc-campaign-tab/CcCampaignPlanDrawer';
import { CcCampaignPosterPreview } from './cc-campaign-tab/CcCampaignPosterPreview';
import { CcCampaignReportView } from './cc-campaign-tab/CcCampaignReportView';

interface CcCampaignTabProps {
  dateRange?: [Dayjs, Dayjs];
}

export default function CcCampaignTab({ dateRange }: CcCampaignTabProps) {
  const [subView, setSubView] = useState<'plans' | 'report'>('plans');
  const [typeFilter, setTypeFilter] = useState<'ALL' | CcCampaignType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CcCampaignStatus>('ALL');
  const [searchText, setSearchText] = useState('');

  const [loading, setLoading] = useState(false);
  const [campaigns, setCampaigns] = useState<CcCampaignDto[]>([]);
  const [report, setReport] = useState<CcCampaignReportResponse | null>(null);

  const [planDrawerOpen, setPlanDrawerOpen] = useState(false);
  const [planInitialType, setPlanInitialType] = useState<CcCampaignType>('COUNTER_GIFT_MATRIX');
  const [editingCampaign, setEditingCampaign] = useState<CcCampaignDto | null>(null);

  const [logDrawerOpen, setLogDrawerOpen] = useState(false);
  const [loggingCampaign, setLoggingCampaign] = useState<CcCampaignDto | null>(null);
  const [detailCampaignId, setDetailCampaignId] = useState<number | null>(null);
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);

  const dateFrom = dateRange?.[0]?.format('YYYY-MM-DD');
  const dateTo = dateRange?.[1]?.format('YYYY-MM-DD');

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, reportRes] = await Promise.all([
        apiClient.ccCampaigns.list({
          type: typeFilter === 'ALL' ? undefined : typeFilter,
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          dateFrom,
          dateTo,
        }),
        apiClient.ccCampaigns.getReport({ dateFrom, dateTo }),
      ]);
      setCampaigns(listRes.campaigns || []);
      setReport(reportRes);
    } catch {
      message.error('Không thể tải dữ liệu Quản lý Chiến dịch CC.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const filteredCampaigns = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return campaigns;
    return campaigns.filter((c) => {
      const partnerName = c.partnerConfig?.partnerName?.toLowerCase() || '';
      const promoCode = c.partnerConfig?.promoCode?.toLowerCase() || '';
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        partnerName.includes(q) ||
        promoCode.includes(q)
      );
    });
  }, [campaigns, searchText]);

  const handleOpenCreate = (type: CcCampaignType) => {
    setEditingCampaign(null);
    setPlanInitialType(type);
    setPlanDrawerOpen(true);
  };

  const handleOpenEdit = (campaign: CcCampaignDto) => {
    setEditingCampaign(campaign);
    setPlanInitialType(campaign.campaignType);
    setPlanDrawerOpen(true);
  };

  const handleOpenLog = (campaign: CcCampaignDto) => {
    setLoggingCampaign(campaign);
    setLogDrawerOpen(true);
  };

  const handleDeleteCampaign = async (id: number) => {
    try {
      await apiClient.ccCampaigns.remove(id);
      message.success('Đã xóa chiến dịch.');
      void fetchAll();
    } catch {
      message.error('Không thể xóa chiến dịch.');
    }
  };

  const handleQuickEmailStatus = async (campaign: CcCampaignDto, emailStatus: CcPartnerEmailStatus) => {
    try {
      await apiClient.ccCampaigns.updateStatus(campaign.id, { emailStatus });
      message.success('Đã cập nhật trạng thái gửi mail đối tác.');
      void fetchAll();
    } catch {
      message.error('Không thể cập nhật trạng thái gửi mail.');
    }
  };

  const handleDeleteLog = async (logId: number) => {
    try {
      await apiClient.ccCampaigns.deleteLog(logId);
      message.success('Đã xóa bản ghi phát sinh.');
      void fetchAll();
    } catch {
      message.error('Không thể xóa bản ghi phát sinh.');
    }
  };

  const handleCloneCampaign = async (id: number) => {
    try {
      await apiClient.ccCampaigns.clone(id);
      message.success('Đã nhân bản chiến dịch thành bản nháp mới!');
      void fetchAll();
    } catch {
      message.error('Không thể nhân bản chiến dịch.');
    }
  };

  const matrixTierColumns: ColumnsType<CcGiftMatrixTierDto> = useMemo(
    () => [
      {
        title: 'Mốc',
        dataIndex: 'thresholdAmount',
        key: 'thresholdAmount',
        width: 80,
        render: (amt: number, rec) => (
          <span className="font-bold text-amber-600 dark:text-amber-400 tabular-nums">
            {rec.thresholdLabel || formatCompactVND(amt)}
          </span>
        ),
      },
      {
        title: 'Khách còn gói (Renew)',
        dataIndex: 'existingPackageGiftLabel',
        key: 'existingPackageGiftLabel',
        render: (v: string, rec) => (
          <div className="text-[11px]">
            <div className="font-semibold text-emerald-700 dark:text-emerald-300">{v}</div>
            {rec.existingVoucherLabel ? <div className="text-slate-500">+ {rec.existingVoucherLabel}</div> : null}
          </div>
        ),
      },
      {
        title: 'Khách lẻ (Mở gói)',
        dataIndex: 'walkInGiftLabel',
        key: 'walkInGiftLabel',
        render: (v: string, rec) => (
          <div className="text-[11px]">
            <div className="font-semibold text-sky-700 dark:text-sky-300">{v}</div>
            {rec.walkInVoucherLabel ? <div className="text-slate-500">+ {rec.walkInVoucherLabel}</div> : null}
          </div>
        ),
      },
    ],
    []
  );

  const overview = report?.overview;

  return (
    <div className="flex flex-col gap-4">
      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-[var(--mos-density-gap)]">
        <StatCard
          title="Chiến dịch đang quản lý"
          value={`${overview?.activeCampaigns ?? 0} / ${overview?.totalCampaigns ?? 0}`}
          subValue={`${overview?.counterCampaignCount ?? 0} Quầy · ${overview?.partnerCampaignCount ?? 0} Đối tác`}
          icon={<AppIcon icon={Target} size="md" />}
          loading={loading && !report}
        />
        <StatCard
          title="Thực đạt / Target doanh thu"
          value={formatCompactVND(overview?.totalActualRevenue ?? 0)}
          subValue={`Target: ${formatCompactVND(overview?.totalTargetRevenue ?? 0)}`}
          trendText={`${overview?.targetCompletionPct ?? 0}%`}
          icon={<AppIcon icon={BarChart3} size="md" />}
          loading={loading && !report}
        />
        <StatCard
          title="Quà tặng tại quầy đã cấp"
          value={`${(overview?.totalGiftsIssued ?? 0).toLocaleString('vi-VN')} phần`}
          subValue={`${overview?.totalBuddyTicketsIssued ?? 0} Buddy · ${overview?.totalVouchersIssued ?? 0} Voucher`}
          icon={<AppIcon icon={Gift} size="md" />}
          loading={loading && !report}
        />
        <StatCard
          title="Tiếp cận & Quy đổi Đối tác"
          value={`${(overview?.totalPartnerConversions ?? 0).toLocaleString('vi-VN')} khách`}
          subValue={`Reach: ${(overview?.totalPartnerReach ?? 0).toLocaleString('vi-VN')} (${overview?.partnerConversionRatePct ?? 0}%)`}
          icon={<AppIcon icon={Users} size="md" />}
          loading={loading && !report}
        />
      </div>

      {/* Toolbar */}
      <SectionCard bodyPadding="12px 16px">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              value={subView}
              onChange={(v) => setSubView(v as 'plans' | 'report')}
              options={[
                { label: 'Danh sách & Plan', value: 'plans' },
                { label: 'Báo cáo Tiến độ', value: 'report' },
              ]}
            />
            {subView === 'plans' ? (
              <>
                <Select<'ALL' | CcCampaignType>
                  value={typeFilter}
                  onChange={setTypeFilter}
                  className="w-48"
                  options={[
                    { value: 'ALL', label: 'Tất cả dạng campaign' },
                    ...Object.entries(CC_CAMPAIGN_TYPE_LABELS).map(([k, v]) => ({ value: k, label: v })),
                  ]}
                />
                <Select<'ALL' | CcCampaignStatus>
                  value={statusFilter}
                  onChange={setStatusFilter}
                  className="w-36"
                  options={[
                    { value: 'ALL', label: 'Mọi trạng thái' },
                    ...Object.entries(CC_CAMPAIGN_STATUS_LABELS).map(([k, v]) => ({ value: k, label: v })),
                  ]}
                />
                <CollapsibleSearchField
                  placeholder="Tìm tên, mã, đối tác..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  allowClear
                  behavior="filter"
                  expandedWidth={220}
                  expandButtonLabel="Tìm kiếm chiến dịch CC"
                />
              </>
            ) : null}
          </div>

          <Space wrap>
            <Link href="/dashboard/marketing-hub">
              <Button icon={<AppIcon icon={ExternalLink} size="disclosure" />}>Marketing & Sales Hub</Button>
            </Link>
            <Button
              icon={<AppIcon icon={RefreshCw} size="disclosure" />}
              onClick={() => void fetchAll()}
              loading={loading}
            >
              Làm mới
            </Button>
            <Button
              icon={<AppIcon icon={Plus} size="disclosure" />}
              onClick={() => handleOpenCreate('PARTNER_OUTREACH')}
            >
              Tạo Plan Đối tác
            </Button>
            <Button
              type="primary"
              icon={<AppIcon icon={Plus} size="disclosure" />}
              onClick={() => handleOpenCreate('COUNTER_GIFT_MATRIX')}
            >
              Tạo Plan Quà tại quầy
            </Button>
          </Space>
        </div>
      </SectionCard>

      {/* Main Content */}
      {subView === 'report' ? (
        <CcCampaignReportView report={report} loading={loading} onDeleteLog={handleDeleteLog} />
      ) : loading && filteredCampaigns.length === 0 ? (
        <StatePanel kind="loading" title="Đang tải danh sách chiến dịch CC..." />
      ) : filteredCampaigns.length === 0 ? (
        <StatePanel
          kind="empty"
          title="Chưa có chiến dịch CC nào"
          description="Nhấn “Tạo Plan Quà tại quầy” (VD: Wings Christmas) hoặc “Tạo Plan Đối tác” (VD: IKONIC 40%) để bắt đầu."
          extra={
            <Space wrap>
              <Button
                icon={<AppIcon icon={Plus} size="disclosure" />}
                onClick={() => handleOpenCreate('PARTNER_OUTREACH')}
              >
                Tạo Plan Đối tác
              </Button>
              <Button
                type="primary"
                icon={<AppIcon icon={Plus} size="disclosure" />}
                onClick={() => handleOpenCreate('COUNTER_GIFT_MATRIX')}
              >
                Tạo Plan Quà tại quầy
              </Button>
            </Space>
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredCampaigns.map((campaign) => {
            const isCounter = campaign.campaignType === 'COUNTER_GIFT_MATRIX';
            const statusTone =
              campaign.status === 'ACTIVE'
                ? 'success'
                : campaign.status === 'DRAFT'
                  ? 'warning'
                  : campaign.status === 'PAUSED'
                    ? 'orange'
                    : 'default';

            return (
              <SectionCard
                key={campaign.id}
                title={
                  <div className="flex flex-wrap items-center gap-2">
                    <AppIcon
                      icon={isCounter ? Gift : Handshake}
                      size="action"
                      className={isCounter ? 'text-amber-500' : 'text-sky-500'}
                    />
                    <span className="font-bold">{campaign.name}</span>
                  </div>
                }
                extra={
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusTag
                      status={isCounter ? 'gold' : 'processing'}
                      label={CC_CAMPAIGN_TYPE_LABELS[campaign.campaignType]}
                    />
                    <StatusTag
                      status={campaign.lifecycleStage === 'LIVE' ? 'success' : 'default'}
                      label={MARKETING_LIFECYCLE_LABELS[campaign.lifecycleStage || 'PLANNING']}
                    />
                    {campaign.healthStatus && campaign.healthStatus !== 'ON_TRACK' ? (
                      <StatusTag
                        status={campaign.healthStatus === 'BLOCKED' ? 'error' : 'warning'}
                        label={MARKETING_HEALTH_LABELS[campaign.healthStatus]}
                      />
                    ) : null}
                    <StatusTag status={statusTone} label={CC_CAMPAIGN_STATUS_LABELS[campaign.status]} />
                  </div>
                }
              >
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="tabular-nums">
                      Mã: <strong className="text-slate-700 dark:text-slate-200">{campaign.code}</strong>
                      {campaign.startDate || campaign.endDate
                        ? ` · ${campaign.startDate || '...'} → ${campaign.endDate || '...'}`
                        : ''}
                    </span>
                    <span className="tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                      Thực đạt: {formatCompactVND(campaign.metrics.totalRevenue)} /{' '}
                      {formatCompactVND(campaign.metrics.targetRevenue)} ({campaign.metrics.targetCompletionPct}%)
                    </span>
                  </div>

                  {isCounter && campaign.counterConfig ? (
                    <div className="flex flex-col gap-2.5 text-xs">
                      <div className="rounded-lg border border-amber-200/80 dark:border-amber-500/25 bg-amber-50/50 dark:bg-amber-500/10 px-3 py-2 text-slate-700 dark:text-slate-200">
                        <div className="font-semibold">Thông điệp & Quy tắc: Áp dụng mốc cao nhất (không cộng dồn)</div>
                        {campaign.counterConfig.campaignMessage ? (
                          <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                            {campaign.counterConfig.campaignMessage}
                          </div>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg border border-slate-200 dark:border-white/10 p-2">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">CC / Ngày</div>
                          <div className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatCompactVND(campaign.counterConfig.dailyPerCcTarget)}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 dark:border-white/10 p-2">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Team {campaign.counterConfig.teamSize} CC / Ngày
                          </div>
                          <div className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatCompactVND(campaign.counterConfig.teamDailyTarget)}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 dark:border-white/10 p-2">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">Quà đã phát</div>
                          <div className="font-bold tabular-nums text-amber-600 dark:text-amber-400">
                            {campaign.metrics.totalGiftsIssued} phần
                          </div>
                        </div>
                      </div>

                      <DataTable
                        rowKey={(r) => String(r.thresholdAmount)}
                        size="small"
                        dataSource={campaign.counterConfig.tiers}
                        columns={matrixTierColumns}
                        pagination={false}
                      />
                    </div>
                  ) : campaign.partnerConfig ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="flex flex-col gap-2">
                        <div>
                          <span className="text-slate-500 dark:text-slate-400">Đối tác: </span>
                          <strong className="text-slate-900 dark:text-slate-100">
                            {campaign.partnerConfig.partnerName}
                          </strong>
                          {campaign.partnerConfig.promoCode ? (
                            <StatusTag status="cyan" label={campaign.partnerConfig.promoCode} className="ml-2" />
                          ) : null}
                        </div>
                        <div className="text-slate-700 dark:text-slate-200">{campaign.partnerConfig.offerSummary}</div>
                        <div className="flex flex-wrap items-center gap-2">
                          <AppIcon icon={MailCheck} size="disclosure" className="text-emerald-500" />
                          <Select<CcPartnerEmailStatus>
                            size="small"
                            value={campaign.partnerConfig.emailStatus}
                            onChange={(val) => void handleQuickEmailStatus(campaign, val)}
                            className="w-48"
                            options={Object.entries(CC_PARTNER_EMAIL_STATUS_LABELS).map(([k, v]) => ({
                              value: k,
                              label: v,
                            }))}
                          />
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                          Reach: {campaign.metrics.totalReach} / {campaign.partnerConfig.targetReach} · Quy đổi:{' '}
                          {campaign.metrics.totalConversions} / {campaign.partnerConfig.targetConversions}
                        </div>
                      </div>

                      <CcCampaignPosterPreview
                        posterUrl={campaign.partnerConfig.posterUrl}
                        posterFileName={campaign.partnerConfig.posterFileName}
                      />
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-white/10">
                    <Button
                      type="primary"
                      size="small"
                      icon={<AppIcon icon={Plus} size="disclosure" />}
                      onClick={() => handleOpenLog(campaign)}
                    >
                      Nhập phát sinh
                    </Button>
                    <Space size="small" wrap>
                      <Button
                        size="small"
                        icon={<AppIcon icon={Eye} size="disclosure" />}
                        onClick={() => {
                          setDetailCampaignId(campaign.id);
                          setDetailDrawerOpen(true);
                        }}
                      >
                        Chi tiết
                      </Button>
                      <Button
                        size="small"
                        icon={<AppIcon icon={Copy} size="disclosure" />}
                        onClick={() => void handleCloneCampaign(campaign.id)}
                      >
                        Nhân bản
                      </Button>
                      <Button
                        size="small"
                        icon={<AppIcon icon={Edit3} size="disclosure" />}
                        onClick={() => handleOpenEdit(campaign)}
                      >
                        Sửa Plan
                      </Button>
                      <Popconfirm title="Xóa chiến dịch này?" onConfirm={() => void handleDeleteCampaign(campaign.id)}>
                        <Button size="small" danger icon={<AppIcon icon={Trash2} size="disclosure" />}>
                          Xóa
                        </Button>
                      </Popconfirm>
                    </Space>
                  </div>
                </div>
              </SectionCard>
            );
          })}
        </div>
      )}

      <CcCampaignPlanDrawer
        open={planDrawerOpen}
        editingCampaign={editingCampaign}
        initialType={planInitialType}
        onClose={() => setPlanDrawerOpen(false)}
        onSaved={() => void fetchAll()}
      />

      <CcCampaignLogDrawer
        open={logDrawerOpen}
        campaign={loggingCampaign}
        onClose={() => setLogDrawerOpen(false)}
        onSaved={() => void fetchAll()}
      />

      <MarketingCampaignDetailDrawer
        open={detailDrawerOpen}
        campaignId={detailCampaignId}
        onClose={() => setDetailDrawerOpen(false)}
        onChanged={() => void fetchAll()}
        onOpenEdit={(c) => {
          setDetailDrawerOpen(false);
          handleOpenEdit(c);
        }}
        onOpenLog={(c) => {
          setDetailDrawerOpen(false);
          handleOpenLog(c);
        }}
      />
    </div>
  );
}
