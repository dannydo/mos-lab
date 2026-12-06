'use client';

import React, { Suspense, useMemo } from 'react';
import { Button, Tabs } from 'antd';
import { Mic, Settings, UserRound, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { AppIcon, PageHeader, SectionCard } from '~/components/ui';
import { OmicallConfigModal } from './omicall-page-modules/OmicallConfigModal';
import { OmicallConfigsTabContent } from './omicall-page-modules/OmicallConfigsTabContent';
import { OmicallLogsTabContent } from './omicall-page-modules/OmicallLogsTabContent';
import { buildOmicallConfigsColumns, buildOmicallLogsColumns } from './omicall-page-modules/omicallColumns';
import { useOmicallLogsPage } from './omicall-page-modules/useOmicallLogsPage';

const QAPlayerDrawer = dynamic(() => import('../../../components/QAPlayerDrawer').then((m) => m.QAPlayerDrawer), {
  ssr: false,
});

function parsePositiveIntParam(raw: string | null): number | null {
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function OmicallLogsPageContent() {
  const searchParams = useSearchParams();
  const initialLegacyUserId = parsePositiveIntParam(searchParams.get('legacyUserId'));
  const initialLogId = parsePositiveIntParam(searchParams.get('logId'));
  const initialCustomerName = searchParams.get('customerName') || '';
  const initialSearch = searchParams.get('search') || '';

  const {
    isAdmin,
    canReviewQa,
    canFilterPeers,
    activeTab,
    logs,
    branches,
    summary,
    loadingLogs,
    currentPage,
    pageSize,
    totalLogs,
    dateMode,
    selectedDate,
    dateRange,
    handleDateModeChange,
    handleSelectDate,
    handlePrevDay,
    handleNextDay,
    handleToday,
    handleDateRangeChange,
    handleQuickFilterAll,
    handleQuickFilterAnswered,
    handleQuickFilterHappyApproved,
    handleQuickFilterHappyPending,
    handleQuickFilterComplaints,
    handleQuickFilterMismatch,
    legacyUserIdFilter,
    customerFilterLabel,
    handleClearCustomerFilter,
    branchFilter,
    setBranchFilter,
    directionFilter,
    setDirectionFilter,
    statusFilter,
    setStatusFilter,
    happyFilter,
    setHappyFilter,
    aiFilter,
    setAiFilter,
    aiSatisfactionFilter,
    setAiSatisfactionFilter,
    ratingSourceFilter,
    setRatingSourceFilter,
    ratingLevelFilter,
    setRatingLevelFilter,
    teamGroupFilter,
    handleTeamGroupFilterChange,
    staffFilter,
    setStaffFilter,
    searchQuery,
    setSearchQuery,
    onlyWithRecording,
    setOnlyWithRecording,
    hasComplaintOnly,
    setHasComplaintOnly,
    staffList,
    playingLogId,
    reanalyzingLogId,
    syncingLogs,
    configs,
    loadingConfigs,
    configModalOpen,
    configForm,
    selectedStaffForConfig,
    submittingConfig,
    togglingStaffId,
    qaDrawerOpen,
    selectedLogId,
    fetchLogs,
    handleTabChange,
    handlePageChange,
    handleSearchLogs,
    handleResetFilters,
    handleTogglePlay,
    handleReanalyze,
    handleSyncFromOmicall,
    handleCopyUuid,
    openQADrawer,
    closeQADrawer,
    handleOpenConfigModal,
    closeConfigModal,
    handleSaveConfig,
    handleDeleteConfig,
    handleToggleStaffAccess,
    handleChangeHotlineMode,
    poolSlots,
    poolSummaryByGroup,
    loadingPool,
    poolModalOpen,
    editingSlot,
    poolForm,
    submittingSlot,
    releasingSlotId,
    fetchPoolAdmin,
    handleOpenPoolModal,
    closePoolModal,
    handleSavePoolSlot,
    handleDeletePoolSlot,
    handleForceReleaseSlot,
  } = useOmicallLogsPage({
    initialLegacyUserId,
    initialCustomerName,
    initialSearch,
    initialLogId,
  });

  const logsColumns = useMemo(
    () =>
      buildOmicallLogsColumns({
        playingLogId,
        reanalyzingLogId,
        canReviewQa,
        onCopyUuid: handleCopyUuid,
        onTogglePlay: handleTogglePlay,
        onReanalyze: handleReanalyze,
        onOpenQaDrawer: openQADrawer,
      }),
    [playingLogId, reanalyzingLogId, canReviewQa, handleCopyUuid, handleTogglePlay, handleReanalyze, openQADrawer]
  );

  const configsColumns = useMemo(
    () =>
      buildOmicallConfigsColumns({
        togglingStaffId,
        onToggleStaffAccess: handleToggleStaffAccess,
        onChangeHotlineMode: handleChangeHotlineMode,
        onOpenConfigModal: handleOpenConfigModal,
        onDeleteConfig: handleDeleteConfig,
      }),
    [togglingStaffId, handleToggleStaffAccess, handleChangeHotlineMode, handleOpenConfigModal, handleDeleteConfig]
  );

  return (
    <div className="responsive-page responsive-workspace omicall-page">
      <PageHeader
        title={<span className="text-[var(--color-primary)]">Trung tâm Cuộc gọi &amp; Thẩm định OmiCall</span>}
        subtitle={
          canReviewQa
            ? 'Xem cuộc gọi từng ngày, lọc chi nhánh & nhân viên, duyệt Happy Call, đối chiếu 4 nguồn đánh giá & AI Coaching.'
            : 'Nghe lại cuộc gọi của mình và đồng đội Telesales & CSKH, lọc theo nhóm, nhân viên, chi nhánh, Happy Call & AI Coaching để nâng cao kỹ năng.'
        }
      />

      {legacyUserIdFilter && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-medium text-[var(--mos-text-primary)]">
            <AppIcon icon={UserRound} size={15} className="text-amber-500" />
            <span>
              Đang lọc toàn bộ ghi âm OmiCall của khách hàng:{' '}
              <strong>{customerFilterLabel || `KH #${legacyUserIdFilter}`}</strong>
            </span>
          </div>
          <Button size="small" icon={<AppIcon icon={X} size={13} />} onClick={handleClearCustomerFilter}>
            Xem tất cả khách hàng
          </Button>
        </div>
      )}

      <SectionCard bodyPadding={20}>
        <Tabs
          activeKey={activeTab}
          onChange={handleTabChange}
          items={[
            {
              key: 'logs',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <AppIcon icon={Mic} size={15} />
                  Lịch sử cuộc gọi OmiCall
                </span>
              ),
              children: (
                <OmicallLogsTabContent
                  isAdmin={isAdmin}
                  canReviewQa={canReviewQa}
                  canFilterPeers={canFilterPeers}
                  dateMode={dateMode}
                  selectedDate={selectedDate}
                  dateRange={dateRange}
                  summary={summary}
                  onDateModeChange={handleDateModeChange}
                  onSelectDate={handleSelectDate}
                  onPrevDay={handlePrevDay}
                  onNextDay={handleNextDay}
                  onToday={handleToday}
                  onDateRangeChange={handleDateRangeChange}
                  onQuickFilterAll={handleQuickFilterAll}
                  onQuickFilterAnswered={handleQuickFilterAnswered}
                  onQuickFilterHappyApproved={handleQuickFilterHappyApproved}
                  onQuickFilterHappyPending={handleQuickFilterHappyPending}
                  onQuickFilterComplaints={handleQuickFilterComplaints}
                  onQuickFilterMismatch={handleQuickFilterMismatch}
                  branchFilter={branchFilter}
                  onBranchFilterChange={setBranchFilter}
                  branches={branches}
                  directionFilter={directionFilter}
                  onDirectionFilterChange={setDirectionFilter}
                  statusFilter={statusFilter}
                  onStatusFilterChange={setStatusFilter}
                  happyFilter={happyFilter}
                  onHappyFilterChange={setHappyFilter}
                  aiFilter={aiFilter}
                  onAiFilterChange={setAiFilter}
                  aiSatisfactionFilter={aiSatisfactionFilter}
                  onAiSatisfactionFilterChange={setAiSatisfactionFilter}
                  ratingSourceFilter={ratingSourceFilter}
                  onRatingSourceFilterChange={setRatingSourceFilter}
                  ratingLevelFilter={ratingLevelFilter}
                  onRatingLevelFilterChange={setRatingLevelFilter}
                  teamGroupFilter={teamGroupFilter}
                  onTeamGroupFilterChange={handleTeamGroupFilterChange}
                  staffFilter={staffFilter}
                  onStaffFilterChange={setStaffFilter}
                  searchQuery={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                  onlyWithRecording={onlyWithRecording}
                  onOnlyWithRecordingChange={setOnlyWithRecording}
                  hasComplaintOnly={hasComplaintOnly}
                  onHasComplaintOnlyChange={setHasComplaintOnly}
                  staffList={staffList}
                  syncingLogs={syncingLogs}
                  onSearch={handleSearchLogs}
                  onReset={handleResetFilters}
                  onSync={handleSyncFromOmicall}
                  columns={logsColumns}
                  logs={logs}
                  loadingLogs={loadingLogs}
                  currentPage={currentPage}
                  pageSize={pageSize}
                  totalLogs={totalLogs}
                  onPageChange={handlePageChange}
                />
              ),
            },
            ...(isAdmin
              ? [
                  {
                    key: 'configs',
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        <AppIcon icon={Settings} size={15} />
                        Cấu hình Extension nhân viên
                      </span>
                    ),
                    children: (
                      <OmicallConfigsTabContent
                        columns={configsColumns}
                        configs={configs}
                        loadingConfigs={loadingConfigs}
                        poolSlots={poolSlots}
                        poolSummaryByGroup={poolSummaryByGroup}
                        loadingPool={loadingPool}
                        poolModalOpen={poolModalOpen}
                        editingSlot={editingSlot}
                        poolForm={poolForm}
                        submittingSlot={submittingSlot}
                        releasingSlotId={releasingSlotId}
                        onRefreshPool={() => void fetchPoolAdmin(false)}
                        onOpenPoolModal={handleOpenPoolModal}
                        onClosePoolModal={closePoolModal}
                        onSavePoolSlot={handleSavePoolSlot}
                        onDeletePoolSlot={handleDeletePoolSlot}
                        onForceReleaseSlot={handleForceReleaseSlot}
                      />
                    ),
                  },
                ]
              : []),
          ]}
        />
      </SectionCard>

      <OmicallConfigModal
        open={configModalOpen}
        selectedStaff={selectedStaffForConfig}
        form={configForm}
        submitting={submittingConfig}
        onCancel={closeConfigModal}
        onOk={handleSaveConfig}
      />

      <QAPlayerDrawer
        open={qaDrawerOpen}
        omicallLogId={selectedLogId}
        onClose={closeQADrawer}
        onVerifySuccess={fetchLogs}
      />
    </div>
  );
}

export default function OmicallLogsPage() {
  return (
    <Suspense fallback={null}>
      <OmicallLogsPageContent />
    </Suspense>
  );
}
