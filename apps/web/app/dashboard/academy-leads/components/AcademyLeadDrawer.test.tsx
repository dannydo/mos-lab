import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import AcademyLeadDrawer from './AcademyLeadDrawer';
import { apiClient } from '../../../../lib/api-client';

vi.mock('../../../../lib/api-client', () => ({
  apiClient: {
    academySales: {
      getLead: vi.fn(),
      createLead: vi.fn().mockResolvedValue({ id: 1 }),
      updateLead: vi.fn().mockResolvedValue({ id: 1 }),
      addActivity: vi.fn(),
      createFollowUp: vi.fn(),
      updateFollowUp: vi.fn(),
      recordNoShow: vi.fn(),
    },
  },
}));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

describe('AcademyLeadDrawer read-only revenue sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders read-only ledger revenue and omits manual revenueVnd when creating a lead', async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(<AcademyLeadDrawer open={true} onClose={onClose} onSaved={onSaved} leadId={null} courses={[]} staff={[]} />);

    const revenueDisplay = screen.getByTestId('lead-confirmed-revenue');
    expect(revenueDisplay.textContent).toMatch(/0\s*đ/);

    const nameInput = screen.getByLabelText(/Tên khách hàng/i) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Học viên Test' } });

    const submitBtn = screen.getByRole('button', { name: /Tạo khách hàng/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(apiClient.academySales.createLead).toHaveBeenCalledTimes(1);
    });
    const payload = vi.mocked(apiClient.academySales.createLead).mock.calls[0]?.[0] as unknown as Record<
      string,
      unknown
    >;
    expect(payload.name).toBe('Học viên Test');
    expect(payload).not.toHaveProperty('revenueVnd');
  });

  it('shows confirmedPaidVnd from ledger and triggers onOpenDirectEnrollment for existing lead', async () => {
    vi.mocked(apiClient.academySales.getLead).mockResolvedValue({
      id: 10,
      name: 'Nguyễn Thị Lan',
      phone: '0909123456',
      email: null,
      source: 'Facebook',
      sourceDetail: null,
      course: 'Khóa Cơ Bản',
      goal: null,
      scheduledAt: null,
      flightDate: null,
      status: 'WARM',
      revenueVnd: 5_000_000,
      confirmedPaidVnd: 5_000_000,
      isHot: false,
      note: null,
      owner: null,
      activities: [],
      followUpTasks: [],
      pendingFollowUpCount: 0,
      nextFollowUp: null,
      canHandoverToInstructor: true,
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    } as any);

    const onOpenDirectEnrollment = vi.fn();
    const onClose = vi.fn();

    render(
      <AcademyLeadDrawer
        open={true}
        onClose={onClose}
        onSaved={vi.fn()}
        leadId={10}
        courses={[]}
        staff={[]}
        onOpenDirectEnrollment={onOpenDirectEnrollment}
      />
    );

    const revenueDisplay = await screen.findByTestId('lead-confirmed-revenue');
    expect(revenueDisplay.textContent).toMatch(/5\.000\.000\s*đ/);

    const enrollButtons = screen.getAllByRole('button', { name: /Đăng ký & Thu phí/i });
    fireEvent.click(enrollButtons[0]);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenDirectEnrollment).toHaveBeenCalledWith(expect.objectContaining({ id: 10, name: 'Nguyễn Thị Lan' }));
  });
});

describe('AcademyLeadDrawer', () => {
  it('renders Khóa học quan tâm field with seeded Khóa Bướm option and matches Vietnamese search keywords', async () => {
    render(<AcademyLeadDrawer open={true} leadId={null} staff={[]} courses={[]} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByText('Khóa học quan tâm')).toBeDefined();
    const selectInput = screen.getByRole('combobox', { name: 'Khóa học quan tâm' });
    expect(selectInput).toBeDefined();
    fireEvent.mouseDown(selectInput);
    fireEvent.change(selectInput, { target: { value: 'dành cho bướm' } });
    const matches = await screen.findAllByText(/Khóa Bướm - Tiêu chuẩn, Thiết Kế và Quy Trình Wings/);
    expect(matches.length).toBeGreaterThan(0);
  });
});
