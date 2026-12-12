'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Input, Popconfirm, Segmented, Select, Space, Upload, message } from 'antd';
import type { UploadProps } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import {
  Download,
  Edit3,
  Eye,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Plus,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  MARKETING_ASSET_APPROVAL_LABELS,
  MARKETING_ASSET_TYPE_LABELS,
  type CcCampaignDto,
  type MarketingAssetApprovalStatus,
  type MarketingAssetType,
  type MarketingCampaignAssetDto,
  type MarketingPartnerDto,
} from '@mos-lab/shared';
import { AppIcon, CollapsibleSearchField, DataTable, SectionCard, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { CcCampaignPosterPreview } from '../../cc/components/cc-campaign-tab/CcCampaignPosterPreview';
import { AssetPreviewAndEditModals, formatAssetBytes, isImageAsset, isPdfAsset } from './AssetPreviewAndEditModals';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_SET = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

interface AssetFileManagerSectionProps {
  campaigns: CcCampaignDto[];
  partners?: MarketingPartnerDto[];
  fixedCampaignId?: number;
  fixedPartnerId?: number | null;
  initialAssets?: MarketingCampaignAssetDto[];
  onChanged?: () => void;
}

export function AssetFileManagerSection({
  campaigns,
  partners = [],
  fixedCampaignId,
  fixedPartnerId = null,
  initialAssets,
  onChanged,
}: AssetFileManagerSectionProps) {
  const [loading, setLoading] = useState(false);
  const [assets, setAssets] = useState<MarketingCampaignAssetDto[]>(initialAssets || []);
  const [inputMode, setInputMode] = useState<'upload' | 'url'>('upload');

  const [campaignId, setCampaignId] = useState<number | undefined>(fixedCampaignId ?? campaigns[0]?.id);
  const [partnerId, setPartnerId] = useState<number | undefined>(fixedPartnerId ?? undefined);
  const [assetType, setAssetType] = useState<MarketingAssetType>('POSTER');
  const [customTitle, setCustomTitle] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [uploadingCount, setUploadingCount] = useState(0);

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterApproval, setFilterApproval] = useState<string>('ALL');
  const [filterCampaignId, setFilterCampaignId] = useState<number | undefined>(fixedCampaignId);

  const [previewAsset, setPreviewAsset] = useState<MarketingCampaignAssetDto | null>(null);
  const [editingAsset, setEditingAsset] = useState<MarketingCampaignAssetDto | null>(null);

  useEffect(() => {
    if (fixedCampaignId) {
      setCampaignId(fixedCampaignId);
      setFilterCampaignId(fixedCampaignId);
    }
  }, [fixedCampaignId]);

  useEffect(() => {
    if (initialAssets) {
      setAssets(initialAssets);
    }
  }, [initialAssets]);

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.marketingHub.listAssets(
        fixedCampaignId ? { campaignId: fixedCampaignId } : undefined
      );
      setAssets(res.assets || []);
    } catch {
      message.error('Không thể tải danh sách tệp Asset Library.');
    } finally {
      setLoading(false);
    }
  }, [fixedCampaignId]);

  useEffect(() => {
    if (!initialAssets) {
      void fetchAssets();
    }
  }, [initialAssets, fetchAssets]);

  const notifySync = () => {
    void fetchAssets();
    onChanged?.();
  };

  const handleUploadFile = async (file: File) => {
    if (!ALLOWED_MIME_SET.has(file.type)) {
      message.error(`Tệp "${file.name}" không hợp lệ. Chỉ hỗ trợ JPG, PNG, WebP hoặc PDF.`);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      message.error(`Tệp "${file.name}" vượt quá giới hạn 10 MB.`);
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    if (customTitle.trim()) formData.append('title', customTitle.trim());
    formData.append('assetType', assetType);
    if (campaignId) formData.append('campaignId', String(campaignId));
    if (partnerId) formData.append('partnerId', String(partnerId));

    setUploadingCount((c) => c + 1);
    try {
      await apiClient.marketingHub.uploadAsset(formData);
      setCustomTitle('');
      message.success(`Đã tải lên "${file.name}" thành công!`);
      notifySync();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      message.error(msg || `Tải lên "${file.name}" thất bại.`);
    } finally {
      setUploadingCount((c) => Math.max(0, c - 1));
    }
  };

  const draggerProps: UploadProps = {
    name: 'file',
    multiple: true,
    showUploadList: false,
    accept: '.png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf',
    customRequest: async (options) => {
      const file = options.file as File;
      await handleUploadFile(file);
      options.onSuccess?.({});
    },
  };

  const handleAddManualUrl = async () => {
    if (!customTitle.trim() || !manualUrl.trim()) {
      message.warning('Nhập tên tài liệu và đường dẫn URL.');
      return;
    }
    try {
      await apiClient.marketingHub.createAsset({
        campaignId: campaignId ?? null,
        partnerId: partnerId ?? null,
        title: customTitle.trim(),
        assetType,
        assetUrl: manualUrl.trim(),
      });
      setCustomTitle('');
      setManualUrl('');
      message.success('Đã gắn liên kết tài liệu vào Asset Library.');
      notifySync();
    } catch {
      message.error('Không thể thêm liên kết tài liệu.');
    }
  };

  const handleDownload = async (row: MarketingCampaignAssetDto) => {
    if (/^https?:\/\//i.test(row.assetUrl)) {
      window.open(row.assetUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      const dlUrl = `${row.assetUrl}${row.assetUrl.includes('?') ? '&' : '?'}download=1`;
      const blob = await apiClient.marketingHub.fetchAssetBlob(dlUrl);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = row.fileName || `${row.title}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      message.error('Không thể tải xuống tệp.');
    }
  };

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (filterType !== 'ALL' && a.assetType !== filterType) return false;
      if (filterApproval !== 'ALL' && a.approvalStatus !== filterApproval) return false;
      if (!fixedCampaignId && filterCampaignId && a.campaignId !== filterCampaignId) return false;
      if (q) {
        const hay = `${a.title} ${a.fileName || ''} ${a.campaignName || ''} ${a.partnerName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assets, search, filterType, filterApproval, filterCampaignId, fixedCampaignId]);

  const columns: ColumnsType<MarketingCampaignAssetDto> = [
    {
      title: 'Tệp / Tài liệu',
      dataIndex: 'title',
      key: 'title',
      render: (val: string, row) => {
        const isImg = isImageAsset(row);
        const isPdf = isPdfAsset(row);
        return (
          <div className="flex items-center gap-3">
            {isImg && row.assetUrl.startsWith('/cc/campaigns/posters/') ? (
              <div className="w-12 h-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-white/10">
                <CcCampaignPosterPreview posterUrl={row.assetUrl} className="border-0 rounded-none h-full" />
              </div>
            ) : (
              <div className="w-10 h-10 shrink-0 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-white/[0.04] flex items-center justify-center">
                <AppIcon
                  icon={isPdf ? FileText : isImg ? ImageIcon : Link2}
                  size="sm"
                  className={isPdf ? 'text-rose-500' : isImg ? 'text-amber-500' : 'text-sky-500'}
                />
              </div>
            )}
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{val}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {row.fileName || row.assetUrl}
                {row.sizeBytes ? ` · ${formatAssetBytes(row.sizeBytes)}` : ''}
              </div>
            </div>
          </div>
        );
      },
    },
    ...(!fixedCampaignId
      ? [
          {
            title: 'Chiến dịch / Đối tác',
            key: 'owner',
            width: 190,
            render: (_: unknown, row: MarketingCampaignAssetDto) => (
              <span className="text-xs text-slate-700 dark:text-slate-300">
                {row.campaignName || row.partnerName || 'Dùng chung'}
              </span>
            ),
          },
        ]
      : []),
    {
      title: 'Phân loại',
      dataIndex: 'assetType',
      key: 'assetType',
      width: 150,
      render: (t: MarketingAssetType) => <StatusTag status="default" label={MARKETING_ASSET_TYPE_LABELS[t]} />,
    },
    {
      title: 'Duyệt nội dung',
      dataIndex: 'approvalStatus',
      key: 'approvalStatus',
      width: 150,
      render: (st: MarketingAssetApprovalStatus, row) => (
        <Select<MarketingAssetApprovalStatus>
          size="small"
          value={st}
          className="w-36"
          onChange={async (next) => {
            await apiClient.marketingHub.updateAssetApproval(row.id, next);
            notifySync();
          }}
          options={Object.entries(MARKETING_ASSET_APPROVAL_LABELS).map(([k, v]) => ({ value: k, label: v }))}
        />
      ),
    },
    {
      title: 'Cập nhật',
      key: 'updated',
      width: 130,
      render: (_, row) => (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          <div>{row.uploadedByName || 'admin'}</div>
          <div className="tabular-nums">{dayjs(row.createdAt).format('DD/MM HH:mm')}</div>
        </div>
      ),
    },
    {
      title: 'Quản lý file',
      key: 'actions',
      width: 170,
      render: (_, row) => (
        <Space size="small">
          <Button
            size="small"
            title="Xem trước"
            icon={<AppIcon icon={Eye} size="disclosure" />}
            onClick={() => setPreviewAsset(row)}
          />
          <Button
            size="small"
            title="Đổi tên / Chỉnh sửa"
            icon={<AppIcon icon={Edit3} size="disclosure" />}
            onClick={() => setEditingAsset(row)}
          />
          <Button
            size="small"
            title="Tải xuống"
            icon={<AppIcon icon={Download} size="disclosure" />}
            onClick={() => void handleDownload(row)}
          />
          <Popconfirm
            title="Xóa tệp tài liệu này?"
            onConfirm={async () => {
              await apiClient.marketingHub.deleteAsset(row.id);
              message.success('Đã xóa tài liệu.');
              notifySync();
            }}
          >
            <Button size="small" danger title="Xóa" icon={<AppIcon icon={Trash2} size="disclosure" />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <SectionCard bodyPadding="14px 16px">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <AppIcon icon={FolderOpen} size="disclosure" className="text-amber-500" />
              <span>Tải lên & Quản lý Tài liệu (Poster, Brief, PDF thể lệ)</span>
            </div>
            <Segmented
              size="small"
              value={inputMode}
              onChange={(v) => setInputMode(v as 'upload' | 'url')}
              options={[
                { label: 'Kéo thả / Tải file', value: 'upload' },
                { label: 'Gắn Link URL ngoài', value: 'url' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
            {!fixedCampaignId ? (
              <Select<number>
                allowClear
                className="md:col-span-3"
                value={campaignId}
                onChange={setCampaignId}
                placeholder="Gắn vào chiến dịch..."
                options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
              />
            ) : null}
            {partners.length > 0 && !fixedPartnerId ? (
              <Select<number>
                allowClear
                className="md:col-span-3"
                value={partnerId}
                onChange={setPartnerId}
                placeholder="Gắn đối tác (tuỳ chọn)..."
                options={partners.map((p) => ({ value: p.id, label: p.name }))}
              />
            ) : null}
            <Select<MarketingAssetType>
              className="md:col-span-3"
              value={assetType}
              onChange={setAssetType}
              options={Object.entries(MARKETING_ASSET_TYPE_LABELS).map(([k, v]) => ({ value: k, label: v }))}
            />
            <Input
              className={fixedCampaignId ? 'md:col-span-6' : 'md:col-span-3'}
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={
                inputMode === 'upload' ? 'Tên hiển thị (để trống = lấy tên file)...' : 'Tên tài liệu / Poster *'
              }
            />
          </div>

          {inputMode === 'upload' ? (
            <Upload.Dragger {...draggerProps} className="rounded-xl">
              <div className="flex flex-col items-center justify-center py-2 gap-1.5">
                <AppIcon icon={UploadCloud} size="lg" className="text-amber-500" />
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {uploadingCount > 0
                    ? `Đang tải lên ${uploadingCount} tệp...`
                    : 'Kéo thả tệp vào đây hoặc nhấn để chọn từ máy tính'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Hỗ trợ PNG, JPG, WebP và PDF (tối đa 10 MB / tệp, có thể kéo thả nhiều file cùng lúc)
                </div>
              </div>
            </Upload.Dragger>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
              <Input
                className="md:col-span-10"
                value={manualUrl}
                onChange={(e) => setManualUrl(e.target.value)}
                placeholder="https://canva.com/... hoặc link Google Drive / CDN..."
              />
              <Button
                className="md:col-span-2"
                type="primary"
                icon={<AppIcon icon={Plus} size="disclosure" />}
                onClick={() => void handleAddManualUrl()}
              >
                Thêm Link
              </Button>
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard bodyPadding="12px 16px">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <CollapsibleSearchField
              placeholder="Tìm tên tệp, tài liệu, chiến dịch..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
              behavior="filter"
              expandedWidth={240}
            />
            <Select
              value={filterType}
              onChange={setFilterType}
              className="w-40"
              options={[
                { value: 'ALL', label: 'Mọi loại file' },
                ...Object.entries(MARKETING_ASSET_TYPE_LABELS).map(([k, v]) => ({ value: k, label: v })),
              ]}
            />
            <Select
              value={filterApproval}
              onChange={setFilterApproval}
              className="w-36"
              options={[
                { value: 'ALL', label: 'Mọi duyệt' },
                ...Object.entries(MARKETING_ASSET_APPROVAL_LABELS).map(([k, v]) => ({ value: k, label: v })),
              ]}
            />
            {!fixedCampaignId ? (
              <Select<number>
                allowClear
                value={filterCampaignId}
                onChange={setFilterCampaignId}
                className="w-48"
                placeholder="Lọc theo chiến dịch"
                options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
              />
            ) : null}
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Hiển thị {filteredAssets.length} / {assets.length} tệp
          </span>
        </div>

        {loading && assets.length === 0 ? (
          <StatePanel kind="loading" title="Đang tải Asset Library..." />
        ) : filteredAssets.length === 0 ? (
          <StatePanel
            kind="empty"
            title="Chưa có tệp tài liệu nào"
            description="Kéo thả ảnh Poster, tài liệu PDF hoặc gắn link Canva / Drive ở khung phía trên để bắt đầu quản lý."
          />
        ) : (
          <DataTable
            rowKey="id"
            size="middle"
            dataSource={filteredAssets}
            columns={columns}
            pagination={{ pageSize: 12 }}
          />
        )}
      </SectionCard>

      <AssetPreviewAndEditModals
        campaigns={campaigns}
        previewAsset={previewAsset}
        editingAsset={editingAsset}
        onClosePreview={() => setPreviewAsset(null)}
        onCloseEdit={() => setEditingAsset(null)}
        onDownload={handleDownload}
        onSavedEdit={notifySync}
      />
    </div>
  );
}
