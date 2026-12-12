'use client';

import React, { useState } from 'react';
import { Input, InputNumber, Select, Upload as AntUpload, message } from 'antd';
import { Handshake, Upload } from 'lucide-react';
import {
  CC_PARTNER_EMAIL_STATUS_LABELS,
  type CcPartnerEmailStatus,
  type CcPartnerOutreachConfig,
} from '@mos-lab/shared';
import { AppIcon, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { CcCampaignPosterPreview } from './CcCampaignPosterPreview';

interface CcCampaignPartnerFormSectionProps {
  partner: CcPartnerOutreachConfig;
  setPartner: React.Dispatch<React.SetStateAction<CcPartnerOutreachConfig>>;
}

export function CcCampaignPartnerFormSection({ partner, setPartner }: CcCampaignPartnerFormSectionProps) {
  const [uploadingPoster, setUploadingPoster] = useState(false);

  const handleUploadPosterFile = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      message.error('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      message.error('Dung lượng poster tối đa 5 MB.');
      return;
    }
    setUploadingPoster(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không thể đọc file ảnh.'));
        reader.readAsDataURL(file);
      });
      const res = await apiClient.ccCampaigns.uploadPoster({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        dataBase64,
      });
      setPartner((prev) => ({
        ...prev,
        posterFileName: file.name,
        posterUrl: res.posterUrl,
        posterMimeType: res.mimeType,
        posterSizeBytes: res.sizeBytes,
      }));
      message.success('Đã tải lên poster chiến dịch!');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      message.error(msg || 'Không thể tải lên ảnh poster.');
    } finally {
      setUploadingPoster(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-slate-200 dark:border-white/10 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="font-bold text-sm flex items-center gap-2 text-slate-800 dark:text-slate-100">
          <AppIcon icon={Handshake} size="action" className="text-sky-500" />
          <span>Thông tin Đối tác, Ưu đãi & Trạng thái Email / Poster</span>
        </div>
        <StatusTag
          status={partner.emailStatus === 'CONFIRMED' || partner.emailStatus === 'SENT' ? 'success' : 'warning'}
          label={CC_PARTNER_EMAIL_STATUS_LABELS[partner.emailStatus]}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">Tên đối tác *</label>
          <Input
            value={partner.partnerName}
            onChange={(e) => setPartner((p) => ({ ...p, partnerName: e.target.value }))}
            placeholder="VD: IKONIC"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Mã ưu đãi (Promo Code)
          </label>
          <Input
            value={partner.promoCode || ''}
            onChange={(e) => setPartner((p) => ({ ...p, promoCode: e.target.value }))}
            placeholder="VD: IKONIC40"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            % Giảm giá (nếu có)
          </label>
          <InputNumber
            min={0}
            max={100}
            value={partner.discountPercent ?? undefined}
            onChange={(v) => setPartner((p) => ({ ...p, discountPercent: v ?? null }))}
            className="w-full tabular-nums"
            addonAfter="%"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Mức ưu đãi chi tiết *
          </label>
          <Input
            value={partner.offerSummary}
            onChange={(e) => setPartner((p) => ({ ...p, offerSummary: e.target.value }))}
            placeholder="VD: Giảm 40% cho toàn bộ khách hàng & nhân sự IKONIC"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Trạng thái gửi mail đối tác
          </label>
          <Select<CcPartnerEmailStatus>
            value={partner.emailStatus}
            onChange={(val) => setPartner((p) => ({ ...p, emailStatus: val }))}
            className="w-full"
            getPopupContainer={(n) => n.parentElement || document.body}
            options={Object.entries(CC_PARTNER_EMAIL_STATUS_LABELS).map(([k, v]) => ({ value: k, label: v }))}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Tiêu đề Email gửi đối tác
          </label>
          <Input
            value={partner.emailSubject || ''}
            onChange={(e) => setPartner((p) => ({ ...p, emailSubject: e.target.value }))}
            placeholder="Tiêu đề thư mời hợp tác..."
          />
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mt-1">
            Nội dung / Thông điệp gửi đối tác
          </label>
          <Input.TextArea
            rows={5}
            value={partner.emailContent || ''}
            onChange={(e) => setPartner((p) => ({ ...p, emailContent: e.target.value }))}
            placeholder="Nội dung email giới thiệu ưu đãi, hướng dẫn quy đổi..."
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Poster / Ấn phẩm đính kèm
            </label>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {uploadingPoster ? 'Đang tải lên...' : 'Kéo thả hoặc chọn file ≤ 5 MB'}
            </span>
          </div>
          <AntUpload.Dragger
            accept="image/jpeg,image/png,image/webp"
            showUploadList={false}
            disabled={uploadingPoster}
            customRequest={async (opts) => {
              await handleUploadPosterFile(opts.file as File);
              opts.onSuccess?.({});
            }}
          >
            <div className="flex items-center justify-center gap-2 py-1 text-xs text-slate-700 dark:text-slate-200">
              <AppIcon icon={Upload} size="disclosure" className="text-amber-500" />
              <span>Kéo thả poster (PNG/JPG/WebP) vào đây hoặc nhấn để chọn</span>
            </div>
          </AntUpload.Dragger>
          <Input
            value={partner.posterUrl || ''}
            onChange={(e) => setPartner((p) => ({ ...p, posterUrl: e.target.value }))}
            placeholder="Hoặc dán URL poster (Canva / Drive / CDN)..."
          />
          <CcCampaignPosterPreview posterUrl={partner.posterUrl} posterFileName={partner.posterFileName} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Target Tiếp cận (lượt)
          </label>
          <InputNumber
            min={0}
            value={partner.targetReach}
            onChange={(v) => setPartner((p) => ({ ...p, targetReach: Number(v || 0) }))}
            className="w-full tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Target Quy đổi (khách)
          </label>
          <InputNumber
            min={0}
            value={partner.targetConversions}
            onChange={(v) => setPartner((p) => ({ ...p, targetConversions: Number(v || 0) }))}
            className="w-full tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Target Doanh thu (VNĐ)
          </label>
          <InputNumber
            min={0}
            step={5_000_000}
            value={partner.targetRevenue}
            formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '0')}
            parser={(v) => Number(String(v || '0').replace(/,/g, ''))}
            onChange={(v) => setPartner((p) => ({ ...p, targetRevenue: Number(v || 0) }))}
            className="w-full tabular-nums"
            addonAfter="đ"
          />
        </div>
      </div>
    </div>
  );
}
