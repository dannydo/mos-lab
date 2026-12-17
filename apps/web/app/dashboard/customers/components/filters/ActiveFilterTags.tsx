import React from 'react';
import { Space, Tag, Typography, theme } from 'antd';
import {
  CustomerComboPackageOption,
  CustomerPotentialBasketSummary,
  CustomerServiceFilterCategory,
} from '@mos-lab/shared';
import { formatVND } from '~/lib/format-utils';
import { BOOKING_STATUS_LABEL_MAP, formatCallStatusFilterLabel } from '../customer-filters/constants';

const { Text } = Typography;

const COMBO_STATUS_TAG_LABELS: Record<string, { label: string; color: string }> = {
  ALL_OWNED: { label: 'Đã từng mua', color: 'gold' },
  LIVE: { label: 'Đang còn lượt', color: 'green' },
  EXPIRED: { label: 'Đã hết lượt/hạn', color: 'volcano' },
  NOT_OWNED: { label: 'Chưa từng mua (Loại trừ)', color: 'red' },
};

interface ActiveFilterTagsProps {
  filterParams: SafeAny;
  onClearFilter: (key: string) => void;
  hasActiveFilters: boolean;
  staffList?: SafeAny[];
  serviceFilterOptions?: Array<{ id: number; name: string }>;
  serviceFilterCategories?: CustomerServiceFilterCategory[];
  comboPackageOptions?: CustomerComboPackageOption[];
  campaignList?: SafeAny[];
  potentialBaskets?: CustomerPotentialBasketSummary[];
  /** Keeps filter context compact when it belongs in a one-line toolbar. */
  inline?: boolean;
}

