'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Button, DatePicker, Input, InputNumber, Select, Space, message } from 'antd';
import dayjs from 'dayjs';
import { Gift, Handshake, Plus } from 'lucide-react';
import {
  CC_COUNTER_GROUP_LABELS,
  CC_PARTNER_ACTIVITY_LABELS,
  resolveCounterGiftTier,
  type CcCampaignDto,
  type CcCounterCustomerGroup,
  type CcPartnerActivityType,
} from '@mos-lab/shared';
import { AppIcon, EntityFormDrawer, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';

interface CcCampaignLogDrawerProps {
  open: boolean;
  campaign: CcCampaignDto | null;
  onClose: () => void;
  onSaved: () => void;
}

export function CcCampaignLogDrawer({ open, campaign, onClose, onSaved }: CcCampaignLogDrawerProps) {
  const [saving, setSaving] = useState(false);
  const [occurredAt, setOccurredAt] = useState<dayjs.Dayjs | null>(dayjs());
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [invoiceCode, setInvoiceCode] = useState('');
  const [staffName, setStaffName] = useState('');
  const [note, setNote] = useState('');

  // Counter Gift Matrix fields
  const [customerGroup, setCustomerGroup] = useState<CcCounterCustomerGroup>('EXISTING_PACKAGE');
  const [paymentAmount, setPaymentAmount] = useState<number>(5_000_000);

  // Partner Outreach fields
  const [partnerActivityType, setPartnerActivityType] = useState<CcPartnerActivityType>('CUSTOMER_REDEEMED');
  const [reachCount, setReachCount] = useState<number>(0);
  const [conversionCount, setConversionCount] = useState<number>(1);
  const [revenueAmount, setRevenueAmount] = useState<number>(3_000_000);

  useEffect(() => {
    if (!open) return;
    setOccurredAt(dayjs());
    setCustomerName('');
    setCustomerPhone('');
    setInvoiceCode('');
    setStaffName('');
    setNote('');
    setCustomerGroup('EXISTING_PACKAGE');
    setPaymentAmount(5_000_000);
    setPartnerActivityType('CUSTOMER_REDEEMED');
    setReachCount(0);
    setConversionCount(1);
    setRevenueAmount(3_000_000);
  }, [open, campaign?.id]);

  const previewGift = useMemo(() => {
    if (!campaign || campaign.campaignType !== 'COUNTER_GIFT_MATRIX' || !campaign.counterConfig) {
      return null;
    }
    return resolveCounterGiftTier(campaign.counterConfig.tiers, paymentAmount, customerGroup);
  }, [campaign, paymentAmount, customerGroup]);

  const handleSubmit = async () => {
    if (!campaign) return;
    if (!occurredAt) {
      message.error('Vui lòng chọn ngày phát sinh.');
      return;
    }

    if (campaign.campaignType === 'COUNTER_GIFT_MATRIX' && (!paymentAmount || paymentAmount <= 0)) {
      message.error('Giá trị thực thanh toán phải lớn hơn 0đ.');
      return;
    }

    setSaving(true);
    try {
      await apiClient.ccCampaigns.createLog(campaign.id, {
        occurredAt: occurredAt.format('YYYY-MM-DD'),
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        invoiceCode: invoiceCode.trim() || null,
        staffName: staffName.trim() || null,
        note: note.trim() || null,
        ...(campaign.campaignType === 'COUNTER_GIFT_MATRIX'
          ? {
              customerGroup,
              paymentAmount,
            }
          : {
              partnerActivityType,
              reachCount,
              conversionCount,
              revenueAmount,
            }),
      });
      message.success('Đã ghi nhận dữ liệu phát sinh chiến dịch!');
      onSaved();
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      message.error(msg || 'Không thể lưu phát sinh chiến dịch.');
    } finally {
      setSaving(false);
    }
  };

  if (!campaign) return null;

  const isCounter = campaign.campaignType === 'COUNTER_GIFT_MATRIX';

  return (
    <EntityFormDrawer
      open={open}
      onClose={onClose}
      zIndex={1050}
      width={640}
      title={
        <div className="flex items-center gap-2">
          <AppIcon icon={isCounter ? Gift : Handshake} size="action" className="text-amber-500" />
          <span className="font-bold">Nhập phát sinh: {campaign.name}</span>
        </div>
      }
      footer={
        <Space>
          <Button onClick={onClose}>Hủy</Button>
          <Button
            type="primary"
            loading={saving}
            icon={<AppIcon icon={Plus} size="disclosure" />}
            onClick={handleSubmit}
          >
            Ghi nhận phát sinh
          </Button>
        </Space>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Ngày phát sinh *
            </label>
            <DatePicker value={occurredAt} onChange={setOccurredAt} format="DD/MM/YYYY" className="w-full" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              CC phụ trách (tùy chọn)
            </label>
            <Input value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="VD: CC Mai" />
          </div>
        </div>

        {isCounter ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Nhóm khách hàng *
                </label>
                <Select<CcCounterCustomerGroup>
                  value={customerGroup}
                  onChange={(v) => setCustomerGroup(v)}
                  className="w-full"
                  getPopupContainer={(n) => n.parentElement || document.body}
                  options={Object.entries(CC_COUNTER_GROUP_LABELS).map(([k, v]) => ({ value: k, label: v }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Giá trị thực thanh toán (VNĐ) *
                </label>
                <InputNumber
                  min={0}
                  step={500_000}
                  value={paymentAmount}
                  formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '0')}
                  parser={(v) => Number(String(v || '0').replace(/,/g, ''))}
                  onChange={(v) => setPaymentAmount(Number(v || 0))}
                  className="w-full tabular-nums font-bold"
                  addonAfter="đ"
                />
              </div>
            </div>

            {previewGift ? (
              <div className="rounded-xl border border-amber-300/70 dark:border-amber-500/35 bg-amber-50/70 dark:bg-amber-500/10 p-3.5 flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                    Quà tự động khớp theo Ma trận (HIGHEST_TIER_ONLY)
                  </span>
                  <StatusTag
                    status={previewGift.matched ? 'gold' : 'default'}
                    label={
                      previewGift.matched
                        ? `Mốc ${previewGift.matchedThreshold.toLocaleString('vi-VN')}đ`
                        : 'Chưa đạt mốc'
                    }
                  />
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{previewGift.giftSummary}</div>
                {previewGift.matched ? (
                  <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    {previewGift.giftCardTier ? <span>Gift Card: {previewGift.giftCardTier}</span> : null}
                    {previewGift.buddyTicketCount > 0 ? <span>• {previewGift.buddyTicketCount} Duo/Buddy Ticket</span> : null}
                    {previewGift.voucherLabel ? <span>• Voucher {previewGift.voucherLabel}</span> : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Loại hoạt động đối tác *
                </label>
                <Select<CcPartnerActivityType>
                  value={partnerActivityType}
                  onChange={(v) => {
                    setPartnerActivityType(v);
                    if (v === 'EMAIL_SENT' || v === 'POSTER_SENT') {
                      setConversionCount(0);
                      setRevenueAmount(0);
                    }
                  }}
                  className="w-full"
                  getPopupContainer={(n) => n.parentElement || document.body}
                  options={Object.entries(CC_PARTNER_ACTIVITY_LABELS).map(([k, v]) => ({ value: k, label: v }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Doanh thu phát sinh (VNĐ)
                </label>
                <InputNumber
                  min={0}
                  step={500_000}
                  value={revenueAmount}
                  formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '0')}
                  parser={(v) => Number(String(v || '0').replace(/,/g, ''))}
                  onChange={(v) => setRevenueAmount(Number(v || 0))}
                  className="w-full tabular-nums"
                  addonAfter="đ"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Lượt tiếp cận (Reach)
                </label>
                <InputNumber
                  min={0}
                  value={reachCount}
                  onChange={(v) => setReachCount(Number(v || 0))}
                  className="w-full tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Lượt quy đổi (Conversion)
                </label>
                <InputNumber
                  min={0}
                  value={conversionCount}
                  onChange={(v) => setConversionCount(Number(v || 0))}
                  className="w-full tabular-nums"
                />
              </div>
            </div>
          </>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">Tên khách hàng</label>
            <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="VD: Chị Lan Anh" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">SĐT khách</label>
            <Input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="09xx..." />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">Mã hóa đơn</label>
            <Input value={invoiceCode} onChange={(e) => setInvoiceCode(e.target.value)} placeholder="INV-..." />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">Ghi chú</label>
          <Input.TextArea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Chi tiết giao dịch hoặc phản hồi từ đối tác..."
          />
        </div>
      </div>
    </EntityFormDrawer>
  );
}
