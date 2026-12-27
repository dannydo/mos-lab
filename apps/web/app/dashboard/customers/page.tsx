'use client';

import '../../suppress-warnings';
import React from 'react';
import { Tabs, Button, Select, Dropdown, theme, Space, Badge, message } from 'antd';
import { ArrowDownAZ, CalendarPlus, History, Settings2, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTheme } from '../../../context/ThemeContext';

const CustomerDetailDrawer = dynamic(() => import('../../../components/CustomerDetailDrawer'), { ssr: false });
const BookingWizardDrawer = dynamic(() => import('../../../components/BookingWizardDrawer'), { ssr: false });
import { useCustomerData } from './hooks/useCustomerData';
import CustomerFilters from './components/CustomerFilters';
import CustomerBulkActions from './components/CustomerBulkActions';
import CustomerTable from './components/CustomerTable';
import { RetainDataButton } from './components/RetainDataButton';
import AllocationBatchHeader from './components/AllocationBatchHeader';
import { PotentialBasketBar } from './components/PotentialBasketBar';
import { CUSTOMER_PRESET_FILTERS, CUSTOMER_SORT_OPTIONS } from './components/customer-filters/constants';
import { PotentialBasketAssignModal } from '../../../components/customers/potential-basket/PotentialBasketAssignModal';
import { apiClient } from '../../../lib/api-client';

const CustomerRandomSelectorModal = dynamic(() => import('./components/CustomerRandomSelectorModal'), { ssr: false });
import {
  CollapsibleSearchField,
  ContentSurface,
  IconButton,
  ResourceListPage,
  StatePanel,
} from '../../../components/ui';
import { useResponsiveTier } from '../../../hooks/useResponsiveTier';
import { useRouter } from 'next/navigation';
import { canManageCustomerAllocation, isCvRole, shouldMaskCustomerPhone } from '@mos-lab/shared';
import { CustomerOwnershipLookupCard } from '../../../components/customers/CustomerOwnershipLookupCard';
import { usePhoneOwnershipLookup } from './hooks/usePhoneOwnershipLookup';

const UndoReasonModal = dynamic(() => import('./components/UndoReasonModal').then((m) => m.UndoReasonModal), {
  ssr: false,
});
const RevokeAssignmentModal = dynamic(
  () => import('./components/RevokeAssignmentModal').then((m) => m.RevokeAssignmentModal),
  { ssr: false }
);
const SMSModal = dynamic(() => import('../../../components/sms/SMSModal').then((m) => m.SMSModal), { ssr: false });
const AssignmentHistoryDrawer = dynamic(
  () => import('./components/AssignmentHistoryDrawer').then((m) => m.AssignmentHistoryDrawer),
  { ssr: false }
);

