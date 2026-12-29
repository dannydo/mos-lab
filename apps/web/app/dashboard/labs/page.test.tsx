import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import LabsHubPage from './page';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

it('filters lab products and opens the matching pilot', () => {
  render(<LabsHubPage />);
  expect(screen.getByText('AI Architecture & Monorepo Map')).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText('Tìm kiếm sản phẩm R&D...'), { target: { value: 'uốn mi' } });
  expect(screen.queryByText('AI Architecture & Monorepo Map')).toBeNull();
  fireEvent.click(screen.getByText('Pilot Uốn Mi Đề Thám'));
  expect(push).toHaveBeenCalledWith('/dashboard/pilot-dark-lashes');
});

it('allows an admin to find the shampoo pilot without Vietnamese accents', () => {
  localStorage.setItem('mos_user', JSON.stringify({ role: 'admin' }));
  try {
    render(<LabsHubPage />);
    fireEvent.change(screen.getByPlaceholderText('Tìm kiếm sản phẩm R&D...'), { target: { value: 'goi dau' } });
    fireEvent.click(screen.getByText('Pilot Gội Đầu Bóng Tối'));
    expect(push).toHaveBeenCalledWith('/dashboard/pilot-dark-shampoo');
  } finally {
    localStorage.removeItem('mos_user');
  }
});
