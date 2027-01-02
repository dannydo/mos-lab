'use client';

import { useState } from 'react';
import { Button, Checkbox, Form, Popover, Segmented, Typography } from 'antd';
import { ChevronDown, CalendarClock } from 'lucide-react';
import type { CampaignVisitQuery } from '@mos-lab/shared';
import RangeFilterField from '~/components/filters/RangeFilterField';

function visitLabel({ neverVisited, daysSinceLastVisitMin: min, daysSinceLastVisitMax: max }: CampaignVisitQuery) {
  if (neverVisited) return 'Chưa từng đến';
  if (min !== undefined && max !== undefined) return `Chưa tới tiệm: ${min}–${max} ngày`;
  if (min !== undefined) return `Chưa tới tiệm ≥ ${min} ngày`;
  if (max !== undefined) return `Chưa tới tiệm ≤ ${max} ngày`;
  return 'Chưa tới tiệm';
}

interface CampaignVisitFilterProps {
  value: CampaignVisitQuery;
  onChange: (query: CampaignVisitQuery) => void;
}

export function CampaignVisitFilter({ value, onChange }: CampaignVisitFilterProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const {
    daysSinceLastVisitMin: min,
    daysSinceLastVisitMax: max,
    neverVisited,
    daysSinceLastVisitOrder: order,
  } = draft;
  const invalidDays = [min, max].some((days) => days !== undefined && (!Number.isSafeInteger(days) || days < 0));
  const invalid = !neverVisited && (invalidDays || (min !== undefined && max !== undefined && min > max));
  const active =
    value.neverVisited ||
    value.daysSinceLastVisitMin !== undefined ||
    value.daysSinceLastVisitMax !== undefined ||
    value.daysSinceLastVisitOrder;

  function apply(query: CampaignVisitQuery) {
    onChange(query);
    setOpen(false);
  }

  return (
    <Popover
      trigger="click"
      placement="bottomLeft"
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(value);
        setOpen(next);
      }}
      title="Số ngày chưa tới tiệm"
      content={
        <div className="flex w-64 flex-col gap-3">
          <Form layout="vertical" component={false}>
            <RangeFilterField
              minLabel="Tối thiểu (ngày)"
              maxLabel="Tối đa (ngày)"
              minPlaceholder="0"
              maxPlaceholder="VD: 90"
              minValue={min}
              maxValue={max}
              disabled={neverVisited}
              onChangeMin={(days) => setDraft((prev) => ({ ...prev, daysSinceLastVisitMin: days }))}
              onChangeMax={(days) => setDraft((prev) => ({ ...prev, daysSinceLastVisitMax: days }))}
            />
          </Form>
          {invalid && (
            <Typography.Text role="alert" type="danger" className="text-xs">
              {invalidDays ? 'Nhập số ngày nguyên từ 0 trở lên.' : `Số ngày tối đa phải từ ${min} trở lên.`}
            </Typography.Text>
          )}
          <Checkbox
            checked={!!neverVisited}
            onChange={(event) => setDraft({ ...draft, neverVisited: event.target.checked })}
          >
            Chưa từng đến
          </Checkbox>
          <Segmented
            block
            disabled={neverVisited}
            value={order ?? 'default'}
            options={[
              { value: 'default', label: 'Mặc định' },
              { value: 'desc', label: '↓ Giảm' },
              { value: 'asc', label: '↑ Tăng' },
            ]}
            onChange={(next) =>
              setDraft({ ...draft, daysSinceLastVisitOrder: next === 'asc' || next === 'desc' ? next : undefined })
            }
          />
          <div className="flex justify-between gap-2">
            <Button type="text" onClick={() => apply({})}>
              Đặt lại
            </Button>
            <Button
              type="primary"
              disabled={invalid}
              onClick={() => apply(neverVisited ? { neverVisited: true } : draft)}
            >
              Áp dụng
            </Button>
          </div>
        </div>
      }
    >
      <Button
        aria-expanded={open}
        type={active ? 'primary' : 'default'}
        className="max-w-full tabular-nums"
        icon={<CalendarClock className="h-4 w-4" />}
      >
        <span className="truncate">
          {visitLabel(value)}
          {value.daysSinceLastVisitOrder === 'desc' ? ' ↓' : value.daysSinceLastVisitOrder === 'asc' ? ' ↑' : null}
        </span>
        <ChevronDown className="h-3.5 w-3.5" />
      </Button>
    </Popover>
  );
}
