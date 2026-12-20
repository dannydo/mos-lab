'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Card, Space, Button, Input, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { CheckCircle2, Eye, Info, Maximize2, Minimize2, RotateCw, Search, Trophy, X } from 'lucide-react';
import {
  CsStaffTipLeaderboardEntry,
  CsStaffTipRecord,
  removeVietnameseTones,
  type ReportComparisonMode,
} from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';
import { AppIcon, DataTable, StatusTag, TableIndexHeader } from '~/components/ui';
import BkAvatar from '../../bk/components/BkAvatar';
import { formatStoreCode } from '../../bk/components/BkTipTab';
import { usePreviousReportPeriod } from '../../../../hooks/usePreviousReportPeriod';
import CsStaffTipSummaryCards from './CsStaffTipSummaryCards';

const { Text } = Typography;

interface CsStaffTipTabProps {
  dateRange: [dayjs.Dayjs, dayjs.Dayjs] | null;
  selectedStore: string;
  comparisonMode: ReportComparisonMode;
}

const formatCurrency = (val: number) => {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(val);
};

export default function CsStaffTipTab({ dateRange, selectedStore, comparisonMode }: CsStaffTipTabProps) {
  const previousPeriod = usePreviousReportPeriod(dateRange ?? undefined, comparisonMode);

  const [loading, setLoading] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [leaderboard, setLeaderboard] = useState<CsStaffTipLeaderboardEntry[]>([]);
  const [summary, setSummary] = useState({
    totalBookingsCount: 0,
    tippedBookingsCount: 0,
    totalCustomerTip: 0,
    totalCsTipBonus: 0,
  });
  const [previousSummary, setPreviousSummary] = useState<{
    totalBookingsCount: number;
    tippedBookingsCount: number;
    totalCustomerTip: number;
    totalCsTipBonus: number;
  } | null>(null);

  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [selectedStaffName, setSelectedStaffName] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [isCompact, setIsCompact] = useState(false);
  const [detailRecords, setDetailRecords] = useState<Array<CsStaffTipRecord & { rowKeyId: string }>>([]);

  const fetchLeaderboard = useCallback(async () => {
    if (!dateRange?.[0] || !dateRange?.[1]) return;
    setLoading(true);
    try {
      const [res, previousRes] = await Promise.all([
        apiClient.cs.getStaffTipLeaderboard({
          dateFrom: dateRange[0].format('YYYY-MM-DD'),
          dateTo: dateRange[1].format('YYYY-MM-DD'),
          storeId: selectedStore,
        }),
        previousPeriod
          ? apiClient.cs.getStaffTipLeaderboard({ ...previousPeriod.params, storeId: selectedStore })
          : Promise.resolve(null),
      ]);
      setLeaderboard(res.leaderboard || []);
      setSummary(
        res.summary || { totalBookingsCount: 0, tippedBookingsCount: 0, totalCustomerTip: 0, totalCsTipBonus: 0 }
      );
      setPreviousSummary(previousRes?.summary || null);
    } catch (err) {
      console.error('Error loading CS staff tip leaderboard', err);
    } finally {
      setLoading(false);
    }
  }, [dateRange, previousPeriod, selectedStore]);

  const fetchDetails = useCallback(async () => {
    if (!dateRange?.[0] || !dateRange?.[1]) return;
    setDetailsLoading(true);
    try {
      const res = await apiClient.cs.getStaffTipDetails({
        staffId: selectedStaffId || 'ALL',
        dateFrom: dateRange[0].format('YYYY-MM-DD'),
        dateTo: dateRange[1].format('YYYY-MM-DD'),
        storeId: selectedStore,
      });
      const data = (res.data || []).map((item, idx) => ({
        ...item,
        rowKeyId: `${item.orderId || 'tip'}_${idx}`,
      }));
      setDetailRecords(data);
    } catch (err) {
      console.error('Error fetching CS staff tip details', err);
    } finally {
      setDetailsLoading(false);
    }
  }, [dateRange, selectedStore, selectedStaffId]);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  useEffect(() => {
    const handleDataChanged = () => {
      fetchLeaderboard();
      fetchDetails();
    };
    window.addEventListener('mos-data-updated', handleDataChanged);
    window.addEventListener('mos-call-log-saved', handleDataChanged);
    window.addEventListener('mos-customer-updated', handleDataChanged);
    window.addEventListener('mos-booking-updated', handleDataChanged);
    return () => {
      window.removeEventListener('mos-data-updated', handleDataChanged);
      window.removeEventListener('mos-call-log-saved', handleDataChanged);
      window.removeEventListener('mos-customer-updated', handleDataChanged);
      window.removeEventListener('mos-booking-updated', handleDataChanged);
    };
  }, [fetchLeaderboard, fetchDetails]);

  const handleSelectStaff = (staffId: string, staffName?: string) => {
    if (selectedStaffId === staffId) {
      setSelectedStaffId(null);
      setSelectedStaffName(null);
    } else {
      setSelectedStaffId(staffId);
      const found = leaderboard.find((item) => String(item.staffId) === staffId);
      setSelectedStaffName(staffName || found?.displayName || `CS #${staffId}`);
    }
  };

  const filteredDetailRecords = useMemo(() => {
    if (!searchText) return detailRecords;
    const q = removeVietnameseTones(searchText);
    return detailRecords.filter(
      (r) =>
        removeVietnameseTones(r.clientName).includes(q) ||
        (r.staffName && removeVietnameseTones(r.staffName).includes(q)) ||
        (r.store && removeVietnameseTones(r.store).includes(q))
    );
  }, [detailRecords, searchText]);

  const columns: ColumnsType<CsStaffTipLeaderboardEntry> = [
    {
      title: 'Hạng',
      dataIndex: 'rank',
      key: 'rank',
      width: 60,
      align: 'center',
      render: (rank: number) => {
        if (rank === 1) return <span className="text-lg leading-none">🥇</span>;
        if (rank === 2) return <span className="text-lg leading-none">🥈</span>;
        if (rank === 3) return <span className="text-lg leading-none">🥉</span>;
        return <span className="tabular-nums font-semibold text-slate-500 text-xs">#{rank}</span>;
      },
    },
    {
      title: 'Nhân Viên CS',
      dataIndex: 'displayName',
      key: 'displayName',
      render: (name: string, record) => {
        const isSelected = selectedStaffId === String(record.staffId);
        return (
          <Space
            className="cursor-pointer group whitespace-nowrap"
            size={8}
            onClick={(e) => {
              e.stopPropagation();
              handleSelectStaff(String(record.staffId), name);
            }}
          >
            <BkAvatar name={name} src={record.avatar} size={32} />
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`font-semibold text-xs transition-colors whitespace-nowrap ${
                  isSelected
                    ? 'text-amber-500 dark:text-amber-400 underline underline-offset-2'
                    : 'text-slate-800 dark:text-slate-100 hover:text-amber-500 dark:hover:text-amber-400'
                }`}
              >
                {name}
              </span>
              <span className="text-[11px] text-slate-400 font-medium whitespace-nowrap">
                · {formatStoreCode(record.store)}
              </span>
              {isSelected && (
                <StatusTag
                  status="gold"
                  icon={<AppIcon icon={CheckCircle2} size={11} />}
                  label="Đang lọc"
                  className="text-[10px] py-0 px-1.5"
                />
              )}
            </div>
          </Space>
        );
      },
    },
    {
      title: 'Số Đơn Được Tip',
      dataIndex: 'tippedBookingsCount',
      key: 'tippedBookingsCount',
      align: 'center',
      render: (val: number, r) => (
        <span className="tabular-nums font-bold text-xs text-pink-500 dark:text-pink-400">
          {val} / {r.totalBookingsCount}
        </span>
      ),
    },
    {
      title: 'Tip (Lẻ / Combo)',
      key: 'tipBreakdown',
      align: 'center',
      render: (_, r) => {
        const singleTip = r.singleCustomerTip || 0;
        const comboTip = r.comboCustomerTip || 0;
        return (
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            <Tooltip title={`Tip từ đơn dịch vụ lẻ: ${formatCurrency(singleTip)}`}>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 tabular-nums">
                <span className="text-[10px] uppercase font-semibold opacity-75">Lẻ</span>
                {formatCurrency(singleTip)}
              </span>
            </Tooltip>
            {comboTip > 0 && (
              <Tooltip title={`Tip từ đơn dùng/bán combo: ${formatCurrency(comboTip)}`}>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 tabular-nums">
                  <span className="text-[10px] uppercase font-semibold opacity-75">Combo</span>
                  {formatCurrency(comboTip)}
                </span>
              </Tooltip>
            )}
          </div>
        );
      },
    },
    {
      title: 'Tổng Tip Khách Cho',
      dataIndex: 'totalCustomerTip',
      key: 'totalCustomerTip',
      align: 'right',
      render: (val: number) => (
        <span className="tabular-nums font-semibold text-xs text-slate-600 dark:text-slate-300">
          {formatCurrency(val)}
        </span>
      ),
    },
    {
      title: 'CS Tip Bonus (% Share)',
      dataIndex: 'totalCsTipBonus',
      key: 'totalCsTipBonus',
      align: 'right',
      render: (val: number) => (
        <span className="tabular-nums font-bold text-sm text-pink-500 dark:text-pink-400">{formatCurrency(val)}</span>
      ),
    },
    {
      title: 'Chi tiết',
      key: 'action',
      align: 'center',
      render: (_, record) => {
        const isSelected = selectedStaffId === String(record.staffId);
        return (
          <Button
            type="default"
            size="small"
            icon={<AppIcon icon={Eye} size={13} className="text-amber-500 dark:text-amber-400" />}
            className="text-[11px] font-medium border-slate-300 dark:border-slate-700 hover:border-amber-400 hover:text-amber-400 px-2"
            onClick={(e) => {
              e.stopPropagation();
              handleSelectStaff(String(record.staffId), record.displayName);
            }}
          >
            {isSelected ? 'Bỏ lọc' : 'Chi tiết'}
          </Button>
        );
      },
    },
  ];

  const detailColumns: ColumnsType<CsStaffTipRecord & { rowKeyId: string }> = [
    {
      title: <TableIndexHeader />,
      key: 'stt',
      width: 50,
      align: 'center',
      render: (_, __, index) => <span className="tabular-nums text-xs text-slate-500 font-medium">{index + 1}</span>,
    },
    {
      title: 'Thời Gian',
      dataIndex: 'checkinTime',
      key: 'checkinTime',
      render: (dateStr: string) => (
        <span className="tabular-nums text-xs text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
          {dateStr ? dateStr.replace('T', ' ').substring(0, 16) : '-'}
        </span>
      ),
    },
    {
      title: 'Khách Hàng',
      dataIndex: 'clientName',
      key: 'clientName',
      render: (name: string, record) => (
        <div className="flex items-center gap-2 whitespace-nowrap">
          <BkAvatar name={name || 'Khách hàng'} src={record.clientAvatar} size={28} />
          <span className="font-semibold text-xs text-sky-600 dark:text-sky-400">{name || 'Khách hàng'}</span>
        </div>
      ),
    },
    {
      title: 'Nhân Viên CS',
      dataIndex: 'staffName',
      key: 'staffName',
      render: (sName: string, record) => (
        <div className="flex items-center gap-2 whitespace-nowrap">
          <BkAvatar name={sName || 'CSKH'} src={record.staffAvatar} size={28} />
          <span className="font-medium text-xs text-slate-600 dark:text-slate-300">{sName || '-'}</span>
        </div>
      ),
    },
    {
      title: 'Chi Nhánh',
      dataIndex: 'store',
      key: 'store',
      align: 'center',
      render: (val: string) => (
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
          · {formatStoreCode(val)}
        </span>
      ),
    },
    {
      title: 'Loại Đơn',
      dataIndex: 'bookingCategory',
      key: 'bookingCategory',
      align: 'center',
      render: (cat: string, r) => {
        const isCombo = r.isCombo || cat === 'COMBO';
        return isCombo ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 tabular-nums">
            Combo
          </span>
        ) : (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 tabular-nums">
            Lẻ
          </span>
        );
      },
    },
    {
      title: 'Tip',
      dataIndex: 'totalCustomerTip',
      key: 'totalCustomerTip',
      align: 'right',
      render: (val: number) => (
        <span className="tabular-nums font-semibold text-xs text-slate-600 dark:text-slate-300">
          {formatCurrency(val)}
        </span>
      ),
    },
    {
      title: 'Thưởng Tip',
      dataIndex: 'csTipAmount',
      key: 'csTipAmount',
      align: 'right',
      render: (val: number, r) => (
        <span className="tabular-nums font-bold text-xs text-pink-500 dark:text-pink-400 whitespace-nowrap">
          +{formatCurrency(val)} <span className="text-[10px] text-slate-400 font-normal">· {r.csTipPercentage}%</span>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Summary Header */}
      <CsStaffTipSummaryCards
        summary={summary}
        previousSummary={previousSummary}
        previousPeriod={previousPeriod}
        dateRange={dateRange}
        comparisonMode={comparisonMode}
        formatCurrency={formatCurrency}
      />

      {/* Tip Leaderboard */}
      <Card className="shadow-sm border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <AppIcon icon={Trophy} size="md" />
            </div>
            <div>
              <h3 className="text-lg font-bold m-0 text-slate-900 dark:text-slate-100">CS Leaderboard - Tip</h3>
              <Text type="secondary" className="text-xs">
                Xếp hạng thành tích các Nhân Viên CSKH (CS) trong khoảng thời gian lọc
              </Text>
            </div>
          </div>
          <Text type="secondary" className="text-xs flex items-center gap-1">
            <AppIcon icon={Info} size="sm" className="text-amber-500" />
            <span>Click vào dòng CS để lọc danh sách chi tiết bên dưới</span>
          </Text>
        </div>

        <DataTable
          dataSource={leaderboard}
          columns={columns}
          rowKey="staffId"
          loading={loading}
          pagination={false}
          size="middle"
          className="tabular-nums"
          mobileEmptyDescription="Chưa có dữ liệu Nhân Viên CS trong kỳ này"
          mobileRecordKey={(record) => String(record.staffId)}
          mobileRenderer={(record) => {
            const isSelected = selectedStaffId === String(record.staffId);
            return (
              <button
                type="button"
                className={`w-full min-w-0 text-left ${
                  isSelected ? 'rounded-lg bg-amber-500/10 ring-1 ring-amber-400/60 p-2' : ''
                }`}
                aria-pressed={isSelected}
                aria-label={`Lọc theo Nhân Viên CS ${record.displayName || 'không tên'}`}
                onClick={() => handleSelectStaff(String(record.staffId), record.displayName)}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-6 shrink-0 text-center text-sm font-bold tabular-nums text-amber-400">
                    {record.rank === 1
                      ? '🥇'
                      : record.rank === 2
                        ? '🥈'
                        : record.rank === 3
                          ? '🥉'
                          : `#${record.rank ?? '-'}`}
                  </span>
                  <BkAvatar name={record.displayName || ''} src={record.avatar} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {record.displayName || 'Chưa có tên'}
                    </div>
                    <div className="text-xs text-slate-400">{formatStoreCode(record.store)}</div>
                  </div>
                  <span className="shrink-0 text-xs text-amber-500 dark:text-amber-400">
                    {isSelected ? 'Đang lọc' : 'Xem'}
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="min-w-0">
                    <dt className="truncate text-[10px] font-medium text-slate-500">Đơn tip</dt>
                    <dd className="mt-0.5 truncate text-sm font-bold tabular-nums text-sky-500 dark:text-sky-400">
                      {record.tippedBookingsCount}/{record.totalBookingsCount}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="truncate text-[10px] font-medium text-slate-500">Tip khách</dt>
                    <dd className="mt-0.5 truncate text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(record.totalCustomerTip)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="truncate text-[10px] font-medium text-slate-500">Thưởng</dt>
                    <dd className="mt-0.5 truncate text-sm font-bold tabular-nums text-pink-500 dark:text-pink-400">
                      {formatCurrency(record.totalCsTipBonus)}
                    </dd>
                  </div>
                </dl>
              </button>
            );
          }}
          onRow={(record) => ({
            onClick: () => handleSelectStaff(String(record.staffId), record.displayName),
            className: 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors',
          })}
        />
      </Card>

      {/* Embedded Details Table Card */}
      <Card className="shadow-sm border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold m-0 text-slate-900 dark:text-slate-100">Chi Tiết Tip & Được Chia</h3>
              {selectedStaffName && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStaffId(null);
                    setSelectedStaffName(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-300 hover:bg-amber-500/20"
                  aria-label={`Bỏ lọc nhân viên ${selectedStaffName}`}
                >
                  <span>Đang lọc: {selectedStaffName}</span>
                  <AppIcon icon={X} size={12} />
                </button>
              )}
            </div>
            <Text type="secondary" className="text-xs">
              {selectedStaffName
                ? `Hiển thị chi tiết tiền tip khách cho của Nhân Viên CS ${selectedStaffName}`
                : 'Hiển thị chi tiết tiền tip khách cho của tất cả Nhân Viên CS'}
            </Text>
          </div>

          <Space>
            <Input
              prefix={<AppIcon icon={Search} size="sm" className="text-slate-400" />}
              placeholder="Tìm tên khách, CS, chi nhánh..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              allowClear
              className="w-56"
              size="small"
            />
            <Tooltip title={isCompact ? 'Chuyển Chế Độ Xem Chuẩn' : 'Chuyển Chế Độ Xem Gọn (Compact)'}>
              <Button
                icon={<AppIcon icon={isCompact ? Maximize2 : Minimize2} size="sm" />}
                size="small"
                aria-label={isCompact ? 'Chuyển Chế Độ Xem Chuẩn' : 'Chuyển Chế Độ Xem Gọn'}
                onClick={() => setIsCompact(!isCompact)}
                className={isCompact ? 'text-amber-500 border-amber-500/50' : ''}
              />
            </Tooltip>
            <Tooltip title="Làm mới dữ liệu">
              <Button
                icon={<AppIcon icon={RotateCw} size="sm" className={detailsLoading ? 'animate-spin' : ''} />}
                size="small"
                onClick={fetchDetails}
                loading={detailsLoading}
                aria-label="Tải lại dữ liệu"
              />
            </Tooltip>
          </Space>
        </div>

        <DataTable
          dataSource={filteredDetailRecords}
          columns={detailColumns}
          rowKey="rowKeyId"
          loading={detailsLoading}
          pagination={{
            defaultPageSize: 50,
            pageSizeOptions: ['20', '50', '100', '200'],
            showSizeChanger: true,
            showTotal: (total) => `Tổng cộng ${total} đơn hàng nhận tip`,
          }}
          size="small"
          scroll={{ x: 'max-content' }}
          className={isCompact ? 'antd-custom-table compact-table' : 'antd-custom-table'}
        />
      </Card>
    </div>
  );
}
