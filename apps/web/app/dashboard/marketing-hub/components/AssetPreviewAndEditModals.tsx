'use client';

import React, { useEffect, useState } from 'react';
import { Button, Input, Select, Space, message } from 'antd';
import { Download, ExternalLink } from 'lucide-react';
import {
  MARKETING_ASSET_TYPE_LABELS,
  type CcCampaignDto,
  type MarketingAssetType,
  type MarketingCampaignAssetDto,
} from '@mos-lab/shared';
import { AdaptiveModal, AppIcon, StatePanel } from '~/components/ui';
import { apiClient } from '~/lib/api-client';

export function formatAssetBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isPdfAsset(asset: Pick<MarketingCampaignAssetDto, 'mimeType' | 'assetUrl' | 'fileName'>): boolean {
  if (asset.mimeType === 'application/pdf') return true;
  return `${asset.fileName || ''} ${asset.assetUrl || ''}`.toLowerCase().includes('.pdf');
}

export function isImageAsset(asset: Pick<MarketingCampaignAssetDto, 'mimeType' | 'assetUrl' | 'fileName'>): boolean {
  if (asset.mimeType?.startsWith('image/')) return true;
  return /\.(?:png|jpe?g|webp)(?:\?|$)/i.test(`${asset.fileName || ''} ${asset.assetUrl || ''}`);
}

interface AssetPreviewAndEditModalsProps {
  campaigns: CcCampaignDto[];
  previewAsset: MarketingCampaignAssetDto | null;
  editingAsset: MarketingCampaignAssetDto | null;
  onClosePreview: () => void;
  onCloseEdit: () => void;
  onDownload: (asset: MarketingCampaignAssetDto) => Promise<void>;
  onSavedEdit: () => void;
}

export function AssetPreviewAndEditModals({
  campaigns,
  previewAsset,
  editingAsset,
  onClosePreview,
  onCloseEdit,
  onDownload,
  onSavedEdit,
}: AssetPreviewAndEditModalsProps) {
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [editTitle, setEditTitle] = useState('');
  const [editType, setEditType] = useState<MarketingAssetType>('POSTER');
  const [editCampaignId, setEditCampaignId] = useState<number | undefined>(undefined);
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (!previewAsset) {
      setPreviewBlobUrl(null);
      return undefined;
    }
    if (/^https?:\/\//i.test(previewAsset.assetUrl)) {
      setPreviewBlobUrl(previewAsset.assetUrl);
      return undefined;
    }
    setPreviewLoading(true);
    apiClient.marketingHub
      .fetchAssetBlob(previewAsset.assetUrl)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewBlobUrl(objectUrl);
      })
      .catch(() => {
        if (active) message.error('Không thể tải xem trước tệp này.');
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewAsset]);

  useEffect(() => {
    if (!editingAsset) return;
    setEditTitle(editingAsset.title);
    setEditType(editingAsset.assetType);
    setEditCampaignId(editingAsset.campaignId ?? undefined);
    setEditNotes(editingAsset.notes || '');
  }, [editingAsset]);

  const handleSaveEdit = async () => {
    if (!editingAsset || !editTitle.trim()) {
      message.warning('Tên tài liệu không được để trống.');
      return;
    }
    setSavingEdit(true);
    try {
      await apiClient.marketingHub.updateAsset(editingAsset.id, {
        title: editTitle.trim(),
        assetType: editType,
        campaignId: editCampaignId ?? null,
        notes: editNotes.trim() || null,
      });
      onCloseEdit();
      message.success('Đã cập nhật thông tin tệp.');
      onSavedEdit();
    } catch {
      message.error('Không thể cập nhật thông tin tệp.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <>
      <AdaptiveModal
        open={Boolean(previewAsset)}
        onCancel={onClosePreview}
        width={780}
        title={previewAsset ? `Xem trước: ${previewAsset.title}` : 'Xem trước tài liệu'}
        footer={
          previewAsset ? (
            <Space>
              <Button
                icon={<AppIcon icon={Download} size="disclosure" />}
                onClick={() => void onDownload(previewAsset)}
              >
                Tải xuống
              </Button>
              <Button type="primary" onClick={onClosePreview}>
                Đóng
              </Button>
            </Space>
          ) : null
        }
      >
        {previewAsset ? (
          <div className="flex flex-col gap-3">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-3">
              <span>Tệp: {previewAsset.fileName || 'Link ngoài'}</span>
              <span>Dung lượng: {formatAssetBytes(previewAsset.sizeBytes)}</span>
              <span>Loại: {MARKETING_ASSET_TYPE_LABELS[previewAsset.assetType]}</span>
            </div>
            {previewLoading ? (
              <StatePanel kind="loading" title="Đang tải tệp xem trước..." />
            ) : previewBlobUrl && isPdfAsset(previewAsset) ? (
              <iframe
                src={previewBlobUrl}
                title={previewAsset.title}
                className="w-full h-96 rounded-lg border border-slate-200 dark:border-white/10"
              />
            ) : previewBlobUrl && isImageAsset(previewAsset) ? (
              <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100/60 dark:bg-white/[0.02] flex justify-center">
                <img src={previewBlobUrl} alt={previewAsset.title} className="max-h-96 object-contain" />
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-white/10 p-4 text-xs flex items-center justify-between">
                <span className="truncate">{previewAsset.assetUrl}</span>
                <a
                  href={previewAsset.assetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sky-600 dark:text-sky-400 inline-flex items-center gap-1 shrink-0 ml-3"
                >
                  <AppIcon icon={ExternalLink} size="disclosure" /> Mở liên kết
                </a>
              </div>
            )}
          </div>
        ) : null}
      </AdaptiveModal>

      <AdaptiveModal
        open={Boolean(editingAsset)}
        onCancel={onCloseEdit}
        width={520}
        title="Chỉnh sửa thông tin tài liệu"
        footer={
          <Space>
            <Button onClick={onCloseEdit}>Hủy</Button>
            <Button type="primary" loading={savingEdit} onClick={() => void handleSaveEdit()}>
              Lưu thay đổi
            </Button>
          </Space>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Tên hiển thị *</label>
            <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold mb-1">Loại tài liệu</label>
              <Select<MarketingAssetType>
                value={editType}
                onChange={setEditType}
                className="w-full"
                options={Object.entries(MARKETING_ASSET_TYPE_LABELS).map(([k, v]) => ({ value: k, label: v }))}
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Chiến dịch liên kết</label>
              <Select<number>
                allowClear
                value={editCampaignId}
                onChange={setEditCampaignId}
                className="w-full"
                options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Ghi chú</label>
            <Input.TextArea rows={2} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
          </div>
        </div>
      </AdaptiveModal>
    </>
  );
}
