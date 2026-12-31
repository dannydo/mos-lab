'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, DatePicker, Segmented, Select } from 'antd';
import dayjs from 'dayjs';
import { Download, Info, PhoneCall, RefreshCw } from 'lucide-react';
import type {
  Cskh24hDrilldownFilter,
  Cskh24hQueryParams,
  Cskh24hRangePreset,
  Cskh24hReportResponse,
  Cskh24hServiceFilter,
  Cskh24hStaffRow,
  Cskh24hTeamFilter,
} from '@mos-lab/shared';
import { AppIcon, FeaturePage } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { Cskh24hKpiCards } from './components/Cskh24hKpiCards';
import { Cskh24hCharts } from './components/Cskh24hCharts';
import { Cskh24hMonthlyTable } from './components/Cskh24hMonthlyTable';
import { Cskh24hStaffTable } from './components/Cskh24hStaffTable';
import { Cskh24hDrilldownDrawer } from './components/Cskh24hDrilldownDrawer';

const { RangePicker } = DatePicker;

export default function Cskh24hReportPage() {
  const [preset, setPreset] = useState<Cskh24hRangePreset>('6m');
  const [customRange, setCustomRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [storeId, setStoreId] = useState<number | 'ALL'>('ALL');
  const [serviceType, setServiceType] = useState<Cskh24hServiceFilter>('ALL');
  const [teamGroup, setTeamGroup] = useState<Cskh24hTeamFilter>('ALL');

  const [report, setReport] = useState<Cskh24hReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMonth, setDrawerMonth] = useState<string | undefined>(undefined);
  const [drawerStaff, setDrawerStaff] = useState<{ id: number; name: string } | undefined>(undefined);
  const [drawerFilter, setDrawerFilter] = useState<Cskh24hDrilldownFilter>('ALL');

  const queryParams = useMemo<Cskh24hQueryParams>(() => {
    const base: Cskh24hQueryParams = {
      preset,
      storeId,
      serviceType,
      teamGroup,
    };
    if (preset === 'custom' && customRange) {
      base.dateFrom = customRange[0].format('YYYY-MM-DD');
      base.dateTo = customRange[1].format('YYYY-MM-DD');
    }
    return base;
  }, [preset, customRange, storeId, serviceType, teamGroup]);

  const fetchReport = useCallback(async () => {
    if (preset === 'custom' && !customRange) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getCskh24hReport(queryParams);
      setReport(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tải báo cáo CSKH 24h');
    } finally {
      setLoading(false);
    }
  }, [preset, customRange, queryParams]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  const handleOpenDrilldown = useCallback(
    (month: string | undefined, filter: Cskh24hDrilldownFilter, staff?: Cskh24hStaffRow) => {
      setDrawerMonth(month);
      setDrawerStaff(staff ? { id: staff.staffId, name: staff.staffName } : undefined);
      setDrawerFilter(filter);
      setDrawerOpen(true);
    },
    []
  );

  const handleExportCsv = useCallback(
    async (extra?: { month?: string; drilldownFilter?: Cskh24hDrilldownFilter; staffId?: number; search?: string }) => {
      try {
        const blob = await apiClient.exportCskh24hCsv({
          ...queryParams,
          ...extra,
        });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `bao-cao-cskh-24h-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Không thể xuất file CSV');
      }
    },
    [queryParams]
  );

  const storeOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Tất cả chi nhánh' },
      ...(report?.stores || []).map((s) => ({
        value: s.id,
        label: s.isDisabled ? `${s.name} (Ngưng)` : s.name,
      })),
    ],
    [report?.stores]
  );

  const activeFilterCount =
    (storeId !== 'ALL' ? 1 : 0) + (serviceType !== 'ALL' ? 1 : 0) + (teamGroup !== 'ALL' ? 1 : 0);

  return (
    <FeaturePage
      title="Báo Cáo Gọi CSKH 24h"
      subtitle="Theo dõi tỷ lệ gọi sau nối mi (D+1 & mở rộng D+2..3), bốc máy, book lại và vấn đề phát hiện"
      icon={<AppIcon icon={PhoneCall} size="md" className="text-sky-500" />}
      headerActions={
        <div className="flex items-center gap-2">
          <Button icon={<AppIcon icon={RefreshCw} size="sm" />} onClick={() => void fetchReport()} loading={loading}>
            Làm mới
          </Button>
          <Button type="primary" icon={<AppIcon icon={Download} size="sm" />} onClick={() => void handleExportCsv()}>
            Xuất CSV
          </Button>
        </div>
      }
      toolbar={{
        primary: (
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<Cskh24hRangePreset>
              value={preset}
              onChange={(val) => setPreset(val)}
              options={[
                { label: '3 tháng', value: '3m' },
                { label: '6 tháng', value: '6m' },
                { label: '12 tháng', value: '12m' },
                { label: 'Tùy chọn', value: 'custom' },
              ]}
            />
            {preset === 'custom' && (
              <RangePicker
                value={customRange}
                onChange={(vals) => {
                  if (vals && vals[0] && vals[1]) {
                    setCustomRange([vals[0], vals[1]]);
                  } else {
                    setCustomRange(null);
                  }
                }}
                format="DD/MM/YYYY"
              />
            )}
          </div>
        ),
        onClearFilters: () => {
          setStoreId('ALL');
          setServiceType('ALL');
          setTeamGroup('ALL');
        },
        activeFilterCount,
        filters: (
          <div className="flex flex-wrap items-center gap-2">
            <Select<number | 'ALL'>
              value={storeId}
              onChange={(val) => setStoreId(val)}
              options={storeOptions}
              className="min-w-44"
              aria-label="Chi nhánh"
            />
            <Select<Cskh24hServiceFilter>
              value={serviceType}
              onChange={(val) => setServiceType(val)}
              className="min-w-40"
              aria-label="Loại dịch vụ"
              options={[
                { value: 'ALL', label: 'Nối mới + Dặm mi' },
                { value: 'NEW', label: 'Chỉ Nối mới (Normal)' },
                { value: 'REFILL', label: 'Chỉ Dặm mi (Retain)' },
              ]}
            />
            <Select<Cskh24hTeamFilter>
              value={teamGroup}
              onChange={(val) => setTeamGroup(val)}
              className="min-w-40"
              aria-label="Đội ngũ gọi"
              options={[
                { value: 'ALL', label: 'Tất cả nhóm gọi' },
                { value: 'TELESALES', label: 'Nhóm Telesales' },
                { value: 'CSKH', label: 'Nhóm CSKH' },
                { value: 'OTHER', label: 'Khác / Admin' },
              ]}
            />
          </div>
        ),
      }}
    >
      <div className="space-y-4">
        {report?.dataCoverage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
            <AppIcon icon={Info} size="sm" className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
            <div className="space-y-0.5">
              <div>
                <strong>
                  Phạm vi dữ liệu ({report.dataCoverage.dateFrom} → {report.dataCoverage.dateTo}):
                </strong>{' '}
                Log CRM bắt đầu ghi nhận từ{' '}
                <span className="font-semibold tabular-nums">{report.dataCoverage.crmCallLogMinDate || '—'}</span>; tổng
                đài OmiCall outbound bùng nổ xác thực từ{' '}
                <span className="font-semibold tabular-nums">{report.dataCoverage.omicallOutboundRampDate}</span>.
              </div>
              <div className="text-sky-800/90 dark:text-sky-300/90">
                Mẫu số gồm lượt <strong>Nối mới + Dặm mi</strong> hoàn thành (loại trừ Tháo mi & Mua sản phẩm). Vấn đề
                đã loại trừ{' '}
                <strong className="tabular-nums">
                  {report.dataCoverage.excludedSpeedTicketCount.toLocaleString('vi-VN')}
                </strong>{' '}
                ticket tốc độ CV nội bộ (<code>Servicing time 30% longer</code>) và chỉ tính ticket bảo hành ≤6 ngày +
                phản hồi qua cuộc gọi + ghi chú lỗi.
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <Cskh24hKpiCards
          summary={report?.summary}
          loading={loading && !report}
          onQuickDrilldown={(filter) => handleOpenDrilldown(undefined, filter)}
        />

        <Cskh24hCharts
          monthly={report?.monthly || []}
          issueBreakdown={report?.issueBreakdown || []}
          loading={loading && !report}
        />

        <Cskh24hMonthlyTable
          monthly={report?.monthly || []}
          loading={loading && !report}
          onOpenDrilldown={(month, filter) => handleOpenDrilldown(month, filter)}
        />

        <Cskh24hStaffTable
          staffStats={report?.staffStats || []}
          loading={loading && !report}
          onInspectStaff={(staff) => handleOpenDrilldown(undefined, 'CALLED_72H', staff)}
        />
      </div>

      <Cskh24hDrilldownDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        baseQuery={queryParams}
        month={drawerMonth}
        staffId={drawerStaff?.id}
        staffName={drawerStaff?.name}
        initialFilter={drawerFilter}
        onExportCsv={(extra) => void handleExportCsv(extra)}
      />
    </FeaturePage>
  );
}
