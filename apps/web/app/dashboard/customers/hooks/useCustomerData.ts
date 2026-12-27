'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import dayjs from 'dayjs';
import { apiClient } from '../../../../lib/api-client';
import {
  SHAMPOO_FILTERS,
  canManageCustomerAllocation,
  isCvRole,
  Customer,
  CustomerPotentialBasketSummary,
  Staff,
  BookerAllocationBatchSummary,
} from '@mos-lab/shared';

// Import sub-hooks
import { useCustomerFilters } from './useCustomerFilters';
import { useCustomerAssignment } from './useCustomerAssignment';
import { useAssignmentHistory } from './useAssignmentHistory';
import { useRandomSelector } from './useRandomSelector';
import { useCustomerList } from './useCustomerList';
import { useCustomerServiceFilterOptions } from './useCustomerServiceFilterOptions';

export interface UseCustomerDataOptions {
  onSuccess?: (msg: string) => void;
  onError?: (msg: string) => void;
  onInfo?: (msg: string) => void;
  onWarning?: (msg: string) => void;
}

function readStoredStaffUser(): Staff | null {
  if (typeof window === 'undefined') return null;
  const stored = localStorage.getItem('mos_user') || localStorage.getItem('user');
  if (!stored) return null;
  try {
    return JSON.parse(stored) as Staff;
  } catch {
    return null;
  }
}

