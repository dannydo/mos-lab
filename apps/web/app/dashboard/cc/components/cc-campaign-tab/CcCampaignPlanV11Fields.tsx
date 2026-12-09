'use client';

import React, { useEffect, useState } from 'react';
import { Input, InputNumber, Select } from 'antd';
import {
  DEFAULT_PROJECT_OWNER_NAME,
  MARKETING_CHANNEL_OPTIONS,
  MARKETING_HEALTH_LABELS,
  MARKETING_LIFECYCLE_LABELS,
  type CcCampaignTemplateDto,
  type CcCampaignType,
  type MarketingCampaignHealth,
  type MarketingCampaignLifecycleStage,
  type MarketingPartnerDto,
} from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';

const BRANCH_OPTIONS = ['Q1', 'Q3', 'Q7', 'PN', 'BT', 'GV', 'ALL'].map((b) => ({
  value: b,
  label: b === 'ALL' ? 'Toàn hệ thống' : `Chi nhánh ${b}`,
}));

export interface CcCampaignPlanV11State {
  templateId: number | null;
  partnerId: number | null;
  lifecycleStage: MarketingCampaignLifecycleStage;
  healthStatus: MarketingCampaignHealth;
  ownerName: string;
  businessGoal: string;
  targetAudience: string;
  branchCodes: string[];
  channels: string[];
  budgetPlanned: number;
}

interface CcCampaignPlanV11FieldsProps {
  open: boolean;
  isEditing: boolean;
  campaignType: CcCampaignType;
  value: CcCampaignPlanV11State;
  onChange: (next: CcCampaignPlanV11State) => void;
  onApplyTemplate?: (tpl: CcCampaignTemplateDto) => void;
}

export function CcCampaignPlanV11Fields({
  open,
  isEditing,
  campaignType,
  value,
  onChange,
  onApplyTemplate,
}: CcCampaignPlanV11FieldsProps) {
  const [templates, setTemplates] = useState<CcCampaignTemplateDto[]>([]);
  const [partners, setPartners] = useState<MarketingPartnerDto[]>([]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([
      apiClient.marketingHub.listTemplates().catch(() => ({ templates: [] })),
      apiClient.marketingHub.listPartners().catch(() => ({ partners: [] })),
    ]).then(([tplRes, partnerRes]) => {
      if (!active) return;
      setTemplates(tplRes.templates || []);
      setPartners(partnerRes.partners || []);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const handleSelectTemplate = (templateId: number | null) => {
    const found = templates.find((t) => t.id === templateId) || null;
    onChange({ ...value, templateId });
    if (found && onApplyTemplate) {
      onApplyTemplate(found);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-white/10 p-4 bg-white/70 dark:bg-white/[0.02]">
      {!isEditing ? (
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Template chiến dịch (V1.1)
          </label>
          <Select<number>
            allowClear
            value={value.templateId ?? undefined}
            onChange={(val) => handleSelectTemplate(val ?? null)}
            placeholder="Chọn mẫu chiến dịch để nạp cấu hình & checklist..."
            className="w-full"
            getPopupContainer={(n) => n.parentElement || document.body}
            options={templates.map((t) => ({ value: t.id, label: t.name }))}
          />
        </div>
      ) : (
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Lifecycle (Vòng đời chiến dịch)
          </label>
          <Select<MarketingCampaignLifecycleStage>
            value={value.lifecycleStage}
            onChange={(lifecycleStage) => onChange({ ...value, lifecycleStage })}
            className="w-full"
            getPopupContainer={(n) => n.parentElement || document.body}
            options={Object.entries(MARKETING_LIFECYCLE_LABELS).map(([k, v]) => ({ value: k, label: v }))}
          />
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
          {campaignType === 'PARTNER_OUTREACH' ? 'Hồ sơ Đối tác (Partnership Hub)' : 'Đối tác liên kết (tuỳ chọn)'}
        </label>
        <Select<number>
          allowClear
          showSearch
          optionFilterProp="label"
          value={value.partnerId ?? undefined}
          onChange={(val) => onChange({ ...value, partnerId: val ?? null })}
          placeholder="Chọn đối tác đã tách hoặc tự tạo từ tên đối tác..."
          className="w-full"
          getPopupContainer={(n) => n.parentElement || document.body}
          options={partners.map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }))}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Campaign Owner
          </label>
          <Input
            value={value.ownerName}
            onChange={(e) => onChange({ ...value, ownerName: e.target.value })}
            placeholder={DEFAULT_PROJECT_OWNER_NAME}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Sức khỏe (Health)
          </label>
          <Select<MarketingCampaignHealth>
            value={value.healthStatus}
            onChange={(healthStatus) => onChange({ ...value, healthStatus })}
            className="w-full"
            getPopupContainer={(n) => n.parentElement || document.body}
            options={Object.entries(MARKETING_HEALTH_LABELS).map(([k, v]) => ({ value: k, label: v }))}
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
          Ngân sách dự kiến (VNĐ)
        </label>
        <InputNumber
          value={value.budgetPlanned}
          min={0}
          step={1_000_000}
          className="w-full"
          formatter={(v) => `${v ?? 0}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
          parser={(v) => Number((v || '0').replace(/\./g, ''))}
          onChange={(val) => onChange({ ...value, budgetPlanned: Number(val || 0) })}
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
          Chi nhánh triển khai
        </label>
        <Select<string[]>
          mode="multiple"
          value={value.branchCodes}
          onChange={(branchCodes) => onChange({ ...value, branchCodes })}
          placeholder="Chọn chi nhánh áp dụng..."
          className="w-full"
          getPopupContainer={(n) => n.parentElement || document.body}
          options={BRANCH_OPTIONS}
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
          Kênh triển khai
        </label>
        <Select<string[]>
          mode="tags"
          value={value.channels}
          onChange={(channels) => onChange({ ...value, channels })}
          placeholder="Quầy Salon (CC), Zalo OA, Email..."
          className="w-full"
          getPopupContainer={(n) => n.parentElement || document.body}
          options={MARKETING_CHANNEL_OPTIONS.map((ch) => ({ value: ch, label: ch }))}
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
          Mục tiêu kinh doanh (Business Goal)
        </label>
        <Input
          value={value.businessGoal}
          onChange={(e) => onChange({ ...value, businessGoal: e.target.value })}
          placeholder="VD: Đạt 1.3 tỷ mở gói Noel, 15% khách lẻ nâng hạng"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
          Đối tượng khách hàng mục tiêu
        </label>
        <Input
          value={value.targetAudience}
          onChange={(e) => onChange({ ...value, targetAudience: e.target.value })}
          placeholder="VD: Khách còn gói renew sớm & Khách lẻ chưa mở gói"
        />
      </div>
    </div>
  );
}
