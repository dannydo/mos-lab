'use client';

import React, { useState } from 'react';
import { Button, Form, Input, InputNumber, Popconfirm, Select, Switch, Tooltip, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Activity, Edit3, ExternalLink, Plus, Search, Server, Trash2 } from 'lucide-react';
import type { SocialCrawlSourceDto, SocialPlatform, SocialSourceType, SocialWorkerNodeDto } from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataTable, SectionCard, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import {
  formatRelativeTime,
  getSocialSourcePreviewUrl,
  PLATFORM_META,
  WORKER_PROFILE_STATUS_META,
} from './social-radar-helpers';
import { SocialSourceDiscoveryDrawer } from './SocialSourceDiscoveryDrawer';

interface SocialSourcesAndWorkersTabProps {
  sources: SocialCrawlSourceDto[];
  workers: SocialWorkerNodeDto[];
  onRefresh: () => Promise<void>;
}

const DEFAULT_SOURCE_TYPE: Record<SocialPlatform, SocialSourceType> = {
  FACEBOOK: 'FB_GROUP',
  TIKTOK: 'TIKTOK_KEYWORD',
  THREADS: 'THREADS_KEYWORD',
  YOUTUBE: 'YOUTUBE_QUERY',
  WEBSITE: 'WEB_SEARCH',
  BLOG: 'WEB_RSS',
};

