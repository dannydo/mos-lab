'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Tabs, message } from 'antd';
import { RefreshCw, Wallet } from 'lucide-react';
import type {
  CashAccount,
  StaffCashFloatOverviewDto,
  StaffCashFloatSettingsDto,
  StaffCashSweepRequestDto,
  StaffCashWalletDto,
} from '@mos-lab/shared';
import { apiClient, type CashFloatEligibleStaffDto } from '../../../../lib/api-client';
import { AppIcon, PageHeader } from '../../../../components/ui';
import { SweepApprovalQueueTab } from './components/SweepApprovalQueueTab';
import { StaffWalletsTab } from './components/StaffWalletsTab';
import { StoreSafeAndSettingsTab } from './components/StoreSafeAndSettingsTab';
import { PosSlipAuditTab } from './components/PosSlipAuditTab';

export default function StaffCashFloatDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [overview, setOverview] = useState<StaffCashFloatOverviewDto | null>(null);
  const [wallets, setWallets] = useState<StaffCashWalletDto[]>([]);
  const [eligibleStaff, setEligibleStaff] = useState<CashFloatEligibleStaffDto[]>([]);
  const [sweeps, setSweeps] = useState<StaffCashSweepRequestDto[]>([]);
  const [settings, setSettings] = useState<StaffCashFloatSettingsDto | null>(null);
  const [bankAccounts, setBankAccounts] = useState<CashAccount[]>([]);
  const [safes, setSafes] = useState<CashAccount[]>([]);
  const [chatSpaces, setChatSpaces] = useState<Array<{ id: string; name: string }>>([]);
  const [isAdminScope, setIsAdminScope] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, wRes, swRes, sfRes] = await Promise.all([
        apiClient.cashFloat.getAdminOverview(),
        apiClient.cashFloat.listWallets(),
        apiClient.cashFloat.listSweeps(statusFilter),
        apiClient.cashFloat.listStoreSafes(),
      ]);
      const adminScope = ovRes.scope?.isAdmin !== false;
      setIsAdminScope(adminScope);
      setOverview(ovRes.overview);
      setWallets(wRes.wallets || []);
      setEligibleStaff(wRes.eligibleStaff || []);
      setSweeps(swRes.sweeps || []);
      setSafes(sfRes.safes || []);
      if (adminScope) {
        const stRes = await apiClient.cashFloat.getSettings();
        setSettings(stRes.settings);
        setBankAccounts(stRes.bankAccounts || []);
        setChatSpaces(stRes.chatSpaces || []);
      }
    } catch {
      message.error('Không thể tải dữ liệu Quỹ Tiền Mặt & Nộp Quỹ.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <div className="p-4 md:p-6 space-y-6">
      <PageHeader
        title="Quỹ Tiền Mặt Cá Nhân (500K CC / 1M CVL·CVLL) & Nộp Quỹ"
        subtitle="Theo dõi tiền mặt thực thu, duyệt biên lai AI OCR / Webhook & kiểm kê Két tổng đổi tiền lẻ 1.000.000đ"
        icon={<AppIcon icon={Wallet} size="md" className="text-amber-500" />}
        extra={
          <Button icon={<AppIcon icon={RefreshCw} size="sm" />} loading={loading} onClick={() => void loadAll()}>
            Làm mới
          </Button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card size="small">
          <div className="text-xs opacity-70">Quỹ gốc đã cấp ({overview?.activeWalletCount || 0} ví)</div>
          <div className="text-lg font-bold tabular-nums mt-1">
            {(overview?.totalIssuedFloatVnd || 0).toLocaleString('vi-VN')}đ
          </div>
        </Card>
        <Card size="small">
          <div className="text-xs opacity-70">Tổng tiền mặt NV đang cầm</div>
          <div className="text-lg font-bold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {(overview?.totalCashHeldVnd || 0).toLocaleString('vi-VN')}đ
          </div>
        </Card>
        <Card size="small">
          <div className="text-xs opacity-70">Phần dư chờ nộp công ty</div>
          <div className="text-lg font-bold tabular-nums mt-1 text-amber-500">
            {(overview?.totalExcessPendingVnd || 0).toLocaleString('vi-VN')}đ
          </div>
        </Card>
        <Card size="small">
          <div className="text-xs opacity-70">Lệnh AI khớp / Quá hạn</div>
          <div className="text-lg font-bold tabular-nums mt-1">
            <span className="text-emerald-500">{overview?.aiVerifiedQueueCount || 0}</span>
            <span className="mx-1 opacity-40">/</span>
            <span className="text-red-500">{overview?.overdueSweepCount || 0}</span>
          </div>
        </Card>
        <Card size="small">
          <div className="text-xs opacity-70">Két tổng đổi tiền ({overview?.storeSafesCount || 0} CN)</div>
          <div className="text-lg font-bold tabular-nums mt-1">
            {(overview?.totalStoreSafeBalanceVnd || 0).toLocaleString('vi-VN')}đ
          </div>
        </Card>
      </div>

      <Card>
        <Tabs
          defaultActiveKey="sweeps"
          items={[
            {
              key: 'sweeps',
              label: `Hàng đợi duyệt nộp quỹ (${overview?.openSweepCount || 0})`,
              children: (
                <SweepApprovalQueueTab
                  sweeps={sweeps}
                  loading={loading}
                  statusFilter={statusFilter}
                  onStatusFilterChange={setStatusFilter}
                  onRefresh={() => void loadAll()}
                />
              ),
            },
            {
              key: 'wallets',
              label: `Ví quỹ nhân sự (${wallets.length})`,
              children: (
                <StaffWalletsTab
                  wallets={wallets}
                  eligibleStaff={eligibleStaff}
                  loading={loading}
                  onRefresh={() => void loadAll()}
                />
              ),
            },
            {
              key: 'safes-settings',
              label: 'Két tổng 1M & Cấu hình STK / Webhook',
              children: (
                <StoreSafeAndSettingsTab
                  settings={settings}
                  bankAccounts={bankAccounts}
                  safes={safes}
                  chatSpaces={chatSpaces}
                  canEditSystemSettings={isAdminScope}
                  onRefresh={() => void loadAll()}
                />
              ),
            },
            {
              key: 'pos-audit',
              label: 'Đối soát ảnh Bill POS',
              children: <PosSlipAuditTab />,
            },
          ]}
        />
      </Card>
    </div>
  );
}
