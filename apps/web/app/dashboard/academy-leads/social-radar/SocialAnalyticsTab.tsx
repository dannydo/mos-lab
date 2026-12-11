'use client';

import React from 'react';
import type { ColumnsType } from 'antd/es/table';
import { BarChart3, Trophy } from 'lucide-react';
import type {
  SocialPlatform,
  SocialPlatformBreakdownRow,
  SocialRadarKpiSummaryDto,
  SocialSalesLeaderboardRow,
} from '@mos-lab/shared';
import { AppIcon, DataTable, MetricGrid, SectionCard, StatusTag } from '~/components/ui';
import { formatCompactVND } from '~/lib/format-utils';
import { PLATFORM_META } from './social-radar-helpers';

interface SocialAnalyticsTabProps {
  analytics: SocialRadarKpiSummaryDto | null;
}

export function SocialAnalyticsTab({ analytics }: SocialAnalyticsTabProps) {
  const platformColumns: ColumnsType<SocialPlatformBreakdownRow> = [
    {
      title: 'Nền tảng',
      dataIndex: 'platform',
      width: 150,
      render: (val: SocialPlatform) => <StatusTag status={PLATFORM_META[val].tone} label={PLATFORM_META[val].label} />,
    },
    {
      title: 'Đã thu thập',
      dataIndex: 'crawledCount',
      width: 110,
      align: 'right',
      render: (val: number) => <span className="tabular-nums font-medium">{val}</span>,
    },
    {
      title: 'Bài HOT',
      dataIndex: 'hotCount',
      width: 100,
      align: 'right',
      render: (val: number) => (
        <span className="tabular-nums text-rose-600 dark:text-rose-400 font-semibold">{val}</span>
      ),
    },
    {
      title: 'Đã trả lời',
      dataIndex: 'repliedCount',
      width: 110,
      align: 'right',
      render: (val: number) => <span className="tabular-nums">{val}</span>,
    },
    {
      title: 'Chuyển Lead',
      dataIndex: 'promotedCount',
      width: 120,
      align: 'right',
      render: (val: number) => (
        <span className="tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">{val}</span>
      ),
    },
    {
      title: 'Doanh thu Academy',
      dataIndex: 'revenueVnd',
      width: 150,
      align: 'right',
      render: (val: number) => <span className="tabular-nums font-semibold">{formatCompactVND(val)}</span>,
    },
  ];

  const leaderboardColumns: ColumnsType<SocialSalesLeaderboardRow> = [
    {
      title: 'Nhân viên Sales',
      dataIndex: 'staffName',
      width: 180,
      render: (val: string) => <span className="font-medium">{val}</span>,
    },
    {
      title: 'Đã trả lời',
      dataIndex: 'repliedCount',
      width: 100,
      align: 'right',
      render: (val: number) => <span className="tabular-nums">{val}</span>,
    },
    {
      title: 'Đúng SLA 15p',
      dataIndex: 'slaHitRatePct',
      width: 120,
      align: 'right',
      render: (val: number) => <span className="tabular-nums">{val}%</span>,
    },
    {
      title: 'Khách rep lại',
      dataIndex: 'engagedCount',
      width: 120,
      align: 'right',
      render: (val: number) => <span className="tabular-nums">{val}</span>,
    },
    {
      title: 'Lead chuyển đổi',
      dataIndex: 'promotedCount',
      width: 130,
      align: 'right',
      render: (val: number) => (
        <span className="tabular-nums font-semibold text-blue-600 dark:text-blue-400">{val}</span>
      ),
    },
    {
      title: 'Chốt khóa (WON)',
      dataIndex: 'wonCount',
      width: 130,
      align: 'right',
      render: (val: number) => (
        <span className="tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">{val}</span>
      ),
    },
    {
      title: 'Doanh thu',
      dataIndex: 'revenueVnd',
      width: 150,
      align: 'right',
      render: (val: number) => <span className="tabular-nums font-semibold">{formatCompactVND(val)}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <MetricGrid
        columns={4}
        items={[
          { key: 'crawled', title: 'Tổng câu hỏi thu thập', value: analytics?.crawledTotal ?? 0 },
          { key: 'replied', title: 'Đã trả lời chuyên môn', value: analytics?.repliedTotal ?? 0 },
          { key: 'promoted', title: 'Lead Academy tạo mới', value: analytics?.promotedTotal ?? 0 },
          {
            key: 'revenue',
            title: 'Doanh thu từ Social Radar',
            value: analytics?.totalRevenueVnd ?? 0,
            format: 'vnd',
          },
        ]}
      />

      <SectionCard
        title={
          <span className="inline-flex items-center gap-2">
            <AppIcon icon={BarChart3} size={16} />
            Hiệu quả từng nền tảng (Facebook · TikTok · Threads · YouTube · Web · Blog)
          </span>
        }
        className="p-4"
      >
        <DataTable<SocialPlatformBreakdownRow>
          rowKey="platform"
          columns={platformColumns}
          dataSource={analytics?.platformBreakdown ?? []}
          scroll={{ x: 'max-content' }}
          pagination={false}
        />
      </SectionCard>

      <SectionCard
        title={
          <span className="inline-flex items-center gap-2">
            <AppIcon icon={Trophy} size={16} />
            Bảng xếp hạng Sales Social (SLA 15 phút · Tỷ lệ rep · Lead · Doanh thu)
          </span>
        }
        className="p-4"
      >
        <DataTable<SocialSalesLeaderboardRow>
          rowKey="staffId"
          columns={leaderboardColumns}
          dataSource={analytics?.salesLeaderboard ?? []}
          scroll={{ x: 'max-content' }}
          pagination={false}
        />
      </SectionCard>
    </div>
  );
}
