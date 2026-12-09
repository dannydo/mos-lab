'use client';

import React, { useMemo, useState } from 'react';
import { Button, Popconfirm, Progress } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Gift, Handshake, Trash2 } from 'lucide-react';
import {
  CC_COUNTER_GROUP_LABELS,
  CC_PARTNER_ACTIVITY_LABELS,
  CC_PARTNER_EMAIL_STATUS_LABELS,
  type CcCampaignLogDto,
  type CcCampaignReportResponse,
  type CcCampaignTierBreakdownItem,
  type CcPartnerOutreachCampaignReportItem,
} from '@mos-lab/shared';
import { AppIcon, DataTable, SectionCard, StatePanel, StatusTag } from '~/components/ui';
import { formatCompactVND } from '~/lib/format-utils';

interface CcCampaignReportViewProps {
  report: CcCampaignReportResponse | null;
  loading: boolean;
  onDeleteLog: (logId: number) => Promise<void>;
}

export function CcCampaignReportView({ report, loading, onDeleteLog }: CcCampaignReportViewProps) {
  const [logPage, setLogPage] = useState(1);
  const [logPageSize, setLogPageSize] = useState(10);

  const tierColumns: ColumnsType<CcCampaignTierBreakdownItem> = useMemo(
    () => [
      {
        title: 'Mốc thanh toán',
        dataIndex: 'thresholdLabel',
        key: 'thresholdLabel',
        width: 120,
        render: (label: string, rec) => (
          <div className="font-bold text-amber-600 dark:text-amber-400 tabular-nums whitespace-nowrap">
            {label} ({rec.thresholdAmount.toLocaleString('vi-VN')}đ)
          </div>
        ),
      },
      {
        title: 'Tổng lượt phát quà',
        dataIndex: 'totalCount',
        key: 'totalCount',
        width: 130,
        align: 'right',
        render: (val: number) => <span className="font-bold tabular-nums">{val.toLocaleString('vi-VN')}</span>,
      },
      {
        title: 'Khách còn gói (Renew)',
        dataIndex: 'existingCount',
        key: 'existingCount',
        width: 150,
        align: 'right',
        render: (val: number) => (
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">{val}</span>
        ),
      },
      {
        title: 'Khách lẻ (Mở gói)',
        dataIndex: 'walkInCount',
        key: 'walkInCount',
        width: 140,
        align: 'right',
        render: (val: number) => (
          <span className="text-sky-600 dark:text-sky-400 font-semibold tabular-nums">{val}</span>
        ),
      },
      {
        title: 'Gift Card',
        dataIndex: 'giftCardCount',
        key: 'giftCardCount',
        width: 100,
        align: 'right',
        render: (val: number) => <span className="tabular-nums">{val}</span>,
      },
      {
        title: 'Duo/Buddy Ticket',
        dataIndex: 'buddyTicketCount',
        key: 'buddyTicketCount',
        width: 130,
        align: 'right',
        render: (val: number) => <span className="tabular-nums">{val}</span>,
      },
      {
        title: 'Voucher Yeppeum',
        dataIndex: 'voucherCount',
        key: 'voucherCount',
        width: 130,
        align: 'right',
        render: (val: number) => <span className="tabular-nums">{val}</span>,
      },
      {
        title: 'Doanh thu mốc',
        dataIndex: 'totalPaymentAmount',
        key: 'totalPaymentAmount',
        width: 140,
        align: 'right',
        render: (val: number) => (
          <span className="font-semibold tabular-nums whitespace-nowrap">{val.toLocaleString('vi-VN')}đ</span>
        ),
      },
    ],
    []
  );

  const partnerColumns: ColumnsType<CcPartnerOutreachCampaignReportItem> = useMemo(
    () => [
      {
        title: 'Đối tác & Chiến dịch',
        dataIndex: 'partnerName',
        key: 'partnerName',
        width: 220,
        render: (partnerName: string, rec) => (
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-slate-100">{partnerName}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{rec.campaignName}</div>
          </div>
        ),
      },
      {
        title: 'Ưu đãi',
        dataIndex: 'offerSummary',
        key: 'offerSummary',
        width: 200,
        render: (offer: string, rec) => (
          <div className="text-xs">
            <div className="font-medium text-slate-700 dark:text-slate-200">{offer}</div>
            {rec.promoCode ? <StatusTag status="cyan" label={rec.promoCode} className="mt-1" /> : null}
          </div>
        ),
      },
      {
        title: 'Mail & Poster',
        dataIndex: 'emailStatus',
        key: 'emailStatus',
        width: 170,
        render: (emailStatus: CcPartnerOutreachCampaignReportItem['emailStatus'], rec) => (
          <div className="flex flex-col gap-1 items-start">
            <StatusTag
              status={emailStatus === 'CONFIRMED' || emailStatus === 'SENT' ? 'success' : 'warning'}
              label={CC_PARTNER_EMAIL_STATUS_LABELS[emailStatus]}
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {rec.hasPoster ? 'Đã có Poster' : 'Chưa có Poster'}
            </span>
          </div>
        ),
      },
      {
        title: 'Tiếp cận (Thực / Target)',
        dataIndex: 'actualReach',
        key: 'actualReach',
        width: 150,
        align: 'right',
        render: (val: number, rec) => (
          <span className="tabular-nums font-semibold">
            {val.toLocaleString('vi-VN')} / {rec.targetReach.toLocaleString('vi-VN')}
          </span>
        ),
      },
      {
        title: 'Quy đổi (Tỉ lệ %)',
        dataIndex: 'actualConversions',
        key: 'actualConversions',
        width: 150,
        align: 'right',
        render: (val: number, rec) => (
          <span className="tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
            {val.toLocaleString('vi-VN')} ({rec.conversionRatePct}%)
          </span>
        ),
      },
      {
        title: 'Doanh thu / Target',
        dataIndex: 'actualRevenue',
        key: 'actualRevenue',
        width: 170,
        align: 'right',
        render: (val: number, rec) => (
          <div className="tabular-nums text-right">
            <div className="font-bold">{formatCompactVND(val)}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              / {formatCompactVND(rec.targetRevenue)} ({rec.completionPct}%)
            </div>
          </div>
        ),
      },
    ],
    []
  );

  const logColumns: ColumnsType<CcCampaignLogDto> = useMemo(
    () => [
      {
        title: 'Ngày',
        dataIndex: 'occurredAt',
        key: 'occurredAt',
        width: 100,
        render: (d: string) => <span className="tabular-nums whitespace-nowrap">{d}</span>,
      },
      {
        title: 'Chiến dịch',
        dataIndex: 'campaignName',
        key: 'campaignName',
        width: 170,
        render: (name: string, rec) => (
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">{name}</div>
            <StatusTag
              status={rec.campaignType === 'COUNTER_GIFT_MATRIX' ? 'gold' : 'processing'}
              label={rec.campaignType === 'COUNTER_GIFT_MATRIX' ? 'Tại quầy' : 'Đối tác'}
              className="mt-0.5"
            />
          </div>
        ),
      },
      {
        title: 'Phân loại / Nhóm khách',
        key: 'detailType',
        width: 185,
        render: (_: unknown, rec) => {
          if (rec.logType === 'COUNTER_GIFT_ISSUE' && rec.customerGroup) {
            return (
              <span className="text-xs text-slate-700 dark:text-slate-200">
                {CC_COUNTER_GROUP_LABELS[rec.customerGroup]}
              </span>
            );
          }
          if (rec.partnerActivityType) {
            return (
              <span className="text-xs text-slate-700 dark:text-slate-200">
                {CC_PARTNER_ACTIVITY_LABELS[rec.partnerActivityType]}
              </span>
            );
          }
          return '-';
        },
      },
      {
        title: 'Khách hàng / Hóa đơn',
        key: 'customer',
        width: 135,
        render: (_: unknown, rec) => (
          <div className="text-xs">
            <div className="font-medium">{rec.customerName || '-'}</div>
            {rec.invoiceCode ? (
              <div className="text-slate-500 dark:text-slate-400 tabular-nums">{rec.invoiceCode}</div>
            ) : null}
          </div>
        ),
      },
      {
        title: 'Quà khớp / Kết quả',
        key: 'outcome',
        width: 210,
        render: (_: unknown, rec) =>
          rec.logType === 'COUNTER_GIFT_ISSUE' ? (
            <div className="text-xs">
              <div className="font-semibold text-amber-700 dark:text-amber-300">{rec.resolvedGiftSummary}</div>
              {rec.matchedThreshold ? (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Mốc {rec.matchedThreshold.toLocaleString('vi-VN')}đ
                </span>
              ) : null}
            </div>
          ) : (
            <div className="text-xs tabular-nums">
              Reach +{rec.reachCount} · Quy đổi +{rec.conversionCount}
            </div>
          ),
      },
      {
        title: 'Doanh thu',
        dataIndex: 'revenueAmount',
        key: 'revenueAmount',
        width: 115,
        align: 'right',
        render: (val: number) => (
          <span className="font-bold tabular-nums whitespace-nowrap">{val.toLocaleString('vi-VN')}đ</span>
        ),
      },
      {
        title: 'Xóa',
        key: 'actions',
        width: 65,
        align: 'center',
        render: (_: unknown, rec) => (
          <Popconfirm title="Xóa bản ghi phát sinh này?" onConfirm={() => onDeleteLog(rec.id)}>
            <Button size="small" type="text" danger icon={<AppIcon icon={Trash2} size="disclosure" />} />
          </Popconfirm>
        ),
      },
    ],
    [onDeleteLog]
  );

  if (loading && !report) {
    return <StatePanel kind="loading" title="Đang tổng hợp báo cáo chiến dịch..." />;
  }

  if (!report) {
    return <StatePanel kind="empty" title="Chưa có dữ liệu báo cáo trong kỳ đã chọn" />;
  }

  return (
    <div className="flex flex-col gap-4">
      {report.counterMatrixSummary.map((item) => (
        <SectionCard
          key={item.campaignId}
          title={
            <div className="flex flex-wrap items-center gap-2">
              <AppIcon icon={Gift} size="action" className="text-amber-500" />
              <span>Tiến độ Target & Quà tặng: {item.campaignName}</span>
            </div>
          }
          extra={
            <StatusTag
              status={item.completionPct >= 100 ? 'success' : 'gold'}
              label={`${item.completionPct}% Target (${formatCompactVND(item.actualRevenue)} / ${formatCompactVND(item.monthlyTotalTarget)})`}
            />
          }
        >
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3">
                <div className="text-slate-500 dark:text-slate-400">Target / CC / Ngày ({item.workingDays} ngày)</div>
                <div className="text-base font-bold tabular-nums mt-0.5 text-slate-900 dark:text-slate-100">
                  {item.dailyPerCcTarget.toLocaleString('vi-VN')}đ
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Tháng/CC: {formatCompactVND(item.monthlyPerCcTarget)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3">
                <div className="text-slate-500 dark:text-slate-400">Target Team ({item.teamSize} CC / ngày)</div>
                <div className="text-base font-bold tabular-nums mt-0.5 text-slate-900 dark:text-slate-100">
                  {item.teamDailyTarget.toLocaleString('vi-VN')}đ
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Tổng tháng: {formatCompactVND(item.monthlyTotalTarget)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3">
                <div className="text-slate-500 dark:text-slate-400">Thực đạt kỳ này</div>
                <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                  {item.actualRevenue.toLocaleString('vi-VN')}đ
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Còn lại: {formatCompactVND(item.remainingRevenue)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3">
                <div className="text-slate-500 dark:text-slate-400">Quà đã cấp (Renew / Khách lẻ)</div>
                <div className="text-base font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
                  {item.totalGiftsIssued} phần ({item.existingGroupCount} / {item.walkInGroupCount})
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {item.totalBuddyTicketsIssued} Buddy · {item.totalVouchersIssued} Voucher
                </div>
              </div>
            </div>

            <Progress percent={Math.min(100, item.completionPct)} status={item.completionPct >= 100 ? 'success' : 'active'} />

            <DataTable
              dataSource={item.tierBreakdown}
              columns={tierColumns}
              rowKey={(r) => `${item.campaignId}-${r.thresholdAmount}`}
              pagination={false}
              size="small"
              bordered
              scroll={{ x: 'max-content' }}
            />
          </div>
        </SectionCard>
      ))}

      {report.partnerOutreachSummary.length > 0 ? (
        <SectionCard
          title={
            <div className="flex items-center gap-2">
              <AppIcon icon={Handshake} size="action" className="text-sky-500" />
              <span>Hiệu quả Chiến dịch Đối tác Bên ngoài</span>
            </div>
          }
        >
          <DataTable
            dataSource={report.partnerOutreachSummary}
            columns={partnerColumns}
            rowKey="campaignId"
            pagination={false}
            size="small"
            bordered
            scroll={{ x: 'max-content' }}
          />
        </SectionCard>
      ) : null}

      <SectionCard title={`Nhật ký phát sinh thực tế trong kỳ (${report.recentLogs.length} bản ghi)`}>
        <DataTable
          dataSource={report.recentLogs}
          columns={logColumns}
          rowKey="id"
          size="small"
          bordered
          scroll={{ x: 'max-content' }}
          pagination={{
            current: logPage,
            pageSize: logPageSize,
            pageSizeOptions: ['10', '20', '50', '100'],
            showSizeChanger: true,
            showTotal: (totalCount, range) => `Hiển thị ${range[0]}–${range[1]} / ${totalCount} bản ghi`,
            onChange: (nextPage, nextSize) => {
              if (nextSize !== logPageSize) {
                setLogPageSize(nextSize);
                setLogPage(1);
                return;
              }
              setLogPage(nextPage);
            },
          }}
        />
      </SectionCard>
    </div>
  );
}
