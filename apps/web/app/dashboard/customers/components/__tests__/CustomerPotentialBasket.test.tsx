import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import CustomerBulkActions from '../CustomerBulkActions';
import { useCustomerList } from '../../hooks/useCustomerList';
import { apiClient } from '../../../../../lib/api-client';

vi.mock('antd', () => {
  const Button = ({
    children,
    disabled,
    onClick,
  }: {
    children?: React.ReactNode;
    disabled?: boolean;
    onClick?: () => void;
  }) => (
    <button type="button" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
  return {
    Alert: () => null,
    Button,
    Dropdown: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    Popconfirm: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    Select: () => null,
    Space: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Typography: { Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span> },
  };
});

vi.mock('@ant-design/icons', () => ({
  TeamOutlined: () => null,
  DeleteOutlined: () => null,
  WarningOutlined: () => null,
  RocketOutlined: () => null,
  MoreOutlined: () => null,
}));

vi.mock('@mos-lab/shared', () => ({
  canManageCustomerAllocation: (role?: string) => role === 'admin' || role === 'manager',
  isCvRole: (role?: string) => role === 'cv',
  vietnameseSearchFilter: () => true,
}));

vi.mock('../../../../../lib/api-client', () => ({
  apiClient: {
    customers: {
      list: vi.fn().mockResolvedValue({
        data: [],
        pagination: { total: 0, page: 1, limit: 20, pages: 0 },
      }),
      getStats: vi.fn().mockResolvedValue({
        total: 0,
        comboLive: 0,
        comboDead: 0,
        single: 0,
        notComboLive: 0,
        comboElsa: 0,
        potentialBasket: 0,
      }),
    },
    teams: { list: vi.fn() },
  },
}));

vi.mock('../RevokeAssignmentModal', () => ({ RevokeAssignmentModal: () => null }));
vi.mock('../RetainDataButton', () => ({ RetainDataButton: () => null }));
vi.mock('../../../../../components/campaign/AddToCampaignModal', () => ({ AddToCampaignModal: () => null }));
vi.mock('../../../../../components/icons/CampaignPlusIcon', () => ({ default: () => null }));
vi.mock('../../../../../components/ui', () => ({
  AdaptiveModal: () => null,
  ResponsiveFormField: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ResponsiveFormGrid: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('../../../../../hooks/useResponsiveTier', () => ({ useResponsiveTier: () => 'desktop' }));

describe('Potential Customer Basket UI behavior', () => {
  it('shows personal basket bulk actions for telesales without exposing manager-only allocation/delete controls', () => {
    const onOpenPotentialPin = vi.fn();
    const onBulkUnpinPotential = vi.fn();

    render(
      <CustomerBulkActions
        themeMode="light"
        token={{ colorText: '#111', colorPrimary: '#d4a84b' }}
        currentUser={{ id: 77, role: 'telesales' }}
        selectedRowKeys={[101, 102]}
        setSelectedRowKeys={vi.fn()}
        setAssignModalVisible={vi.fn()}
        bulkDeleteLoading={false}
        handleBulkDeleteCustomers={vi.fn().mockResolvedValue(undefined)}
        assignModalVisible={false}
        targetStaffId={undefined}
        setTargetStaffId={vi.fn()}
        staffList={[]}
        assigning={false}
        unassigning={false}
        handleAssignCustomers={vi.fn().mockResolvedValue(undefined)}
        handleUnassignCustomers={vi.fn().mockResolvedValue(undefined)}
        onOpenPotentialPin={onOpenPotentialPin}
        showBulkUnpinPotential
        onBulkUnpinPotential={onBulkUnpinPotential}
      />
    );

    const pinBtn = screen.getByRole('button', { name: /Đưa vào giỏ tiềm năng/ });
    const unpinBtn = screen.getByRole('button', { name: /Bỏ khỏi giỏ/ });
    expect(pinBtn).toBeInTheDocument();
    expect(unpinBtn).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Phân bổ data/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xóa hàng loạt/ })).not.toBeInTheDocument();

    fireEvent.click(pinBtn);
    expect(onOpenPotentialPin).toHaveBeenCalledTimes(1);
    fireEvent.click(unpinBtn);
    expect(onBulkUnpinPotential).toHaveBeenCalledTimes(1);
  });

  it('maps POTENTIAL tab to potentialOnly=true and potentialBasketId without sending bucket=POTENTIAL', async () => {
    vi.clearAllMocks();
    const optionsRef = {
      current: { onSuccess: vi.fn(), onError: vi.fn(), onInfo: vi.fn(), onWarning: vi.fn() },
    };

    const filterParams = {
      activeTab: 'POTENTIAL',
      searchQuery: '',
      showTrash: false,
      sortField: 'assignedAt_desc',
      potentialOnly: 'true',
      potentialBasketId: 5,
      promoUsed: 'all',
      referralUsed: 'all',
      assignedStaffId: 'me',
    };

    renderHook(() =>
      useCustomerList(
        filterParams,
        null,
        optionsRef,
        { id: 77, role: 'telesales', displayName: 'Quốc Khánh' } as never
      )
    );

    await waitFor(() => {
      expect(apiClient.customers.list).toHaveBeenCalledTimes(1);
    });

    const listCall = vi.mocked(apiClient.customers.list).mock.calls[0][0];
    expect(listCall.bucket).toBeUndefined();
    expect(listCall.potentialOnly).toBe('true');
    expect(listCall.potentialBasketId).toBe('5');
  });
});
