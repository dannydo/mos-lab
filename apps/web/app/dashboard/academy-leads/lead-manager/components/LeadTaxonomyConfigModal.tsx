'use client';

import React from 'react';
import { Button, Input, Select, message } from 'antd';
import { Plus } from 'lucide-react';
import type { AcademyLeadTaxonomyOption, AcademyTaxonomyTone } from '@mos-lab/shared';
import { AdaptiveModal, AppIcon, StatusTag } from '~/components/ui';
import type { StatusType } from '~/components/ui';
import { apiClient } from '~/lib/api-client';

const TONE_TO_STATUS: Record<AcademyTaxonomyTone, StatusType> = {
  default: 'default',
  blue: 'processing',
  purple: 'purple',
  emerald: 'success',
  amber: 'warning',
  rose: 'error',
  cyan: 'cyan',
};

const TONE_OPTIONS: Array<{ value: AcademyTaxonomyTone; label: string }> = [
  { value: 'blue', label: 'Xanh dương' },
  { value: 'purple', label: 'Tím' },
  { value: 'emerald', label: 'Xanh lá' },
  { value: 'amber', label: 'Vàng cam' },
  { value: 'cyan', label: 'Xanh ngọc' },
  { value: 'rose', label: 'Đỏ hồng' },
  { value: 'default', label: 'Trung tính' },
];

export function mapTaxonomyToneToStatus(tone?: string | null): StatusType {
  return TONE_TO_STATUS[(tone as AcademyTaxonomyTone) || 'default'] || 'default';
}

export interface LeadTaxonomyConfigModalProps {
  open: boolean;
  sources: AcademyLeadTaxonomyOption[];
  categories: AcademyLeadTaxonomyOption[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function LeadTaxonomyConfigModal({
  open,
  sources,
  categories,
  onClose,
  onUpdated,
}: LeadTaxonomyConfigModalProps) {
  const [newSourceName, setNewSourceName] = React.useState('');
  const [newSourceTone, setNewSourceTone] = React.useState<AcademyTaxonomyTone>('blue');
  const [newCatName, setNewCatName] = React.useState('');
  const [newCatTone, setNewCatTone] = React.useState<AcademyTaxonomyTone>('purple');
  const [savingKind, setSavingKind] = React.useState<'source' | 'category' | null>(null);

  const handleAddSource = async () => {
    const name = newSourceName.trim();
    if (!name) return;
    setSavingKind('source');
    try {
      await apiClient.academySales.createLeadSource({ name, tone: newSourceTone, sortOrder: sources.length + 1 });
      setNewSourceName('');
      message.success(`Đã thêm nguồn "${name}".`);
      await onUpdated();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Không thể thêm nguồn lead.');
    } finally {
      setSavingKind(null);
    }
  };

  const handleAddCategory = async () => {
    const name = newCatName.trim();
    if (!name) return;
    setSavingKind('category');
    try {
      await apiClient.academySales.createLeadCategory({ name, tone: newCatTone, sortOrder: categories.length + 1 });
      setNewCatName('');
      message.success(`Đã thêm thể loại "${name}".`);
      await onUpdated();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Không thể thêm thể loại lead.');
    } finally {
      setSavingKind(null);
    }
  };

  return (
    <AdaptiveModal
      intent="form"
      open={open}
      onCancel={onClose}
      title="Cài đặt Nguồn & Thể loại Lead"
      zIndex={1050}
      footer={
        <Button type="primary" onClick={onClose}>
          Xong
        </Button>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="font-semibold text-sm mb-2">Danh mục Nguồn ({sources.length})</div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {sources.map((src) => (
              <StatusTag key={src.id} status={mapTaxonomyToneToStatus(src.tone)} label={src.name} />
            ))}
          </div>
          <div className="flex flex-col gap-2">
            <Input
              value={newSourceName}
              onChange={(e) => setNewSourceName(e.target.value)}
              placeholder="Tên nguồn mới (VD: Threads, Seeding...)"
              onPressEnter={() => void handleAddSource()}
            />
            <div className="flex items-center gap-2">
              <Select
                size="small"
                value={newSourceTone}
                onChange={setNewSourceTone}
                options={TONE_OPTIONS}
                className="flex-1"
                getPopupContainer={(n) => n.parentElement || document.body}
              />
              <Button
                size="small"
                type="primary"
                icon={<AppIcon icon={Plus} className="w-3.5 h-3.5" />}
                loading={savingKind === 'source'}
                disabled={!newSourceName.trim()}
                onClick={() => void handleAddSource()}
              >
                Thêm nguồn
              </Button>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="font-semibold text-sm mb-2">Danh mục Thể loại ({categories.length})</div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {categories.map((cat) => (
              <StatusTag key={cat.id} status={mapTaxonomyToneToStatus(cat.tone)} label={cat.name} />
            ))}
          </div>
          <div className="flex flex-col gap-2">
            <Input
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Tên thể loại mới (VD: Học Online, Kèm 1-1...)"
              onPressEnter={() => void handleAddCategory()}
            />
            <div className="flex items-center gap-2">
              <Select
                size="small"
                value={newCatTone}
                onChange={setNewCatTone}
                options={TONE_OPTIONS}
                className="flex-1"
                getPopupContainer={(n) => n.parentElement || document.body}
              />
              <Button
                size="small"
                type="primary"
                icon={<AppIcon icon={Plus} className="w-3.5 h-3.5" />}
                loading={savingKind === 'category'}
                disabled={!newCatName.trim()}
                onClick={() => void handleAddCategory()}
              >
                Thêm thể loại
              </Button>
            </div>
          </div>
        </div>
      </div>
    </AdaptiveModal>
  );
}
