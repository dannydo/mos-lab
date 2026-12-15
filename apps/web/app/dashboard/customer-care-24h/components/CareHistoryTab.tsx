'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Input, Segmented, Select, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Eye, History, RefreshCw, ShieldCheck } from 'lucide-react';
import type {
  CustomerCare24hAuditLogItem,
  CustomerCare24hHistoryItem,
  CustomerCare24hHistoryTimelineResponse,
  CustomerCareAuditEntityType,
  CustomerCareSentiment,
  CustomerCareTaskStatus,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataSection, DataTable, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import {
  AUDIT_ENTITY_LABELS,
  CARE_CHANNEL_LABELS,
  CARE_OUTCOME_META,
  FOLLOW_UP_STATUS_META,
  FOLLOW_UP_TRIGGER_LABELS,
  ISSUE_STAGE_META,
  SENTIMENT_META,
  TASK_STATUS_META,
} from './care-24h-labels';

interface CareHistoryTabProps {
  dateFrom: string;
  dateTo: string;
  storeId: number | 'ALL';
  refreshSignal: number;
}

type HistoryViewMode = 'care_history' | 'audit_logs';

export function CareHistoryTab({ dateFrom, dateTo, storeId, refreshSignal }: CareHistoryTabProps) {
  const [viewMode, setViewMode] = useState<HistoryViewMode>('care_history');

  // Care History state
  const [historyRows, setHistoryRows] = useState<CustomerCare24hHistoryItem[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sentimentFilter, setSentimentFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Timeline drawer state
  const [timelineTaskId, setTimelineTaskId] = useState<number | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timeline, setTimeline] = useState<CustomerCare24hHistoryTimelineResponse | null>(null);

  // Audit Log state
  const [auditRows, setAuditRows] = useState<CustomerCare24hAuditLogItem[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditEntityFilter, setAuditEntityFilter] = useState<string>('ALL');
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(25);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await apiClient.customerCare24h.listHistory({
        dateFrom,
        dateTo,
        storeId: storeId !== 'ALL' ? storeId : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        sentiment: sentimentFilter !== 'ALL' ? sentimentFilter : undefined,
        search: search.trim() || undefined,
        page,
        pageSize,
      });
      setHistoryRows(res.data);
      setHistoryTotal(res.total);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải lịch sử chăm sóc');
    } finally {
      setHistoryLoading(false);
    }
  }, [dateFrom, dateTo, storeId, statusFilter, sentimentFilter, search, page, pageSize]);

  const loadAudits = useCallback(async () => {
    setAuditLoading(true);
    try {
      const res = await apiClient.customerCare24h.listAuditLogs({
        entityType: auditEntityFilter !== 'ALL' ? auditEntityFilter : undefined,
        dateFrom,
        dateTo,
        page: auditPage,
        pageSize: auditPageSize,
      });
      setAuditRows(res.data);
      setAuditTotal(res.total);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải Audit Log');
    } finally {
      setAuditLoading(false);
    }
  }, [auditEntityFilter, dateFrom, dateTo, auditPage, auditPageSize]);

  useEffect(() => {
    if (viewMode === 'care_history') {
      void loadHistory();
    } else {
      void loadAudits();
    }
  }, [viewMode, loadHistory, loadAudits, refreshSignal]);

  const openTimeline = async (taskId: number) => {
    setTimelineTaskId(taskId);
    setTimelineLoading(true);
    try {
      const res = await apiClient.customerCare24h.getHistoryTimeline(taskId);
      setTimeline(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải chi tiết hồ sơ');
    } finally {
      setTimelineLoading(false);
    }
  };

  const historyColumns = useMemo<ColumnsType<CustomerCare24hHistoryItem>>(
    () => [
      {
        title: 'Đơn / Done lúc',
        key: 'order',
        width: 140,
        render: (_, row) => (
          <div className="tabular-nums">
            <div className="font-semibold">#{row.orderId}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{dayjs(row.doneAt).format('DD/MM HH:mm')}</div>
          </div>
        ),
      },
      {
        title: 'Khách hàng',
        key: 'customer',
        width: 180,
        render: (_, row) => (
          <div>
            <div className="font-semibold text-slate-800 dark:text-slate-100">{row.customerName}</div>
            <div className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{row.customerPhone || '—'}</div>
          </div>
        ),
      },
      {
        title: 'Chi nhánh · Dịch vụ · CV',
        key: 'service',
        width: 220,
        render: (_, row) => (
          <div>
            <div className="font-medium">{row.serviceNames || '—'}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {row.storeName || '—'} · CV: {row.technicianName || '—'}
            </div>
          </div>
        ),
      },
      {
        title: 'Trạng thái Care',
        key: 'care',
        width: 185,
        render: (_, row) => {
          const st = TASK_STATUS_META[row.status];
          const outcome = row.careOutcome ? CARE_OUTCOME_META[row.careOutcome] : null;
          return (
            <div className="space-y-1">
              <StatusTag status={st.status} label={st.label} />
              {outcome && <div className="text-xs text-slate-600 dark:text-slate-300">{outcome.label}</div>}
            </div>
          );
        },
      },
      {
        title: 'Phản hồi',
        key: 'feedback',
        width: 170,
        render: (_, row) => {
          const sent = row.feedbackSentiment ? SENTIMENT_META[row.feedbackSentiment] : null;
          return (
            <div className="space-y-1 text-xs">
              {sent ? <StatusTag status={sent.status} label={sent.label} /> : <span>—</span>}
              {row.feedbackSummary ? <div className="truncate max-w-[160px]">{row.feedbackSummary}</div> : null}
            </div>
          );
        },
      },
      {
        title: 'Follow Up / Issue',
        key: 'linked',
        width: 160,
        render: (_, row) => (
          <div className="space-y-1 text-xs tabular-nums">
            <div>
              Follow Up: <strong>{row.followUpCount}</strong>
            </div>
            <div>
              Vấn đề: <strong>{row.issueCount}</strong>
              {row.latestIssueCode ? ` (${row.latestIssueCode})` : ''}
            </div>
          </div>
        ),
      },
      {
        title: 'NV CS & Hoàn tất',
        key: 'handled',
        width: 155,
        render: (_, row) => (
          <div className="text-xs">
            <div className="font-medium">{row.handledByStaffName || row.lockedByStaffName || '—'}</div>
            <div className="tabular-nums text-slate-500 dark:text-slate-400">
              {row.completedAt ? dayjs(row.completedAt).format('DD/MM HH:mm') : 'Chưa xong'}
            </div>
          </div>
        ),
      },
      {
        title: 'Chi tiết',
        key: 'detail',
        width: 95,
        fixed: 'right',
        render: (_, row) => (
          <Button size="small" icon={<AppIcon icon={Eye} size="sm" />} onClick={() => void openTimeline(row.id)}>
            Xem
          </Button>
        ),
      },
    ],
    []
  );

  const auditColumns = useMemo<ColumnsType<CustomerCare24hAuditLogItem>>(
    () => [
      {
        title: 'Thời gian',
        dataIndex: 'createdAt',
        key: 'createdAt',
        width: 155,
        render: (val: string) => (
          <span className="tabular-nums text-xs">{dayjs(val).format('DD/MM/YYYY HH:mm:ss')}</span>
        ),
      },
      {
        title: 'Đối tượng',
        dataIndex: 'entityType',
        key: 'entityType',
        width: 145,
        render: (val: CustomerCareAuditEntityType) => (
          <StatusTag status="processing" label={AUDIT_ENTITY_LABELS[val] || val} />
        ),
      },
      {
        title: 'Hành động',
        dataIndex: 'action',
        key: 'action',
        width: 210,
        render: (val: string) => <span className="font-mono text-xs font-semibold">{val}</span>,
      },
      {
        title: 'Người thực hiện',
        dataIndex: 'actorName',
        key: 'actorName',
        width: 155,
        render: (val: string | null) => <span className="text-xs">{val || 'Automation Engine'}</span>,
      },
      {
        title: 'Mã Entity / KH',
        key: 'ids',
        width: 145,
        render: (_, row) => (
          <span className="tabular-nums text-xs text-slate-600 dark:text-slate-300">
            #{row.entityId} {row.customerId ? `· KH #${row.customerId}` : ''}
          </span>
        ),
      },
      {
        title: 'Dữ liệu thay đổi',
        key: 'payload',
        width: 320,
        render: (_, row) => {
          const text = JSON.stringify(row.afterJson || row.metadataJson || row.beforeJson || {});
          return <span className="block max-w-[310px] truncate font-mono text-[11px] text-slate-500">{text}</span>;
        },
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<HistoryViewMode>
          value={viewMode}
          onChange={setViewMode}
          options={[
            {
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <AppIcon icon={History} size="sm" />
                  <span>Lịch sử Chăm sóc · Phản hồi · Vấn đề</span>
                </span>
              ),
              value: 'care_history',
            },
            {
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <AppIcon icon={ShieldCheck} size="sm" />
                  <span>Nhật ký Audit Log</span>
                </span>
              ),
              value: 'audit_logs',
            },
          ]}
        />
      </div>

      {viewMode === 'care_history' ? (
        <DataSection
          title="Tra cứu toàn bộ lịch sử chăm sóc 24h"
          extra={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
                className="w-44"
                options={[
                  { value: 'ALL', label: 'Tất cả trạng thái' },
                  ...(Object.keys(TASK_STATUS_META) as CustomerCareTaskStatus[]).map((k) => ({
                    value: k,
                    label: TASK_STATUS_META[k].label,
                  })),
                ]}
              />
              <Select
                value={sentimentFilter}
                onChange={(val) => {
                  setSentimentFilter(val);
                  setPage(1);
                }}
                className="w-40"
                options={[
                  { value: 'ALL', label: 'Tất cả phản hồi' },
                  ...(Object.keys(SENTIMENT_META) as CustomerCareSentiment[]).map((k) => ({
                    value: k,
                    label: SENTIMENT_META[k].label,
                  })),
                ]}
              />
              <Input.Search
                allowClear
                placeholder="Tìm mã đơn / dịch vụ / ghi chú..."
                className="w-56"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
              <Button icon={<AppIcon icon={RefreshCw} size="sm" />} onClick={() => void loadHistory()} />
            </div>
          }
        >
          <DataTable<CustomerCare24hHistoryItem>
            rowKey="id"
            columns={historyColumns}
            dataSource={historyRows}
            loading={historyLoading}
            scroll={{ x: 'max-content' }}
            pagination={{
              current: page,
              pageSize,
              total: historyTotal,
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '50', '100'],
              onChange: (p, ps) => {
                setPage(p);
                setPageSize(ps);
              },
            }}
          />
        </DataSection>
      ) : (
        <DataSection
          title="Nhật ký Audit Log toàn hệ thống CSKH 24h"
          extra={
            <div className="flex items-center gap-2">
              <Select
                value={auditEntityFilter}
                onChange={(val) => {
                  setAuditEntityFilter(val);
                  setAuditPage(1);
                }}
                className="w-48"
                options={[
                  { value: 'ALL', label: 'Tất cả đối tượng' },
                  ...(Object.keys(AUDIT_ENTITY_LABELS) as CustomerCareAuditEntityType[]).map((k) => ({
                    value: k,
                    label: AUDIT_ENTITY_LABELS[k],
                  })),
                ]}
              />
              <Button icon={<AppIcon icon={RefreshCw} size="sm" />} onClick={() => void loadAudits()} />
            </div>
          }
        >
          <DataTable<CustomerCare24hAuditLogItem>
            rowKey="id"
            columns={auditColumns}
            dataSource={auditRows}
            loading={auditLoading}
            scroll={{ x: 'max-content' }}
            pagination={{
              current: auditPage,
              pageSize: auditPageSize,
              total: auditTotal,
              showSizeChanger: true,
              pageSizeOptions: ['10', '25', '50', '100'],
              onChange: (p, ps) => {
                setAuditPage(p);
                setAuditPageSize(ps);
              },
            }}
          />
        </DataSection>
      )}

      <AdaptiveDrawer
        open={Boolean(timelineTaskId)}
        onClose={() => {
          setTimelineTaskId(null);
          setTimeline(null);
        }}
        title={
          timeline ? `Hồ sơ 3 tầng · Đơn #${timeline.task.orderId} · ${timeline.task.customerName}` : 'Chi tiết hồ sơ'
        }
        intent="detail"
      >
        {timelineLoading || !timeline ? (
          <StatePanel kind="loading" title="Đang tải dòng thời gian chăm sóc..." />
        ) : (
          <div className="space-y-4">
            <DataSection title="Tầng 1 & 2: Care & Feedback">
              <div className="space-y-1.5 text-sm">
                <div>
                  Kênh:{' '}
                  <strong>{timeline.task.careChannel ? CARE_CHANNEL_LABELS[timeline.task.careChannel] : '—'}</strong> ·
                  Kết quả:{' '}
                  <strong>
                    {timeline.task.careOutcome ? CARE_OUTCOME_META[timeline.task.careOutcome].label : '—'}
                  </strong>
                </div>
                <div>Ghi chú chăm sóc: {timeline.task.careNote || '—'}</div>
                <div>Tóm tắt phản hồi: {timeline.task.feedbackSummary || '—'}</div>
              </div>
            </DataSection>

            <DataSection title={`Nhiệm vụ Follow Up (${timeline.followUps.length})`}>
              {timeline.followUps.length === 0 ? (
                <div className="text-xs text-slate-500">Không có Follow Up phát sinh.</div>
              ) : (
                <div className="space-y-2 text-xs">
                  {timeline.followUps.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-md border border-slate-200 p-2 dark:border-slate-800"
                    >
                      <div>
                        <strong>Lần #{f.sequenceNo}</strong> · {FOLLOW_UP_TRIGGER_LABELS[f.triggerReason]} ·{' '}
                        {f.note || '—'}
                      </div>
                      <StatusTag
                        status={FOLLOW_UP_STATUS_META[f.status].status}
                        label={FOLLOW_UP_STATUS_META[f.status].label}
                      />
                    </div>
                  ))}
                </div>
              )}
            </DataSection>

            <DataSection title={`Tầng 3: Vấn đề Khách hàng (${timeline.issues.length})`}>
              {timeline.issues.length === 0 ? (
                <div className="text-xs text-slate-500">Không có vấn đề phát sinh.</div>
              ) : (
                <div className="space-y-2 text-xs">
                  {timeline.issues.map((i) => (
                    <div
                      key={i.id}
                      className="flex items-center justify-between rounded-md border border-slate-200 p-2 dark:border-slate-800"
                    >
                      <div>
                        <strong className="tabular-nums">{i.issueCode}</strong> · {i.title}
                      </div>
                      <StatusTag status={ISSUE_STAGE_META[i.stage].status} label={ISSUE_STAGE_META[i.stage].label} />
                    </div>
                  ))}
                </div>
              )}
            </DataSection>

            <DataSection title={`Audit Log (${timeline.audits.length})`}>
              <div className="space-y-1.5 text-xs">
                {timeline.audits.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-md border border-slate-200 px-2.5 py-1.5 dark:border-slate-800"
                  >
                    <div>
                      <span className="font-mono font-semibold">{a.action}</span> ·{' '}
                      <span className="text-slate-500">{a.actorName || 'Hệ thống'}</span>
                    </div>
                    <span className="tabular-nums text-slate-400">
                      {dayjs(a.createdAt).format('DD/MM/YYYY HH:mm:ss')}
                    </span>
                  </div>
                ))}
              </div>
            </DataSection>
          </div>
        )}
      </AdaptiveDrawer>
    </div>
  );
}
