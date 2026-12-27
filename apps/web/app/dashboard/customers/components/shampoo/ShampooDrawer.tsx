'use client';

import React, { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { Alert, Button, Input, Popconfirm, Radio, Select, Skeleton, Tabs } from 'antd';
import {
  SHAMPOO_MINUTES,
  SHAMPOO_STATUS,
  type Customer,
  type ShampooBooking,
  type ShampooCare,
  type ShampooMetrics,
  type ShampooMinutes,
  type ShampooSession,
  type ShampooSummary,
  type ShampooUpdate,
} from '@mos-lab/shared';
import { AdaptiveDrawer } from '~/components/ui/AdaptiveOverlay';
import { CvDatePicker } from '~/components/booking/CvDatePicker';
import { apiClient } from '~/lib/api-client';
import { ShampooCareForm } from './ShampooCare';

const displayTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function BookingForm({ busy, onBook }: { busy: boolean; onBook: (booking: ShampooBooking) => void }) {
  const [minutes, setMinutes] = useState<ShampooMinutes>(30);
  const [date, setDate] = useState<dayjs.Dayjs | null>(() => dayjs().add(1, 'day'));
  const [time, setTime] = useState('09:00');
  const [technician, setTechnician] = useState('');
  const [branch, setBranch] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());

  return (
    <div className="grid grid-cols-1 gap-4">
      <Radio.Group
        disabled={busy}
        value={minutes}
        onChange={(e) => setMinutes(e.target.value)}
        optionType="button"
        buttonStyle="solid"
        options={SHAMPOO_MINUTES.map((value) => ({ value, label: value + ' phút' }))}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          Chi nhánh
          <Input
            aria-label="Chi nhánh"
            disabled={busy}
            maxLength={120}
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
          />
        </label>
        <label>
          Chuyên viên
          <Input
            aria-label="Chuyên viên"
            disabled={busy}
            maxLength={120}
            value={technician}
            onChange={(e) => setTechnician(e.target.value)}
          />
        </label>
        <div>
          Ngày hẹn
          <CvDatePicker
            className="w-full"
            disabled={busy}
            selectedCV={{ displayName: technician }}
            value={date}
            onChange={setDate}
          />
        </div>
        <label>
          Giờ hẹn (Việt Nam)
          <Input type="time" disabled={busy} value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <Button
        type="primary"
        loading={busy}
        disabled={!date || !time || !branch.trim() || !technician.trim()}
        onClick={() =>
          onBook({
            requestId,
            minutes,
            branch,
            technician,
            scheduledAt: date?.format('YYYY-MM-DD') + 'T' + time + ':00+07:00',
          })
        }
      >
        Đặt lịch
      </Button>
    </div>
  );
}

function Report() {
  const [rows, setRows] = useState<ShampooMetrics[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    apiClient.customers
      .shampooMetrics()
      .then(setRows)
      .catch(() => setError(true));
  }, []);
  if (error) return <Alert type="error" message="Không tải được báo cáo." />;
  if (!rows) return <Skeleton active />;
  return (
    <section>
      <h3 className="mb-3 font-semibold">Ca đã hoàn tất · Tất cả chi nhánh</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {rows.map((row) => (
          <article
            className="grid gap-2 rounded-xl border border-slate-200 p-3 tabular-nums dark:border-slate-700"
            key={row.minutes}
          >
            <strong>
              Gói {row.minutes} phút · {row.completed} ca
            </strong>
            <span>Doanh thu {row.revenue.toLocaleString('vi-VN')} đ</span>
            <span>Chi phí {row.totalDirectCost.toLocaleString('vi-VN')} đ</span>
            <span>Lãi đóng góp {row.contributionMargin.toLocaleString('vi-VN')} đ</span>
            <span>CSAT {row.csat === null ? '—' : row.csat.toFixed(1) + '/5'}</span>
          </article>
        ))}
      </div>
    </section>
  );
}

