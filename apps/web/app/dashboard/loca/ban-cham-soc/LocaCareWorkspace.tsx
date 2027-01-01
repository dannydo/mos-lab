'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, Button, message, Skeleton } from 'antd';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, ClipboardList, ListFilter, Plus, UserRound } from 'lucide-react';
import { getVietnamDateYmd, type LocaCareDecision, type LocaCareReport, type TouchpointStatus } from '@mos-lab/shared';
import { AppIcon, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { LocaCareTouchpointAction } from './LocaCareTouchpointAction';
import { LocaCareReportView } from './LocaCareReportView';
import { LocaCustomerPhone } from './LocaCustomerPhone';
import { LocaCareQueue } from './LocaCareQueue';
import styles from './care.module.css';
import { dateText } from './report-format';
import { useLocaCareQueue } from './use-loca-care-queue';

function initialCustomerId(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('customerId');
  if (!raw || !/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export function LocaCareWorkspace({ staffId }: { staffId: number }) {
  const queue = useLocaCareQueue(initialCustomerId, staffId);
  const { selectedId, setSelectedId, setFresh, revision } = queue;
  const [showList, setShowList] = useState(() => selectedId == null);
  const { customers, total } = queue.queue;
  const index = customers.findIndex((customer) => customer.id === selectedId);
  const position = (queue.page - 1) * queue.pageSize + index + 1;
  const [report, setReport] = useState<LocaCareReport | null>(null);
  const edits = useRef(new Map<number, LocaCareDecision[]>());

  const [activeDecisions, setActiveDecisions] = useState<LocaCareDecision[]>([]);
  const preview = useRef<AbortController | null>(null);
  const [reportError, setReportError] = useState<number | null>(null);
  const [reportRevision, setReportRevision] = useState(0);
  const [savingPlan, setSavingPlan] = useState(false);
  const [plannedIds, setPlannedIds] = useState<number[]>([]);
  const reportRegion = useRef<HTMLDivElement>(null);
  const selectedCustomer = customers[index];
  const days = selectedCustomer?.daysSinceLastVisit;
  const matchingPoints = queue.touchpoints.filter((point) =>
    point.key === 'now' ? days === 1 : days != null && days >= point.daysMin && days <= point.daysMax
  );
  const actionPoint =
    queue.view === 'TOUCHPOINT' ? queue.point : matchingPoints.length === 1 ? matchingPoints[0] : undefined;
  const ownsSelectedCustomer = selectedCustomer?.assignedStaff?.id === staffId;
  const hasPlan =
    selectedId != null &&
    (plannedIds.includes(selectedId) || queue.queue.plans.some((plan) => plan.legacyUserId === selectedId));
  const selectedReport = report && report.customer.id === selectedId ? report : null;

  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedId == null) url.searchParams.delete('customerId');
    else url.searchParams.set('customerId', String(selectedId));
    window.history.replaceState(window.history.state, '', url);
    reportRegion.current?.scrollTo(0, 0);
    setReportError(null);
    setReport(null);
    if (selectedId == null) return;
    const abort = new AbortController();
    const decisions = edits.current.get(selectedId);
    setActiveDecisions(decisions ?? []);
    const options = { signal: abort.signal };
    const request = decisions?.length
      ? apiClient.customers.previewLocaCareReport(selectedId, decisions, options)
      : apiClient.customers.getLocaCareReport(selectedId, options);
    request
      .then((result) => {
        if (!abort.signal.aborted) {
          setReport(result);
          if (!decisions?.length) setFresh(result.status);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setReportError(selectedId);
      });
    return () => {
      abort.abort();
      preview.current?.abort();
    };
  }, [selectedId, reportRevision, revision, setFresh]);

  function selectCustomer(customerId: number) {
    setSelectedId(customerId);
    setShowList(false);
    reportRegion.current?.scrollTo(0, 0);
  }

  function move(direction: -1 | 1) {
    const neighbor = customers[index + direction];
    if (neighbor) {
      selectCustomer(neighbor.id);
    } else {
      setShowList(false);
      queue.changePagination(queue.page + direction, queue.pageSize, direction === 1 ? 'first' : 'last');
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
        setPlannedIds((ids) => [...ids, customerId]);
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

  const status = selectedId != null ? (queue.statuses.get(selectedId) ?? selectedReport?.status) : undefined;
  const done = status && queue.processed[status.customerId] === status.revision;
  const name = selectedReport?.customer.name ?? selectedCustomer?.name;
  return (
    <div className={`responsive-page responsive-workspace ${styles.workspace}`}>
      <div className={styles.title}>
        <h1>
          <AppIcon icon={ClipboardList} size={21} /> Bàn chăm sóc LoCa
        </h1>
        <Button type="text" size="small" href="/dashboard/loca" icon={<AppIcon icon={ArrowLeft} size={14} />}>
          Chiến dịch LoCa
        </Button>
      </div>

      {queue.lastDone && queue.hideDone && (
        <div className={styles.undo} role="status">
          Đã ẩn khách #{queue.lastDone.customerId}
          <Button
            type="link"
            size="small"
            onClick={() => {
              if (queue.lastDone) queue.markProcessed(queue.lastDone, false);
              setShowList(false);
            }}
          >
            Hoàn tác
          </Button>
        </div>
      )}
      {queue.storageError && <Alert type="warning" message="Trình duyệt chỉ lưu trạng thái trong phiên này." />}
      <div className={styles.desk} data-list={showList || (selectedId == null && !queue.loading)}>
        <LocaCareQueue queue={queue} onSelect={selectCustomer} />
        <section className={styles.detail} aria-label="Hồ sơ chăm sóc">
          <header className={styles.toolbar}>
            <div className={styles.identity}>
              <Button
                aria-label="Mở hàng chờ"
                aria-controls="loca-care-queue"
                className={styles.openList}
                icon={<AppIcon icon={ListFilter} size={17} />}
                onClick={() => setShowList(true)}
              />
              <div className="min-w-0">
                <h2 className="truncate" title={name}>
                  {name || (selectedId || queue.loading ? 'Đang tải…' : 'Đối soát combo')}
                </h2>
                <div className={styles.meta}>
                  {selectedId && (selectedCustomer || selectedReport) && (
                    <LocaCustomerPhone phone={selectedReport?.customer.phone || selectedCustomer?.phone} />
                  )}
                  {selectedId && <span>#{selectedId}</span>}
                  {selectedReport && <span>Đối soát {dateText(selectedReport.reportDate)}</span>}
                  {selectedCustomer && !ownsSelectedCustomer && (
                    <span>
                      <AppIcon icon={UserRound} size={13} />{' '}
                      {selectedCustomer.assignedStaff?.displayName || 'Chưa phân bổ'}
                    </span>
                  )}
                  {selectedCustomer?.callbackDate && (
                    <span className={styles.warn}>Hẹn gọi {dateText(selectedCustomer.callbackDate)}</span>
                  )}
                </div>
              </div>
            </div>
            {status && selectedReport && (
              <Button
                size="small"
                icon={<AppIcon icon={Check} size={15} />}
                aria-pressed={!!done}
                onClick={() => queue.markProcessed(status, !done)}
              >
                {done ? 'Đã xử lý · Hoàn tác' : 'Đánh dấu đã xử lý'}
              </Button>
            )}
            {index >= 0 && (
              <div className={styles.steps}>
                <Button
                  aria-label="Khách trước"
                  icon={<AppIcon icon={ChevronLeft} size={16} />}
                  onClick={() => move(-1)}
                  disabled={queue.loading || position <= 1}
                />
                <span>
                  {position} / {total.toLocaleString('vi-VN')}
                </span>
                <Button
                  aria-label="Khách tiếp theo"
                  icon={<AppIcon icon={ChevronRight} size={16} />}
                  onClick={() => move(1)}
                  disabled={queue.loading || position >= total}
                />
              </div>
            )}
            {ownsSelectedCustomer && (
              <div className={styles.actions}>
                {actionPoint && (
                  <LocaCareTouchpointAction
                    key={`${selectedCustomer.id}-${actionPoint.key}`}
                    customer={selectedCustomer}
                    point={actionPoint}
                    onSave={(status, note, callbackDate) =>
                      updateTouchpoint(selectedCustomer.id, actionPoint.key, status, note, callbackDate)
                    }
                  />
                )}
                {hasPlan ? (
                  <StatusTag status="success" label="Có trong kế hoạch hôm nay" />
                ) : (
                  <Button icon={<AppIcon icon={Plus} size={15} />} loading={savingPlan} onClick={addToPlan}>
                    Thêm vào hôm nay
                  </Button>
                )}
              </div>
            )}
          </header>
          <div className={styles.scroll} ref={reportRegion}>
            {selectedId == null && !queue.loading ? (
              <StatePanel
                kind="empty"
                surface={false}
                minHeight={200}
                description="Chọn khách từ hàng chờ để đọc báo cáo."
              />
            ) : selectedId != null && reportError === selectedId ? (
              <Alert
                type="error"
                showIcon
                message="Không tải được báo cáo đối soát."
                action={
                  <Button size="small" onClick={() => setReportRevision((value) => value + 1)}>
                    Thử lại
                  </Button>
                }
              />
            ) : selectedReport ? (
              <LocaCareReportView
                key={selectedReport.customer.id}
                report={selectedReport}
                decisions={activeDecisions}
                onPreview={async (next) => {
                  const id = selectedReport.customer.id;
                  preview.current?.abort();
                  const abort = new AbortController();
                  preview.current = abort;
                  const result = await apiClient.customers.previewLocaCareReport(id, next, { signal: abort.signal });
                  if (abort.signal.aborted) return;
                  edits.current.set(id, next);
                  setActiveDecisions(next);
                  setReport(result);
                }}
              />
            ) : (
              <Skeleton active paragraph={{ rows: 8 }} />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