export function useCustomerData(options?: UseCustomerDataOptions) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const searchParams = useSearchParams();
  const scopeParam = searchParams?.get('assignedStaffId');

  const [currentUser, setCurrentUser] = useState<Staff | null>(() => readStoredStaffUser());

  // Keep user synchronized with localStorage if scope changes
  useEffect(() => {
    const parsed = readStoredStaffUser();
    if (!parsed) return;
    setCurrentUser((prev) => (prev?.id === parsed.id && prev?.role === parsed.role ? prev : parsed));
  }, [scopeParam]);

  // Modal detail state
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [history, setHistory] = useState<SafeAny[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);
  const [bookingWizardVisible, setBookingWizardVisible] = useState(false);
  const [bookingInitialCustomer, setBookingInitialCustomer] = useState<SafeAny>(null);

  // Shared random selected IDs state
  const [activeRandomIds, setActiveRandomIds] = useState<number[] | null>(null);

  // Daily plan state
  const [dailyPlanList, setDailyPlanList] = useState<number[]>([]);
  const [addingIds, setAddingIds] = useState<number[]>([]);

  const fetchTodayPlans = useCallback(async () => {
    if (isCvRole(currentUser?.role)) return;
    try {
      const response = await apiClient.plans.listToday();
      if (response && Array.isArray(response)) {
        setDailyPlanList(response.map((prog: SafeAny) => prog.legacyUserId));
      }
    } catch (err) {
      console.error('Failed to load today call plans:', err);
    }
  }, []);

  useEffect(() => {
    fetchTodayPlans();
  }, [fetchTodayPlans]);

  const handleAddToPlan = useCallback(async (customerId: number) => {
    setAddingIds((prev) => [...prev, customerId]);
    try {
      await apiClient.plans.create({
        legacyUserId: customerId,
        date: dayjs().format('YYYY-MM-DD'),
      });
      optionsRef.current?.onSuccess?.('Đã thêm khách hàng vào kế hoạch gọi hôm nay!');
      setDailyPlanList((prev) => [...prev, customerId]);
    } catch (err) {
      console.error('Failed to add to call plan:', err);
      if ((err as SafeAny).response?.status === 409) {
        optionsRef.current?.onWarning?.(
          (err as SafeAny).response?.data?.message || 'Khách hàng này đã có trong kế hoạch gọi.'
        );
        setDailyPlanList((prev) => [...prev, customerId]);
      } else {
        optionsRef.current?.onError?.((err as SafeAny).response?.data?.message || 'Không thể thêm khách hàng.');
      }
    } finally {
      setAddingIds((prev) => prev.filter((id) => id !== customerId));
    }
  }, []);

  // Dynamic filters hook
  const filtersHook = useCustomerFilters(currentUser, optionsRef, () => {
    // Reset selections on clear filters
    assignmentHook.setSelectedRowKeys([]);
    randomSelectorHook.setRandomSelectedIds(null);
    setActiveRandomIds(null);
  });

  const { filterParams: rawFilterParams } = filtersHook;
  const { serviceFilterOptions, serviceFilterCategories, comboPackageOptions, serviceFilterOptionsLoading } =
    useCustomerServiceFilterOptions();

  // A saved category is a UI key. Resolve it to the exact active catalog IDs
  // before every list/stats/random request so the backend never guesses from a name.
  // Keep object reference stable when serialized params have not changed so async
  // service-filter-options loading never aborts and re-fires initial list/stats requests.
  const prevFilterParamsRef = useRef<{
    key: string;
    value: Omit<typeof rawFilterParams, 'serviceCategories' | 'comboCategories' | 'comboPackageKeys'> & {
      shampooMinutes: string | undefined;
      comboServiceIds: string | undefined;
      comboPriceIds: string | undefined;
    };
  } | null>(null);
  const filterParams = useMemo(() => {
    const directServiceIds = String(rawFilterParams.serviceIds || '')
      .split(',')
      .map(Number)
      .filter((id) => Number.isInteger(id) && id > 0);
    const selectedCategoryKeys = String(rawFilterParams.serviceCategories || '')
      .split(',')
      .map((key) => key.trim())
      .filter(Boolean);
    const shampooMinutes = SHAMPOO_FILTERS.filter(({ key }) => selectedCategoryKeys.includes(key))
      .map(({ minutes }) => minutes).join(',');
    const categoryServiceIds =
      selectedCategoryKeys.length > 0
        ? serviceFilterCategories
            .filter((category) => selectedCategoryKeys.includes(category.key))
            .flatMap((category) => category.serviceIds)
        : [];
    const serviceIds = Array.from(new Set([...directServiceIds, ...categoryServiceIds]));

    const selectedComboCategoryKeys = String(rawFilterParams.comboCategories || '')
      .split(',')
      .map((key) => key.trim())
      .filter(Boolean);
    const comboServiceIds =
      selectedComboCategoryKeys.length > 0
        ? Array.from(
            new Set(
              serviceFilterCategories
                .filter((category) => selectedComboCategoryKeys.includes(category.key))
                .flatMap((category) => category.serviceIds)
            )
          )
        : [];

    const selectedComboPackageKeys = String(rawFilterParams.comboPackageKeys || '')
      .split(',')
      .map((key) => key.trim().toLowerCase())
      .filter(Boolean);
    const comboPriceIds =
      selectedComboPackageKeys.length > 0
        ? Array.from(
            new Set(
              comboPackageOptions
                .filter((pkg) => selectedComboPackageKeys.includes(pkg.key.toLowerCase()))
                .flatMap((pkg) => pkg.servicePriceIds)
            )
          )
        : [];

    const {
      serviceCategories: _serviceCategories,
      comboCategories: _comboCategories,
      comboPackageKeys: _comboPackageKeys,
      ...requestParams
    } = rawFilterParams;

    const nextParams = {
      ...requestParams,
      shampooMinutes: shampooMinutes || undefined,
      serviceIds: serviceIds.length > 0 ? serviceIds.join(',') : undefined,
      comboServiceIds: comboServiceIds.length > 0 ? comboServiceIds.join(',') : undefined,
      comboPriceIds: comboPriceIds.length > 0 ? comboPriceIds.join(',') : undefined,
    };
    const nextKey = JSON.stringify(nextParams);
    if (prevFilterParamsRef.current?.key === nextKey) {
      return prevFilterParamsRef.current.value;
    }
    prevFilterParamsRef.current = { key: nextKey, value: nextParams };
    return nextParams;
  }, [rawFilterParams, serviceFilterCategories, comboPackageOptions]);

  // Customer List hook
  const listHook = useCustomerList(filterParams, activeRandomIds, optionsRef, currentUser);
  const { refreshListAndStats, setCustomers, total } = listHook;

  // Customer Assignment hook
  const assignmentHook = useCustomerAssignment(
    optionsRef,
    refreshListAndStats,
    () => {
      randomSelectorHook.setRandomSelectedIds(null);
      setActiveRandomIds(null);
    },
    filtersHook.getCurrentFilterCriteria,
    filtersHook.buildFilterSummary
  );

  // Random Selector hook
  const randomSelectorHook = useRandomSelector(filterParams, optionsRef, (selectedIds) => {
    setActiveRandomIds(selectedIds);
    assignmentHook.setSelectedRowKeys(selectedIds);
    assignmentHook.setLastSourceType('RANDOM');
    listHook.setCurrentPage(1);
  });

  // Assignment History hook
  const historyHook = useAssignmentHistory(optionsRef, refreshListAndStats);

  // Reset random selection when filterParams change (Option B)
  const lastFilterParamsRef = useRef(filterParams);
  const setRandomSelectedIds = randomSelectorHook.setRandomSelectedIds;
  const setSelectedRowKeys = assignmentHook.setSelectedRowKeys;
  useEffect(() => {
    if (lastFilterParamsRef.current !== filterParams) {
      lastFilterParamsRef.current = filterParams;
      setActiveRandomIds(null);
      setRandomSelectedIds(null);
      setSelectedRowKeys([]);
    }
  }, [filterParams, setRandomSelectedIds, setSelectedRowKeys]);

  // Staff list fetching for allocation modal
  const [staffList, setStaffList] = useState<SafeAny[]>([]);
  useEffect(() => {
    const loadStaff = async () => {
      if (!canManageCustomerAllocation(currentUser?.role)) {
        return;
      }
      try {
        const data = await apiClient.customers.getStaff();
        setStaffList(data);
      } catch (err) {
        console.error('Failed to load staff list:', err);
      }
    };
    if (currentUser) {
      loadStaff();
    }
  }, [currentUser]);

  // Campaign list for campaign filter
  const [campaignList, setCampaignList] = useState<SafeAny[]>([]);
  useEffect(() => {
    const loadCampaigns = async () => {
      try {
        const res: any = await apiClient.campaigns.list({ pageSize: 200 });
        const list = Array.isArray(res) ? res : res?.items || res?.data || [];
        setCampaignList(list);
      } catch (err) {
        console.error('Failed to load campaigns list:', err);
      }
    };
    if (currentUser) {
      loadCampaigns();
    }
  }, [currentUser]);

  // Booker Allocation Batches state & auto-select latest batch
  const [myBatches, setMyBatches] = useState<BookerAllocationBatchSummary[]>([]);
  const [myBatchesLoading, setMyBatchesLoading] = useState(false);

  // Personal Potential Customer Baskets state
  const [potentialBaskets, setPotentialBaskets] = useState<CustomerPotentialBasketSummary[]>([]);
  const [potentialTotalUniqueCount, setPotentialTotalUniqueCount] = useState(0);
  const [potentialBasketsLoading, setPotentialBasketsLoading] = useState(false);

  const fetchPotentialBaskets = useCallback(async () => {
    if (!currentUser || isCvRole(currentUser.role)) return;
    setPotentialBasketsLoading(true);
    try {
      const res = await apiClient.customers.getPotentialBaskets();
      setPotentialBaskets(res.baskets || []);
      setPotentialTotalUniqueCount(res.totalUniqueCustomers || 0);
    } catch (err) {
      console.error('Failed to load potential baskets:', err);
    } finally {
      setPotentialBasketsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser && !isCvRole(currentUser.role)) {
      fetchPotentialBaskets();
    }
  }, [currentUser, fetchPotentialBaskets]);

  useEffect(() => {
    const handleRefreshBaskets = () => {
      void fetchPotentialBaskets();
    };
    window.addEventListener('mos-customer-updated', handleRefreshBaskets);
    return () => window.removeEventListener('mos-customer-updated', handleRefreshBaskets);
  }, [fetchPotentialBaskets]);

  const activeTab = filtersHook.activeTab;
  const selectedBatchId = filtersHook.selectedBatchId;
  const setSelectedBatchId = filtersHook.setSelectedBatchId;

  const fetchMyBatches = useCallback(async () => {
    if (!currentUser) return;
    setMyBatchesLoading(true);
    try {
      const data = await apiClient.allocation.getMyBatches();
      setMyBatches(data);
    } catch (err) {
      console.error('Failed to load my allocation batches:', err);
    } finally {
      setMyBatchesLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      fetchMyBatches();
    }
  }, [currentUser, fetchMyBatches]);

  useEffect(() => {
    if (activeTab === 'ALLOCATION') {
      if (myBatches.length > 0) {
        const batchStillExists = myBatches.some((b) => b.id === selectedBatchId);
        if (!selectedBatchId || !batchStillExists) {
          setSelectedBatchId(myBatches[0].id);
        }
      } else {
        setSelectedBatchId(undefined);
      }
    }
  }, [activeTab, selectedBatchId, myBatches, setSelectedBatchId]);

  const openDetailModal = async (customer: Customer) => {
    setSelectedCustomer(customer);
    setModalVisible(true);
    setModalLoading(true);
    setHistory([]);

    try {
      const data = await apiClient.customers.getHistory(customer.id);
      setHistory(data);
    } catch (error) {
      console.error('Fetch history error:', error);
      optionsRef.current?.onError?.('Không thể tải lịch sử đơn hàng');
    } finally {
      setModalLoading(false);
    }
  };

  const defaultAssignedStaff = currentUser?.role === 'telesales' ? 'me' : 'all';
  const hasActiveFilters =
    filterParams.daysSinceLastVisitMin !== undefined ||
    filterParams.daysSinceLastVisitMax !== undefined ||
    filterParams.totalSpentMin !== undefined ||
    filterParams.totalSpentMax !== undefined ||
    filterParams.totalVisitsMin !== undefined ||
    filterParams.totalVisitsMax !== undefined ||
    filterParams.serviceIds !== undefined ||
    filtersHook.serviceCategories.length > 0 ||
    filterParams.serviceVisitCountMin !== undefined ||
    filterParams.serviceVisitCountMax !== undefined ||
    filtersHook.comboCategories.length > 0 ||
    filtersHook.comboPackageKeys.length > 0 ||
    filtersHook.comboStatus !== 'ALL_OWNED' ||
    filtersHook.comboRemainingMin !== undefined ||
    filtersHook.comboRemainingMax !== undefined ||
    filtersHook.comboExpiringDaysMax !== undefined ||
    filterParams.promoUsed !== 'all' ||
    filterParams.promoCountMin !== undefined ||
    filterParams.promoCountMax !== undefined ||
    filterParams.referralUsed !== 'all' ||
    filterParams.referralCountMin !== undefined ||
    filterParams.referralCountMax !== undefined ||
    (filterParams.assignedStaffId && filterParams.assignedStaffId !== defaultAssignedStaff) ||
    filterParams.assignedDaysMin !== undefined ||
    filterParams.assignedDaysMax !== undefined ||
    filterParams.retainedOnly === 'true' ||
    (filtersHook.activeTab !== 'POTENTIAL' && filterParams.potentialOnly === 'true') ||
    filterParams.potentialBasketId !== undefined ||
    filterParams.dobMonth !== undefined ||
    filterParams.birthdayPreset !== undefined ||
    filterParams.ageMin !== undefined ||
    filterParams.ageMax !== undefined ||
    filterParams.isForeign !== undefined ||
    (filterParams.bookingStatus !== undefined && filterParams.bookingStatus !== 'ALL') ||
    (filterParams.callStatuses !== undefined && filterParams.callStatuses.trim() !== '') ||
    filterParams.lastCallDaysMin !== undefined ||
    filterParams.lastCallDaysMax !== undefined ||
    filterParams.campaignId !== undefined ||
    filtersHook.activeFilterId !== null;

  return {
    // State values
    customers: listHook.customers,
    loading: listHook.loading,
    total,
    currentPage: listHook.currentPage,
    pageSize: listHook.pageSize,
    bulkDeleteLoading: assignmentHook.bulkDeleteLoading,
    sentinelRef: listHook.sentinelRef,
    activeTab: filtersHook.activeTab,
    selectedBatchId: filtersHook.selectedBatchId,
    setSelectedBatchId: filtersHook.setSelectedBatchId,
    exitBatchMode: filtersHook.exitBatchMode,
    myBatches,
    myBatchesLoading,
    fetchMyBatches,
    searchQuery: filtersHook.searchQuery,
    showTrash: filtersHook.showTrash,
    sortField: filtersHook.sortField,
    stats: listHook.stats,
    daysSinceLastVisitMin: filtersHook.daysSinceLastVisitMin,
    daysSinceLastVisitMax: filtersHook.daysSinceLastVisitMax,
    totalSpentMin: filtersHook.totalSpentMin,
    totalSpentMax: filtersHook.totalSpentMax,
    totalVisitsMin: filtersHook.totalVisitsMin,
    totalVisitsMax: filtersHook.totalVisitsMax,
    serviceIds: filtersHook.serviceIds,
    serviceCategories: filtersHook.serviceCategories,
    serviceVisitCountMin: filtersHook.serviceVisitCountMin,
    serviceVisitCountMax: filtersHook.serviceVisitCountMax,
    comboCategories: filtersHook.comboCategories,
    comboPackageKeys: filtersHook.comboPackageKeys,
    comboStatus: filtersHook.comboStatus,
    comboRemainingMin: filtersHook.comboRemainingMin,
    comboRemainingMax: filtersHook.comboRemainingMax,
    comboExpiringDaysMax: filtersHook.comboExpiringDaysMax,
    serviceFilterOptions,
    serviceFilterCategories,
    comboPackageOptions,
    serviceFilterOptionsLoading,
    promoUsed: filtersHook.promoUsed,
    promoCountMin: filtersHook.promoCountMin,
    promoCountMax: filtersHook.promoCountMax,
    referralUsed: filtersHook.referralUsed,
    referralCountMin: filtersHook.referralCountMin,
    referralCountMax: filtersHook.referralCountMax,
    currentUser,
    assignedStaffId: filtersHook.assignedStaffId,
    assignedDaysMin: filtersHook.assignedDaysMin,
    assignedDaysMax: filtersHook.assignedDaysMax,
    retainedOnly: filtersHook.retainedOnly,
    potentialOnly: filtersHook.potentialOnly,
    potentialBasketId: filtersHook.potentialBasketId,
    potentialBaskets,
    potentialTotalUniqueCount,
    potentialBasketsLoading,
    setPotentialBaskets,
    fetchPotentialBaskets,
    dobMonth: filtersHook.dobMonth,
    birthdayPreset: filtersHook.birthdayPreset,
    ageMin: filtersHook.ageMin,
    ageMax: filtersHook.ageMax,
    isForeignFilter: filtersHook.isForeignFilter,
    bookingStatus: filtersHook.bookingStatus,
    callStatuses: filtersHook.callStatuses,
    lastCallDaysMin: filtersHook.lastCallDaysMin,
    lastCallDaysMax: filtersHook.lastCallDaysMax,
    staffList,
    campaignId: filtersHook.campaignId,
    setCampaignId: filtersHook.setCampaignId,
    campaignFilterMode: filtersHook.campaignFilterMode,
    setCampaignFilterMode: filtersHook.setCampaignFilterMode,
    campaignList,
    selectedRowKeys: assignmentHook.selectedRowKeys,
    assignModalVisible: assignmentHook.assignModalVisible,
    targetStaffId: assignmentHook.targetStaffId,
    assigning: assignmentHook.assigning,
    unassigning: assignmentHook.unassigning,
    randomModalVisible: randomSelectorHook.randomModalVisible,
    randomCount: randomSelectorHook.randomCount,
    randomLoading: randomSelectorHook.randomLoading,
    randomSelectedIds: randomSelectorHook.randomSelectedIds,
    randomBatchId: randomSelectorHook.randomBatchId,
    excludeAssigned: randomSelectorHook.excludeAssigned,
    excludeFutureBooking: randomSelectorHook.excludeFutureBooking,
    excludeUnconfirmedAllocation: randomSelectorHook.excludeUnconfirmedAllocation,
    filterDrawerVisible: filtersHook.filterDrawerVisible,
    saveFilterModalVisible: filtersHook.saveFilterModalVisible,
    newFilterName: filtersHook.newFilterName,
    savedFilters: filtersHook.savedFilters,
    activeFilterId: filtersHook.activeFilterId,
    selectedCustomer,
    history,
    modalVisible,
    modalLoading,
    bookingWizardVisible,
    bookingInitialCustomer,
    historyDrawerVisible: historyHook.historyDrawerVisible,
    historyLoading: historyHook.historyLoading,
    historyData: historyHook.historyData,
    historyTotal: historyHook.historyTotal,
    historyPage: historyHook.historyPage,
    expandedBatchId: historyHook.expandedBatchId,
    batchDetailsLoading: historyHook.batchDetailsLoading,
    batchDetails: historyHook.batchDetails,
    undoingBatchId: historyHook.undoingBatchId,
    revokingBatchId: historyHook.revokingBatchId,
    hasActiveFilters,

    // State setters
    setCustomers,
    setCurrentPage: listHook.setCurrentPage,
    setPageSize: listHook.setPageSize,
    setActiveTab: (tab: string) => {
      filtersHook.setActiveTab(tab);
      assignmentHook.setSelectedRowKeys([]);
    },
    setSearchQuery: filtersHook.setSearchQuery,
    setShowTrash: filtersHook.setShowTrash,
    setSortField: filtersHook.setSortField,
    setDaysSinceLastVisitMin: filtersHook.setDaysSinceLastVisitMin,
    setDaysSinceLastVisitMax: filtersHook.setDaysSinceLastVisitMax,
    setTotalSpentMin: filtersHook.setTotalSpentMin,
    setTotalSpentMax: filtersHook.setTotalSpentMax,
    setTotalVisitsMin: filtersHook.setTotalVisitsMin,
    setTotalVisitsMax: filtersHook.setTotalVisitsMax,
    setServiceIds: filtersHook.setServiceIds,
    setServiceCategories: filtersHook.setServiceCategories,
    setServiceVisitCountMin: filtersHook.setServiceVisitCountMin,
    setServiceVisitCountMax: filtersHook.setServiceVisitCountMax,
    setComboCategories: filtersHook.setComboCategories,
    setComboPackageKeys: filtersHook.setComboPackageKeys,
    setComboStatus: filtersHook.setComboStatus,
    setComboRemainingMin: filtersHook.setComboRemainingMin,
    setComboRemainingMax: filtersHook.setComboRemainingMax,
    setComboExpiringDaysMax: filtersHook.setComboExpiringDaysMax,
    setPromoUsed: filtersHook.setPromoUsed,
    setPromoCountMin: filtersHook.setPromoCountMin,
    setPromoCountMax: filtersHook.setPromoCountMax,
    setReferralUsed: filtersHook.setReferralUsed,
    setReferralCountMin: filtersHook.setReferralCountMin,
    setReferralCountMax: filtersHook.setReferralCountMax,
    setAssignedStaffId: filtersHook.setAssignedStaffId,
    setAssignedDaysMin: filtersHook.setAssignedDaysMin,
    setAssignedDaysMax: filtersHook.setAssignedDaysMax,
    setBookingStatus: filtersHook.setBookingStatus,
    setCallStatuses: filtersHook.setCallStatuses,
    setLastCallDaysMin: filtersHook.setLastCallDaysMin,
    setLastCallDaysMax: filtersHook.setLastCallDaysMax,
    setRetainedOnly: filtersHook.setRetainedOnly,
    setPotentialOnly: filtersHook.setPotentialOnly,
    setPotentialBasketId: filtersHook.setPotentialBasketId,
    setDobMonth: filtersHook.setDobMonth,
    setBirthdayPreset: filtersHook.setBirthdayPreset,
    setAgeMin: filtersHook.setAgeMin,
    setAgeMax: filtersHook.setAgeMax,
    setIsForeignFilter: filtersHook.setIsForeignFilter,
    setSelectedRowKeys: assignmentHook.setSelectedRowKeys,
    setAssignModalVisible: assignmentHook.setAssignModalVisible,
    setTargetStaffId: assignmentHook.setTargetStaffId,
    setRandomModalVisible: randomSelectorHook.setRandomModalVisible,
    setRandomCount: randomSelectorHook.setRandomCount,
    setRandomSelectedIds: randomSelectorHook.setRandomSelectedIds,
    setExcludeAssigned: randomSelectorHook.setExcludeAssigned,
    setExcludeFutureBooking: randomSelectorHook.setExcludeFutureBooking,
    setExcludeUnconfirmedAllocation: randomSelectorHook.setExcludeUnconfirmedAllocation,
    setFilterDrawerVisible: filtersHook.setFilterDrawerVisible,
    setSaveFilterModalVisible: filtersHook.setSaveFilterModalVisible,
    setNewFilterName: filtersHook.setNewFilterName,
    setActiveFilterId: filtersHook.setActiveFilterId,
    setSelectedCustomer,
    setModalVisible,
    setBookingWizardVisible,
    setBookingInitialCustomer,
    setHistoryDrawerVisible: historyHook.setHistoryDrawerVisible,
    setHistoryPage: historyHook.setHistoryPage,
    setExpandedBatchId: historyHook.setExpandedBatchId,
    setBatchDetails: historyHook.setBatchDetails,

    dailyPlanList,
    addingIds,
    handleAddToPlan,

    // Operations
    fetchCustomers: listHook.fetchCustomers,
    fetchStats: listHook.fetchStats,
    refreshListAndStats: listHook.refreshListAndStats,
    fetchSavedFilters: filtersHook.fetchSavedFilters,
    handleSearch: filtersHook.handleSearch,
    applyFilter: filtersHook.applyFilter,
    applyFilterFromJson: filtersHook.applyFilterFromJson,
    filterCustomerIds: filtersHook.filterCustomerIds,
    setFilterCustomerIds: filtersHook.setFilterCustomerIds,
    getCurrentFilterCriteria: filtersHook.getCurrentFilterCriteria,
    buildFilterSummary: filtersHook.buildFilterSummary,
    clearFilters: filtersHook.clearFilters,
    handleSaveFilter: filtersHook.handleSaveFilter,
    handleDeleteFilter: filtersHook.handleDeleteFilter,
    handleAssignCustomers: assignmentHook.handleAssignCustomers,
    handleUnassignCustomers: assignmentHook.handleUnassignCustomers,
    handleBulkDeleteCustomers: assignmentHook.handleBulkDeleteCustomers,
    fetchAssignmentHistory: historyHook.fetchAssignmentHistory,
    fetchBatchDetails: historyHook.fetchBatchDetails,
    handleUndoAssignment: historyHook.handleUndoAssignment,
    handleOpenRevokeBatchModal: historyHook.handleOpenRevokeBatchModal,
    handleRandomSelect: randomSelectorHook.handleRandomSelect,
    openDetailModal,
  };
}
