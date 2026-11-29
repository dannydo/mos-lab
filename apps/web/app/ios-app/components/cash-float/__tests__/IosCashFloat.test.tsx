import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ActorCashFloatSummaryDto } from '@mos-lab/shared';
import { IosCashFloatBanner } from '../IosCashFloatBanner';
import { IosCashFloatSheet } from '../IosCashFloatSheet';

const mockGetMyWallet = vi.fn();
const mockAcceptMyFloat = vi.fn();
const mockCreateMySweep = vi.fn();
const mockUploadSweepProof = vi.fn();
const mockDownloadMyCsv = vi.fn();
const mockFetchProofObjectUrl = vi.fn();

vi.mock('~/lib/api-client', () => ({
  apiClient: {
    cashFloat: {
      getMyWallet: (...args: any[]) => mockGetMyWallet(...args),
      acceptMyFloat: (...args: any[]) => mockAcceptMyFloat(...args),
      createMySweep: (...args: any[]) => mockCreateMySweep(...args),
      uploadSweepProof: (...args: any[]) => mockUploadSweepProof(...args),
      downloadMyCsv: (...args: any[]) => mockDownloadMyCsv(...args),
      fetchProofObjectUrl: (...args: any[]) => mockFetchProofObjectUrl(...args),
    },
  },
}));

