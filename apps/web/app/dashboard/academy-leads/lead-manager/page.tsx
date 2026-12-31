'use client';
import React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button, Select, Space, Tabs, Tooltip, message } from 'antd';
import {
  CalendarDays,
  CircleCheck,
  CircleX,
  Flame,
  LayoutGrid,
  List,
  Phone,
  Plus,
  RefreshCw,
  Settings2,
  Trophy,
  UserCheck,
  UserRoundPlus,
} from 'lucide-react';
import { type AcademyLead, type AcademyLeadStatus } from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';
import {
  AppIcon,
  DataSection,
  DataTable,
  FeaturePage,
  PagePrimaryIconAction,
  SearchField,
  StatePanel,
  StatusTag,
} from '../../../../components/ui';
import AcademyLeadDrawer from '../components/AcademyLeadDrawer';
import { useAcademyAccess } from '../components/AcademyAccessGate';
import AcademyLeadTalentWorkshopOverlay from '../components/AcademyLeadTalentWorkshopOverlay';
import { AcademyDirectEnrollmentDrawer } from '../components/direct-enrollment/AcademyDirectEnrollmentDrawer';
import { useAcademyTalentLadderConfiguration } from '../components/useAcademyTalentLadderConfiguration';
import AcademyTestCalendar from '../components/AcademyTestCalendar';
import { LeadHandoverModal } from './components/LeadHandoverModal';
import { LeadTaxonomyConfigModal } from './components/LeadTaxonomyConfigModal';
import { LeadTaxonomyStatsStrip } from './components/LeadTaxonomyStatsStrip';
import { AcaSimToggleButton } from '../simulation/AcaSimToggleButton';
import { useAcademySimulation } from '../simulation/AcademySimulationContext';
import { useAcademySalesWorkspace } from '../hooks/useAcademySalesWorkspace';
import { useAcademyTalentResources } from './useAcademyTalentResources';
import { useTalentWorkshopController } from './useTalentWorkshopController';
import {
  LeadManagerMetricStrip,
  buildLeadColumns,
  leadMobileCard,
  pipelineTabLabel,
  userRole,
} from './lead-manager.helpers';
export default function AcademyLeadManagerPage() {
  const router = useRouter();
  const { canAccess: academyAllowed, canManage, canManageRestricted } = useAcademyAccess();
  const { isSimulationMode, isReadOnlyMentorView, rolePlay, setActiveEntity } = useAcademySimulation();
  const workspace = useAcademySalesWorkspace('lead-manager');
  const searchParams = useSearchParams();
  const [role, setRole] = React.useState('');
  const [selectedLeadId, setSelectedLeadId] = React.useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [taxonomyOpen, setTaxonomyOpen] = React.useState(false);
  const [handoverLead, setHandoverLead] = React.useState<AcademyLead | null>(null);
  const [directEnrollLead, setDirectEnrollLead] = React.useState<AcademyLead | null>(null);
  const [updatingLeadId, setUpdatingLeadId] = React.useState<number | null>(null);
  const [quickFilter, setQuickFilter] = React.useState<'ALL' | 'HOT'>('ALL');

  const displayedLeads = React.useMemo(() => {
    if (quickFilter === 'HOT') {
      return workspace.leads.filter((lead) => lead.isHot);
    }
    return workspace.leads;
  }, [quickFilter, workspace.leads]);

  React.useEffect(() => setRole(userRole()), []);

  const talentLadder = useAcademyTalentLadderConfiguration(academyAllowed);
  const { courses, talentInstructors, saveTalentCourseConfiguration } = useAcademyTalentResources(academyAllowed);
  const talent = useTalentWorkshopController({ academyAllowed, courses, searchParams });
  const isCalendar = workspace.activeTab === 'CALENDAR';

  const openLead = React.useCallback(
    (lead?: AcademyLead) => {
      if (lead?.id) {
        setActiveEntity({
          leadId: lead.id,
          studentId: lead.studentId ?? null,
          name: lead.name,
          attemptCount: lead.simulationAttemptCount,
          fastForwardUnlocked: lead.simulationFastForwardUnlocked,
        });
      }
      setSelectedLeadId(lead?.id || null);
      setDrawerOpen(true);
    },
    [setActiveEntity]
  );
  const closeLead = React.useCallback(() => {
    setDrawerOpen(false);
    setSelectedLeadId(null);
  }, []);
  const markTested = React.useCallback(
    async (lead: AcademyLead) => {
      try {
        await apiClient.academySales.updateLead(lead.id, { status: 'TESTED' });
        message.success(`Đã ghi nhận ${lead.name} đã test.`);
        await workspace.refresh();
      } catch (error: any) {
        message.error(error?.response?.data?.message || 'Không thể cập nhật trạng thái test.');
      }
    },
    [workspace]
  );
  const markNoShow = React.useCallback(
    async (lead: AcademyLead) => {
      try {
        await apiClient.academySales.recordNoShow(lead.id);
        message.warning(`Đã ghi nhận ${lead.name} không đến lịch test.`);
        await workspace.refresh();
      } catch (error: any) {
        message.error(error?.response?.data?.message || 'Không thể ghi nhận không đến.');
      }
    },
    [workspace]
  );
  const quickUpdate = React.useCallback(
    async (
      lead: AcademyLead,
      payload: Parameters<typeof apiClient.academySales.updateLead>[1],
      successMessage: string
    ) => {
      setUpdatingLeadId(lead.id);
      try {
        await apiClient.academySales.updateLead(lead.id, payload);
        message.success(successMessage);
        await workspace.refresh();
      } catch (error: any) {
        message.error(error?.response?.data?.message || 'Không thể cập nhật lead Academy.');
      } finally {
        setUpdatingLeadId(null);
      }
    },
    [workspace]
  );

  const openDirectEnrollment = React.useCallback(
    (lead: AcademyLead) => {
      setActiveEntity({
        leadId: lead.id,
        studentId: lead.studentId ?? null,
        name: lead.name,
        attemptCount: lead.simulationAttemptCount,
        fastForwardUnlocked: lead.simulationFastForwardUnlocked,
      });
      setDirectEnrollLead(lead);
    },
    [setActiveEntity]
  );

  const effectiveCanConfirmAndDiscount =
    !isReadOnlyMentorView &&
    (isSimulationMode ? rolePlay !== 'SALES' && rolePlay !== 'INSTRUCTOR' : canManageRestricted);

  const leadColumns = React.useMemo(
    () =>
      buildLeadColumns({
        page: workspace.page,
        pageSize: workspace.pageSize,
        updatingLeadId,
        onOpenLead: openLead,
        onOpenTalent: (lead) => {
          setActiveEntity({
            leadId: lead.id,
            studentId: lead.studentId ?? null,
            name: lead.name,
            attemptCount: lead.simulationAttemptCount,
            fastForwardUnlocked: lead.simulationFastForwardUnlocked,
          });
          void talent.openTalentWorkshop(lead);
        },
        onOpenDirectEnrollment: openDirectEnrollment,
        onOpenHandover: (lead) => {
          setActiveEntity({
            leadId: lead.id,
            studentId: lead.studentId ?? null,
            name: lead.name,
            attemptCount: lead.simulationAttemptCount,
            fastForwardUnlocked: lead.simulationFastForwardUnlocked,
          });
          setHandoverLead(lead);
        },
        onViewStudent: (studentId) => router.push(`/dashboard/academy-leads?studentId=${studentId}`),
        onQuickUpdate: quickUpdate,
        onMarkTested: markTested,
        onMarkNoShow: markNoShow,
      }),
    [
      markNoShow,
      markTested,
      openDirectEnrollment,
      openLead,
      quickUpdate,
      router,
      setActiveEntity,
      talent,
      updatingLeadId,
      workspace.page,
      workspace.pageSize,
    ]
  );

  if (!role) return <StatePanel kind="loading" title="Đang xác thực quyền Lead Manager…" />;
  if (!academyAllowed) {
    return (
      <StatePanel
        kind="error"
        title="Bạn không có quyền truy cập Lead Manager"
        description="Khu vực này chỉ dành cho Admin hoặc thành viên đang hoạt động của đội Academy."
      />
    );
  }

  const sectionState = workspace.loading ? 'loading' : workspace.error ? 'error' : undefined;

  return (
    <FeaturePage
      title="Lead Manager"
      subtitle="Quản lý pipeline, lịch test, no-show và kịch bản cho khách hàng Academy."
      icon={<AppIcon icon={CalendarDays} />}
      tag={<StatusTag status="purple" label="Academy" />}
      headerActions={
        <Space>
          <AcaSimToggleButton />
          <Tooltip title="Làm mới dữ liệu">
            <Button
              aria-label="Làm mới Lead Manager"
              icon={<AppIcon icon={RefreshCw} />}
              loading={workspace.loading}
              onClick={() => void workspace.refresh()}
            />
          </Tooltip>
          {!isCalendar && (
            <>
              <Tooltip title="Cài đặt danh mục Nguồn & Thể loại">
                <Button icon={<AppIcon icon={Settings2} />} onClick={() => setTaxonomyOpen(true)}>
                  Nguồn &amp; Thể loại
                </Button>
              </Tooltip>
              <PagePrimaryIconAction
                title="Tạo lead Academy"
                icon={<AppIcon icon={Plus} />}
                onClick={() => openLead()}
              />
            </>
          )}
        </Space>
      }
      toolbar={{
        primary: !isCalendar ? (
          <div className="flex items-center gap-2 flex-1 flex-wrap">
            <div className="w-full sm:w-72">
              <SearchField
                behavior="filter"
                value={workspace.search}
                onChange={(event) => workspace.setSearch(event.target.value)}
                placeholder="Tìm lead, khách hàng hoặc khóa học không dấu…"
                allowClear
              />
            </div>
            <Space size={6} wrap>
              <Button
                size="small"
                type={quickFilter === 'HOT' ? 'primary' : 'default'}
                danger={quickFilter === 'HOT'}
                icon={<AppIcon icon={Flame} className="w-3.5 h-3.5" />}
                onClick={() => setQuickFilter((prev) => (prev === 'HOT' ? 'ALL' : 'HOT'))}
              >
                Hot ({workspace.leads.filter((l) => l.isHot).length})
              </Button>
              <Button
                size="small"
                type={workspace.scheduledToday ? 'primary' : 'default'}
                icon={<AppIcon icon={CalendarDays} className="w-3.5 h-3.5" />}
                onClick={() => workspace.setScheduledToday(!workspace.scheduledToday)}
              >
                Hẹn hôm nay ({(workspace.summary.scheduledTodayCount ?? 0).toLocaleString('vi-VN')})
              </Button>
              {(quickFilter !== 'ALL' || workspace.scheduledToday) && (
                <Button
                  size="small"
                  type="link"
                  onClick={() => {
                    setQuickFilter('ALL');
                    workspace.setScheduledToday(false);
                  }}
                >
                  Xóa lọc nhanh
                </Button>
              )}
            </Space>
          </div>
        ) : undefined,
        filters: (
          <Space wrap size={8}>
            <Select
              value={workspace.sourceId}
              onChange={workspace.setSourceId}
              className="min-w-[168px]"
              options={[
                { value: 'ALL', label: 'Mọi Nguồn' },
                ...workspace.sources.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
            <Select
              value={workspace.categoryId}
              onChange={workspace.setCategoryId}
              className="min-w-[172px]"
              options={[
                { value: 'ALL', label: 'Mọi Thể loại' },
                ...workspace.categories.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
            <Select
              value={workspace.ownerStaffId}
              onChange={workspace.setOwnerStaffId}
              className="min-w-[162px]"
              options={[
                { value: 'ALL', label: 'Mọi phụ trách' },
                { value: 'UNASSIGNED', label: 'Chưa giao' },
                ...workspace.staff.map((item) => ({ value: item.id, label: item.displayName })),
              ]}
            />
          </Space>
        ),
        filterTitle: 'Bộ lọc Lead Manager',
        onClearFilters: () => {
          setQuickFilter('ALL');
          if (workspace.activeTab !== 'CALENDAR') {
            workspace.setSearch('');
            workspace.setStatus('ALL');
          }
          workspace.setOwnerStaffId('ALL');
          workspace.setSourceId('ALL');
          workspace.setCategoryId('ALL');
          workspace.setHandoverState('ALL');
          workspace.setScheduledToday(false);
          workspace.setHotView('PRIORITY');
          workspace.setFollowUpBucket('ALL');
          workspace.setPage(1);
        },
        activeFilterCount: workspace.activeFilterCount + (quickFilter !== 'ALL' ? 1 : 0),
      }}
    >
      <LeadManagerMetricStrip summary={workspace.summary} />

      <LeadTaxonomyStatsStrip
        sourceBreakdown={workspace.summary.sourceBreakdown}
        categoryBreakdown={workspace.summary.categoryBreakdown}
        selectedSourceId={workspace.sourceId}
        selectedCategoryId={workspace.categoryId}
        onSelectSource={workspace.setSourceId}
        onSelectCategory={workspace.setCategoryId}
      />

      <Tabs
        size="small"
        activeKey={
          workspace.handoverState === 'READY'
            ? 'HANDOVER_READY'
            : workspace.handoverState === 'HANDED_OVER'
              ? 'HANDED_OVER'
              : workspace.status
        }
        onChange={(key) => {
          if (key === 'HANDOVER_READY') {
            workspace.setStatus('ALL');
            workspace.setHandoverState('READY');
          } else if (key === 'HANDED_OVER') {
            workspace.setStatus('ALL');
            workspace.setHandoverState('HANDED_OVER');
          } else {
            workspace.setHandoverState('ALL');
            workspace.setStatus(key as AcademyLeadStatus | 'ALL');
          }
          workspace.setActiveTab('PIPELINE');
        }}
        tabBarExtraContent={
          <Tooltip title={isCalendar ? 'Quay lại pipeline' : 'Mở calendar lịch test'}>
            <Button
              size="small"
              type={isCalendar ? 'primary' : 'text'}
              icon={isCalendar ? <AppIcon icon={List} /> : <AppIcon icon={CalendarDays} />}
              onClick={() => workspace.setActiveTab(isCalendar ? 'PIPELINE' : 'CALENDAR')}
            >
              {isCalendar ? 'Pipeline' : 'Lịch test'}
            </Button>
          </Tooltip>
        }
        items={[
          {
            key: 'ALL',
            label: pipelineTabLabel(<AppIcon icon={LayoutGrid} />, 'Tất cả', workspace.summary.total),
          },
          {
            key: 'NEW',
            label: pipelineTabLabel(<AppIcon icon={UserRoundPlus} />, 'Mới', workspace.summary.newCount),
          },
          {
            key: 'WARM',
            label: pipelineTabLabel(<AppIcon icon={Phone} />, 'Khai thác', workspace.summary.warmCount),
          },
          {
            key: 'SCHEDULED',
            label: pipelineTabLabel(<AppIcon icon={CalendarDays} />, 'Hẹn test', workspace.summary.scheduledCount),
          },
          {
            key: 'TESTED',
            label: pipelineTabLabel(<AppIcon icon={CircleCheck} />, 'Đã test', workspace.summary.testedCount),
          },
          {
            key: 'HANDOVER_READY',
            label: pipelineTabLabel(
              <AppIcon icon={UserCheck} className="text-amber-600" />,
              'Đã cọc · Chờ bàn giao',
              workspace.summary.readyForHandoverCount ?? 0
            ),
          },
          {
            key: 'HANDED_OVER',
            label: pipelineTabLabel(
              <AppIcon icon={Trophy} className="text-emerald-600" />,
              'Đã bàn giao GV',
              workspace.summary.handedOverCount ?? 0
            ),
          },
          {
            key: 'LOST',
            label: pipelineTabLabel(<AppIcon icon={CircleX} />, 'Không phù hợp', workspace.summary.lostCount),
          },
        ]}
      />

      {isCalendar ? (
        <DataSection
          title={`Lịch test · ${workspace.calendarMonth.split('-').reverse().join('/')}`}
          extra={
            <span className="tabular-nums opacity-70">
              {workspace.calendarEvents.length.toLocaleString('vi-VN')} khách hàng có lịch
            </span>
          }
          state={sectionState}
          stateTitle={workspace.error || 'Không thể tải lịch test'}
          stateDescription={workspace.error ? 'Hãy thử làm mới dữ liệu.' : undefined}
          stateExtra={workspace.error ? <Button onClick={() => void workspace.refresh()}>Thử lại</Button> : undefined}
        >
          <AcademyTestCalendar
            month={workspace.calendarMonth}
            events={workspace.calendarEvents}
            loading={workspace.loading}
            onMonthChange={workspace.setCalendarMonth}
            onOpenLead={(leadId) => openLead({ id: leadId } as AcademyLead)}
          />
        </DataSection>
      ) : (
        <DataSection
          title="Pipeline lead Academy"
          extra={
            <Space size={12}>
              <span className="tabular-nums opacity-70">
                {displayedLeads.length !== workspace.total
                  ? `${displayedLeads.length} / ${workspace.total.toLocaleString('vi-VN')} bản ghi`
                  : `${workspace.total.toLocaleString('vi-VN')} bản ghi`}
              </span>
            </Space>
          }
          state={sectionState || (displayedLeads.length === 0 ? 'empty' : undefined)}
          stateTitle={workspace.error || 'Chưa có lead theo bộ lọc'}
          stateDescription={workspace.error ? 'Hãy thử làm mới dữ liệu.' : undefined}
          stateExtra={workspace.error ? <Button onClick={() => void workspace.refresh()}>Thử lại</Button> : undefined}
        >
          <DataTable
            className="academy-lead-manager-table"
            rowKey="id"
            columns={leadColumns}
            dataSource={displayedLeads}
            loading={workspace.loading}
            scroll={{ x: 1200 }}
            sticky
            stickyPrimaryColumn
            onRow={(lead) => ({
              onClick: () => openLead(lead),
              className: 'cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors',
            })}
            columnPriority={{
              stt: 'secondary',
              customer: 'primary',
              pipeline: 'primary',
              course: 'secondary',
              schedule: 'secondary',
              revenue: 'tertiary',
              actions: 'primary',
            }}
            mobileRenderer={(lead) => leadMobileCard(lead, openLead, (l) => void talent.openTalentWorkshop(l))}
            pagination={{
              current: workspace.page,
              pageSize: workspace.pageSize,
              total: quickFilter !== 'ALL' ? displayedLeads.length : workspace.total,
              onChange: (page, pageSize) => {
                workspace.setPage(page);
                if (pageSize !== workspace.pageSize) workspace.setPageSize(pageSize);
              },
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '50', '100'],
              showTotal: (total, range) => `Hiển thị ${range[0]}-${range[1]} / ${total.toLocaleString('vi-VN')}`,
            }}
          />
        </DataSection>
      )}

      <AcademyLeadDrawer
        open={drawerOpen}
        leadId={selectedLeadId}
        staff={workspace.staff}
        courses={courses}
        sources={workspace.sources}
        categories={workspace.categories}
        showSalesScripts
        onClose={closeLead}
        onSaved={workspace.refresh}
        onOpenDirectEnrollment={openDirectEnrollment}
      />

      <AcademyDirectEnrollmentDrawer
        open={Boolean(directEnrollLead)}
        lead={directEnrollLead}
        courses={courses}
        instructors={talentInstructors}
        canConfirmPayment={effectiveCanConfirmAndDiscount}
        canApplySpecialDiscount={effectiveCanConfirmAndDiscount}
        onClose={() => setDirectEnrollLead(null)}
        onSaved={workspace.refresh}
      />

      <LeadTaxonomyConfigModal
        open={taxonomyOpen}
        sources={workspace.sources}
        categories={workspace.categories}
        onClose={() => setTaxonomyOpen(false)}
        onUpdated={async () => {
          await workspace.reloadTaxonomy();
          await workspace.refresh();
        }}
      />

      <LeadHandoverModal
        open={Boolean(handoverLead)}
        lead={handoverLead}
        courses={courses}
        instructors={talentInstructors}
        onClose={() => setHandoverLead(null)}
        onSuccess={async (studentId) => {
          setHandoverLead(null);
          await workspace.refresh();
          router.push(`/dashboard/academy-leads?studentId=${studentId}`);
        }}
      />

      <AcademyLeadTalentWorkshopOverlay
        canManage={canManage}
        canManageRestricted={canManageRestricted}
        canConfirmPayment={canManageRestricted || (isSimulationMode && !isReadOnlyMentorView)}
        open={talent.talentOpen}
        lead={talent.talentLead}
        courses={courses}
        assessment={talent.selectedTalentView}
        sessions={talent.talentSessions}
        loading={talent.talentLoading}
        saving={talent.talentSaving}
        courseSelectionRules={talent.talentCourseRules}
        instructors={talentInstructors}
        ladderConfiguration={talentLadder.configuration}
        autoOpenPaymentFollowUp={searchParams.get('paymentFollowUp') === '1'}
        onClose={talent.closeTalentWorkshop}
        onPreviewQuote={talent.previewTalentQuote}
        onSaveDraft={talent.saveTalentDraft}
        onIssueInvoice={talent.issueTalentInvoice}
        onRecordPayment={talent.recordTalentPayment}
        onSelectSession={talent.selectTalentSession}
        onStartNewSession={talent.startNewTalentSession}
        onSaveLadderConfiguration={talentLadder.save}
        onSaveCourseConfiguration={saveTalentCourseConfiguration}
        onSaved={workspace.refresh}
      />
    </FeaturePage>
  );
}