export function ShampooDrawer({
  customer,
  onClose,
  onChange,
}: {
  customer: Pick<Customer, 'id' | 'name'>;
  onClose: () => void;
  onChange?: () => void;
}) {
  const [history, setHistory] = useState<ShampooSummary[]>([]);
  const [session, setSession] = useState<ShampooSession>();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState('care');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const rows = await apiClient.customers.shampooHistory(customer.id);
        if (!active) return;
        setHistory(rows);
        if (rows.length) {
          const detail = await apiClient.customers.shampooSession(customer.id, rows[0].id);
          if (active) setSession(detail);
        }
      } catch {
        if (active) setError('Không tải được lịch sử. Vui lòng mở lại.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [customer.id]);

  const run = async (operation: () => Promise<ShampooSession>, message = '') => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await operation();
      setSession(result);
      const { id, minutes, scheduledAt, status } = result;
      setHistory((previous) =>
        [{ id, minutes, scheduledAt, status }, ...previous.filter((row) => row.id !== id)].sort(
          (a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt)
        )
      );
      setNotice(message);
      if (message && (status === 'BOOKED' || status === 'CANCELLED')) onChange?.();
    } catch (err) {
      const status = (err as { response?: { status: number } }).response?.status;
      setError(
        status === 409 ? 'Ca đã thay đổi. Hãy mở lại hồ sơ.' : 'Không thể cập nhật ca. Kiểm tra dữ liệu và thử lại.'
      );
    } finally {
      setBusy(false);
    }
  };

  const update = (action: ShampooUpdate['action'], care?: ShampooCare) => {
    if (!session) return;
    void run(
      () => apiClient.customers.updateShampoo(customer.id, session.id, { version: session.version, action, care }),
      'Đã lưu ca.'
    );
  };
  const select = (id: number) => {
    if (id) void run(() => apiClient.customers.shampooSession(customer.id, id));
    else {
      setSession(undefined);
      setError('');
      setNotice('');
    }
  };

  return (
    <AdaptiveDrawer open intent="form" title="Gội Đầu Bóng Tối" onClose={onClose}>
      <div className="mb-3 break-words font-semibold">{customer.name}</div>
      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          { key: 'care', label: 'Lịch và chăm sóc' },
          { key: 'report', label: 'Báo cáo Pilot' },
        ]}
      />
      {tab === 'report' && <Report key={session?.version} />}
      <div hidden={tab !== 'care'}>
        <div className="grid grid-cols-1 gap-4">
          {loading ? (
            <Skeleton active />
          ) : (
            <>
              <Select
                className="min-w-0 w-full"
                aria-label="Lịch sử gội đầu"
                disabled={busy}
                value={session?.id ?? 0}
                onChange={select}
                options={[
                  { value: 0, label: 'Đặt lịch mới' },
                  ...history.map((row) => ({
                    value: row.id,
                    label: [
                      displayTime.format(new Date(row.scheduledAt)),
                      row.minutes + ' phút',
                      SHAMPOO_STATUS[row.status],
                    ].join(' · '),
                  })),
                ]}
              />
              {error && <Alert type="error" message={error} />}
              {notice && (
                <div role="status" className="text-sm text-teal-700 dark:text-teal-300">
                  {notice}
                </div>
              )}
              {session ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="break-all">
                      {session.branch} · CV {session.technician}
                    </span>
                    <strong>{SHAMPOO_STATUS[session.status]}</strong>
                  </div>
                  {session.status === 'BOOKED' ? (
                    <Button type="primary" disabled={busy} onClick={() => update('CHECK_IN')}>
                      Check-in
                    </Button>
                  ) : (
                    <ShampooCareForm
                      key={session.id + '-' + session.version}
                      session={session}
                      busy={busy}
                      onUpdate={update}
                    />
                  )}
                  {session.status !== 'CANCELLED' && session.status !== 'COMPLETED' && (
                    <Popconfirm
                      title="Hủy ca gội đầu?"
                      onConfirm={() => update('CANCEL')}
                      okText="Hủy ca"
                      cancelText="Quay lại"
                    >
                      <Button danger disabled={busy}>
                        Hủy ca
                      </Button>
                    </Popconfirm>
                  )}
                </>
              ) : (
                <BookingForm
                  busy={busy}
                  onBook={(data) => void run(() => apiClient.customers.bookShampoo(customer.id, data), 'Đã tạo lịch.')}
                />
              )}
            </>
          )}
        </div>
      </div>
    </AdaptiveDrawer>
  );
}
