'use client';

import { useState } from 'react';
import { Button } from 'antd';
import dayjs from 'dayjs';
import { ClipboardCheck } from 'lucide-react';
import type { Customer, TouchpointStatus } from '@mos-lab/shared';
import { AdaptiveModal, AppIcon } from '~/components/ui';
import { useTheme } from '~/context/ThemeContext';
import { LocaTouchpointPopoverContent } from '../components/touchpoint-cell/LocaTouchpointPopoverContent';
import { buildDiamondAnnotatedNote } from '../components/touchpoint-cell/loca-touchpoint-utils';
import type { Touchpoint } from '../hooks/use-loca-data/types';

export function LocaCareTouchpointAction({
  customer,
  point,
  onSave,
}: {
  customer: Customer;
  point: Touchpoint;
  onSave: (status: TouchpointStatus | null, note: string, callbackDate?: string) => Promise<void>;
}) {
  const { themeMode } = useTheme();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<TouchpointStatus | null>(null);
  const [note, setNote] = useState('');
  const [diamond, setDiamond] = useState(false);
  const [callbackDate, setCallbackDate] = useState(() => dayjs().add(1, 'day'));

  function show() {
    const current = customer.touchpoints?.[point.key];
    setStatus(current?.status || (current?.isChecked ? 'SUCCESS' : null));
    setNote(current?.note || '');
    setDiamond(Boolean(current?.note?.includes('💎')));
    setCallbackDate(customer.callbackDate ? dayjs(customer.callbackDate) : dayjs().add(1, 'day'));
    setOpen(true);
  }

  async function submit(result: TouchpointStatus | null, reset = false) {
    if (saving) return;
    setSaving(true);
    try {
      const callback = result === 'CALLBACK' ? callbackDate.format('YYYY-MM-DD') : undefined;
      await onSave(result, reset ? '' : buildDiamondAnnotatedNote(note, diamond), callback);
      setOpen(false);
    } catch {
      // Keep the current selection and note available for retry.
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button type="primary" onClick={show} icon={<AppIcon icon={ClipboardCheck} size={16} />}>
        {customer.touchpoints?.[point.key]?.isChecked ? 'Sửa kết quả' : 'Ghi kết quả'} · {point.label}
      </Button>
      <AdaptiveModal
        title="Ghi kết quả chăm"
        open={open}
        onCancel={() => {
          if (!saving) setOpen(false);
        }}
        footer={null}
        width={342}
        destroyOnHidden
      >
        <LocaTouchpointPopoverContent
          customer={customer}
          label={point.label}
          isDark={themeMode === 'dark'}
          selectedStatus={status}
          callbackDate={callbackDate}
          hasReferredDiamond={diamond}
          noteInput={note}
          loading={saving}
          onSelectStatus={setStatus}
          onChangeCallbackDate={setCallbackDate}
          onToggleDiamond={() => setDiamond((enabled) => !enabled)}
          onChangeNoteInput={setNote}
          onSave={(result) => {
            void submit(result === undefined ? status : result);
          }}
          onReset={() => {
            void submit(null, true);
          }}
        />
      </AdaptiveModal>
    </>
  );
}
