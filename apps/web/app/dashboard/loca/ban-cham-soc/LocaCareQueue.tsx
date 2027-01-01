'use client';

import { useEffect, useRef } from 'react';
import { Alert, Button, Checkbox, Input, Pagination, Select, Skeleton } from 'antd';
import { CheckCheck, PhoneCall, RefreshCw, Search } from 'lucide-react';
import { AppIcon, StatePanel } from '~/components/ui';
import { LocaCustomerPhone } from './LocaCustomerPhone';
import { dateText } from './report-format';
import { queuePageSizeOptions, queueViews, type useLocaCareQueue } from './use-loca-care-queue';
import styles from './care.module.css';

type Queue = ReturnType<typeof useLocaCareQueue>;

export function LocaCareQueue({ queue, onSelect }: { queue: Queue; onSelect: (id: number) => void }) {
  const { customers, total } = queue.queue;
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const container = list.current;
    const row = container?.querySelector<HTMLButtonElement>('[aria-current="true"]');
    if (!container || !row) return;
    const bounds = container.getBoundingClientRect();
    const item = (row.parentElement ?? row).getBoundingClientRect();
    if (item.top < bounds.top) container.scrollTop += item.top - bounds.top;
    if (item.bottom > bounds.bottom) container.scrollTop += item.bottom - bounds.bottom;
  }, [queue.selectedId, customers]);

  return (
    <aside className={styles.queue} aria-label="Hàng chờ" id="loca-care-queue">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-base font-semibold">
          Hàng chờ <span className={styles.total}>{total.toLocaleString('vi-VN')}</span>
        </h2>
        <Button
          aria-label="Làm mới hàng chờ"
          type="text"
          loading={queue.loading}
          icon={<AppIcon icon={RefreshCw} size={15} />}
          onClick={queue.reload}
        />
      </div>
      <Input
        allowClear
        prefix={<AppIcon icon={Search} size={15} />}
        aria-label="Tìm khách LoCa"
        placeholder="Tên hoặc số điện thoại"
        value={queue.search}
        onChange={(event) => queue.setSearch(event.target.value)}
      />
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
      <Select
        aria-label="Trạng thái đối soát"
        value={queue.match}
        onChange={queue.setMatch}
        options={[
          { value: 'all', label: 'Tất cả trạng thái' },
          { value: 'unmatched', label: 'Chưa khớp hệ thống' },
          { value: 'matched', label: 'Đã khớp hệ thống' },
        ]}
      />
      <Checkbox checked={queue.hideDone} onChange={(event) => queue.setHideDone(event.target.checked)}>
        Ẩn khách đã xử lý
      </Checkbox>
      {queue.scanning && (
        <small className={styles.muted} role="status">
          Đang đối soát {queue.scanned} / {queue.sourceTotal || '…'}
        </small>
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
      {queue.view === 'TOUCHPOINT' && queue.configError && (
        <Alert type="error" message="Không tải được cấu hình mốc LoCa." />
      )}
      {queue.error && <Alert type="error" message="Không tải được hàng chờ." />}
      <div className={styles.legend} title="Tổng số lượt trên các ví hệ thống">
        <span>Tổng ví</span>
        <b className={styles.normal}>N · Nối mới</b>
        <b className={styles.refill}>R · Dặm mi</b>
      </div>
      {(queue.loading || (queue.scanning && !customers.length)) && queue.selectedId == null ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : !customers.length && !queue.error ? (
        <StatePanel
          kind="empty"
          surface={false}
          minHeight={140}
          description={
            queue.view === 'PLAN' ? 'Chưa có khách LoCa trong kế hoạch hôm nay.' : 'Không tìm thấy khách phù hợp.'
          }
          extra={
            queue.view === 'PLAN' && (
              <Button size="small" onClick={queue.openDirectory}>
                Tra cứu khách LoCa
              </Button>
            )
          }
        />
      ) : (
        <ul className={styles.list} ref={list} aria-busy={queue.loading}>
          {customers.map((customer) => {
            const balance = customer.comboBalance;
            const status = queue.statuses.get(customer.id);
            const done = status && queue.processed[customer.id] === status.revision;
            const checked =
              queue.view === 'TOUCHPOINT' && queue.point && customer.touchpoints?.[queue.point.key]?.isChecked;
            return (
              <li key={customer.id} className={styles.person}>
                <button
                  type="button"
                  onClick={() => onSelect(customer.id)}
                  aria-current={queue.selectedId === customer.id}
                >
                  <span className="min-w-0">
                    <strong className="block truncate" title={customer.name}>
                      {customer.name}
                    </strong>
                    <span className={styles.meta}>
                      #{customer.id}
                      <span className={status?.matched ? styles.ok : styles.warn}>
                        {status?.matched ? 'Đã khớp' : 'Chưa khớp'}
                      </span>
                      {done && <span className={styles.ok}>Đã xử lý</span>}
                      {checked && (
                        <span className={styles.ok}>
                          <AppIcon icon={CheckCheck} size={14} /> Đã ghi
                        </span>
                      )}
                      {customer.callbackDate && (
                        <span className={styles.warn}>
                          <AppIcon icon={PhoneCall} size={12} /> Hẹn {dateText(customer.callbackDate)}
                        </span>
                      )}
                      {queue.view === 'EXPIRING' && balance?.expiryDate && (
                        <span className={styles.warn}>HSD cuối {dateText(balance.expiryDate)}</span>
                      )}
                    </span>
                  </span>
                  {balance && (
                    <span className={styles.counts}>
                      <b className={styles.normal}>{balance.normalCount}N</b>
                      <b className={styles.refill}>{balance.retainCount}R</b>
                    </span>
                  )}
                </button>
                <LocaCustomerPhone compact phone={customer.phone} />
              </li>
            );
          })}
        </ul>
      )}
      {total > queuePageSizeOptions[0] && (
        <div className={styles.pager}>
          <Pagination
            size="small"
            simple
            showSizeChanger={false}
            current={queue.page}
            pageSize={queue.pageSize}
            total={total}
            onChange={queue.changePagination}
            disabled={queue.loading}
          />
          <Select
            aria-label="Số khách mỗi trang"
            size="small"
            value={queue.pageSize}
            disabled={queue.loading}
            popupMatchSelectWidth={112}
            showSearch={false}
            options={queuePageSizeOptions.map((value) => ({ value, label: value + ' / trang' }))}
            onChange={(size) => queue.changePagination(1, size)}
          />
        </div>
      )}
    </aside>
  );
}
