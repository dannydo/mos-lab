'use client';

import React, { useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Input, Select, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Check, ExternalLink, Search, Sparkles } from 'lucide-react';
import {
  SOCIAL_PLATFORMS,
  type DiscoveredSocialSourceCandidate,
  type SocialPlatform,
  type SocialSourceDiscoveryOrigin,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataTable, StatePanel, StatusTag, type StatusType } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { getSocialSourcePreviewUrl, PLATFORM_META } from './social-radar-helpers';

interface SocialSourceDiscoveryDrawerProps {
  open: boolean;
  onClose: () => void;
  onSourcesAdded: () => Promise<void>;
}

const PRESET_KEYWORDS = [
  'học nối mi',
  'nối mi đi Mỹ Úc',
  'keo nối mi nhanh rụng',
  'tách mi volume',
  'tìm chỗ học nghề mi',
];

const ORIGIN_META: Record<SocialSourceDiscoveryOrigin, { label: string; tone: StatusType }> = {
  LIVE_SEARCH: { label: 'Tìm thực tế', tone: 'success' },
  YOUTUBE_API: { label: 'YouTube API', tone: 'error' },
  RSS_FEED: { label: 'RSS Blog', tone: 'gold' },
  SMART_QUERY: { label: 'Từ khóa quét', tone: 'processing' },
};

