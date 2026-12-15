import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import type { TelesalePipelineStage } from '@mos-lab/shared';

const mockGetCustomerPool = vi.fn();
let mockOmiCallState = {
  canAccessOmiCall: false,
  isAdmin: false,
  adminOmiCallEnabled: false,
  makeCall: vi.fn(),
};

vi.mock('../../../../lib/api-client', () => ({
  apiClient: {
    telesaleTarget: {
      getCustomerPool: (...args: unknown[]) => mockGetCustomerPool(...args),
    },
  },
}));

vi.mock('../../../../context/OmiCallContext', () => ({
  useOmiCall: () => mockOmiCallState,
}));

import { TelesaleTargetHeader } from './TelesaleTargetHeader';
import { CustomerPoolDrawer } from './CustomerPoolDrawer';

const sampleStage: TelesalePipelineStage = {
  key: '0_30',
  label: '0 - 30 ngày',
  subLabel: 'Khách mới ghé gần đây',
  stageName: 'Nhắc lịch sớm',
  description: 'Khách ghé trong 30 ngày gần nhất',
  badge: 'HOT',
  doneTarget: 20,
  doneActual: 8,
  totalAssignedCount: 45,
  calledCount: 15,
  conversionRate: 17.8,
  actionNote: 'Chăm sóc nhanh',
  itemsSummary: [],
};

describe('TelesaleTarget read-only viewer permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOmiCallState = {
      canAccessOmiCall: false,
      isAdmin: false,
      adminOmiCallEnabled: false,
      makeCall: vi.fn(),
    };
  });

  it('hides config buttons and unauthorized nav links on TelesaleTargetHeader when read-only', () => {
    render(
      <TelesaleTargetHeader
        isDark={true}
        selectedMonth="2026-12"
        availableMonths={['2026-12']}
        teamName="Telesales"
        refreshing={false}
        isFullscreen={false}
        canEditConfig={false}
        canViewBk={false}
        canViewCompetency={false}
        canViewBkReview={false}
        onPrevMonth={vi.fn()}
        onNextMonth={vi.fn()}
        onMonthChange={vi.fn()}
        onOpenTeamSelectModal={vi.fn()}
        onOpenCloneModal={vi.fn()}
        onOpenConfigModal={vi.fn()}
        onOpenQuotesDrawer={vi.fn()}
        onRefresh={vi.fn()}
        onOpenTvMode={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />
    );

    expect(screen.queryByLabelText('Về BK')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Khung Năng Lực')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Team:/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Sao chép')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Cài đặt KPI')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Thông điệp cổ vũ')).not.toBeInTheDocument();
    expect(screen.queryByText(/Booking Review & AI/i)).not.toBeInTheDocument();

    expect(screen.getByLabelText('Làm mới')).toBeInTheDocument();
    expect(screen.getByLabelText('TV Monitor')).toBeInTheDocument();
    expect(screen.getByLabelText('Toàn màn hình')).toBeInTheDocument();
  });

  it('allows manager to view & filter CustomerPoolDrawer while hiding Call/Book actions when not permitted', async () => {
    mockGetCustomerPool.mockResolvedValue({
      stageKey: '0_30',
      total: 1,
      calledTodayCount: 0,
      bookedCount: 0,
      items: [
        {
          id: 1,
          customerId: 901,
          customerName: 'Nguyễn Thị A',
          phone: '0901234567',
          store: 'Đề Thám',
          lastVisitDate: '2026-12-01',
          daysSinceLastVisit: 13,
          assignedStaffId: 50670,
          assignedStaffName: 'Bích Phượng',
          stageKey: '0_30',
          callStatus: 'NOT_CALLED',
          totalCallsInMonth: 0,
        },
      ],
    });

    render(
      <CustomerPoolDrawer
        open={true}
        onClose={vi.fn()}
        stage={sampleStage}
        currentUserRole="manager"
        currentStaffId={12}
        canAccessCustomers={false}
        staffList={[{ legacyStaffId: 50670, name: 'Bích Phượng' }]}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Nguyễn Thị A')).toBeInTheDocument();
    });

    expect(screen.getByText(/Phân quyền xem data:/i)).toBeInTheDocument();
    expect(screen.queryByText('Hành động')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gọi/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đặt lịch/i })).not.toBeInTheDocument();
  });

  it('shows Call and Book actions in CustomerPoolDrawer when OmiCall and customer access are permitted', async () => {
    mockOmiCallState = {
      canAccessOmiCall: true,
      isAdmin: false,
      adminOmiCallEnabled: false,
      makeCall: vi.fn(),
    };
    mockGetCustomerPool.mockResolvedValue({
      stageKey: '0_30',
      total: 1,
      calledTodayCount: 0,
      bookedCount: 0,
      items: [
        {
          id: 1,
          customerId: 901,
          customerName: 'Nguyễn Thị A',
          phone: '0901234567',
          store: 'Đề Thám',
          lastVisitDate: '2026-12-01',
          daysSinceLastVisit: 13,
          assignedStaffId: 50670,
          assignedStaffName: 'Bích Phượng',
          stageKey: '0_30',
          callStatus: 'NOT_CALLED',
          totalCallsInMonth: 0,
        },
      ],
    });

    render(
      <CustomerPoolDrawer
        open={true}
        onClose={vi.fn()}
        stage={sampleStage}
        currentUserRole="telesales"
        currentStaffId={50670}
        canAccessCustomers={true}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Nguyễn Thị A')).toBeInTheDocument();
    });

    expect(screen.getByText('Hành động')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Gọi/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Đặt lịch/i })).toBeInTheDocument();
  });
});
