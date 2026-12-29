'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, Button, message, Input, Pagination, Select, Skeleton } from 'antd';
import { ClipboardList, Plus, RefreshCw } from 'lucide-react';
import { getVietnamDateYmd, type LocaCareReport, type TouchpointStatus } from '@mos-lab/shared';
import { AppIcon, PageHeader, SectionCard, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { LocaCareTouchpointAction } from './LocaCareTouchpointAction';
import { LocaCareReportView } from './LocaCareReportView';
import { countsText, dateText } from './report-format';
import { queuePageSizeOptions, queueViews, useLocaCareQueue } from './use-loca-care-queue';

function initialCustomerId(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('customerId');
  if (!raw || !/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export function LocaCareWorkspace({ staffId }: { staffId: number }) {
  const queue = useLocaCareQueue();
  const [selectedId, setSelectedId] = useState(initialCustomerId);
  const [report, setReport] = useState<LocaCareReport | null>(null);
  const [reportError, setReportError] = useState<number | null>(null);
  const [reportRevision, setReportRevision] = useState(0);
  const [savingPlan, setSavingPlan] = useState(false);
  const [plannedIds, setPlannedIds] = useState<number[]>([]);
  const reportRegion = useRef<HTMLDivElement>(null);
  const selectedCustomer = queue.queue.customers.find((customer) => customer.id === selectedId);
  const actionPoint = queue.view === 'TOUCHPOINT' ? queue.point : undefined;
  const ownsSelectedCustomer = selectedCustomer?.assignedStaff?.id === staffId;
  const hasPlan =
    selectedId != null &&
    (plannedIds.includes(selectedId) || queue.queue.plans.some((plan) => plan.legacyUserId === selectedId));
  const selectedReport = report && report.customer.id === selectedId ? report : null;

  useEffect(() => {
    if (selectedId == null) return;
    const abort = new AbortController();
    apiClient.customers
      .getLocaCareReport(selectedId, { signal: abort.signal })
      .then((result) => {
        if (!abort.signal.aborted) setReport(result);
      })
      .catch(() => {
        if (!abort.signal.aborted) setReportError(selectedId);
      });
    return () => abort.abort();
  }, [selectedId, reportRevision]);

  function selectCustomer(customerId: number) {
    setSelectedId(customerId);
    setReportError(null);
    const url = new URL(window.location.href);
    url.searchParams.set('customerId', String(customerId));
    window.history.replaceState(window.history.state, '', url);
    if (window.matchMedia('(max-width:1023px)').matches) {
      reportRegion.current?.scrollIntoView({ block: 'start' });
    }
  }

  async function addToPlan() {
    if (!selectedCustomer || !ownsSelectedCustomer || hasPlan || savingPlan) return;
    const customerId = selectedCustomer.id;
    setSavingPlan(true);
    try {
      await apiClient.plans.create({ legacyUserId: customerId, date: getVietnamDateYmd() });
      setPlannedIds((ids) => [...ids, customerId]);
      queue.reload();
      message.success('Đã thêm khách vào kế hoạch hôm nay.');
    } catch (error) {
      const status = (error as { response?: { status?: number } }).response?.status;
      if (status === 409) {
        message.warning('Khách đã có trong kế hoạch gọi hôm nay.');
        queue.reload();
      } else {
        message.error('Không thể thêm khách vào kế hoạch.');
      }
    } finally {
      setSavingPlan(false);
    }
  }

  async function updateTouchpoint(
    customerId: number,
    touchpointKey: string,
    status: TouchpointStatus | null,
    note: string,
    callbackDate?: string
  ) {
    try {
      await apiClient.customers.toggleTouchpoint({
        customerId,
        touchpointKey,
        isChecked: status !== null,
        note,
        status,
        callbackDate,
      });
      queue.reload();
      message.success('Đã lưu kết quả chăm LoCa.');
    } catch (error) {
      message.error('Không lưu được kết quả chăm. Vui lòng thử lại.');
      throw error;
    }
  }

  return (
    <div className="responsive-page responsive-workspace flex flex-col gap-4">
      <PageHeader
        title="Bàn chăm sóc LoCa"
        icon={<AppIcon icon={ClipboardList} size={22} />}
        subtitle="Chọn một khách để xem báo cáo đối soát và ghi kết quả chăm."
        extra={<Button href="/dashboard/loca">Về Chiến dịch LoCa</Button>}
      />

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(230px,300px)_minmax(0,1fr)]">
        <aside className="min-w-0 lg:sticky lg:top-4">
          <SectionCard
            title="Hàng chờ"
            extra={
              <Button
                aria-label="Làm mới hàng chờ"
                size="small"
                icon={<AppIcon icon={RefreshCw} size={15} />}
                onClick={queue.reload}
              />
            }
          >
            <div className="flex flex-col gap-2">
              <Select aria-label="Nguồn khách LoCa" value={queue.view} onChange={queue.setView} options={queueViews} />
              {queue.view !== 'PLAN' && (
                <Select
                  aria-label="Phạm vi khách"
                  value={queue.scope}
                  onChange={queue.setScope}
                  options={[
                    { value: 'me', label: 'Khách tôi phụ trách' },
                    { value: 'ALL', label: 'Tất cả khách LoCa' },
                  ]}
                />
              )}
              {queue.view === 'TOUCHPOINT' && (
                <Select
                  aria-label="Mốc chăm LoCa"
                  value={queue.activePoint}
                  onChange={queue.setActivePoint}
                  loading={queue.configLoading}
                  placeholder="Chọn mốc chăm"
                  options={queue.touchpoints.map((item) => ({ value: item.key, label: item.label }))}
                />
              )}
              <Input
                allowClear
                aria-label="Tìm khách LoCa"
                placeholder="Tên hoặc số điện thoại"
                value={queue.search}
                onChange={(event) => queue.setSearch(event.target.value)}
              />
              {queue.view === 'TOUCHPOINT' && queue.configError && (
                <Alert type="error" message="Không tải được cấu hình mốc LoCa." />
              )}
              {queue.error && <Alert type="error" message="Không tải được hàng chờ." />}
              {queue.loading ? (
                <Skeleton active paragraph={{ rows: 4 }} />
              ) : (
                <>
                  {!queue.error && (
                    <p className="text-xs tabular-nums text-[var(--mos-text-secondary)]">
                      {queue.queue.total} khách trong danh sách
                    </p>
                  )}
                  {queue.queue.customers.length === 0 && !queue.error && (
                    <StatePanel
                      kind="empty"
                      surface={false}
                      minHeight={140}
                      description={
                        queue.view === 'PLAN'
                          ? 'Chưa có khách LoCa trong kế hoạch hôm nay.'
                          : 'Không tìm thấy khách phù hợp.'
                      }
                      extra={
                        queue.view === 'PLAN' && (
                          <Button size="small" onClick={queue.openDirectory}>
                            Tra cứu khách LoCa
                          </Button>
                        )
                      }
                    />
                  )}
                  <ul className="m-0 flex max-h-[calc(100dvh-245px)] min-h-0 list-none flex-col gap-1 overflow-y-auto p-0">
                    {queue.queue.customers.map((customer) => (
                      <li key={customer.id}>
                        <button
                          type="button"
                          onClick={() => selectCustomer(customer.id)}
                          aria-current={selectedId === customer.id}
                          className={`flex min-h-11 w-full flex-col justify-center gap-0.5 rounded-md border px-2.5 py-2 text-left ${selectedId === customer.id ? 'border-[var(--mos-accent)]' : 'border-[var(--mos-border-secondary)]'}`}
                        >
                          <span className="font-semibold">{customer.name}</span>
                          <span className="text-xs tabular-nums text-[var(--mos-text-secondary)]">
                            {queue.view === 'CALLBACK' && customer.callbackDate
                              ? `Hẹn ${dateText(customer.callbackDate)}`
                              : customer.comboBalance
                                ? countsText({
                                    normal: customer.comboBalance.normalCount,
                                    refill: customer.comboBalance.retainCount,
                                  })
                                : `#${customer.id}`}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {queue.queue.total > queuePageSizeOptions[0] && (
                <Pagination
                  size="small"
                  simple
                  showSizeChanger
                  current={queue.page}
                  pageSize={queue.pageSize}
                  pageSizeOptions={queuePageSizeOptions}
                  total={queue.queue.total}
                  onChange={queue.changePagination}
                />
              )}
            </div>
          </SectionCard>
        </aside>

        <div ref={reportRegion} className="flex min-w-0 scroll-mt-4 flex-col gap-3">
          {selectedCustomer && (
            <SectionCard bodyPadding={12}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">Chăm sóc</span>
                  {ownsSelectedCustomer && actionPoint && (
                    <LocaCareTouchpointAction
                      key={`${selectedCustomer.id}-${actionPoint.key}`}
                      customer={selectedCustomer}
                      point={actionPoint}
                      onSave={(status, note, callbackDate) =>
                        updateTouchpoint(selectedCustomer.id, actionPoint.key, status, note, callbackDate)
                      }
                    />
                  )}
                  {hasPlan && <StatusTag status="success" label="Có trong kế hoạch hôm nay" />}
                </div>
                {ownsSelectedCustomer && (
                  <Button
                    icon={<AppIcon icon={Plus} size={15} />}
                    disabled={hasPlan}
                    loading={savingPlan}
                    onClick={addToPlan}
                  >
                    Thêm vào hôm nay
                  </Button>
                )}
              </div>
            </SectionCard>
          )}
          {selectedId == null ? (
            <SectionCard>
              <StatePanel
                kind="empty"
                surface={false}
                minHeight={140}
                description="Chọn khách từ hàng chờ để đọc báo cáo."
              />
            </SectionCard>
          ) : reportError === selectedId ? (
            <Alert
              type="error"
              showIcon
              message="Không tải được báo cáo đối soát."
              action={
                <Button
                  size="small"
                  onClick={() => {
                    setReportError(null);
                    setReportRevision((value) => value + 1);
                  }}
                >
                  Thử lại
                </Button>
              }
            />
          ) : selectedReport ? (
            <LocaCareReportView key={selectedReport.customer.id} report={selectedReport} />
          ) : (
            <SectionCard>
              <Skeleton active paragraph={{ rows: 8 }} />
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}
