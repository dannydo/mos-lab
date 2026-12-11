'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Switch, Tabs, message } from 'antd';
import { BarChart3, BookOpenCheck, Flame, Radar, Radio, Server, Sparkles, Users } from 'lucide-react';
import type {
  SocialCrawlSourceDto,
  SocialIntentTier,
  SocialKnowledgeItemDto,
  SocialPlatform,
  SocialQuestionDto,
  SocialQuestionStatus,
  SocialQueueSummaryCounts,
  SocialRadarKpiSummaryDto,
  SocialSalesPresenceDto,
  SocialWorkerNodeDto,
} from '@mos-lab/shared';
import { AppIcon, MetricGrid, PageHeader, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { safeStorage } from '~/lib/safe-storage';
import { SocialAnalyticsTab } from './SocialAnalyticsTab';
import { SocialKnowledgeTab } from './SocialKnowledgeTab';
import { SocialSourcesAndWorkersTab } from './SocialSourcesAndWorkersTab';
import { SocialWorkbenchTab } from './SocialWorkbenchTab';

export default function AcademySocialRadarPage() {
  const [activeTab, setActiveTab] = useState('workbench');
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  const [questions, setQuestions] = useState<SocialQuestionDto[]>([]);
  const [counts, setCounts] = useState<SocialQueueSummaryCounts>({
    totalOpen: 0,
    hotOpen: 0,
    warmOpen: 0,
    myActiveCount: 0,
    repliedToday: 0,
    promotedTotal: 0,
  });
  const [onlineSales, setOnlineSales] = useState<SocialSalesPresenceDto[]>([]);
  const [sources, setSources] = useState<SocialCrawlSourceDto[]>([]);
  const [knowledge, setKnowledge] = useState<SocialKnowledgeItemDto[]>([]);
  const [workers, setWorkers] = useState<SocialWorkerNodeDto[]>([]);
  const [analytics, setAnalytics] = useState<SocialRadarKpiSummaryDto | null>(null);

  const [platformFilter, setPlatformFilter] = useState<SocialPlatform | 'ALL'>('ALL');
  const [tierFilter, setTierFilter] = useState<SocialIntentTier | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<SocialQuestionStatus | 'OPEN' | 'MINE' | 'ALL'>('OPEN');
  const [search, setSearch] = useState('');

  const [isOnline, setIsOnline] = useState(true);
  const [acceptsHotAutoAssign, setAcceptsHotAutoAssign] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const currentStaffId = useMemo(() => {
    try {
      const raw = safeStorage.getItem('mos_user');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { id?: number };
      return typeof parsed.id === 'number' ? parsed.id : null;
    } catch {
      return null;
    }
  }, []);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.academySocial.listQuestions({
        platform: platformFilter,
        intentTier: tierFilter,
        status: statusFilter,
        search: search.trim() || undefined,
        limit: 40,
      });
      setQuestions(res.items);
      setCounts(res.counts);
      setOnlineSales(res.onlineSales);
      setForbidden(false);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        setForbidden(true);
      } else {
        message.error('Không thể tải hàng chờ Social Radar.');
      }
    } finally {
      setLoading(false);
    }
  }, [platformFilter, tierFilter, statusFilter, search]);

  const loadManagementData = useCallback(async () => {
    try {
      const [srcRes, kbRes, workerRes, kpiRes] = await Promise.all([
        apiClient.academySocial.listSources(),
        apiClient.academySocial.listKnowledge(),
        apiClient.academySocial.listWorkers(),
        apiClient.academySocial.getAnalytics(),
      ]);
      setSources(srcRes.items);
      setKnowledge(kbRes.items);
      setWorkers(workerRes.items);
      setAnalytics(kpiRes);
    } catch {
      // Forbidden handled in loadQuestions
    }
  }, []);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  useEffect(() => {
    void loadManagementData();
  }, [loadManagementData]);

  // Sales Presence Heartbeat (every 45s) for HOT Round-Robin Auto-Assign
  useEffect(() => {
    if (forbidden) return;
    const ping = () => {
      void apiClient.academySocial.heartbeatPresence({ isOnline, acceptsHotAutoAssign }).catch(() => undefined);
    };
    ping();
    const timer = setInterval(ping, 45_000);
    return () => clearInterval(timer);
  }, [isOnline, acceptsHotAutoAssign, forbidden]);

  // Live SSE real-time anti-collision stream
  useEffect(() => {
    if (forbidden) return;
    const unsubscribe = apiClient.academySocial.subscribeStream(
      (evt) => {
        if (evt.type === 'HEARTBEAT') return;
        if (evt.type === 'WORKER_ALERT') {
          const alertMsg = String(evt.payload?.alertMessage || 'Một profile crawler trên Win AG cần kiểm tra!');
          message.warning(alertMsg);
          void loadManagementData();
          return;
        }
        void loadQuestions();
        if (evt.type === 'QUESTION_PROMOTED' || evt.type === 'QUESTION_REPLIED') {
          void loadManagementData();
        }
      },
      (connected) => setSseConnected(connected)
    );
    return unsubscribe;
  }, [forbidden, loadQuestions, loadManagementData]);

  const handleQuestionUpdated = (updated: SocialQuestionDto) => {
    setQuestions((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    void loadQuestions();
    void loadManagementData();
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await apiClient.academySocial.seedDemoData();
      message.success(`Đã nạp dữ liệu mẫu 6 nền tảng (+${res.created} câu hỏi mới)!`);
      await Promise.all([loadQuestions(), loadManagementData()]);
    } catch {
      message.error('Không thể tạo dữ liệu mẫu.');
    } finally {
      setSeeding(false);
    }
  };

  const alertedNodes = useMemo(() => workers.filter((w) => w.status === 'ALERT'), [workers]);

  if (forbidden) {
    return (
      <StatePanel
        kind="error"
        title="Quyền truy cập bị từ chối"
        description="Academy Social Radar đang áp dụng mặc định Zero-Trust chỉ dành cho Admin."
      />
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2">
            <AppIcon icon={Radar} size={20} className="text-blue-500" />
            Wings Academy Social Radar
          </span>
        }
        subtitle="Săn câu hỏi nối mi đa kênh (Facebook · TikTok · Threads · YouTube · Website · Blog) từ Win AG & phân chia nhiều Sales xử lý song song"
        extra={
          <div className="flex flex-wrap items-center gap-3">
            <StatusTag
              status={sseConnected ? 'success' : 'default'}
              icon={<AppIcon icon={Radio} size={11} />}
              label={sseConnected ? 'Real-time SSE' : 'Đang kết nối SSE'}
            />
            <StatusTag
              status="processing"
              icon={<AppIcon icon={Users} size={11} />}
              label={<span className="tabular-nums">{onlineSales.length} Sales Online</span>}
            />
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1 text-xs">
              <span>Nhận bài HOT tự động</span>
              <Switch
                size="small"
                checked={isOnline && acceptsHotAutoAssign}
                onChange={(checked) => {
                  setIsOnline(checked);
                  setAcceptsHotAutoAssign(checked);
                }}
              />
            </div>
            <Button
              size="small"
              icon={<AppIcon icon={Sparkles} size={13} />}
              loading={seeding}
              onClick={() => void handleSeedDemo()}
            >
              Nạp dữ liệu mẫu 6 kênh
            </Button>
          </div>
        }
      />

      {alertedNodes.length > 0 && (
        <Alert
          type="warning"
          showIcon
          message="Cảnh báo Profile Crawler trên Win AG"
          description={alertedNodes.map((n) => `${n.displayName}: ${n.lastAlertMessage}`).join(' | ')}
        />
      )}

      <MetricGrid
        columns={4}
        items={[
          { key: 'open', title: 'Đang chờ xử lý', value: counts.totalOpen },
          { key: 'hot', title: 'Bài HOT (Học nghề)', value: counts.hotOpen },
          { key: 'mine', title: 'Việc của tôi', value: counts.myActiveCount },
          { key: 'replied', title: 'Đã trả lời hôm nay', value: counts.repliedToday },
        ]}
      />

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'workbench',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={Flame} size={14} />
                Bàn làm việc Sales ({counts.totalOpen})
              </span>
            ),
            children: (
              <SocialWorkbenchTab
                questions={questions}
                loading={loading}
                currentStaffId={currentStaffId}
                platformFilter={platformFilter}
                tierFilter={tierFilter}
                statusFilter={statusFilter}
                search={search}
                onPlatformFilterChange={setPlatformFilter}
                onTierFilterChange={setTierFilter}
                onStatusFilterChange={setStatusFilter}
                onSearchChange={setSearch}
                onRefresh={loadQuestions}
                onQuestionUpdated={handleQuestionUpdated}
              />
            ),
          },
          {
            key: 'sources',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={Server} size={14} />
                Nguồn Crawl & Win AG ({sources.length})
              </span>
            ),
            children: <SocialSourcesAndWorkersTab sources={sources} workers={workers} onRefresh={loadManagementData} />,
          },
          {
            key: 'knowledge',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={BookOpenCheck} size={14} />
                Kho Tri Thức Mi ({knowledge.length})
              </span>
            ),
            children: <SocialKnowledgeTab items={knowledge} onRefresh={loadManagementData} />,
          },
          {
            key: 'analytics',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={BarChart3} size={14} />
                Phễu ROI & KPI Sales
              </span>
            ),
            children: <SocialAnalyticsTab analytics={analytics} />,
          },
        ]}
      />
    </div>
  );
}