export function SocialSourcesAndWorkersTab({ sources, workers, onRefresh }: SocialSourcesAndWorkersTabProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [editing, setEditing] = useState<SocialCrawlSourceDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const openCreate = () => {
    setEditing(null);
    form.setFieldsValue({
      name: '',
      platform: 'FACEBOOK',
      sourceType: 'FB_GROUP',
      targetUrlOrQuery: '',
      keywordsText: 'học nối mi, tìm chỗ học, keo nối mi',
      intervalMinutes: 30,
      priority: 80,
      browserProfileName: 'fb-main',
      isActive: true,
    });
    setDrawerOpen(true);
  };

  const openEdit = (row: SocialCrawlSourceDto) => {
    setEditing(row);
    form.setFieldsValue({
      name: row.name,
      platform: row.platform,
      sourceType: row.sourceType,
      targetUrlOrQuery: row.targetUrlOrQuery,
      keywordsText: row.keywords.join(', '),
      intervalMinutes: row.intervalMinutes,
      priority: row.priority,
      browserProfileName: row.browserProfileName || '',
      isActive: row.isActive,
    });
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const keywords = String(values.keywordsText || '')
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const payload = {
        name: values.name,
        platform: values.platform,
        sourceType: values.sourceType,
        targetUrlOrQuery: values.targetUrlOrQuery,
        keywords,
        intervalMinutes: values.intervalMinutes,
        priority: values.priority,
        browserProfileName: values.browserProfileName || null,
        isActive: Boolean(values.isActive),
      };
      if (editing) {
        await apiClient.academySocial.updateSource(editing.id, payload);
        message.success('Đã cập nhật nguồn crawl.');
      } else {
        await apiClient.academySocial.createSource(payload);
        message.success('Đã thêm nguồn crawl mới cho Win AG.');
      }
      setDrawerOpen(false);
      await onRefresh();
    } catch {
      message.error('Không thể lưu cấu hình nguồn crawl.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (row: SocialCrawlSourceDto, checked: boolean) => {
    try {
      await apiClient.academySocial.updateSource(row.id, { isActive: checked });
      await onRefresh();
    } catch {
      message.error('Không thể đổi trạng thái nguồn crawl.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiClient.academySocial.deleteSource(id);
      message.success('Đã xóa nguồn crawl.');
      await onRefresh();
    } catch {
      message.error('Không thể xóa nguồn crawl.');
    }
  };

  const columns: ColumnsType<SocialCrawlSourceDto> = [
    {
      title: 'Nguồn theo dõi',
      dataIndex: 'name',
      width: 280,
      render: (_val, row) => {
        const previewUrl = getSocialSourcePreviewUrl(row.platform, row.targetUrlOrQuery);
        const isDirectUrl = /^https?:\/\//i.test(row.targetUrlOrQuery);
        return (
          <div className="space-y-0.5">
            <div className="font-medium text-slate-900 dark:text-slate-100">{row.name}</div>
            {previewUrl ? (
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={previewUrl}
                className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline max-w-[260px]"
              >
                <span className="truncate">
                  {isDirectUrl ? row.targetUrlOrQuery : `Xem tìm kiếm: ${row.targetUrlOrQuery}`}
                </span>
                <AppIcon icon={ExternalLink} size={11} className="shrink-0" />
              </a>
            ) : (
              <div className="text-xs text-slate-500 truncate max-w-[260px]">{row.targetUrlOrQuery}</div>
            )}
          </div>
        );
      },
    },
    {
      title: 'Nền tảng',
      dataIndex: 'platform',
      width: 130,
      render: (val: SocialPlatform) => <StatusTag status={PLATFORM_META[val].tone} label={PLATFORM_META[val].label} />,
    },
    {
      title: 'Chu kỳ',
      dataIndex: 'intervalMinutes',
      width: 100,
      align: 'right',
      render: (val: number) => <span className="tabular-nums">{val} phút</span>,
    },
    {
      title: 'Profile Win AG',
      dataIndex: 'browserProfileName',
      width: 130,
      render: (val: string | null) => val || <span className="text-slate-400">API / RSS</span>,
    },
    {
      title: 'Quét gần nhất',
      dataIndex: 'lastCrawledAt',
      width: 135,
      render: (val: string | null) => <span className="tabular-nums text-xs">{formatRelativeTime(val)}</span>,
    },
    {
      title: 'Số bài',
      dataIndex: 'questionCount',
      width: 90,
      align: 'right',
      render: (val?: number) => <span className="tabular-nums font-medium">{val ?? 0}</span>,
    },
    {
      title: 'Bật',
      dataIndex: 'isActive',
      width: 85,
      align: 'center',
      render: (val: boolean, row) => (
        <Switch size="small" checked={val} onChange={(checked) => void handleToggleActive(row, checked)} />
      ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 140,
      align: 'right',
      render: (_val, row) => {
        const previewUrl = getSocialSourcePreviewUrl(row.platform, row.targetUrlOrQuery);
        return (
          <div className="inline-flex items-center gap-1">
            {previewUrl && (
              <Tooltip title="Mở nguồn để xem thử">
                <Button
                  size="small"
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  icon={<AppIcon icon={ExternalLink} size={13} />}
                />
              </Tooltip>
            )}
            <Button size="small" icon={<AppIcon icon={Edit3} size={13} />} onClick={() => openEdit(row)} />
            <Popconfirm title="Xóa nguồn crawl này?" onConfirm={() => void handleDelete(row.id)}>
              <Button size="small" danger icon={<AppIcon icon={Trash2} size={13} />} />
            </Popconfirm>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      {/* Worker Node Health */}
      <SectionCard
        title={
          <span className="inline-flex items-center gap-2">
            <AppIcon icon={Server} size={16} />
            Trạng thái Crawler Node trên Win AG (100.125.211.109)
          </span>
        }
        className="p-4"
      >
        {workers.length === 0 ? (
          <StatePanel
            kind="empty"
            title="Chưa nhận được Heartbeat từ Win AG"
            description="Khi dịch vụ @mos-lab/social-crawler trên Win AG khởi chạy, trạng thái từng trình duyệt Facebook/TikTok/Threads sẽ tự cập nhật tại đây."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {workers.map((node) => (
              <div key={node.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AppIcon icon={Activity} size={15} className="text-emerald-500" />
                    <span className="font-semibold text-sm">{node.displayName}</span>
                    <span className="text-xs text-slate-400">({node.hostName || node.workerKey})</span>
                  </div>
                  <StatusTag
                    status={node.status === 'ALERT' ? 'error' : 'success'}
                    label={node.status === 'ALERT' ? 'Cảnh báo Profile' : 'Đang chạy 24/7'}
                  />
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-slate-500 tabular-nums">
                  <span>Heartbeat: {formatRelativeTime(node.lastHeartbeatAt)}</span>
                  <span>Đã đẩy: {node.totalIngestedCount} bài</span>
                </div>
                {node.lastAlertMessage && (
                  <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 rounded-md px-2.5 py-1.5">
                    {node.lastAlertMessage}
                  </div>
                )}
                {node.profiles.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {node.profiles.map((prof) => {
                      const pMeta = WORKER_PROFILE_STATUS_META[prof.status] || WORKER_PROFILE_STATUS_META.IDLE;
                      return (
                        <StatusTag
                          key={`${prof.platform}-${prof.profileName}`}
                          status={pMeta.tone}
                          label={`${prof.profileName} (${prof.platform}): ${pMeta.label}`}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Crawl Sources Table */}
      <SectionCard
        title="Danh sách Group Facebook, Từ khóa TikTok/Threads/YouTube & Website/Blog"
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={<AppIcon icon={Search} size={14} />} onClick={() => setDiscoveryOpen(true)}>
              Tìm nguồn theo từ khóa
            </Button>
            <Button type="primary" icon={<AppIcon icon={Plus} size={14} />} onClick={openCreate}>
              Thêm nguồn crawl
            </Button>
          </div>
        }
        className="p-4"
      >
        <DataTable<SocialCrawlSourceDto>
          rowKey="id"
          columns={columns}
          dataSource={sources}
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 10, showSizeChanger: false }}
        />
      </SectionCard>

      <AdaptiveDrawer
        open={drawerOpen}
        intent="form"
        title={editing ? 'Chỉnh sửa nguồn crawl' : 'Thêm nguồn crawl mới'}
        onClose={() => setDrawerOpen(false)}
        extra={
          <Button type="primary" loading={saving} onClick={() => void handleSave()}>
            Lưu cấu hình
          </Button>
        }
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="Tên nguồn hiển thị" rules={[{ required: true, message: 'Nhập tên nguồn' }]}>
            <Input placeholder="VD: FB Group · Hội Nối Mi Việt Nam" />
          </Form.Item>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Form.Item name="platform" label="Nền tảng" rules={[{ required: true }]}>
              <Select
                onChange={(val: SocialPlatform) => form.setFieldValue('sourceType', DEFAULT_SOURCE_TYPE[val])}
                options={[
                  { value: 'FACEBOOK', label: 'Facebook' },
                  { value: 'TIKTOK', label: 'TikTok' },
                  { value: 'THREADS', label: 'Threads' },
                  { value: 'YOUTUBE', label: 'YouTube' },
                  { value: 'WEBSITE', label: 'Website / Forum' },
                  { value: 'BLOG', label: 'Blog / News' },
                ]}
              />
            </Form.Item>
            <Form.Item name="sourceType" label="Loại bộ thu thập" rules={[{ required: true }]}>
              <Select
                options={[
                  { value: 'FB_GROUP', label: 'Facebook Group (Playwright)' },
                  { value: 'TIKTOK_KEYWORD', label: 'TikTok Từ khóa (Playwright)' },
                  { value: 'THREADS_KEYWORD', label: 'Threads Từ khóa / Profile (Playwright)' },
                  { value: 'YOUTUBE_QUERY', label: 'YouTube Data API v3' },
                  { value: 'WEB_SEARCH', label: 'Web / Forum Search' },
                  { value: 'WEB_RSS', label: 'Blog / RSS Feed' },
                ]}
              />
            </Form.Item>
          </div>
          <Form.Item
            name="targetUrlOrQuery"
            label="URL Group / RSS hoặc Từ khóa tìm kiếm"
            rules={[{ required: true, message: 'Nhập URL hoặc từ khóa' }]}
          >
            <Input.TextArea rows={2} placeholder="https://www.facebook.com/groups/... hoặc từ khóa tìm kiếm" />
          </Form.Item>
          <Form.Item name="keywordsText" label="Từ khóa lọc thêm (cách nhau bởi dấu phẩy)">
            <Input placeholder="học nối mi, tìm chỗ học, keo nối mi, việt kiều" />
          </Form.Item>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Form.Item name="intervalMinutes" label="Tần suất (phút)">
              <InputNumber min={5} max={1440} className="w-full" />
            </Form.Item>
            <Form.Item name="priority" label="Độ ưu tiên (1-100)">
              <InputNumber min={1} max={100} className="w-full" />
            </Form.Item>
            <Form.Item name="browserProfileName" label="Profile Playwright">
              <Input placeholder="fb-main / tiktok-main / threads-main" />
            </Form.Item>
          </div>
          <Form.Item name="isActive" label="Kích hoạt tự động quét" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </AdaptiveDrawer>

      <SocialSourceDiscoveryDrawer
        open={discoveryOpen}
        onClose={() => setDiscoveryOpen(false)}
        onSourcesAdded={onRefresh}
      />
    </div>
  );
}
