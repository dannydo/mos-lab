import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { apiClient } from '~/lib/api-client';
import { ShampooDrawer } from '../shampoo/ShampooDrawer';

vi.mock('~/lib/api-client', () => ({
  apiClient: {
    customers: {
      shampooHistory: vi.fn(async () => []),
      shampooSession: vi.fn(),
      getStaff: vi.fn(async () => []),
      bookShampoo: vi.fn(async (_id, booking) => ({ ...booking, id: 1, version: 1, status: 'BOOKED' })),
      updateShampoo: vi.fn(async () => ({
        id: 1,
        minutes: 60,
        scheduledAt: '2027-01-01T02:00:00Z',
        version: 2,
        status: 'CHECKED_IN',
        steps: [{ name: 'Gội và xả' }],
        scalp: '',
        hair: '',
        beforePhoto: '',
        afterPhoto: '',
        rating: null,
      })),
    },
  },
}));

test('books the selected package and requires assessment before starting SOP', async () => {
  render(<ShampooDrawer customer={{ id: 501, name: 'QA' }} onClose={vi.fn()} />);
  const button = await screen.findByRole('button', { name: 'Đặt lịch' }, { timeout: 5000 });
  fireEvent.click(screen.getByText('60 phút'));
  fireEvent.change(screen.getByLabelText('Chi nhánh'), { target: { value: 'QA' } });
  fireEvent.change(screen.getByLabelText('Chuyên viên'), { target: { value: 'CV' } });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole('button', { name: 'Check-in' }, { timeout: 5000 }));
  expect(apiClient.customers.bookShampoo).toHaveBeenCalledWith(
    501,
    expect.objectContaining({ minutes: 60, branch: 'QA', technician: 'CV' })
  );
  const start = await screen.findByRole('button', { name: 'Bắt đầu SOP' }, { timeout: 5000 });
  expect(start).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Da đầu'), { target: { value: 'Khô' } });
  fireEvent.change(screen.getByLabelText('Tóc'), { target: { value: 'Mảnh' } });
  expect(start).toBeEnabled();
});

test('opens the selected pilot visit even when the customer has a newer booking', async () => {
  const newer = { id: 2, scheduledAt: '2027-01-02T02:00:00Z', minutes: 90, status: 'BOOKED' } as const;
  const selected = { ...newer, id: 1, scheduledAt: '2027-01-01T02:00:00Z' };
  vi.mocked(apiClient.customers.shampooHistory).mockResolvedValueOnce([newer, selected]);
  vi.mocked(apiClient.customers.shampooSession).mockRejectedValueOnce(new Error('offline'));
  render(<ShampooDrawer customer={{ id: 501, name: 'QA' }} initialSessionId={1} onClose={vi.fn()} />);
  expect(await screen.findByText(/Không tải được lịch sử/)).toBeInTheDocument();
  expect(apiClient.customers.shampooSession).toHaveBeenCalledWith(501, 1);
  expect(screen.queryByRole('button', { name: 'Đặt lịch' })).toBeNull();
});