function CustomersPageContent() {
  const router = useRouter();
  const { themeMode } = useTheme();
  const { token } = theme.useToken();
  const responsiveTier = useResponsiveTier();
  const isMobile = responsiveTier === 'mobile';
  const tableRef = React.useRef<{ openConfig: () => void } | null>(null);

  const data = useCustomerData({
    onSuccess: (msg) => message.success(msg),
    onError: (msg) => message.error(msg),
    onInfo: (msg) => message.info(msg),
    onWarning: (msg) => message.warning(msg),
  });

  const isCv = isCvRole(data.currentUser?.role);
  React.useEffect(() => {
    if (isCv) {
      router.replace('/dashboard/cv');
    }
  }, [isCv, router]);

  const {
    setModalVisible,
    setBookingInitialCustomer,
    setBookingWizardVisible,
    pageSize,
    activeTab,
    daysSinceLastVisitMin,
    daysSinceLastVisitMax,
    totalSpentMin,
    totalSpentMax,
    totalVisitsMin,
    totalVisitsMax,
    promoUsed,
    promoCountMin,
    promoCountMax,
    referralUsed,
    referralCountMin,
    referralCountMax,
    refreshListAndStats,
    selectedCustomer,
    setSelectedCustomer,
  } = data;

  const [smsModalVisible, setSmsModalVisible] = React.useState<boolean>(false);
  const handleOpenSmsModal = React.useCallback(
    (customer: SafeAny) => {
      setSelectedCustomer(customer);
      setSmsModalVisible(true);
    },
    [setSelectedCustomer]
  );

  const handleDeleteSuccess = React.useCallback(() => {
    setModalVisible(false);
    refreshListAndStats();
  }, [setModalVisible, refreshListAndStats]);

  const handleBookingWizardClose = React.useCallback(() => {
    setBookingWizardVisible(false);
    setBookingInitialCustomer(null);
  }, [setBookingWizardVisible, setBookingInitialCustomer]);

  const handleBookingWizardSuccess = React.useCallback(() => {
    refreshListAndStats();
  }, [refreshListAndStats]);

  const getTabLabel = (key: string, baseLabel: string, count: number) => {
    const colorByTab: Record<string, string> = {
      COMBO_LIVE: token.colorSuccess,
      COMBO_ELSA: token.cyan || token.colorInfo,
      NOT_COMBO_LIVE: token.colorInfo,
      COMBO_DEAD: token.colorError,
      SINGLE: token.colorPrimary,
    };

    return (
      <Space size={6}>
        {baseLabel}
        <Badge count={count} overflowCount={99999} color={colorByTab[key]} />
      </Space>
    );
  };

  const [undoModalState, setUndoModalState] = React.useState<{
    visible: boolean;
    batchId: string | null;
    customerCount?: number;
  }>({
    visible: false,
    batchId: null,
  });

  const [revokeBatchModalState, setRevokeBatchModalState] = React.useState<{
    visible: boolean;
    customerIds: number[];
    batchId?: string | null;
  }>({
    visible: false,
    customerIds: [],
    batchId: null,
  });

  const [potentialModalState, setPotentialModalState] = React.useState<{
    open: boolean;
    mode: 'single' | 'bulk';
    customer: SafeAny | null;
  }>({ open: false, mode: 'single', customer: null });
  const [bulkUnpinningPotential, setBulkUnpinningPotential] = React.useState(false);

  const handleBulkUnpinPotential = React.useCallback(async () => {
    const ids = data.selectedRowKeys.map((k) => Number(k)).filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length === 0) return;
    setBulkUnpinningPotential(true);
    try {
      const res = await apiClient.customers.unpinFromPotentialBaskets({
        customerIds: ids,
        basketId: data.potentialBasketId,
      });
      message.success(res.message);
      data.setSelectedRowKeys([]);
      await Promise.all([data.fetchPotentialBaskets(), data.refreshListAndStats()]);
    } catch (error: SafeAny) {
      message.error(error?.response?.data?.message || 'Không thể gỡ khách hàng khỏi giỏ');
    } finally {
      setBulkUnpinningPotential(false);
    }
  }, [data]);

  const isManagerOrAdmin = canManageCustomerAllocation(data.currentUser?.role);
  const isMaskedRole = shouldMaskCustomerPhone(data.currentUser?.role);
  const { lookupLoading, lookupItems } = usePhoneOwnershipLookup({
    searchQuery: data.searchQuery,
    listLoading: data.loading,
    listCount: data.customers.length,
    enabled: !isCv,
  });
  const activeSortLabel = CUSTOMER_SORT_OPTIONS.find((option) => option.value === data.sortField)?.label ?? 'Sắp xếp';
  const handleSortChange = (value: string) => {
    data.setSortField(value);
    data.setCurrentPage(1);
  };

  React.useEffect(() => {
    const handleApplyAiFilter = (e: Event) => {
      const custom = e as CustomEvent<Record<string, unknown>>;
      if (custom?.detail && typeof custom.detail === 'object') {
        data.applyFilterFromJson(custom.detail);
      }
    };
    window.addEventListener('mos-ai-copilot-apply-customer-filter', handleApplyAiFilter);
    return () => window.removeEventListener('mos-ai-copilot-apply-customer-filter', handleApplyAiFilter);
  }, [data]);

  if (isCv) {
    return null;
  }

  return (
    <ResourceListPage
      className="customer-page"
      title="Danh Sách Khách Hàng"
      subtitle="Quản lý phân loại và phân bổ data real-time"
      headerActions={
        <IconButton
          label="Đặt lịch mới"
          icon={CalendarPlus}
          tone="primary"
          onClick={() => data.setBookingWizardVisible(true)}
        />
      }
      toolbar={{
        className: 'customer-toolbar',
        primary: (
          <>
            <CollapsibleSearchField
              placeholder="Tìm tên hoặc SĐT..."
              searchButtonLabel="Tìm khách hàng"
              expandButtonLabel="Mở tìm kiếm khách hàng"
              allowClear
              size="middle"
              value={data.searchQuery}
              onChange={(e) => data.handleSearch(e.target.value)}
              onSearch={data.handleSearch}
              className="customer-search"
              expandedWidth={280}
            />

            <CustomerFilters
              {...data}
              themeMode={themeMode}
              totalCustomers={data.total}
              customersLoading={data.loading}
              PRESET_FILTERS={CUSTOMER_PRESET_FILTERS}
              onOpenRandomModal={isManagerOrAdmin ? () => data.setRandomModalVisible(true) : undefined}
            />
          </>
        ),
        actions: (
          <div className="customer-toolbar-action-cluster">
            <RetainDataButton
              mode="quota-badge"
              retainedOnly={data.retainedOnly}
              onToggleRetainedFilter={() => data.setRetainedOnly(!data.retainedOnly)}
            />

            <div
              className="customer-toolbar-action-cluster__tools"
              role="group"
              aria-label="Thao tác danh sách khách hàng"
            >
              {isManagerOrAdmin && (
                <IconButton
                  label="Lịch sử phân bổ data"
                  icon={History}
                  onClick={() => data.setHistoryDrawerVisible(true)}
                />
              )}

              {isManagerOrAdmin && (
                <IconButton
                  label={data.showTrash ? 'Đang xem thùng rác; bấm để xem tất cả' : 'Xem thùng rác khách hàng'}
                  icon={Trash2}
                  tone={data.showTrash ? 'danger' : 'default'}
                  onClick={() => {
                    data.setShowTrash(!data.showTrash);
                    data.setCurrentPage(1);
                  }}
                />
              )}

              <IconButton
                label="Cấu hình hiển thị cột"
                icon={Settings2}
                onClick={() => tableRef.current?.openConfig()}
              />
            </div>

            {isMobile ? (
              <Dropdown
                menu={{
                  items: CUSTOMER_SORT_OPTIONS.map((option) => ({ key: option.value, label: option.label })),
                  onClick: ({ key }) => handleSortChange(String(key)),
                  selectable: true,
                  selectedKeys: [data.sortField],
                }}
                trigger={['click']}
              >
                <IconButton label={`Sắp xếp: ${activeSortLabel}`} icon={ArrowDownAZ} />
              </Dropdown>
            ) : (
              <Select
                value={data.sortField}
                className="customer-sort-control"
                style={{ width: 170 }}
                aria-label="Sắp xếp danh sách khách hàng"
                onChange={handleSortChange}
                options={CUSTOMER_SORT_OPTIONS}
              />
            )}
          </div>
        ),
      }}
    >
      <UndoReasonModal
        visible={undoModalState.visible}
        batchId={undoModalState.batchId}
        customerCount={undoModalState.customerCount}
        onClose={() => setUndoModalState({ visible: false, batchId: null })}
        onSuccess={() => {
          data.fetchAssignmentHistory(data.historyPage);
          data.refreshListAndStats();
        }}
      />

      <RevokeAssignmentModal
        visible={revokeBatchModalState.visible}
        batchId={revokeBatchModalState.batchId}
        onClose={() => setRevokeBatchModalState({ visible: false, customerIds: [], batchId: null })}
        onSuccess={() => {
          data.fetchAssignmentHistory(data.historyPage);
          data.refreshListAndStats();
        }}
        customerIds={revokeBatchModalState.customerIds}
        staffList={data.staffList}
      />

      <CustomerBulkActions
        themeMode={themeMode}
        token={token}
        currentUser={data.currentUser}
        selectedRowKeys={data.selectedRowKeys}
        setSelectedRowKeys={data.setSelectedRowKeys}
        setAssignModalVisible={data.setAssignModalVisible}
        bulkDeleteLoading={data.bulkDeleteLoading}
        handleBulkDeleteCustomers={data.handleBulkDeleteCustomers}
        assignModalVisible={data.assignModalVisible}
        targetStaffId={data.targetStaffId}
        setTargetStaffId={data.setTargetStaffId}
        staffList={data.staffList}
        assigning={data.assigning}
        unassigning={data.unassigning}
        handleAssignCustomers={data.handleAssignCustomers}
        handleUnassignCustomers={data.handleUnassignCustomers}
        onRefresh={data.refreshListAndStats}
        randomBatchId={data.randomBatchId}
        defaultCampaignId={data.campaignId}
        onOpenPotentialPin={() => setPotentialModalState({ open: true, mode: 'bulk', customer: null })}
        showBulkUnpinPotential={data.activeTab === 'POTENTIAL' || data.potentialOnly}
        onBulkUnpinPotential={() => void handleBulkUnpinPotential()}
        bulkUnpinPotentialLoading={bulkUnpinningPotential}
      />

      <Tabs
        className="customer-bucket-tabs"
        activeKey={data.activeTab}
        onChange={(key) => {
          data.setActiveTab(key);
          if (key !== 'POTENTIAL' && data.potentialBasketId !== undefined && !data.potentialOnly) {
            data.setPotentialBasketId(undefined);
          }
          data.setCurrentPage(1);
          localStorage.setItem('mos_customers_active_tab', key);
        }}
        style={{ color: token.colorText }}
        items={[
          {
            key: 'ALL',
            label: getTabLabel('ALL', 'Tất cả', data.stats.total),
          },
          {
            key: 'POTENTIAL',
            label: (
              <Space size={6}>
                <span>⭐ Giỏ tiềm năng</span>
                <Badge
                  count={data.potentialTotalUniqueCount || data.stats.potentialBasket || 0}
                  overflowCount={99999}
                  color={token.colorWarning}
                />
              </Space>
            ),
          },
          {
            key: 'COMBO_LIVE',
            label: getTabLabel('COMBO_LIVE', 'Combo Live', data.stats.comboLive),
          },
          {
            key: 'COMBO_ELSA',
            label: getTabLabel('COMBO_ELSA', '❄️ Combo Elsa', data.stats.comboElsa),
          },
          {
            key: 'NOT_COMBO_LIVE',
            label: getTabLabel('NOT_COMBO_LIVE', 'Not Combo Live', data.stats.notComboLive),
          },
          {
            key: 'COMBO_DEAD',
            label: getTabLabel('COMBO_DEAD', 'Combo Dead', data.stats.comboDead),
          },
          {
            key: 'SINGLE',
            label: getTabLabel('SINGLE', 'Single', data.stats.single),
          },
          {
            key: 'ALLOCATION',
            label: (
              <Space>
                <span>⚡ Đợt phân bổ</span>
                {data.myBatches && data.myBatches.length > 0 && (
                  <Badge
                    count={
                      data.myBatches.find((b) => b.id === data.selectedBatchId)?.totalCount ||
                      data.myBatches[0].totalCount
                    }
                    overflowCount={99999}
                    color={token.colorWarning}
                  />
                )}
              </Space>
            ),
          },
        ]}
      />

      {data.activeTab === 'POTENTIAL' && (
        <PotentialBasketBar
          baskets={data.potentialBaskets}
          totalUniqueCustomers={data.potentialTotalUniqueCount}
          selectedBasketId={data.potentialBasketId}
          onSelectBasket={(bId) => {
            data.setPotentialBasketId(bId);
            data.setCurrentPage(1);
          }}
          onRefreshBaskets={async () => {
            await Promise.all([data.fetchPotentialBaskets(), data.refreshListAndStats()]);
          }}
          onOpenFilterDrawer={() => data.setFilterDrawerVisible(true)}
          loading={data.potentialBasketsLoading}
        />
      )}

      {data.activeTab === 'ALLOCATION' && (
        <AllocationBatchHeader
          themeMode={themeMode}
          token={token}
          batches={data.myBatches}
          loading={data.myBatchesLoading}
          selectedBatchId={data.selectedBatchId}
          onSelectBatch={(bId) => {
            data.setSelectedBatchId(bId);
            data.setCurrentPage(1);
          }}
          onRefresh={async () => {
            await Promise.all([data.fetchMyBatches(), data.refreshListAndStats()]);
          }}
          onExitBatch={data.exitBatchMode}
        />
      )}

      {data.randomSelectedIds && data.randomSelectedIds.length > 0 && (
        <ContentSurface
          className="mb-4"
          padding="12px 16px"
          style={{ background: token.colorWarningBg, borderColor: token.colorWarningBorder }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span style={{ color: token.colorWarning }}>
              Đang hiển thị <strong>{data.randomSelectedIds.length}</strong> khách hàng chưa phân bổ được chọn ngẫu
              nhiên.
            </span>
            <Button
              type="link"
              size="small"
              onClick={() => {
                data.setRandomSelectedIds(null);
                data.setSelectedRowKeys([]);
              }}
            >
              Hủy chế độ ngẫu nhiên (Xem tất cả)
            </Button>
          </div>
        </ContentSurface>
      )}

      {(lookupLoading || lookupItems.length > 0) && data.customers.length === 0 && !data.loading && (
        <ContentSurface className="mb-4" padding="14px 16px">
          <CustomerOwnershipLookupCard
            items={lookupItems}
            loading={lookupLoading}
            isMaskedRole={isMaskedRole}
            title="Kết quả tra cứu chủ sở hữu theo SĐT"
            subtitle="Số điện thoại này không thuộc danh sách phân bổ của bạn. Thông tin BK đang chăm sóc:"
            onOpenCustomer={(item) => data.openDetailModal({ id: item.id } as SafeAny)}
            onOpenCampaign={(campaignUrl) => router.push(campaignUrl)}
          />
        </ContentSurface>
      )}

      <CustomerTable
        onShampooChange={refreshListAndStats}
        ref={tableRef}
        customers={data.customers}
        loading={data.loading}
        total={data.total}
        currentPage={data.currentPage}
        setCurrentPage={data.setCurrentPage}
        pageSize={data.pageSize}
        setPageSize={data.setPageSize}
        sortField={data.sortField}
        onSortChange={handleSortChange}
        selectedRowKeys={data.selectedRowKeys}
        setSelectedRowKeys={data.setSelectedRowKeys}
        currentUser={data.currentUser}
        openDetailModal={data.openDetailModal}
        sentinelRef={data.sentinelRef}
        dailyPlanList={data.dailyPlanList}
        addingIds={data.addingIds}
        handleAddToPlan={data.handleAddToPlan}
        handleOpenSmsModal={handleOpenSmsModal}
        handleOpenPotentialPinModal={(customer) =>
          setPotentialModalState({ open: true, mode: 'single', customer })
        }
      />

      <PotentialBasketAssignModal
        open={potentialModalState.open}
        onClose={() => setPotentialModalState((prev) => ({ ...prev, open: false }))}
        mode={potentialModalState.mode}
        customer={potentialModalState.customer}
        customerIds={data.selectedRowKeys.map((k) => Number(k)).filter((id) => Number.isInteger(id) && id > 0)}
        baskets={data.potentialBaskets}
        onBasketsChange={data.setPotentialBaskets}
        onSuccess={async () => {
          if (potentialModalState.mode === 'bulk') {
            data.setSelectedRowKeys([]);
          }
          await Promise.all([data.fetchPotentialBaskets(), data.refreshListAndStats()]);
        }}
      />

      {data.randomModalVisible ? (
        <CustomerRandomSelectorModal
          open={data.randomModalVisible}
          loading={data.randomLoading}
          count={data.randomCount}
          setCount={data.setRandomCount}
          excludeAssigned={data.excludeAssigned}
          setExcludeAssigned={data.setExcludeAssigned}
          excludeUnconfirmedAllocation={data.excludeUnconfirmedAllocation}
          setExcludeUnconfirmedAllocation={data.setExcludeUnconfirmedAllocation}
          excludeFutureBooking={data.excludeFutureBooking}
          setExcludeFutureBooking={data.setExcludeFutureBooking}
          onCancel={() => data.setRandomModalVisible(false)}
          onSubmit={data.handleRandomSelect}
        />
      ) : null}

      {/* CUSTOMER DETAIL DRAWER */}
      <CustomerDetailDrawer
        open={data.modalVisible}
        customerId={data.selectedCustomer?.id || null}
        onClose={() => data.setModalVisible(false)}
        onDeleteSuccess={handleDeleteSuccess}
        onUpdate={data.refreshListAndStats}
      />

      {/* BOOKING WIZARD DRAWER WITH SLOTS MATRIX */}
      <BookingWizardDrawer
        open={data.bookingWizardVisible}
        initialCustomer={data.bookingInitialCustomer}
        onClose={handleBookingWizardClose}
        onSuccess={handleBookingWizardSuccess}
      />

      {/* ALLOCATION HISTORY DRAWER */}
      <AssignmentHistoryDrawer
        themeMode={themeMode}
        token={token}
        open={data.historyDrawerVisible}
        onClose={() => data.setHistoryDrawerVisible(false)}
        historyLoading={data.historyLoading}
        historyData={data.historyData}
        historyTotal={data.historyTotal}
        historyPage={data.historyPage}
        expandedBatchId={data.expandedBatchId}
        batchDetailsLoading={data.batchDetailsLoading}
        batchDetails={data.batchDetails}
        undoingBatchId={data.undoingBatchId}
        revokingBatchId={data.revokingBatchId}
        fetchAssignmentHistory={data.fetchAssignmentHistory}
        fetchBatchDetails={data.fetchBatchDetails}
        setExpandedBatchId={data.setExpandedBatchId}
        setBatchDetails={data.setBatchDetails}
        applyFilterFromJson={(jsonStr, batchId) => data.applyFilterFromJson(jsonStr, batchId, data.setSelectedRowKeys)}
        onOpenUndoModal={(batchId, customerCount) => {
          setUndoModalState({
            visible: true,
            batchId,
            customerCount,
          });
        }}
        onOpenRevokeBatchModal={(batchId) => {
          data.handleOpenRevokeBatchModal(batchId, (customerIds) => {
            setRevokeBatchModalState({
              visible: true,
              customerIds,
              batchId,
            });
          });
        }}
        onOpenCustomerDetail={(customerId) => {
          data.openDetailModal({ id: customerId } as SafeAny);
        }}
      />

      {/* SMS MODAL */}
      <SMSModal open={smsModalVisible} onClose={() => setSmsModalVisible(false)} customer={data.selectedCustomer} />
    </ResourceListPage>
  );
}

export default function CustomersPage() {
  return (
    <React.Suspense fallback={<StatePanel kind="loading" title="Đang tải danh sách khách hàng" />}>
      <CustomersPageContent />
    </React.Suspense>
  );
}