export function SocialSourceDiscoveryDrawer({ open, onClose, onSourcesAdded }: SocialSourceDiscoveryDrawerProps) {
  const [keywordsInput, setKeywordsInput] = useState('học nối mi, tìm chỗ học nối mi');
  const [platforms, setPlatforms] = useState<SocialPlatform[]>([...SOCIAL_PLATFORMS]);
  const [marketSegment, setMarketSegment] = useState<'ALL' | 'DOMESTIC' | 'OVERSEAS_VIET'>('ALL');
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [candidates, setCandidates] = useState<DiscoveredSocialSourceCandidate[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);

  const selectedCandidates = useMemo(
    () => candidates.filter((c) => selectedKeys.includes(c.candidateKey) && !c.alreadyAdded),
    [candidates, selectedKeys]
  );

  const handleAppendPreset = (kw: string) => {
    const current = keywordsInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!current.includes(kw)) {
      setKeywordsInput([...current, kw].join(', '));
    }
  };

  const handleDiscover = async () => {
    const keywords = keywordsInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (keywords.length === 0) {
      message.warning('Vui lòng nhập ít nhất 1 từ khóa.');
      return;
    }
    if (platforms.length === 0) {
      message.warning('Vui lòng chọn ít nhất 1 nền tảng để tìm kiếm.');
      return;
    }

    setSearching(true);
    try {
      const res = await apiClient.academySocial.discoverSources({
        keywords,
        platforms,
        marketSegment,
        limitPerPlatform: 5,
      });
      setCandidates(res.candidates);
      setWarnings(res.warnings);
      setHasSearched(true);
      setSelectedKeys(
        res.candidates
          .filter((c) => !c.alreadyAdded)
          .slice(0, 6)
          .map((c) => c.candidateKey)
      );
      if (res.candidates.length === 0) {
        message.info('Chưa tìm thấy nguồn phù hợp, hãy thử rút gọn từ khóa.');
      }
    } catch {
      message.error('Không thể tìm nguồn crawl tự động lúc này.');
    } finally {
      setSearching(false);
    }
  };

  const handleConfirmAdd = async () => {
    if (selectedCandidates.length === 0) {
      message.warning('Vui lòng tick chọn ít nhất 1 nguồn mới để thêm.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiClient.academySocial.bulkCreateSources({
        items: selectedCandidates.map((c) => ({
          name: c.name,
          platform: c.platform,
          sourceType: c.sourceType,
          targetUrlOrQuery: c.targetUrlOrQuery,
          keywords: c.suggestedKeywords,
          intervalMinutes: c.intervalMinutes,
          priority: c.priority,
          browserProfileName: c.browserProfileName,
          isActive: true,
        })),
      });
      message.success(
        `Đã thêm ${res.created.length} nguồn crawl mới${res.skippedDuplicates > 0 ? ` (bỏ qua ${res.skippedDuplicates} trùng)` : ''}!`
      );
      await onSourcesAdded();
      onClose();
    } catch {
      message.error('Không thể lưu các nguồn đã chọn.');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnsType<DiscoveredSocialSourceCandidate> = [
    {
      title: 'Nguồn đề xuất',
      dataIndex: 'name',
      width: 300,
      render: (_val, row) => {
        const previewUrl = getSocialSourcePreviewUrl(row.platform, row.targetUrlOrQuery);
        const isDirectUrl = /^https?:\/\//i.test(row.targetUrlOrQuery);
        return (
          <div className="space-y-1">
            <div className="font-medium text-slate-900 dark:text-slate-100">{row.name}</div>
            <div className="text-xs text-blue-600 dark:text-blue-400 truncate max-w-[290px]">
              {previewUrl ? (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={previewUrl}
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <span className="truncate">
                    {isDirectUrl ? row.targetUrlOrQuery : `Xem tìm kiếm: ${row.targetUrlOrQuery}`}
                  </span>
                  <AppIcon icon={ExternalLink} size={11} className="shrink-0" />
                </a>
              ) : (
                <span>Query: {row.targetUrlOrQuery}</span>
              )}
            </div>
            {row.snippet && <div className="text-[11px] text-slate-500 line-clamp-2">{row.snippet}</div>}
          </div>
        );
      },
    },
    {
      title: 'Nền tảng',
      dataIndex: 'platform',
      width: 120,
      render: (val: SocialPlatform) => <StatusTag status={PLATFORM_META[val].tone} label={PLATFORM_META[val].label} />,
    },
    {
      title: 'Loại tìm',
      dataIndex: 'discoveryOrigin',
      width: 125,
      render: (val: SocialSourceDiscoveryOrigin) => (
        <StatusTag status={ORIGIN_META[val].tone} label={ORIGIN_META[val].label} />
      ),
    },
    {
      title: 'Khớp',
      dataIndex: 'relevanceScore',
      width: 80,
      align: 'right',
      render: (val: number) => <span className="tabular-nums font-semibold">{val}%</span>,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'alreadyAdded',
      width: 130,
      render: (added: boolean) =>
        added ? (
          <StatusTag status="default" icon={<AppIcon icon={Check} size={11} />} label="Đã có sẵn" />
        ) : (
          <StatusTag status="success" label="Sẵn sàng thêm" />
        ),
    },
  ];

  return (
    <AdaptiveDrawer
      open={open}
      intent="data"
      title={
        <span className="inline-flex items-center gap-2">
          <AppIcon icon={Sparkles} size={17} className="text-blue-500" />
          Tìm nguồn crawl tự động theo từ khóa
        </span>
      }
      onClose={onClose}
      extra={
        <Button
          type="primary"
          disabled={selectedCandidates.length === 0}
          loading={saving}
          onClick={() => void handleConfirmAdd()}
        >
          Đưa {selectedCandidates.length} nguồn đã chọn vào Crawl
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Nhập từ khóa cần tìm (cách nhau bằng dấu phẩy hoặc xuống dòng)
            </div>
            <Input
              value={keywordsInput}
              onChange={(e) => setKeywordsInput(e.target.value)}
              onPressEnter={() => void handleDiscover()}
              placeholder="Ví dụ: học nối mi, tìm chỗ học, keo nối mi bị rụng, việt kiều học mi..."
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-slate-400">Gợi ý nhanh:</span>
              {PRESET_KEYWORDS.map((kw) => (
                <Button key={kw} size="small" type="dashed" onClick={() => handleAppendPreset(kw)}>
                  + {kw}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Checkbox.Group
              value={platforms}
              onChange={(vals) => setPlatforms(vals as SocialPlatform[])}
              options={[
                { label: 'Facebook Groups', value: 'FACEBOOK' },
                { label: 'TikTok', value: 'TIKTOK' },
                { label: 'Threads', value: 'THREADS' },
                { label: 'YouTube', value: 'YOUTUBE' },
                { label: 'Website / Forum', value: 'WEBSITE' },
                { label: 'Blog / RSS', value: 'BLOG' },
              ]}
            />

            <div className="flex items-center gap-2">
              <Select
                value={marketSegment}
                onChange={setMarketSegment}
                className="w-44"
                options={[
                  { value: 'ALL', label: 'Mọi tệp học viên' },
                  { value: 'DOMESTIC', label: 'Trong nước' },
                  { value: 'OVERSEAS_VIET', label: 'Việt kiều / Đi nước ngoài' },
                ]}
              />
              <Button
                type="primary"
                icon={<AppIcon icon={Search} size={14} />}
                loading={searching}
                onClick={() => void handleDiscover()}
              >
                Tìm nguồn tự động
              </Button>
            </div>
          </div>
        </div>

        {warnings.length > 0 && (
          <Alert type="info" showIcon message="Lưu ý khi tìm kiếm trực tiếp" description={warnings.join(' · ')} />
        )}

        {searching ? (
          <StatePanel
            kind="loading"
            title="Win AG đang trực tiếp tìm Group Facebook, TikTok, Threads, YouTube & Diễn đàn (5–15 giây)..."
          />
        ) : !hasSearched ? (
          <StatePanel
            kind="empty"
            title="Nhập từ khóa và bấm Tìm nguồn tự động"
            description="Hệ thống sẽ tìm các Group Facebook, từ khóa TikTok, chủ đề Threads, chủ đề YouTube, Website/Forum và Blog RSS phù hợp để bạn tick chọn trước khi đưa vào Win AG crawl."
          />
        ) : (
          <DataTable<DiscoveredSocialSourceCandidate>
            rowKey="candidateKey"
            columns={columns}
            dataSource={candidates}
            scroll={{ x: 'max-content' }}
            pagination={{ pageSize: 10, showSizeChanger: false }}
            rowSelection={{
              selectedRowKeys: selectedKeys,
              onChange: (keys) => setSelectedKeys(keys),
              getCheckboxProps: (record) => ({
                disabled: record.alreadyAdded,
              }),
            }}
          />
        )}
      </div>
    </AdaptiveDrawer>
  );
}