export const ActiveFilterTags: React.FC<ActiveFilterTagsProps> = ({
  filterParams,
  onClearFilter,
  hasActiveFilters,
  staffList = [],
  serviceFilterOptions = [],
  serviceFilterCategories = [],
  comboPackageOptions = [],
  campaignList = [],
  potentialBaskets = [],
  inline = false,
}) => {
  const { token } = theme.useToken();
  const {
    daysSinceLastVisitMin,
    daysSinceLastVisitMax,
    totalSpentMin,
    totalSpentMax,
    totalVisitsMin,
    totalVisitsMax,
    serviceIds,
    serviceCategories,
    serviceVisitCountMin,
    serviceVisitCountMax,
    comboCategories,
    comboPackageKeys,
    comboStatus,
    comboRemainingMin,
    comboRemainingMax,
    comboExpiringDaysMax,
    promoUsed,
    promoCountMin,
    promoCountMax,
    referralUsed,
    referralCountMin,
    referralCountMax,
    assignedStaffId,
    assignedDaysMin,
    assignedDaysMax,
    retainedOnly,
    potentialOnly,
    potentialBasketId,
    dobMonth,
    birthdayPreset,
    ageMin,
    ageMax,
    isForeign,
    bookingStatus,
    callStatuses,
    lastCallDaysMin,
    lastCallDaysMax,
    campaignId,
    campaignFilterMode,
  } = filterParams;

  const isAnyActive =
    hasActiveFilters ||
    dobMonth !== undefined ||
    birthdayPreset !== undefined ||
    ageMin !== undefined ||
    ageMax !== undefined ||
    (isForeign !== undefined && isForeign !== 'all') ||
    (bookingStatus !== undefined && bookingStatus !== 'ALL') ||
    (callStatuses && callStatuses.length > 0) ||
    lastCallDaysMin !== undefined ||
    lastCallDaysMax !== undefined ||
    campaignId !== undefined ||
    potentialOnly === 'true' ||
    potentialBasketId !== undefined ||
    Boolean(comboCategories) ||
    Boolean(comboPackageKeys) ||
    (comboStatus !== undefined && comboStatus !== 'ALL_OWNED') ||
    comboRemainingMin !== undefined ||
    comboRemainingMax !== undefined ||
    comboExpiringDaysMax !== undefined;

  if (!isAnyActive) return null;

  const selectedServiceNames = String(serviceIds || '')
    .split(',')
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0)
    .map((id) => serviceFilterOptions.find((service) => service.id === id)?.name || `#${id}`);

  const selectedServiceCategoryNames = String(serviceCategories || '')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean)
    .map((key) => serviceFilterCategories.find((category) => category.key === key)?.shortLabel || key);

  const selectedComboCategoryNames = String(comboCategories || '')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean)
    .map((key) => serviceFilterCategories.find((category) => category.key === key)?.shortLabel || key);

  const selectedComboPackageNames = String(comboPackageKeys || '')
    .split(',')
    .map((key) => key.trim().toLowerCase())
    .filter(Boolean)
    .map((key) => comboPackageOptions.find((pkg) => pkg.key.toLowerCase() === key)?.label || key);

  const renderAssignedTag = () => {
    if (!assignedStaffId || assignedStaffId === 'all') return null;
    if (assignedStaffId === 'unassigned') {
      return (
        <Tag color="orange" closable onClose={() => onClearFilter('assignedStaffId')}>
          Phụ trách: Chưa phân bổ
        </Tag>
      );
    }
    if (assignedStaffId === 'me') {
      return (
        <Tag color="orange" closable onClose={() => onClearFilter('assignedStaffId')}>
          Khách hàng của tôi
        </Tag>
      );
    }
    const staff = staffList.find((s) => s.id?.toString() === assignedStaffId);
    return (
      <Tag color="orange" closable onClose={() => onClearFilter('assignedStaffId')}>
        Booker: {staff?.displayName || assignedStaffId}
      </Tag>
    );
  };

  return (
    <div className={inline ? 'active-filter-tags active-filter-tags--inline' : 'active-filter-tags'}>
      <Space wrap size="small">
        <Text style={{ fontSize: '12px', color: token.colorTextDescription }}>Đang lọc:</Text>

        {renderAssignedTag()}

        {assignedDaysMin !== undefined && (
          <Tag color="orange" closable onClose={() => onClearFilter('assignedDaysMin')}>
            Đã phân bổ &gt;= {assignedDaysMin} ngày
          </Tag>
        )}

        {assignedDaysMax !== undefined && (
          <Tag color="orange" closable onClose={() => onClearFilter('assignedDaysMax')}>
            Đã phân bổ &lt;= {assignedDaysMax} ngày
          </Tag>
        )}

        {retainedOnly === 'true' && (
          <Tag color="gold" closable onClose={() => onClearFilter('retainedOnly')}>
            📌 Chỉ Data đã giữ
          </Tag>
        )}

        {(potentialOnly === 'true' || potentialBasketId !== undefined) && (
          <Tag
            color="gold"
            closable
            onClose={() => onClearFilter(potentialBasketId !== undefined ? 'potentialBasketId' : 'potentialOnly')}
          >
            ⭐{' '}
            {potentialBasketId !== undefined
              ? `Giỏ: ${potentialBaskets.find((b) => b.id === potentialBasketId)?.name || `#${potentialBasketId}`}`
              : 'Giỏ Tiềm Năng'}
          </Tag>
        )}

        {daysSinceLastVisitMin !== undefined && (
          <Tag color="blue" closable onClose={() => onClearFilter('daysSinceLastVisitMin')}>
            Chưa ghé &gt;= {daysSinceLastVisitMin} ngày
          </Tag>
        )}

        {daysSinceLastVisitMax !== undefined && (
          <Tag color="blue" className="tabular-nums" closable onClose={() => onClearFilter('daysSinceLastVisitMax')}>
            Chưa ghé &lt;= {daysSinceLastVisitMax} ngày
          </Tag>
        )}

        {totalSpentMin !== undefined && (
          <Tag
            color="gold"
            className="tabular-nums font-medium"
            closable
            onClose={() => onClearFilter('totalSpentMin')}
          >
            Chi tiêu &gt;= {formatVND(totalSpentMin)}
          </Tag>
        )}

        {totalSpentMax !== undefined && (
          <Tag
            color="gold"
            className="tabular-nums font-medium"
            closable
            onClose={() => onClearFilter('totalSpentMax')}
          >
            Chi tiêu &lt;= {formatVND(totalSpentMax)}
          </Tag>
        )}

        {totalVisitsMin !== undefined && (
          <Tag color="purple" className="tabular-nums" closable onClose={() => onClearFilter('totalVisitsMin')}>
            Ghé &gt;= {totalVisitsMin} lần
          </Tag>
        )}

        {totalVisitsMax !== undefined && (
          <Tag color="purple" className="tabular-nums" closable onClose={() => onClearFilter('totalVisitsMax')}>
            Ghé &lt;= {totalVisitsMax} lần
          </Tag>
        )}

        {selectedServiceNames.length > 0 && (
          <Tag color="blue" closable onClose={() => onClearFilter('serviceIds')}>
            Dịch vụ: {selectedServiceNames.slice(0, 2).join(', ')}
            {selectedServiceNames.length > 2 ? ` +${selectedServiceNames.length - 2}` : ''}
          </Tag>
        )}

        {selectedServiceCategoryNames.length > 0 && (
          <Tag color="geekblue" closable onClose={() => onClearFilter('serviceCategories')}>
            Thể loại: {selectedServiceCategoryNames.join(', ')}
          </Tag>
        )}

        {comboStatus && comboStatus !== 'ALL_OWNED' && (
          <Tag
            color={COMBO_STATUS_TAG_LABELS[comboStatus]?.color || 'gold'}
            closable
            onClose={() => onClearFilter('comboStatus')}
          >
            Combo: {COMBO_STATUS_TAG_LABELS[comboStatus]?.label || comboStatus}
          </Tag>
        )}

        {selectedComboCategoryNames.length > 0 && (
          <Tag color="gold" closable onClose={() => onClearFilter('comboCategories')}>
            Dòng Combo: {selectedComboCategoryNames.join(', ')}
          </Tag>
        )}

        {selectedComboPackageNames.length > 0 && (
          <Tag color="amber" closable onClose={() => onClearFilter('comboPackageKeys')}>
            Gói Combo: {selectedComboPackageNames.slice(0, 2).join(', ')}
            {selectedComboPackageNames.length > 2 ? ` +${selectedComboPackageNames.length - 2}` : ''}
          </Tag>
        )}

        {comboRemainingMin !== undefined && (
          <Tag color="green" className="tabular-nums" closable onClose={() => onClearFilter('comboRemainingMin')}>
            Combo còn &gt;= {comboRemainingMin} lượt
          </Tag>
        )}

        {comboRemainingMax !== undefined && (
          <Tag color="green" className="tabular-nums" closable onClose={() => onClearFilter('comboRemainingMax')}>
            Combo còn &lt;= {comboRemainingMax} lượt
          </Tag>
        )}

        {comboExpiringDaysMax !== undefined && (
          <Tag color="orange" className="tabular-nums" closable onClose={() => onClearFilter('comboExpiringDaysMax')}>
            HSD Combo &lt;= {comboExpiringDaysMax} ngày
          </Tag>
        )}

        {serviceVisitCountMin !== undefined && (
          <Tag color="blue" closable onClose={() => onClearFilter('serviceVisitCountMin')}>
            Dùng dịch vụ &gt;= {serviceVisitCountMin} lần
          </Tag>
        )}

        {serviceVisitCountMax !== undefined && (
          <Tag color="blue" closable onClose={() => onClearFilter('serviceVisitCountMax')}>
            Dùng dịch vụ &lt;= {serviceVisitCountMax} lần
          </Tag>
        )}

        {promoUsed !== 'all' && promoCountMin === undefined && promoCountMax === undefined && (
          <Tag color="cyan" closable onClose={() => onClearFilter('promoUsed')}>
            Promo: {promoUsed === 'yes' ? 'Đã dùng' : 'Chưa dùng'}
          </Tag>
        )}

        {promoCountMin !== undefined && (
          <Tag color="cyan" closable onClose={() => onClearFilter('promoCountMin')}>
            Dùng Promo &gt;= {promoCountMin} lần
          </Tag>
        )}

        {promoCountMax !== undefined && (
          <Tag color="cyan" closable onClose={() => onClearFilter('promoCountMax')}>
            Dùng Promo &lt;= {promoCountMax} lần
          </Tag>
        )}

        {referralUsed !== 'all' && referralCountMin === undefined && referralCountMax === undefined && (
          <Tag color="magenta" closable onClose={() => onClearFilter('referralUsed')}>
            Giới thiệu: {referralUsed === 'yes' ? 'Đã giới thiệu' : 'Chưa giới thiệu'}
          </Tag>
        )}

        {referralCountMin !== undefined && (
          <Tag color="magenta" closable onClose={() => onClearFilter('referralCountMin')}>
            Giới thiệu &gt;= {referralCountMin} người
          </Tag>
        )}

        {referralCountMax !== undefined && (
          <Tag color="magenta" closable onClose={() => onClearFilter('referralCountMax')}>
            Giới thiệu &lt;= {referralCountMax} người
          </Tag>
        )}

        {dobMonth !== undefined && (
          <Tag color="purple" closable onClose={() => onClearFilter('dobMonth')}>
            Sinh nhật: Tháng {dobMonth} 🎂
          </Tag>
        )}

        {birthdayPreset && (
          <Tag color="purple" closable onClose={() => onClearFilter('birthdayPreset')}>
            Sinh nhật:{' '}
            {birthdayPreset === 'today'
              ? 'Hôm nay 🎂'
              : birthdayPreset === 'this_month'
                ? 'Tháng này 🎉'
                : 'Tháng sau 🎁'}
          </Tag>
        )}

        {ageMin !== undefined && (
          <Tag color="geekblue" closable onClose={() => onClearFilter('ageMin')}>
            Tuổi &gt;= {ageMin}
          </Tag>
        )}

        {ageMax !== undefined && (
          <Tag color="geekblue" closable onClose={() => onClearFilter('ageMax')}>
            Tuổi &lt;= {ageMax}
          </Tag>
        )}

        {isForeign && isForeign !== 'all' && (
          <Tag color="purple" closable onClose={() => onClearFilter('isForeign')}>
            {isForeign === 'foreign' ? '🌐 Chỉ Khách nước ngoài' : '🇻🇳 Chỉ Khách Việt Nam'}
          </Tag>
        )}

        {bookingStatus && bookingStatus !== 'ALL' && (
          <Tag color="blue" closable onClose={() => onClearFilter('bookingStatus')}>
            Lịch hẹn: {BOOKING_STATUS_LABEL_MAP[bookingStatus] || bookingStatus}
          </Tag>
        )}

        {callStatuses && callStatuses.length > 0 && (
          <Tag color="volcano" closable onClose={() => onClearFilter('callStatuses')}>
            Trạng thái gọi:{' '}
            {callStatuses
              .split(',')
              .map((code: string) => formatCallStatusFilterLabel(code))
              .join(', ')}
          </Tag>
        )}

        {lastCallDaysMin !== undefined && (
          <Tag color="volcano" closable onClose={() => onClearFilter('lastCallDaysMin')}>
            Gọi gần nhất &gt;= {lastCallDaysMin} ngày
          </Tag>
        )}

        {lastCallDaysMax !== undefined && (
          <Tag color="volcano" closable onClose={() => onClearFilter('lastCallDaysMax')}>
            Gọi gần nhất &lt;= {lastCallDaysMax} ngày
          </Tag>
        )}

        {campaignId !== undefined && (
          <Tag color="purple" closable onClose={() => onClearFilter('campaignId')}>
            Chiến dịch: {campaignList?.find((c) => c.id === campaignId)?.name || `#${campaignId}`} (
            {campaignFilterMode === 'NOT_IN' ? 'Chưa từng thuộc' : 'Thuộc'})
          </Tag>
        )}
      </Space>
    </div>
  );
};
export default ActiveFilterTags;
