'use client';

import React, { useEffect, useState } from 'react';
import { Button, DatePicker, Input, Select, Space, message } from 'antd';
import dayjs from 'dayjs';
import { Gift, Handshake, Save, Sparkles } from 'lucide-react';
import {
  CC_CAMPAIGN_STATUS_LABELS,
  CC_CAMPAIGN_TYPE_LABELS,
  DEFAULT_PARTNER_IKONIC_PRESET,
  DEFAULT_PROJECT_OWNER_NAME,
  DEFAULT_WINGS_CHRISTMAS_PRESET,
  validateCounterGiftTiers,
  type CcCampaignDto,
  type CcCampaignStatus,
  type CcCampaignTemplateDto,
  type CcCampaignType,
  type CcCounterGiftMatrixConfig,
  type CcPartnerOutreachConfig,
  type CreateCcCampaignDto,
} from '@mos-lab/shared';
import { AppIcon, EntityFormDrawer } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { CcCampaignCounterMatrixSection } from './CcCampaignCounterMatrixSection';
import { CcCampaignPartnerFormSection } from './CcCampaignPartnerFormSection';
import { CcCampaignPlanV11Fields, type CcCampaignPlanV11State } from './CcCampaignPlanV11Fields';

interface CcCampaignPlanDrawerProps {
  open: boolean;
  editingCampaign: CcCampaignDto | null;
  initialType: CcCampaignType;
  onClose: () => void;
  onSaved: () => void;
}

