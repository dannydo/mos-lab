import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import QuickSearchModal from '../QuickSearchModal';
import { resolveCustomerAvatarUrl } from '../../../lib/customer-avatar';
import { apiClient } from '../../../lib/api-client';

const pushMock = vi.fn();
const makeCallMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

vi.mock('../../../context/ThemeContext', () => ({
  useTheme: () => ({
    themeMode: 'light',
  }),
}));

vi.mock('../../../context/OmiCallContext', () => ({
  useOmiCall: () => ({
    makeCall: makeCallMock,
  }),
}));

describe('QuickSearchModal & resolveCustomerAvatarUrl [MOS-BUG-278]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('mos_user', JSON.stringify({ id: 1, role: 'admin' }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('normalizes legacy customer avatar subdomains and relative paths', () => {
    expect(resolveCustomerAvatarUrl('https://api.wingslashes.com/uploads/user/avatar/10/thumbnail/10.png')).toBe(
      'https://cdn.wingslashes.com/uploads/user/avatar/10/thumbnail/10.png'
    );
    expect(resolveCustomerAvatarUrl('https://s.wingslashes.com/uploads/user/avatar/11/thumbnail/11.png')).toBe(
      'https://cdn.wingslashes.com/uploads/user/avatar/11/thumbnail/11.png'
    );
    expect(resolveCustomerAvatarUrl('12345.png', 99)).toBe(
      'https://cdn.wingslashes.com/uploads/user/avatar/99/thumbnail/12345.png'
    );
    expect(resolveCustomerAvatarUrl('default-avatar.png', 99)).toBeUndefined();
    expect(resolveCustomerAvatarUrl(null, 99)).toBeUndefined();
  });

  it('renders customer avatars and ownership badge in the modal and opens customer detail when clicking a result', async () => {
    const lookupSpy = vi.spyOn(apiClient.customers, 'lookupOwnership');
    const listSpy = vi.spyOn(apiClient.customers, 'list').mockResolvedValue({
      data: [
        {
          id: 52880,
          name: 'Ngọc Anh',
          phone: '0901234567',
          email: null,
          gender: 'female',
          dob: null,
          lastVisit: null,
          daysSinceLastVisit: null,
          totalSpent: 0,
          totalVisits: 0,
          bucket: 'COMBO_LIVE',
          avatar: 'https://api.wingslashes.com/uploads/user/avatar/497/thumbnail/54497.png',
          ownership: {
            status: 'ASSIGNED',
            staffId: 11,
            staffName: 'Lan Anh',
          },
        },
        {
          id: 52881,
          name: 'Thu Thảo',
          phone: '0909998888',
          email: null,
          gender: 'female',
          dob: null,
          lastVisit: null,
          daysSinceLastVisit: null,
          totalSpent: 0,
          totalVisits: 0,
          bucket: 'SINGLE',
          avatar: null,
        },
      ],
      pagination: { total: 2, page: 1, limit: 6, pages: 1 },
    });

    const onClose = vi.fn();
    const onOpenCustomerDetail = vi.fn();

    render(<QuickSearchModal open={true} onClose={onClose} onOpenCustomerDetail={onOpenCustomerDetail} />);

    const searchInput = screen.getByPlaceholderText('Nhập tên hoặc số điện thoại...');
    fireEvent.change(searchInput, { target: { value: '090' } });

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith({
        search: '090',
        limit: 6,
        assignedStaffId: 'all',
      });
    });

    const customerNameEl = await screen.findByText('Ngọc Anh');
    expect(customerNameEl).toBeInTheDocument();
    expect(screen.getByText('BK phụ trách: Lan Anh')).toBeInTheDocument();
    expect(lookupSpy).not.toHaveBeenCalled();

    const avatarImg = screen.getByRole('img', { name: 'Avatar Ngọc Anh' });
    expect(avatarImg).toHaveAttribute('src', 'https://cdn.wingslashes.com/uploads/user/avatar/497/thumbnail/54497.png');

    const callButtons = screen.getAllByRole('button', { name: /Gọi/i });
    fireEvent.click(callButtons[0]);
    expect(makeCallMock).toHaveBeenCalledWith(
      '0901234567',
      'Ngọc Anh',
      52880,
      'https://cdn.wingslashes.com/uploads/user/avatar/497/thumbnail/54497.png'
    );
    expect(onOpenCustomerDetail).not.toHaveBeenCalled();

    fireEvent.click(customerNameEl);
    expect(onOpenCustomerDetail).toHaveBeenCalledTimes(1);
    expect(onOpenCustomerDetail).toHaveBeenCalledWith(expect.objectContaining({ id: 52880, name: 'Ngọc Anh' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows locked ownership card when telesales searches an 8+ digit phone belonging to another BK', async () => {
    localStorage.setItem('mos_user', JSON.stringify({ id: 50, role: 'telesales' }));
    vi.spyOn(apiClient.customers, 'list').mockResolvedValue({
      data: [],
      pagination: { total: 0, page: 1, limit: 6, pages: 0 },
    });
    const lookupSpy = vi.spyOn(apiClient.customers, 'lookupOwnership').mockResolvedValue({
      data: [
        {
          id: 9001,
          name: 'Khách VIP',
          phone: '0901234567',
          matchedPhone: '0901234567',
          isMatchedPhoneDisabled: false,
          avatar: null,
          isDeleted: false,
          ownership: {
            status: 'ASSIGNED',
            staffId: 99,
            staffName: 'Minh Thư',
            assignedAt: '2026-12-01T00:00:00.000Z',
          },
          canOpenProfile: false,
          canOpenCampaign: false,
          campaignUrl: null,
        },
      ],
      queryDigits: '0901234567',
      minDigitsRequired: 8,
    });

    const onClose = vi.fn();
    const onOpenCustomerDetail = vi.fn();
    render(<QuickSearchModal open={true} onClose={onClose} onOpenCustomerDetail={onOpenCustomerDetail} />);

    const searchInput = screen.getByPlaceholderText('Nhập tên hoặc số điện thoại...');
    fireEvent.change(searchInput, { target: { value: '0901234567' } });

    await waitFor(() => {
      expect(lookupSpy).toHaveBeenCalledWith('0901234567');
    });

    expect(await screen.findByText('Khách VIP')).toBeInTheDocument();
    expect(screen.getByText(/BK phụ trách: Minh Thư/)).toBeInTheDocument();
    expect(screen.getByText('Đã khóa hồ sơ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gọi/i })).not.toBeInTheDocument();
    expect(onOpenCustomerDetail).not.toHaveBeenCalled();
  });

  it('navigates to Shared Pool campaign when lookup returns claimable campaign customer', async () => {
    localStorage.setItem('mos_user', JSON.stringify({ id: 50, role: 'telesales' }));
    vi.spyOn(apiClient.customers, 'list').mockResolvedValue({
      data: [],
      pagination: { total: 0, page: 1, limit: 6, pages: 0 },
    });
    vi.spyOn(apiClient.customers, 'lookupOwnership').mockResolvedValue({
      data: [
        {
          id: 9002,
          name: 'Khách Pool',
          phone: '0908887777',
          matchedPhone: '0908887777',
          isMatchedPhoneDisabled: false,
          avatar: null,
          isDeleted: false,
          ownership: {
            status: 'SHARED_POOL_AVAILABLE',
            campaignId: 7,
            campaignName: 'NYC Q4',
            campaignSlug: 'nyc-q4',
          },
          canOpenProfile: false,
          canOpenCampaign: true,
          campaignUrl: '/dashboard/nyc/campaigns/nyc-q4',
        },
      ],
      queryDigits: '0908887777',
      minDigitsRequired: 8,
    });

    const onClose = vi.fn();
    render(<QuickSearchModal open={true} onClose={onClose} />);

    const searchInput = screen.getByPlaceholderText('Nhập tên hoặc số điện thoại...');
    fireEvent.change(searchInput, { target: { value: '0908887777' } });

    const claimBtn = await screen.findByRole('button', { name: /Vào chiến dịch Claim/i });
    fireEvent.click(claimBtn);

    expect(onClose).toHaveBeenCalled();
    expect(pushMock).toHaveBeenCalledWith('/dashboard/nyc/campaigns/nyc-q4');
  });
});
