'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Input, InputNumber, Select, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Plus, RefreshCw } from 'lucide-react';
import type {
  CreateCareIssueDto,
  CustomerCare24hIssueItem,
  CustomerCare24hIssueListResponse,
  CustomerCare24hStaffOption,
  CustomerCare24hStoreOption,
  CustomerCareDepartment,
  CustomerCareIssueCategory,
  CustomerCareIssueSeverity,
  CustomerCareIssueStage,
} from '@mos-lab/shared';
import { AdaptiveModal, AppIcon, DataSection, DataTable, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { DEPARTMENT_LABELS, ISSUE_CATEGORY_LABELS, ISSUE_SEVERITY_META, ISSUE_STAGE_META } from './care-24h-labels';
import { IssueDetailDrawer } from './IssueDetailDrawer';

interface IssuesTabProps {
  stores: CustomerCare24hStoreOption[];
  staffs: CustomerCare24hStaffOption[];
  refreshSignal: number;
  onMutated: () => void;
}

const STAGE_KEYS: CustomerCareIssueStage[] = [
  'RECEIVED',
  'CLASSIFIED',
  'TRANSFERRED',
  'IN_PROGRESS',
  'RESOLVED',
  'VERIFIED_CLOSED',
];

export function IssuesTab({ stores, staffs, refreshSignal, onMutated }: IssuesTabProps) {
  const [result, setResult] = useState<CustomerCare24hIssueListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [selectedIssueId, setSelectedIssueId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  // Create issue modal form state
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [orderId, setOrderId] = useState<number | null>(null);
  const [storeId, setStoreId] = useState<number | undefined>(undefined);
  const [category, setCategory] = useState<CustomerCareIssueCategory>('LASH_QUALITY');
  const [severity, setSeverity] = useState<CustomerCareIssueSeverity>('MEDIUM');
  const [department, setDepartment] = useState<CustomerCareDepartment>('CSKH');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const loadIssues = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.customerCare24h.listIssues({
        stage: stageFilter !== 'ALL' ? stageFilter : undefined,
        category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
        search: search.trim() || undefined,
        page,
        pageSize,
      });
      setResult(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải danh sách vấn đề khách hàng');
    } finally {
      setLoading(false);
    }
  }, [stageFilter, categoryFilter, search, page, pageSize]);

  useEffect(() => {
    void loadIssues();
  }, [loadIssues, refreshSignal]);

  const handleCreateIssue = async () => {
    if (!customerId || customerId <= 0) {
      message.warning('Vui lòng nhập Mã khách hàng (ID).');
      return;
    }
    if (!title.trim() || !description.trim()) {
      message.warning('Vui lòng nhập đầy đủ Tiêu đề và Mô tả vấn đề.');
      return;
    }
    const store = stores.find((s) => s.id === storeId);
    const dto: CreateCareIssueDto = {
      customerId,
      orderId: orderId || null,
      storeId: storeId || null,
      storeName: store?.name || null,
      category,
      severity,
      assignedDepartment: department,
      title: title.trim(),
      description: description.trim(),
    };
    setCreating(true);
    try {
      await apiClient.customerCare24h.createIssue(dto);
      message.success('Đã tạo vấn đề khách hàng mới');
      setCreateOpen(false);
      setCustomerId(null);
      setOrderId(null);
      setTitle('');
      setDescription('');
      await loadIssues();
      onMutated();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tạo vấn đề');
    } finally {
      setCreating(false);
    }
  };

  const columns = useMemo<ColumnsType<CustomerCare24hIssueItem>>(
    () => [
      {
        title: 'Mã & Tiêu đề',
        key: 'title',
        width: 240,
        render: (_, row) => (
          <div>
            <Button
              type="link"
              size="small"
              className="px-0 font-semibold tabular-nums"
              onClick={() => setSelectedIssueId(row.id)}
            >
              {row.issueCode}
            </Button>
            <div className="font-medium text-slate-800 dark:text-slate-100">{row.title}</div>
          </div>
        ),
      },
      {
        title: 'Khách hàng',
        key: 'customer',
        width: 175,
        render: (_, row) => (
          <div>
            <div className="font-medium">{row.customerName}</div>
            <div className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {row.customerPhone || '—'} · Đơn #{row.orderId || '—'}
            </div>
          </div>
        ),
      },
      {
        title: 'Phân loại & Mức độ',
        key: 'category',
        width: 195,
        render: (_, row) => (
          <div className="space-y-1">
            <div className="text-xs font-medium">{ISSUE_CATEGORY_LABELS[row.category]}</div>
            <StatusTag
              status={ISSUE_SEVERITY_META[row.severity].status}
              label={ISSUE_SEVERITY_META[row.severity].label}
            />
          </div>
        ),
      },
      {
        title: 'Bộ phận / Phụ trách',
        key: 'assigned',
        width: 170,
        render: (_, row) => (
          <div className="text-xs">
            <div className="font-semibold">
              {row.assignedDepartment ? DEPARTMENT_LABELS[row.assignedDepartment] : 'Chưa chuyển giao'}
            </div>
            <div className="text-slate-500 dark:text-slate-400">{row.assignedStaffName || 'Chưa gán'}</div>
          </div>
        ),
      },
      {
        title: 'Giai đoạn',
        dataIndex: 'stage',
        key: 'stage',
        width: 145,
        render: (val: CustomerCareIssueStage) => (
          <StatusTag status={ISSUE_STAGE_META[val].status} label={ISSUE_STAGE_META[val].label} />
        ),
      },
      {
        title: 'SLA',
        key: 'sla',
        width: 145,
        render: (_, row) => (
          <StatusTag
            status={row.isSlaBreached ? 'error' : row.slaDueAt ? 'processing' : 'default'}
            label={row.slaDueAt ? dayjs(row.slaDueAt).format('DD/MM HH:mm') : 'Chưa cấu hình SLA'}
          />
        ),
      },
      {
        title: 'Thao tác',
        key: 'action',
        width: 110,
        fixed: 'right',
        render: (_, row) => (
          <Button size="small" type="primary" onClick={() => setSelectedIssueId(row.id)}>
            Xử lý
          </Button>
        ),
      },
    ],
    []
  );

  const stageCounts = result?.stageCounts;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="small"
            type={stageFilter === 'ALL' ? 'primary' : 'default'}
            onClick={() => {
              setStageFilter('ALL');
              setPage(1);
            }}
          >
            Tất cả
          </Button>
          {STAGE_KEYS.map((st) => (
            <Button
              key={st}
              size="small"
              type={stageFilter === st ? 'primary' : 'default'}
              onClick={() => {
                setStageFilter(st);
                setPage(1);
              }}
            >
              {ISSUE_STAGE_META[st].label} (<span className="tabular-nums">{stageCounts ? stageCounts[st] : 0}</span>)
            </Button>
          ))}
        </div>

        <Button type="primary" icon={<AppIcon icon={Plus} size="sm" />} onClick={() => setCreateOpen(true)}>
          Tạo vấn đề KH
        </Button>
      </div>

      <DataSection
        title="Bảng quản trị Vấn đề Khách hàng (Resolution Pipeline)"
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={categoryFilter}
              onChange={(val) => {
                setCategoryFilter(val);
                setPage(1);
              }}
              className="w-52"
              options={[
                { value: 'ALL', label: 'Tất cả phân loại' },
                ...(Object.keys(ISSUE_CATEGORY_LABELS) as CustomerCareIssueCategory[]).map((k) => ({
                  value: k,
                  label: ISSUE_CATEGORY_LABELS[k],
                })),
              ]}
            />
            <Input.Search
              allowClear
              placeholder="Tìm mã vấn đề / tiêu đề..."
              className="w-56"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <Button icon={<AppIcon icon={RefreshCw} size="sm" />} onClick={() => void loadIssues()} />
          </div>
        }
      >
        <DataTable<CustomerCare24hIssueItem>
          rowKey="id"
          columns={columns}
          dataSource={result?.data || []}
          loading={loading}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: page,
            pageSize,
            total: result?.total || 0,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (p, ps) => {
              setPage(p);
              setPageSize(ps);
            },
          }}
        />
      </DataSection>

      <AdaptiveModal
        open={createOpen}
        title="Tạo Vấn đề Khách hàng mới"
        onCancel={() => setCreateOpen(false)}
        onOk={() => void handleCreateIssue()}
        okText="Tạo vấn đề"
        cancelText="Hủy"
        confirmLoading={creating}
        intent="form"
      >
        <div className="space-y-3 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="mb-1 text-xs font-semibold">Mã Khách hàng (ID) *</div>
              <InputNumber
                className="w-full"
                min={1}
                placeholder="VD: 33732"
                value={customerId}
                onChange={(v) => setCustomerId(typeof v === 'number' ? v : null)}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold">Mã Đơn hàng (tùy chọn)</div>
              <InputNumber
                className="w-full"
                min={1}
                placeholder="VD: 341334"
                value={orderId}
                onChange={(v) => setOrderId(typeof v === 'number' ? v : null)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="mb-1 text-xs font-semibold">Chi nhánh</div>
              <Select<number>
                allowClear
                className="w-full"
                getPopupContainer={(trigger) => trigger.parentElement || document.body}
                placeholder="Chọn chi nhánh"
                value={storeId}
                onChange={setStoreId}
                options={stores.map((s) => ({ value: s.id, label: s.name }))}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold">Bộ phận tiếp nhận</div>
              <Select<CustomerCareDepartment>
                className="w-full"
                getPopupContainer={(trigger) => trigger.parentElement || document.body}
                value={department}
                onChange={setDepartment}
                options={(Object.keys(DEPARTMENT_LABELS) as CustomerCareDepartment[]).map((k) => ({
                  value: k,
                  label: DEPARTMENT_LABELS[k],
                }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="mb-1 text-xs font-semibold">Phân loại</div>
              <Select<CustomerCareIssueCategory>
                className="w-full"
                getPopupContainer={(trigger) => trigger.parentElement || document.body}
                value={category}
                onChange={setCategory}
                options={(Object.keys(ISSUE_CATEGORY_LABELS) as CustomerCareIssueCategory[]).map((k) => ({
                  value: k,
                  label: ISSUE_CATEGORY_LABELS[k],
                }))}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold">Mức độ ưu tiên</div>
              <Select<CustomerCareIssueSeverity>
                className="w-full"
                getPopupContainer={(trigger) => trigger.parentElement || document.body}
                value={severity}
                onChange={setSeverity}
                options={(Object.keys(ISSUE_SEVERITY_META) as CustomerCareIssueSeverity[]).map((k) => ({
                  value: k,
                  label: ISSUE_SEVERITY_META[k].label,
                }))}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold">Tiêu đề vấn đề *</div>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nhập tóm tắt vấn đề khách hàng gặp phải..."
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">Mô tả chi tiết *</div>
            <Input.TextArea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Nhập chi tiết tình trạng, phản ánh từ khách hàng..."
            />
          </div>
        </div>
      </AdaptiveModal>

      <IssueDetailDrawer
        issueId={selectedIssueId}
        staffs={staffs}
        onClose={() => setSelectedIssueId(null)}
        onUpdated={() => {
          void loadIssues();
          onMutated();
        }}
      />
    </div>
  );
}
