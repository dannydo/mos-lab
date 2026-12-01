import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ActiveFilterTags from '../filters/ActiveFilterTags';

describe('ActiveFilterTags Campaign Filter', () => {
  const dummyCampaigns = [
    { id: 10, name: 'Chiến dịch Mùa Hè 2026' },
    { id: 20, name: 'Chiến dịch Tri Ân VIP' },
  ];

  it('renders campaign tag with "Thuộc" when mode is IN', () => {
    const onClearFilter = vi.fn();
    render(
      <ActiveFilterTags
        hasActiveFilters={true}
        filterParams={{
          campaignId: 10,
          campaignFilterMode: 'IN',
        }}
        campaignList={dummyCampaigns}
        onClearFilter={onClearFilter}
      />
    );

    const tag = screen.getByText(/Chiến dịch: Chiến dịch Mùa Hè 2026 \(Thuộc\)/i);
    expect(tag).toBeDefined();
  });

  it('renders campaign tag with "Chưa từng thuộc" when mode is NOT_IN', () => {
    const onClearFilter = vi.fn();
    render(
      <ActiveFilterTags
        hasActiveFilters={true}
        filterParams={{
          campaignId: 20,
          campaignFilterMode: 'NOT_IN',
        }}
        campaignList={dummyCampaigns}
        onClearFilter={onClearFilter}
      />
    );

    const tag = screen.getByText(/Chiến dịch: Chiến dịch Tri Ân VIP \(Chưa từng thuộc\)/i);
    expect(tag).toBeDefined();
  });

  it('calls onClearFilter with "campaignId" when close button is clicked', () => {
    const onClearFilter = vi.fn();
    const { container } = render(
      <ActiveFilterTags
        hasActiveFilters={true}
        filterParams={{
          campaignId: 10,
          campaignFilterMode: 'IN',
        }}
        campaignList={dummyCampaigns}
        onClearFilter={onClearFilter}
      />
    );

    const tagText = screen.getByText(/Chiến dịch: Chiến dịch Mùa Hè 2026/i);
    const tag = tagText.closest('.ant-tag');
    const closeBtn = tag?.querySelector('.ant-tag-close-icon');
    expect(closeBtn).toBeDefined();
    if (closeBtn) {
      fireEvent.click(closeBtn);
      expect(onClearFilter).toHaveBeenCalledWith('campaignId');
    }
  });

  it('renders foreign filter tag and calls onClearFilter with "isForeign" when closed', () => {
    const onClearFilter = vi.fn();
    render(
      <ActiveFilterTags
        hasActiveFilters={true}
        filterParams={{
          isForeign: 'foreign',
        }}
        campaignList={dummyCampaigns}
        onClearFilter={onClearFilter}
      />
    );

    const tagText = screen.getByText(/🌐 Chỉ Khách nước ngoài/i);
    expect(tagText).toBeDefined();
    const closeBtn = tagText.closest('.ant-tag')?.querySelector('.ant-tag-close-icon');
    expect(closeBtn).toBeDefined();
    if (closeBtn) {
      fireEvent.click(closeBtn);
      expect(onClearFilter).toHaveBeenCalledWith('isForeign');
    }
  });

  it('renders Combo category, package, status, and remaining turns tags and clears them individually', () => {
    const onClearFilter = vi.fn();
    render(
      <ActiveFilterTags
        hasActiveFilters={true}
        filterParams={{
          comboStatus: 'NOT_OWNED',
          comboCategories: 'under-mink,ultralight',
          comboPackageKeys: '127:4+1-flawless-under-mink',
          comboRemainingMin: 1,
          comboExpiringDaysMax: 30,
        }}
        serviceFilterCategories={[
          { key: 'under-mink', shortLabel: 'Under Mink', label: 'Under Mink (tất cả biến thể)', serviceIds: [31, 127] },
          { key: 'ultralight', shortLabel: 'UltraLight', label: 'UltraLight (tất cả biến thể)', serviceIds: [66, 67] },
        ]}
        comboPackageOptions={[
          {
            key: '127:4+1-flawless-under-mink',
            label: 'Flawless Under Mink 390 — 4+1',
            packageKey: '4+1-flawless-under-mink',
            serviceId: 127,
            serviceName: 'Flawless Under Mink 390',
            categoryKey: 'under-mink',
            price: 1560000,
            totalTurns: 5,
            isDisabled: false,
            servicePriceIds: [1001],
          },
        ]}
        onClearFilter={onClearFilter}
      />
    );

    const statusTag = screen.getByText(/Combo: Chưa từng mua \(Loại trừ\)/i);
    const catTag = screen.getByText(/Dòng Combo: Under Mink, UltraLight/i);
    const pkgTag = screen.getByText(/Gói Combo: Flawless Under Mink 390 — 4\+1/i);
    const remTag = screen.getByText(/Combo còn >= 1 lượt/i);
    const expTag = screen.getByText(/HSD Combo <= 30 ngày/i);

    expect(statusTag).toBeDefined();
    expect(catTag).toBeDefined();
    expect(pkgTag).toBeDefined();
    expect(remTag).toBeDefined();
    expect(expTag).toBeDefined();

    fireEvent.click(statusTag.closest('.ant-tag')?.querySelector('.ant-tag-close-icon') as HTMLElement);
    expect(onClearFilter).toHaveBeenCalledWith('comboStatus');

    fireEvent.click(catTag.closest('.ant-tag')?.querySelector('.ant-tag-close-icon') as HTMLElement);
    expect(onClearFilter).toHaveBeenCalledWith('comboCategories');
  });
});
