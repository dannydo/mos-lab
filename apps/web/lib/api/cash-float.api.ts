import { api, invalidateApiGetCache, swrApiGet } from './base';
import type {
  ActorCashFloatSummaryDto,
  CashAccount,
  PosSlipAuditItemDto,
  StaffCashFloatOverviewDto,
  StaffCashFloatSettingsDto,
  StaffCashLedgerItemDto,
  StaffCashLedgerPeriod,
  StaffCashShiftSummaryDto,
  StaffCashSweepRequestDto,
  StaffCashWalletDto,
} from '@mos-lab/shared';

function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof window === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface CashFloatEligibleStaffDto {
  id: number;
  displayName: string;
  role: string;
  legacyStaffId: number | null;
  staffCode: string | null;
}

export const cashFloatApi = {
  cashFloat: {
    async getMyWallet(period: StaffCashLedgerPeriod = 'since_sweep'): Promise<{
      success: boolean;
      summary: ActorCashFloatSummaryDto;
      wallet: StaffCashWalletDto | null;
      ledgers: StaffCashLedgerItemDto[];
      shiftSummary?: StaffCashShiftSummaryDto;
      sweeps: StaffCashSweepRequestDto[];
    }> {
      return swrApiGet('/cash-float/my/wallet', { period }, { ttlMs: 15_000, swrMs: 45_000 });
    },

    async downloadMyCsv(period: StaffCashLedgerPeriod = 'month'): Promise<void> {
      const res = await api.get('/cash-float/my/export.csv', {
        params: { period },
        responseType: 'blob',
      });
      triggerBlobDownload(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }), `sao-ke-quy-${period}.csv`);
    },

    async fetchProofObjectUrl(proofUrl: string): Promise<string> {
      const normalized = proofUrl.startsWith('/api/') ? proofUrl.slice(4) : proofUrl;
      const res = await api.get(normalized, { responseType: 'blob' });
      return URL.createObjectURL(res.data);
    },

    async acceptMyFloat(): Promise<{ success: boolean; wallet: StaffCashWalletDto }> {
      const res = await api.post('/cash-float/my/accept');
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async createMySweep(): Promise<{ success: boolean; sweep: StaffCashSweepRequestDto }> {
      const res = await api.post('/cash-float/my/sweeps');
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async uploadSweepProof(
      sweepId: number,
      payload: { imageBase64: string; submittedAmount?: number }
    ): Promise<{ success: boolean; sweep: StaffCashSweepRequestDto }> {
      const res = await api.post(`/cash-float/my/sweeps/${sweepId}/proof`, payload);
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async getAdminOverview(): Promise<{
      success: boolean;
      overview: StaffCashFloatOverviewDto;
      scope?: { isAdmin: boolean; restrictedStoreId: number | null };
    }> {
      return swrApiGet('/cash-float/admin/overview', undefined, { ttlMs: 15_000, swrMs: 45_000 });
    },

    async listWallets(): Promise<{
      success: boolean;
      wallets: StaffCashWalletDto[];
      eligibleStaff: CashFloatEligibleStaffDto[];
    }> {
      return swrApiGet('/cash-float/admin/wallets', undefined, { ttlMs: 15_000, swrMs: 45_000 });
    },

    async getWalletLedger(walletId: number): Promise<{ success: boolean; ledgers: StaffCashLedgerItemDto[] }> {
      const res = await api.get(`/cash-float/admin/wallets/${walletId}/ledger`);
      return res.data;
    },

    async issueWallet(payload: {
      staffId: number;
      storeId?: number;
      baseFloatAmount?: number;
      notes?: string;
    }): Promise<{ success: boolean; wallet: StaffCashWalletDto }> {
      const res = await api.post('/cash-float/admin/wallets/issue', payload);
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async auditAdjustWallet(
      walletId: number,
      payload: { deltaAmount: number; note: string }
    ): Promise<{ success: boolean; wallet: StaffCashWalletDto }> {
      const res = await api.post(`/cash-float/admin/wallets/${walletId}/audit-adjust`, payload);
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async closeWallet(
      walletId: number,
      payload?: { returnedAmount?: number; note?: string }
    ): Promise<{ success: boolean; wallet: StaffCashWalletDto }> {
      const res = await api.post(`/cash-float/admin/wallets/${walletId}/close`, payload || {});
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async listSweeps(status?: string): Promise<{ success: boolean; sweeps: StaffCashSweepRequestDto[] }> {
      const res = await api.get('/cash-float/admin/sweeps', { params: status ? { status } : undefined });
      return res.data;
    },

    async approveSweep(
      sweepId: number,
      payload?: { submittedAmount?: number }
    ): Promise<{ success: boolean; sweep: StaffCashSweepRequestDto }> {
      const res = await api.post(`/cash-float/admin/sweeps/${sweepId}/approve`, payload || {});
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async batchApproveSweeps(
      sweepIds?: number[]
    ): Promise<{ success: boolean; approvedCount: number; sweeps: StaffCashSweepRequestDto[] }> {
      const res = await api.post('/cash-float/admin/sweeps/batch-approve', { sweepIds });
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async rejectSweep(sweepId: number, reason: string): Promise<{ success: boolean; sweep: StaffCashSweepRequestDto }> {
      const res = await api.post(`/cash-float/admin/sweeps/${sweepId}/reject`, { reason });
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async getSettings(): Promise<{
      success: boolean;
      settings: StaffCashFloatSettingsDto;
      bankAccounts: CashAccount[];
      chatSpaces?: Array<{ id: string; name: string }>;
    }> {
      return swrApiGet('/cash-float/admin/settings', undefined, { ttlMs: 30_000, swrMs: 60_000 });
    },

    async downloadAdminSweepsCsv(month?: string): Promise<void> {
      const res = await api.get('/cash-float/admin/sweeps/export.csv', {
        params: month ? { month } : undefined,
        responseType: 'blob',
      });
      triggerBlobDownload(
        new Blob([res.data], { type: 'text/csv;charset=utf-8;' }),
        `doi-soat-nop-quy-${month || 'all'}.csv`
      );
    },

    async updateSettings(
      payload: Partial<StaffCashFloatSettingsDto>
    ): Promise<{ success: boolean; settings: StaffCashFloatSettingsDto }> {
      const res = await api.put('/cash-float/admin/settings', payload);
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async listStoreSafes(): Promise<{ success: boolean; safes: CashAccount[] }> {
      return swrApiGet('/cash-float/admin/store-safes', undefined, { ttlMs: 15_000, swrMs: 45_000 });
    },

    async updateStoreSafe(
      accountId: number,
      payload: { currentBalance: number; notes?: string }
    ): Promise<{ success: boolean; safe: CashAccount }> {
      const res = await api.put(`/cash-float/admin/store-safes/${accountId}`, payload);
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },

    async listPosAudit(params?: { date?: string; storeId?: number }): Promise<{
      success: boolean;
      items: PosSlipAuditItemDto[];
    }> {
      const res = await api.get('/cash-float/admin/pos-audit', { params });
      return res.data;
    },

    async runScheduler(job: 'cutoff' | 'reminders' | 'overdue' | 'all' = 'all'): Promise<{
      success: boolean;
      result: Record<string, unknown>;
    }> {
      const res = await api.post('/cash-float/admin/scheduler/run', { job });
      invalidateApiGetCache(['/cash-float/']);
      return res.data;
    },
  },
};
