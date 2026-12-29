'use client';

import { useState } from 'react';
import { Button, Checkbox, Form, Input, InputNumber, Select, message } from 'antd';
import {
  locaCardKinds,
  locaCareUses,
  type LocaCareDecision,
  type LocaCareWalletReport,
  type LocaCareAuditLine,
} from '@mos-lab/shared';
import { AdaptiveModal } from '~/components/ui';
import { countsText, dateText } from './report-format';

export type ReviewProps = {
  decisions: LocaCareDecision[];
  onPreview: (decisions: LocaCareDecision[]) => Promise<void>;
};
export interface SelectedVisit {
  wallet: LocaCareWalletReport;
  line: LocaCareAuditLine;
}

type Fields = Omit<LocaCareDecision, 'closing'> & { normal: number; refill: number; expiry: string };
const countFields = [
  ['giftNormal', 'Tặng thêm N', 999],
  ['giftRefill', 'Tặng thêm R', 999],
  ['reserveDays', 'Ngày bảo lưu', 3650],
  ['issued', 'Số thẻ tặng', 999],
] as const;

function parseDate(value?: string) {
  const match = value?.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const ymd = match[3] + '-' + match[2].padStart(2, '0') + '-' + match[1].padStart(2, '0');
  const date = new Date(ymd + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(ymd) ? ymd : null;
}

export function LocaCareDecisionForm({
  wallet,
  line,
  decisions,
  onPreview,
  onClose,
}: ReviewProps & SelectedVisit & { onClose: () => void }) {
  const match = (d: LocaCareDecision) => d.walletId === wallet.id && d.bookingId === line.bookingId;
  const current = decisions.find(match);
  const [anchor, setAnchor] = useState(Boolean(current?.closing));
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<Fields>();
  const use = Form.useWatch('use', form);
  const issued = Form.useWatch('issued', form);
  const debit = ['NEW', 'REFILL', 'TWO_REFILLS'].includes(use ?? '');
  async function update(next?: LocaCareDecision) {
    const remaining = decisions.filter((d) => !match(d));
    setSaving(true);
    try {
      await onPreview(next ? [...remaining, next] : remaining);
      onClose();
    } catch {
      message.error('Chưa tính lại được. Kiểm tra kết nối và thử lại.');
    } finally {
      setSaving(false);
    }
  }
  function confirm(values: Fields) {
    const { normal, refill, expiry, use, card, issued, months, giftNormal, giftRefill, reserveDays, from } = values;
    return update({
      walletId: wallet.id,
      bookingId: line.bookingId,
      use: use ?? undefined,
      card,
      issued,
      months: months || undefined,
      giftNormal,
      giftRefill,
      reserveDays,
      from: debit && line.mode === 'Renew' ? from : undefined,
      closing: anchor ? { normal, refill, expiresOn: parseDate(expiry) } : undefined,
    });
  }
  return (
    <AdaptiveModal
      title={'Đối soát booking #' + line.bookingId + ' · ' + dateText(line.day)}
      footer={null}
      width={550}
      open
      onCancel={() => {
        if (!saving) onClose();
      }}
    >
      <p className="mb-1 font-semibold">
        {wallet.serviceName} · Ví #{wallet.id}
      </p>
      <p>
        {line.purchase} {line.service}
      </p>
      {line.note && (
        <p>
          Note {line.note.source.author} · {countsText(line.note)} · {dateText(line.note.expiresOn)}
        </p>
      )}
      <Form<Fields>
        className="mt-3"
        layout="vertical"
        form={form}
        disabled={saving}
        onFinish={confirm}
        initialValues={{
          use: line.use,
          from: line.from,
          months: line.months,
          card: line.card,
          issued: line.issued,
          giftNormal: line.giftNormal,
          giftRefill: line.giftRefill,
          reserveDays: current?.reserveDays ?? 0,
          normal: current?.closing?.normal,
          refill: current?.closing?.refill,
          expiry: current?.closing ? dateText(current.closing.expiresOn) : '',
        }}
      >
        <Form.Item
          label="Cách sử dụng"
          name="use"
          rules={[{ required: !anchor, message: 'Chọn cách dùng hoặc xác nhận mốc số dư.' }]}
        >
          <Select
            placeholder="Chọn cách dùng"
            options={Object.entries(locaCareUses).map(([value, label]) => ({ value, label }))}
          />
        </Form.Item>
        <div className="grid grid-cols-2 gap-x-3">
          {line.purchase && (
            <Form.Item
              label="Số tháng của gói"
              name="months"
              rules={[{ required: !anchor, message: 'Nhập thời hạn gói.' }]}
            >
              <InputNumber className="!w-full" min={1} max={240} precision={0} />
            </Form.Item>
          )}
          {line.mode === 'Renew' && debit && (
            <Form.Item label="Trừ vào" name="from" rules={[{ required: !anchor, message: 'Chọn gói đã dùng.' }]}>
              <Select
                options={[
                  { value: 'OLD', label: 'Gói cũ' },
                  { value: 'NEW', label: 'Gói mới' },
                ]}
              />
            </Form.Item>
          )}
          {countFields.map(([name, label, max]) => (
            <Form.Item
              key={name}
              label={label}
              name={name}
              rules={[{ required: true, message: 'Nhập 0 nếu không có.' }]}
            >
              <InputNumber className="!w-full" min={0} max={max} precision={0} />
            </Form.Item>
          ))}
        </div>
        <Form.Item
          label="Loại thẻ / voucher"
          name="card"
          rules={[{ required: use === 'CARD' || use === 'CONVERT' || (issued ?? 0) > 0, message: 'Chọn loại thẻ.' }]}
        >
          <Select
            allowClear
            placeholder="Chọn nếu có"
            options={locaCardKinds.map((value) => ({ value, label: value }))}
          />
        </Form.Item>
        <Checkbox checked={anchor} onChange={(e) => setAnchor(e.target.checked)}>
          Dùng số dư và HSD đã kiểm tra sau booking này
        </Checkbox>
        {anchor && line.note && (
          <Button
            type="link"
            size="small"
            onClick={() => {
              if (line.note)
                form.setFieldsValue({
                  normal: line.note.normal,
                  refill: line.note.refill,
                  expiry: line.note.expiresOn ? dateText(line.note.expiresOn) : '',
                });
            }}
          >
            Điền từ note để kiểm tra
          </Button>
        )}
        {anchor && (
          <div className="mt-3 grid grid-cols-[1fr_1fr_2fr] gap-2">
            {(['normal', 'refill'] as const).map((field) => (
              <Form.Item
                key={field}
                label={field === 'normal' ? 'Còn N' : 'Còn R'}
                name={field}
                rules={[{ required: true, message: 'Nhập số lượt' }]}
              >
                <InputNumber className="!w-full" min={0} max={999} precision={0} />
              </Form.Item>
            ))}
            <Form.Item
              label="HSD"
              name="expiry"
              rules={[
                {
                  validator: (_, value) =>
                    parseDate(value) ? Promise.resolve() : Promise.reject(new Error('Nhập ngày/tháng/năm')),
                },
              ]}
            >
              <Input placeholder="DD/MM/YYYY" />
            </Form.Item>
          </div>
        )}
        <p className="my-3 text-xs text-[var(--mos-text-secondary)]">
          Xác nhận chỉ áp dụng cho báo cáo đến khi tải lại trang.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          {current && <Button onClick={() => update()}>Bỏ xác nhận</Button>}
          <Button type="primary" htmlType="submit" loading={saving}>
            Tính lại từ đây
          </Button>
        </div>
      </Form>
    </AdaptiveModal>
  );
}