describe('IosCashFloatBanner & IosCashFloatSheet (CASH-001)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders 500K pending acceptance banner for CC and activates on confirmation click', async () => {
    const ccSummary: ActorCashFloatSummaryDto = {
      hasWallet: true,
      isActive: false,
      status: 'PENDING_ACCEPTANCE',
      walletId: 10,
      baseFloatAmount: 500_000,
      sweepThresholdAmount: 1_500_000,
      currentBalance: 0,
      excessAmount: 0,
      needsSweepSoon: false,
      canDirectCounterSettle: false,
      activeSweep: null,
      overdueCount: 0,
    };

    mockGetMyWallet.mockResolvedValue({
      success: true,
      summary: ccSummary,
      wallet: {
        id: 10,
        staffId: 31,
        legacyStaffId: 37790,
        staffName: 'Diễm Hương',
        staffRole: 'cc',
        staffCode: 'CC31',
        storeId: 6,
        status: 'PENDING_ACCEPTANCE',
        baseFloatAmount: 500_000,
        sweepThresholdAmount: 1_500_000,
        currentBalance: 0,
        excessAmount: 0,
        issuedByStaffId: 1,
        issuedAt: '2026-11-29T00:00:00.000Z',
        acceptedAt: null,
        closedAt: null,
        notes: null,
        createdAt: '2026-11-29T00:00:00.000Z',
        updatedAt: '2026-11-29T00:00:00.000Z',
      },
      sweeps: [],
      ledgers: [],
    });
    mockAcceptMyFloat.mockResolvedValue({ success: true });

    const onOpen = vi.fn();
    render(<IosCashFloatBanner summary={ccSummary} isDark={false} onOpenSheet={onOpen} />);
    expect(screen.getByText(/Nhận quỹ tiền mặt 500\.000đ/i)).toBeInTheDocument();

    render(<IosCashFloatSheet isOpen={true} isDark={false} initialSummary={ccSummary} onClose={vi.fn()} />);
    const btn = await screen.findByRole('button', { name: /Xác nhận đã nhận đủ 500\.000đ/i });
    fireEvent.click(btn);
    await waitFor(() => expect(mockAcceptMyFloat).toHaveBeenCalledTimes(1));
  });

  it('renders dynamic VietQR and AI verification checks when CVL hits >= 2M sweep threshold', async () => {
    const cvlSummary: ActorCashFloatSummaryDto = {
      hasWallet: true,
      isActive: true,
      status: 'ACTIVE',
      walletId: 20,
      baseFloatAmount: 1_000_000,
      sweepThresholdAmount: 2_000_000,
      currentBalance: 2_350_000,
      excessAmount: 1_350_000,
      needsSweepSoon: true,
      canDirectCounterSettle: true,
      overdueCount: 0,
      activeSweep: {
        id: 99,
        walletId: 20,
        staffId: 55,
        staffName: 'Thảo Ly',
        storeId: 6,
        triggerType: 'THRESHOLD_2M',
        referenceCode: 'WINGS NOPQUY CVL55 2911',
        targetBankAccountId: 1,
        targetBankCode: 'VCB',
        targetAccountNumber: '1024731897',
        targetAccountName: 'WINGS LASHES',
        vietQrUrl: 'https://img.vietqr.io/image/VCB-1024731897-compact2.png?amount=1350000',
        snapshotBalance: 2_350_000,
        requiredAmount: 1_350_000,
        submittedAmount: null,
        dueAt: '2026-11-30T14:00:00.000Z',
        status: 'AI_VERIFIED',
        proofImageUrl: '/api/cash-float/proof/99.jpg',
        bankTransactionRef: 'FT26333123456',
        aiVerification: {
          verified: true,
          checks: {
            accountMatched: true,
            amountMatched: true,
            referenceMatched: true,
            transactionRefPresent: true,
          },
        },
        verifiedByStaffId: null,
        verifiedByStaffName: null,
        verifiedAt: null,
        rejectionReason: null,
        reminderCount: 0,
        lastRemindedAt: null,
        escalatedAt: null,
        finalEscalatedAt: null,
        createdAt: '2026-11-29T16:59:00.000Z',
        updatedAt: '2026-11-29T16:59:00.000Z',
      },
    };

    mockGetMyWallet.mockResolvedValue({
      success: true,
      summary: cvlSummary,
      wallet: {
        id: 20,
        staffId: 55,
        legacyStaffId: 46272,
        staffName: 'Thảo Ly',
        staffRole: 'cv_plus',
        staffCode: 'CVL55',
        storeId: 6,
        status: 'ACTIVE',
        baseFloatAmount: 1_000_000,
        sweepThresholdAmount: 2_000_000,
        currentBalance: 2_350_000,
        excessAmount: 1_350_000,
        issuedByStaffId: 1,
        issuedAt: null,
        acceptedAt: '2026-11-29T00:00:00.000Z',
        closedAt: null,
        notes: null,
        createdAt: '2026-11-29T00:00:00.000Z',
        updatedAt: '2026-11-29T00:00:00.000Z',
      },
      sweeps: [cvlSummary.activeSweep],
      ledgers: [
        {
          id: 501,
          walletId: 20,
          staffId: 55,
          storeId: 6,
          entryType: 'ORDER_CASH_IN',
          amount: 1_350_000,
          balanceBefore: 1_000_000,
          balanceAfter: 2_350_000,
          orderId: 340500,
          customerName: 'Nguyễn Minh Anh',
          serviceCashAmount: 1_250_000,
          tipCashAmount: 100_000,
          sweepRequestId: null,
          cashFlowEntryId: null,
          idempotencyKey: 'ORDER_CASH_IN:340500',
          note: null,
          actorStaffId: 55,
          actorStaffName: 'Thảo Ly',
          createdAt: '2026-11-29T10:00:00.000Z',
        },
      ],
      shiftSummary: {
        period: 'since_sweep',
        cashOrderCount: 1,
        serviceCashTotal: 1_250_000,
        tipCashTotal: 100_000,
        totalCashInVnd: 1_350_000,
        totalSweepOutVnd: 0,
        currentBalance: 2_350_000,
      },
    });

    render(<IosCashFloatBanner summary={cvlSummary} isDark={true} onOpenSheet={vi.fn()} />);
    expect(screen.getByText(/AI đã khớp bill 1\.350\.000đ/i)).toBeInTheDocument();

    render(<IosCashFloatSheet isOpen={true} isDark={true} initialSummary={cvlSummary} onClose={vi.fn()} />);
    expect(await screen.findByText(/WINGS NOPQUY CVL55 2911/i)).toBeInTheDocument();
    expect(screen.getByText(/Đúng STK nhận/i)).toBeInTheDocument();
    expect(screen.getByAltText(/VietQR WINGS NOPQUY CVL55 2911/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tải ảnh QR về máy/i })).toBeInTheDocument();

    const zoomBtn = screen.getByRole('button', { name: /Phóng to QR/i });
    fireEvent.click(zoomBtn);
    expect(await screen.findByAltText(/VietQR Fullscreen WINGS NOPQUY CVL55 2911/i)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Đóng phóng to QR/i));

    // Switch to Tab 2: Sao kê nguồn tiền
    fireEvent.click(screen.getByRole('tab', { name: /Sao kê nguồn tiền/i }));
    expect(await screen.findByText(/Đơn #340500 · Nguyễn Minh Anh/i)).toBeInTheDocument();
    expect(screen.getByText(/DV 1\.250\.000đ \+ Tip 100\.000đ/i)).toBeInTheDocument();

    // Switch to Tab 3: Lịch sử đã nộp
    fireEvent.click(screen.getByRole('tab', { name: /Lịch sử đã nộp/i }));
    expect(await screen.findByRole('button', { name: /Xem ảnh biên lai/i })).toBeInTheDocument();
  });
});