export function CcCampaignPlanDrawer({
  open,
  editingCampaign,
  initialType,
  onClose,
  onSaved,
}: CcCampaignPlanDrawerProps) {
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [campaignType, setCampaignType] = useState<CcCampaignType>(initialType);
  const [status, setStatus] = useState<CcCampaignStatus>('ACTIVE');
  const [startDate, setStartDate] = useState<dayjs.Dayjs | null>(dayjs().startOf('month'));
  const [endDate, setEndDate] = useState<dayjs.Dayjs | null>(dayjs().endOf('month'));
  const [description, setDescription] = useState('');

  const [partner, setPartner] = useState<CcPartnerOutreachConfig>(DEFAULT_PARTNER_IKONIC_PRESET);
  const [counter, setCounter] = useState<CcCounterGiftMatrixConfig>(DEFAULT_WINGS_CHRISTMAS_PRESET);
  const [v11, setV11] = useState<CcCampaignPlanV11State>({
    templateId: null,
    partnerId: null,
    lifecycleStage: 'PLANNING',
    healthStatus: 'ON_TRACK',
    ownerName: DEFAULT_PROJECT_OWNER_NAME,
    businessGoal: '',
    targetAudience: '',
    branchCodes: [],
    channels: ['Quầy Salon (CC)'],
    budgetPlanned: 0,
  });

  useEffect(() => {
    if (!open) return;
    if (editingCampaign) {
      setName(editingCampaign.name);
      setCode(editingCampaign.code);
      setCampaignType(editingCampaign.campaignType);
      setStatus(editingCampaign.status);
      setStartDate(editingCampaign.startDate ? dayjs(editingCampaign.startDate) : null);
      setEndDate(editingCampaign.endDate ? dayjs(editingCampaign.endDate) : null);
      setDescription(editingCampaign.description || '');
      setPartner(editingCampaign.partnerConfig || DEFAULT_PARTNER_IKONIC_PRESET);
      setCounter(editingCampaign.counterConfig || DEFAULT_WINGS_CHRISTMAS_PRESET);
      setV11({
        templateId: editingCampaign.templateId ?? null,
        partnerId: editingCampaign.partnerId ?? null,
        lifecycleStage: editingCampaign.lifecycleStage || 'PLANNING',
        healthStatus: editingCampaign.healthStatus || 'ON_TRACK',
        ownerName: editingCampaign.ownerName || DEFAULT_PROJECT_OWNER_NAME,
        businessGoal: editingCampaign.businessGoal || '',
        targetAudience: editingCampaign.targetAudience || '',
        branchCodes: editingCampaign.branchCodes || [],
        channels: editingCampaign.channels || [],
        budgetPlanned: editingCampaign.budgetPlanned || 0,
      });
      return;
    }

    setCode('');
    setCampaignType(initialType);
    setStatus('DRAFT');
    setStartDate(dayjs().startOf('month'));
    setEndDate(dayjs().endOf('month'));
    setDescription('');
    setV11({
      templateId: null,
      partnerId: null,
      lifecycleStage: 'PLANNING',
      healthStatus: 'ON_TRACK',
      ownerName: DEFAULT_PROJECT_OWNER_NAME,
      businessGoal: '',
      targetAudience: '',
      branchCodes: ['ALL'],
      channels: [initialType === 'COUNTER_GIFT_MATRIX' ? 'Quầy Salon (CC)' : 'Đối tác bên ngoài'],
      budgetPlanned: 0,
    });
    if (initialType === 'COUNTER_GIFT_MATRIX') {
      setName(`THÁNG ${dayjs().format('MM')} – WINGS CAMPAIGN`);
      setCounter(DEFAULT_WINGS_CHRISTMAS_PRESET);
    } else {
      setName('Chiến dịch Đối tác IKONIC – Ưu đãi 40%');
      setPartner(DEFAULT_PARTNER_IKONIC_PRESET);
    }
  }, [open, editingCampaign, initialType]);

  const handleApplyTemplate = (tpl: CcCampaignTemplateDto) => {
    setCampaignType(tpl.campaignType);
    if (!editingCampaign && !name.trim()) {
      setName(tpl.name);
    }
    if (tpl.defaultCounterConfig) {
      setCounter(tpl.defaultCounterConfig);
    }
    if (tpl.defaultPartnerConfig) {
      setPartner(tpl.defaultPartnerConfig);
    }
    if (!v11.businessGoal.trim() && tpl.description) {
      setV11((prev) => ({ ...prev, businessGoal: tpl.description || '', templateId: tpl.id }));
    }
  };

  const handleSubmit = async () => {
    if (!name.trim()) {
      message.error('Vui lòng nhập tên chiến dịch.');
      return;
    }
    if (campaignType !== 'COUNTER_GIFT_MATRIX') {
      if (!partner.partnerName.trim() || !partner.offerSummary.trim()) {
        message.error('Vui lòng nhập tên đối tác / chiến dịch và nội dung ưu đãi.');
        return;
      }
    } else {
      const errs = validateCounterGiftTiers(counter.tiers);
      if (errs.length > 0) {
        message.error(errs[0]);
        return;
      }
    }

    const payload: CreateCcCampaignDto = {
      code: code.trim() || undefined,
      name: name.trim(),
      campaignType,
      status,
      periodMonth: startDate ? startDate.format('YYYY-MM') : dayjs().format('YYYY-MM'),
      startDate: startDate ? startDate.format('YYYY-MM-DD') : null,
      endDate: endDate ? endDate.format('YYYY-MM-DD') : null,
      description: description.trim() || null,
      partnerConfig: campaignType !== 'COUNTER_GIFT_MATRIX' ? partner : null,
      counterConfig: campaignType === 'COUNTER_GIFT_MATRIX' ? counter : null,
      templateId: v11.templateId,
      partnerId: v11.partnerId,
      lifecycleStage: v11.lifecycleStage,
      healthStatus: v11.healthStatus,
      ownerName: v11.ownerName.trim() || DEFAULT_PROJECT_OWNER_NAME,
      businessGoal: v11.businessGoal.trim() || null,
      targetAudience: v11.targetAudience.trim() || null,
      branchCodes: v11.branchCodes,
      channels: v11.channels,
      budgetPlanned: v11.budgetPlanned,
    };

    setSaving(true);
    try {
      if (editingCampaign) {
        await apiClient.ccCampaigns.update(editingCampaign.id, payload);
        message.success('Đã cập nhật Plan chiến dịch CC!');
      } else {
        await apiClient.ccCampaigns.create(payload);
        message.success('Đã tạo Plan chiến dịch CC mới!');
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      message.error(msg || 'Không thể lưu Plan chiến dịch.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <EntityFormDrawer
      open={open}
      onClose={onClose}
      zIndex={1050}
      width={920}
      title={
        <div className="flex items-center gap-2">
          <AppIcon
            icon={campaignType === 'COUNTER_GIFT_MATRIX' ? Gift : Handshake}
            size="action"
            className="text-amber-500"
          />
          <span className="font-bold">
            {editingCampaign ? `Cập nhật Plan: ${editingCampaign.name}` : 'Lập Plan Chiến dịch CC Mới'}
          </span>
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-2">
            {!editingCampaign && campaignType === 'COUNTER_GIFT_MATRIX' ? (
              <Button
                size="small"
                icon={<AppIcon icon={Sparkles} size="disclosure" />}
                onClick={() => {
                  setName('THÁNG 12 – WINGS CHRISTMAS');
                  setCounter(DEFAULT_WINGS_CHRISTMAS_PRESET);
                }}
              >
                Nạp mẫu Wings Christmas
              </Button>
            ) : null}
            {!editingCampaign && campaignType === 'PARTNER_OUTREACH' ? (
              <Button
                size="small"
                icon={<AppIcon icon={Sparkles} size="disclosure" />}
                onClick={() => {
                  setName('Đối tác IKONIC – Ưu đãi 40%');
                  setPartner(DEFAULT_PARTNER_IKONIC_PRESET);
                }}
              >
                Nạp mẫu Đối tác IKONIC
              </Button>
            ) : null}
          </div>
          <Space>
            <Button onClick={onClose}>Hủy</Button>
            <Button
              type="primary"
              loading={saving}
              icon={<AppIcon icon={Save} size="disclosure" />}
              onClick={handleSubmit}
            >
              {editingCampaign ? 'Lưu thay đổi Plan' : 'Tạo Chiến dịch'}
            </Button>
          </Space>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-white/10 p-4 bg-slate-50/60 dark:bg-white/[0.02]">
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Tên chiến dịch *
            </label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: THÁNG 12 – WINGS CHRISTMAS" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                Loại chiến dịch
              </label>
              <Select
                value={campaignType}
                disabled={Boolean(editingCampaign)}
                onChange={(val) => setCampaignType(val)}
                className="w-full"
                getPopupContainer={(n) => n.parentElement || document.body}
                options={Object.entries(CC_CAMPAIGN_TYPE_LABELS).map(([k, v]) => ({ value: k, label: v }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">Trạng thái</label>
              <Select
                value={status}
                onChange={(val) => setStatus(val)}
                className="w-full"
                getPopupContainer={(n) => n.parentElement || document.body}
                options={Object.entries(CC_CAMPAIGN_STATUS_LABELS).map(([k, v]) => ({ value: k, label: v }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">Từ ngày</label>
              <DatePicker value={startDate} onChange={setStartDate} format="DD/MM/YYYY" className="w-full" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">Đến ngày</label>
              <DatePicker value={endDate} onChange={setEndDate} format="DD/MM/YYYY" className="w-full" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Mã chiến dịch (tự sinh nếu trống)
            </label>
            <Input
              value={code}
              disabled={Boolean(editingCampaign)}
              onChange={(e) => setCode(e.target.value)}
              placeholder="VD: DEC-XMAS-2026"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Mô tả / Ghi chú Plan
            </label>
            <Input.TextArea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mục tiêu và phạm vi triển khai chiến dịch..."
            />
          </div>
        </div>

        <CcCampaignPlanV11Fields
          open={open}
          isEditing={Boolean(editingCampaign)}
          campaignType={campaignType}
          value={v11}
          onChange={setV11}
          onApplyTemplate={handleApplyTemplate}
        />

        {campaignType !== 'COUNTER_GIFT_MATRIX' ? (
          <CcCampaignPartnerFormSection partner={partner} setPartner={setPartner} />
        ) : (
          <CcCampaignCounterMatrixSection counter={counter} setCounter={setCounter} />
        )}
      </div>
    </EntityFormDrawer>
  );
}
