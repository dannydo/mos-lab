'use client';

import React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Alert, Button, Select, Space, Tabs, Tooltip, message } from 'antd';
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  GraduationCap,
  LayoutGrid,
  PauseCircle,
  RefreshCw,
} from 'lucide-react';
import type { AcademyStudent, AcademyStudentStatus } from '@mos-lab/shared';
import {
  AppIcon,
  DataSection,
  DataTable,
  FeaturePage,
  SearchField,
  StatePanel,
  StatusTag,
} from '../../../components/ui';
import { apiClient } from '../../../lib/api-client';
import { useAcademyAccess } from './components/AcademyAccessGate';
import { AcaSimToggleButton } from './simulation/AcaSimToggleButton';
import { useAcademySimulation } from './simulation/AcademySimulationContext';
import { StudentDetailDrawer } from './students/StudentDetailDrawer';
import { StudentMetricStrip } from './students/StudentMetricStrip';
import { buildStudentColumns, studentMobileCard } from './students/studentColumns';
import { useAcademyStudentsWorkspace } from './students/useAcademyStudentsWorkspace';

export default function AcademyStudentsPage() {
  const {
    canAccess: academyAllowed,
    canManage,
    canAdjustTuition,
    scope,
    instructorId: accessInstructorId,
    canManageAllCourses,
  } = useAcademyAccess();
  const searchParams = useSearchParams();
  const { isSimulationMode, isReadOnlyMentorView, rolePlay, rolePlayInstructorId, setActiveEntity } =
    useAcademySimulation();
  const workspace = useAcademyStudentsWorkspace(academyAllowed);
  const [selectedStudentId, setSelectedStudentId] = React.useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [confirmingId, setConfirmingId] = React.useState<number | null>(null);
  const deepLinkOpenedRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    const id = Number(searchParams.get('studentId') || 0);
    if (!academyAllowed || !Number.isInteger(id) || id <= 0 || deepLinkOpenedRef.current === id) return;
    deepLinkOpenedRef.current = id;
    setSelectedStudentId(id);
    setDrawerOpen(true);
  }, [academyAllowed, searchParams]);

  const openStudent = React.useCallback(
    (student: AcademyStudent) => {
      setActiveEntity({
        leadId: student.leadId,
        studentId: student.id,
        name: student.name,
        attemptCount: student.simulationAttemptCount,
        fastForwardUnlocked: student.simulationFastForwardUnlocked,
      });
      setSelectedStudentId(student.id);
      setDrawerOpen(true);
    },
    [setActiveEntity]
  );

  const closeStudent = React.useCallback(() => {
    setDrawerOpen(false);
    setSelectedStudentId(null);
  }, []);

  const handleConfirmHandover = React.useCallback(
    async (student: AcademyStudent) => {
      setConfirmingId(student.id);
      try {
        await apiClient.academySales.confirmStudentHandover(student.id, { nextStatus: 'ENROLLED_WAITING' });
        message.success(`Đã xác nhận nhận lớp cho học viên ${student.name}.`);
        await workspace.refresh();
      } catch (error: any) {
        message.error(error?.response?.data?.message || 'Không thể xác nhận nhận lớp.');
      } finally {
        setConfirmingId(null);
      }
    },
    [workspace]
  );

  const columns = React.useMemo(
    () =>
      buildStudentColumns({
        confirmingId,
        onOpenStudent: openStudent,
        onConfirmHandover: handleConfirmHandover,
      }),
    [confirmingId, handleConfirmHandover, openStudent]
  );

  if (!academyAllowed) {
    return (
      <StatePanel
        kind="error"
        title="Bạn không có quyền truy cập Học viên Academy"
        description="Khu vực này chỉ dành cho Admin, thành viên Academy hoặc Giáo viên đang hoạt động."
      />
    );
  }

  const sectionState = workspace.loading ? 'loading' : workspace.error ? 'error' : undefined;

  return (
    <FeaturePage
      title="Học viên Academy"
      subtitle="Danh sách học viên đã được Sales bàn giao cho Giáo viên · Theo dõi nhận lớp, buổi/mẫu & công nợ."
      icon={<AppIcon icon={GraduationCap} />}
      tag={<StatusTag status="purple" label="Sau bàn giao GV" />}
      headerActions={
        <Space>
          <AcaSimToggleButton />
          {workspace.currentInstructorId && (
            <Button
              type={workspace.mineOnly ? 'primary' : 'default'}
              onClick={() => workspace.setMineOnly(!workspace.mineOnly)}
            >
              Lớp của tôi
            </Button>
          )}
          <Link href="/dashboard/academy-leads/lead-manager">
            <Button icon={<AppIcon icon={ArrowRight} className="w-3.5 h-3.5" />}>Lead Manager</Button>
          </Link>
          <Tooltip title="Làm mới danh sách Học viên">
            <Button
              aria-label="Làm mới Học viên Academy"
              icon={<AppIcon icon={RefreshCw} />}
              loading={workspace.loading}
              onClick={() => void workspace.refresh()}
            />
          </Tooltip>
        </Space>
      }
      toolbar={{
        primary: (
          <div className="w-full sm:w-80">
            <SearchField
              behavior="filter"
              value={workspace.search}
              onChange={(event) => workspace.setSearch(event.target.value)}
              placeholder="Tìm học viên, SĐT, giáo viên, khóa học không dấu…"
              allowClear
            />
          </div>
        ),
        filters: (
          <Space wrap size={8}>
            <Select
              value={workspace.instructorId}
              onChange={workspace.setInstructorId}
              className="min-w-[165px]"
              options={[
                { value: 'ALL', label: 'Mọi Giáo viên' },
                ...workspace.instructors.map((inst) => ({ value: inst.id, label: inst.displayName })),
              ]}
            />
            <Select
              value={workspace.courseId}
              onChange={workspace.setCourseId}
              className="min-w-[175px]"
              options={[
                { value: 'ALL', label: 'Mọi Khóa học' },
                ...workspace.courses.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
            <Select
              value={workspace.tuitionStatus}
              onChange={workspace.setTuitionStatus}
              className="min-w-[145px]"
              options={[
                { value: 'ALL', label: 'Tất cả học phí' },
                { value: 'PAID', label: 'Đã đóng đủ' },
                { value: 'DEBT', label: 'Còn công nợ' },
              ]}
            />
            <Select
              value={workspace.categoryId}
              onChange={workspace.setCategoryId}
              className="min-w-[170px]"
              options={[
                { value: 'ALL', label: 'Mọi Thể loại' },
                ...workspace.categories.map((cat) => ({ value: cat.id, label: cat.name })),
              ]}
            />
          </Space>
        ),
        filterTitle: 'Bộ lọc Học viên',
        onClearFilters: () => {
          workspace.setSearch('');
          workspace.setStatus('ALL');
          workspace.setInstructorId('ALL');
          workspace.setCourseId('ALL');
          workspace.setCategoryId('ALL');
          workspace.setTuitionStatus('ALL');
          workspace.setMineOnly(false);
          workspace.setPage(1);
        },
        activeFilterCount: workspace.activeFilterCount,
      }}
    >
      {workspace.summary.pendingTeacherCount > 0 && (
        <Alert
          type="warning"
          showIcon
          className="mb-3 rounded-xl"
          message={
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span>
                Có <strong className="tabular-nums">{workspace.summary.pendingTeacherCount}</strong> học viên mới được
                Sales bàn giao đang <strong>Chờ Giáo viên nhận lớp</strong>.
              </span>
              <Button
                size="small"
                type={workspace.status === 'PENDING_TEACHER' ? 'default' : 'primary'}
                onClick={() => workspace.setStatus(workspace.status === 'PENDING_TEACHER' ? 'ALL' : 'PENDING_TEACHER')}
              >
                {workspace.status === 'PENDING_TEACHER'
                  ? 'Hiện tất cả'
                  : `Lọc Chờ GV nhận (${workspace.summary.pendingTeacherCount})`}
              </Button>
            </div>
          }
        />
      )}

      <StudentMetricStrip summary={workspace.summary} />

      <Tabs
        size="small"
        activeKey={workspace.status}
        onChange={(key) => workspace.setStatus(key as AcademyStudentStatus | 'ALL')}
        items={[
          {
            key: 'ALL',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={LayoutGrid} className="w-3.5 h-3.5" />
                <span>Tất cả ({workspace.summary.total})</span>
              </span>
            ),
          },
          {
            key: 'PENDING_TEACHER',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={Clock} className="w-3.5 h-3.5 text-amber-500" />
                <span>Chờ GV nhận ({workspace.summary.pendingTeacherCount})</span>
              </span>
            ),
          },
          {
            key: 'ENROLLED_WAITING',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={CheckCircle2} className="w-3.5 h-3.5 text-blue-500" />
                <span>Chờ nhập học ({workspace.summary.enrolledWaitingCount})</span>
              </span>
            ),
          },
          {
            key: 'ACTIVE',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={BookOpenCheck} className="w-3.5 h-3.5 text-purple-500" />
                <span>Đang học ({workspace.summary.activeCount})</span>
              </span>
            ),
          },
          {
            key: 'GRADUATED',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={GraduationCap} className="w-3.5 h-3.5 text-emerald-500" />
                <span>Tốt nghiệp ({workspace.summary.graduatedCount})</span>
              </span>
            ),
          },
          {
            key: 'PAUSED',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={PauseCircle} className="w-3.5 h-3.5 text-rose-500" />
                <span>Bảo lưu ({workspace.summary.pausedCount})</span>
              </span>
            ),
          },
        ]}
      />

      <DataSection
        title="Danh sách Học viên đã bàn giao"
        extra={<span className="tabular-nums opacity-70">{workspace.total.toLocaleString('vi-VN')} học viên</span>}
        state={sectionState || (workspace.students.length === 0 ? 'empty' : undefined)}
        stateTitle={workspace.error || 'Chưa có học viên nào theo bộ lọc'}
        stateDescription={
          workspace.error
            ? 'Hãy thử làm mới dữ liệu.'
            : 'Học viên xuất hiện tại đây sau khi Sales xác nhận cọc và bấm Bàn giao cho Giáo viên bên Lead Manager.'
        }
        stateExtra={workspace.error ? <Button onClick={() => void workspace.refresh()}>Thử lại</Button> : undefined}
      >
        <DataTable
          rowKey="id"
          columns={columns}
          dataSource={workspace.students}
          loading={workspace.loading}
          scroll={{ x: 1180 }}
          sticky
          stickyPrimaryColumn
          onRow={(student) => ({
            onClick: () => openStudent(student),
            className: 'cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors',
          })}
          columnPriority={{
            student: 'primary',
            courses: 'primary',
            status: 'primary',
            progress: 'secondary',
            tuition: 'secondary',
            handover: 'tertiary',
            actions: 'primary',
          }}
          mobileRenderer={(student) => studentMobileCard(student, openStudent, handleConfirmHandover)}
          pagination={{
            current: workspace.page,
            pageSize: workspace.pageSize,
            total: workspace.total,
            onChange: (nextPage, nextPageSize) => {
              workspace.setPage(nextPage);
              if (nextPageSize !== workspace.pageSize) workspace.setPageSize(nextPageSize);
            },
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            showTotal: (total, range) => `Hiển thị ${range[0]}-${range[1]} / ${total.toLocaleString('vi-VN')}`,
          }}
        />
      </DataSection>

      <StudentDetailDrawer
        open={drawerOpen}
        studentId={selectedStudentId}
        canManage={canManage && !(isSimulationMode && isReadOnlyMentorView)}
        canManageAllCourses={
          isSimulationMode && rolePlay === 'INSTRUCTOR' ? false : scope === 'ADMIN' || canManageAllCourses !== false
        }
        canAdjustTuition={
          Boolean(canAdjustTuition) &&
          !(isSimulationMode && isReadOnlyMentorView) &&
          !(isSimulationMode && rolePlay === 'INSTRUCTOR')
        }
        currentInstructorId={
          isSimulationMode && rolePlay === 'INSTRUCTOR' && rolePlayInstructorId
            ? rolePlayInstructorId
            : (accessInstructorId ?? workspace.currentInstructorId)
        }
        courses={workspace.courses}
        instructors={workspace.instructors}
        onClose={closeStudent}
        onUpdated={workspace.refresh}
      />
    </FeaturePage>
  );
}
