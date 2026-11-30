import type { FastifyInstance } from 'fastify';
import type {
  CashAccount,
  CashAccountBalanceAdjustment,
  CashFlowEntry,
  CashFlowEntryListQuery,
  CashFlowForecastResponse,
} from '@mos-lab/shared';
import {
  batchUpdateCashAccountBalances,
  createCashFlowEntry,
  deleteCashFlowEntry,
  getCashAccounts,
  getCashFlowEntries,
  updateCashAccount,
  updateCashFlowEntry,
  type CreateCashFlowEntryInput,
  type UpdateCashFlowEntryInput,
} from './service/cash-flow-entries.service.js';
import { formatCashFlowForecastCsv, getCashFlowForecast } from './service/cash-flow-forecast.service.js';

export class CashFlowService {
  constructor(private fastify: FastifyInstance) {}

  /**
   * Lấy dữ liệu dự báo dòng tiền theo kỳ và chi nhánh
   */
  getForecast(params: {
    startDate?: string;
    endDate?: string;
    storeId?: number;
    accountId?: number;
  }): Promise<CashFlowForecastResponse> {
    const cacheKey = `cash-flow:forecast:${params.startDate || ''}:${params.endDate || ''}:${params.storeId ?? 'all'}:${params.accountId ?? 'all'}`;
    if (this.fastify.cache?.getOrCompute) {
      return this.fastify.cache.getOrCompute(cacheKey, 30_000, () => getCashFlowForecast(this.fastify, params), {
        swrMs: 60_000,
      });
    }
    return getCashFlowForecast(this.fastify, params);
  }

  private invalidateForecastCache(): void {
    this.fastify.cache?.invalidatePattern('^cash-flow:forecast:');
  }

  /**
   * Lấy danh sách các khoản thu chi có phân trang và bộ lọc
   */
  getEntries(query: CashFlowEntryListQuery) {
    return getCashFlowEntries(this.fastify, query);
  }

  /**
   * Tạo khoản thu / chi mới (Có VAT & Mức độ ưu tiên)
   */
  async createEntry(
    data: CreateCashFlowEntryInput,
    staff: { id: number; displayName: string }
  ): Promise<CashFlowEntry> {
    const res = await createCashFlowEntry(this.fastify, data, staff);
    this.invalidateForecastCache();
    return res;
  }

  /**
   * Cập nhật khoản thu / chi
   */
  async updateEntry(
    id: number,
    data: UpdateCashFlowEntryInput,
    staff: { id: number; displayName: string }
  ): Promise<CashFlowEntry> {
    const res = await updateCashFlowEntry(this.fastify, id, data, staff);
    this.invalidateForecastCache();
    return res;
  }

  /**
   * Xóa / Hủy khoản thu chi
   */
  async deleteEntry(id: number, staff: { id: number; displayName: string }): Promise<void> {
    await deleteCashFlowEntry(this.fastify, id, staff);
    this.invalidateForecastCache();
  }

  /**
   * Lấy danh sách tài khoản tiền mặt / ngân hàng
   */
  getAccounts(): Promise<CashAccount[]> {
    return getCashAccounts(this.fastify);
  }

  /**
   * Cập nhật số dư hoặc ngưỡng an toàn tài khoản
   */
  async updateAccount(
    id: number,
    data: {
      initialBalance?: number;
      currentBalance?: number;
      minSafetyThreshold?: number;
      notes?: string;
    }
  ): Promise<CashAccount> {
    const res = await updateCashAccount(this.fastify, id, data);
    this.invalidateForecastCache();
    return res;
  }

  /**
   * Cập nhật số dư hàng loạt cho nhiều tài khoản quỹ
   */
  async batchUpdateBalances(items: CashAccountBalanceAdjustment[]): Promise<CashAccount[]> {
    const res = await batchUpdateCashAccountBalances(this.fastify, items);
    this.invalidateForecastCache();
    return res;
  }

  /**
   * Xuất báo cáo CSV dự báo dòng tiền
   */
  async exportCsv(params: { startDate?: string; endDate?: string; storeId?: number }): Promise<string> {
    const forecast = await this.getForecast(params);
    return formatCashFlowForecastCsv(forecast);
  }
}
