'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Alert, Button, Card, Skeleton, Tabs } from 'antd';
import { ClipboardList, Droplets, GraduationCap, Maximize2, Minimize2, Plus, RotateCw } from 'lucide-react';
import {
  SHAMPOO_MINUTES,
  SHAMPOO_STEPS,
  type Customer,
  type ShampooMetrics,
  type ShampooPilotRow,
} from '@mos-lab/shared';
import { AppIcon } from '~/components/ui/AppIcon';
import { apiClient } from '~/lib/api-client';
import { ShampooDrawer, ShampooReport } from '../customers/components/shampoo/ShampooDrawer';
import { CustomerPicker } from './CustomerPicker';
import { SessionList } from './SessionList';

type Target = { customer: Pick<Customer, 'id' | 'name'>; sessionId: number | 'new' };

function SopGuide() {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {SHAMPOO_MINUTES.map((minutes) => (
        <Card key={minutes} size="small" title={'Gói ' + minutes + ' phút'}>
          <ol className="list-decimal space-y-2 pl-5">
            {SHAMPOO_STEPS[minutes].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </Card>
      ))}
    </div>
  );
}

function Preparation() {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Card size="small" title="Trước khi bắt đầu">
        Xác nhận khách, chi nhánh, chuyên viên và gói đã đặt. Check-in và ghi nhận tình trạng da đầu, tóc trước khi bắt
        đầu SOP.
      </Card>
      <Card size="small" title="Trong ca">
        Chuyển công đoạn theo thứ tự để ghi thời gian từng bước. Ghi lượng vật tư đã dùng và lưu ảnh trước, sau nếu có.
      </Card>
      <Card size="small" title="Kết thúc và chăm sóc">
        Kiểm tra doanh thu, chi phí vật tư và chi phí chuyên viên trước khi hoàn tất. Sau đó có thể bổ sung điểm hài
        lòng, phản hồi và nội dung chăm sóc.
      </Card>
    </div>
  );
}

export default function PilotDarkShampooPage() {
  return (
    <Suspense fallback={<Skeleton active />}>
      <ShampooDashboard />
    </Suspense>
  );
}

function ShampooDashboard() {
  const tab = useSearchParams().get('tab');
  const [target, setTarget] = useState<Target>();
  const [picking, setPicking] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [data, setData] = useState<{ rows: ShampooPilotRow[]; metrics: ShampooMetrics[] }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    Promise.all([apiClient.customers.shampooSessions(), apiClient.customers.shampooMetrics()])
      .then(([rows, metrics]) => {
        if (active) setData({ rows, metrics });
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  const changeTab = (key: string) => {
    const url = new URL(window.location.href);
    if (key === 'sessions') url.searchParams.delete('tab');
    else url.searchParams.set('tab', key);
    window.history.replaceState(null, '', url);
  };

  return (
    <div className="w-full space-y-3 p-3 sm:p-4 lg:p-5">
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent px-3 py-2 shadow-sm">
        <h1 className="m-0 flex items-center gap-2 text-base font-bold tracking-tight sm:text-lg">
          <AppIcon icon={Droplets} size="md" className="text-teal-600 dark:text-teal-400" />
          Pilot Gội Đầu Bóng Tối
        </h1>
        <div className="flex items-center gap-2">
          <Button
            aria-label={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            icon={<AppIcon icon={fullscreen ? Minimize2 : Maximize2} size="sm" />}
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void document.documentElement.requestFullscreen?.();
            }}
          />
          <Button
            aria-label="Làm mới dữ liệu"
            loading={loading}
            onClick={refresh}
            icon={<AppIcon icon={RotateCw} size="sm" />}
          />
          <Button
            type="primary"
            icon={<AppIcon icon={Plus} size="sm" />}
            className="border-none bg-gradient-to-r from-emerald-500 to-teal-600 font-semibold"
            onClick={() => {
              changeTab('sessions');
              setPicking(true);
            }}
          >
            Thêm ca mới
          </Button>
        </div>
      </header>
      <Tabs
        activeKey={tab === 'sop' || tab === 'sop-preparation' ? tab : 'sessions'}
        onChange={changeTab}
        items={[
          {
            key: 'sessions',
            label: (
              <span className="flex items-center gap-1.5 text-xs sm:text-sm">
                <AppIcon icon={Droplets} size="sm" />
                Ca dịch vụ &amp; Hiệu quả
              </span>
            ),
            children: (
              <div className="space-y-3">
                {error && (
                  <Alert
                    type="error"
                    message="Không tải được dữ liệu mới nhất."
                    action={
                      <Button size="small" onClick={refresh}>
                        Thử lại
                      </Button>
                    }
                  />
                )}
                {!data && loading && <Skeleton active />}
                {data && (
                  <>
                    <ShampooReport rows={data.metrics} />
                    <SessionList
                      rows={data.rows}
                      loading={loading}
                      onOpen={(row) =>
                        setTarget({ customer: { id: row.customerId, name: row.customerName }, sessionId: row.id })
                      }
                    />
                  </>
                )}
              </div>
            ),
          },
          {
            key: 'sop',
            label: (
              <span className="flex items-center gap-1.5 text-xs sm:text-sm">
                <AppIcon icon={GraduationCap} size="sm" />
                SOP &amp; Đào tạo
              </span>
            ),
            children: <SopGuide />,
          },
          {
            key: 'sop-preparation',
            label: (
              <span className="flex items-center gap-1.5 text-xs sm:text-sm">
                <AppIcon icon={ClipboardList} size="sm" />
                Chuẩn bị SOP
              </span>
            ),
            children: <Preparation />,
          },
        ]}
      />
      {picking && (
        <CustomerPicker
          onClose={() => setPicking(false)}
          onPick={(customer) => {
            setPicking(false);
            setTarget({ customer, sessionId: 'new' });
          }}
        />
      )}
      {target && (
        <ShampooDrawer
          customer={target.customer}
          initialSessionId={target.sessionId}
          onClose={() => setTarget(undefined)}
          onSaved={refresh}
        />
      )}
    </div>
  );
}
