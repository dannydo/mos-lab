'use client';

import '../bk-review.css';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button, DatePicker, Select, Tabs, message } from 'antd';
import dayjs from 'dayjs';
import {
  isAdminOrSuperAdminRole,
  type BkReviewLiveResponse,
  type BkReviewPeriodType,
  type BkReviewSnapshotDto,
  type BkReviewSnapshotListItem,
  type BkReviewStaffEntryDto,
  type BkReviewViewerRoleTier,
} from '@mos-lab/shared';
import { Bot, Camera, Maximize2, Presentation, RefreshCw, RotateCw, Settings, Sparkles } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { StatePanel, StatusTag } from '../../../../components/ui';
import { AdminOversightTab } from './AdminOversightTab';
import { BkKpiConfigModal } from './BkKpiConfigModal';
import { BkReviewDraftPublishBar } from './BkReviewDraftPublishBar';
import { BkReviewPortraitChip } from './BkReviewPortraitChip';
import { BkReviewSceneryBar } from './BkReviewSceneryBar';
import { PublishSnapshotModal } from './PublishSnapshotModal';
import { ReviewPresentationModal } from './ReviewPresentationModal';
import { StaffReviewCard } from './StaffReviewCard';
import { TeamReviewSlides } from './TeamReviewSlides';

interface BkReviewWorkspaceProps {
  embedded?: boolean;
}

function BkReviewWorkspaceInner({ embedded = false }: BkReviewWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSnapshotIdParam = searchParams?.get('snapshotId');
  const initialMonthParam = searchParams?.get('month');

  const [periodType, setPeriodType] = useState<BkReviewPeriodType>('MONTHLY');
  const [anchorDate, setAnchorDate] = useState<string>(() => dayjs().format('YYYY-MM-DD'));
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<number | 'LIVE'>(() =>
    initialSnapshotIdParam && Number(initialSnapshotIdParam) > 0 ? Number(initialSnapshotIdParam) : 'LIVE'
  );

  const [liveData, setLiveData] = useState<BkReviewLiveResponse | null>(null);
  const [snapshotsList, setSnapshotsList] = useState<BkReviewSnapshotListItem[]>([]);
  const [activeSnapshot, setActiveSnapshot] = useState<BkReviewSnapshotDto | null>(null);
  const [selectedStaffLegacyId, setSelectedStaffLegacyId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<string>('team');
  const [viewerIsAdmin, setViewerIsAdmin] = useState<boolean>(false);
  const [viewerRoleTier, setViewerRoleTier] = useState<BkReviewViewerRoleTier>('STAFF');

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [configOpen, setConfigOpen] = useState<boolean>(false);
  const [publishOpen, setPublishOpen] = useState<boolean>(false);
  const [presentationOpen, setPresentationOpen] = useState<boolean>(false);
  const [reanalyzing, setReanalyzing] = useState<boolean>(false);
  const [selectedWorld, setSelectedWorld] = useState<string>(() => {
    if (typeof window === 'undefined') return 'stage-1';
    return window.localStorage.getItem('bk_review_world_theme') || 'stage-1';
  });

  const handleSelectWorld = (worldKey: string) => {
    setSelectedWorld(worldKey);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('bk_review_world_theme', worldKey);
    }
  };

  const openedEntryIdsRef = useRef<Set<number>>(new Set());

  const currentMonth = useMemo(() => {
    if (initialMonthParam && /^\d{4}-\d{2}$/.test(initialMonthParam) && selectedSnapshotId === 'LIVE') {
      return anchorDate.slice(0, 7) || initialMonthParam;
    }
    return anchorDate.slice(0, 7);
  }, [anchorDate, initialMonthParam, selectedSnapshotId]);

  useEffect(() => {
    if (initialSnapshotIdParam && Number(initialSnapshotIdParam) > 0) {
      setSelectedSnapshotId(Number(initialSnapshotIdParam));
    }
  }, [initialSnapshotIdParam]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const userJson = localStorage.getItem('user') || localStorage.getItem('mos_user');
      if (userJson) {
        const parsed = JSON.parse(userJson) as { role?: string };
        const isAdm = isAdminOrSuperAdminRole(parsed.role);
        setViewerIsAdmin(isAdm);
        if (isAdm) setViewerRoleTier('ADMIN');
      }
    } catch {
      // ignore
    }
  }, []);

  const loadSnapshotsList = useCallback(async (monthStr?: string) => {
    try {
      const res = await apiClient.bkReview.listSnapshots({ month: monthStr, limit: 25 });
      setSnapshotsList(res.snapshots || []);
    } catch {
      // ignore
    }
  }, []);

  const loadLive = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const data = await apiClient.bkReview.getLive({
          periodType,
          date: anchorDate,
          month: currentMonth,
        });
        setLiveData(data);
        setViewerIsAdmin(data.viewerIsAdmin);
        setViewerRoleTier(data.viewerRoleTier || (data.viewerIsAdmin ? 'ADMIN' : 'STAFF'));
        if (data.staffList.length > 0 && !selectedStaffLegacyId) {
          setSelectedStaffLegacyId(data.staffList[0].metrics.legacyStaffId);
        }
      } catch (err: unknown) {
        if (!silent) {
          const msg =
            (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
            'Không thể tải dữ liệu Booking Review';
          message.error(msg);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [periodType, anchorDate, currentMonth, selectedStaffLegacyId]
  );

  const loadSnapshotDetail = useCallback(async (snapId: number, silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await apiClient.bkReview.getSnapshot(snapId);
      setActiveSnapshot(res.snapshot);
      if (res.snapshot.viewerRoleTier) {
        setViewerRoleTier(res.snapshot.viewerRoleTier);
        setViewerIsAdmin(res.snapshot.viewerRoleTier === 'ADMIN');
      }
      if (res.snapshot.staffEntries.length > 0) {
        setSelectedStaffLegacyId((prev) =>
          res.snapshot.staffEntries.some((e) => e.legacyStaffId === prev)
            ? prev
            : res.snapshot.staffEntries[0].legacyStaffId
        );
      }
    } catch {
      if (!silent) message.error('Không thể tải chi tiết Snapshot Review');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshotsList();
  }, [loadSnapshotsList]);

  useEffect(() => {
    if (selectedSnapshotId === 'LIVE') {
      setActiveSnapshot(null);
      void loadLive();
    } else {
      void loadSnapshotDetail(selectedSnapshotId);
    }
  }, [selectedSnapshotId, loadLive, loadSnapshotDetail]);

  // Auto-select latest DRAFT when Admin enters embedded /dashboard/bk?tab=review without snapshotId
  useEffect(() => {
    if (!embedded || initialSnapshotIdParam || selectedSnapshotId !== 'LIVE' || !viewerIsAdmin) return;
    const latestDraft = snapshotsList.find((s) => s.publishStatus === 'DRAFT');
    if (latestDraft) {
      setSelectedSnapshotId(latestDraft.id);
    }
  }, [embedded, initialSnapshotIdParam, selectedSnapshotId, viewerIsAdmin, snapshotsList]);

  // Poll every 3s while Zorin AG AI is running
  useEffect(() => {
    if (selectedSnapshotId === 'LIVE' || !activeSnapshot) return;
    const needsPoll =
      activeSnapshot.aiStatus === 'ANALYZING_WIN_AG' ||
      activeSnapshot.staffEntries.some((e) => e.coachingStatus === 'COMPARING');
    if (!needsPoll) return;

    const timer = setInterval(() => {
      void loadSnapshotDetail(activeSnapshot.id, true);
    }, 3000);
    return () => clearInterval(timer);
  }, [selectedSnapshotId, activeSnapshot, loadSnapshotDetail]);

  // Mark staff's own snapshot entry as opened when viewing personal tab
  useEffect(() => {
    if (!activeSnapshot || viewerIsAdmin || activeTab !== 'staff') return;
    const myEntry = activeSnapshot.staffEntries[0];
    if (!myEntry || myEntry.openedAt || openedEntryIdsRef.current.has(myEntry.id)) return;
    openedEntryIdsRef.current.add(myEntry.id);
    apiClient.bkReview
      .markEntryOpened(myEntry.id)
      .then((res) => {
        setActiveSnapshot((prev) =>
          prev
            ? {
                ...prev,
                staffEntries: prev.staffEntries.map((e) => (e.id === res.entry.id ? res.entry : e)),
              }
            : prev
        );
      })
      .catch(() => {});
  }, [activeSnapshot, viewerIsAdmin, activeTab]);

  const handleEntryUpdated = (updated: BkReviewStaffEntryDto) => {
    setActiveSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        staffEntries: prev.staffEntries.map((e) => (e.id === updated.id ? updated : e)),
      };
    });
    if (activeSnapshot) {
      void loadSnapshotDetail(activeSnapshot.id, true);
    }
  };

  const handleReanalyze = async () => {
    if (!activeSnapshot) return;
    setReanalyzing(true);
    try {
      await apiClient.bkReview.reanalyzeSnapshot(activeSnapshot.id);
      message.info('Đã gửi yêu cầu phân tích lại bằng AI Zorin AG...');
      await loadSnapshotDetail(activeSnapshot.id, true);
    } catch {
      message.error('Không thể kích hoạt phân tích lại');
    } finally {
      setReanalyzing(false);
    }
  };

  const currentTeamMetrics = activeSnapshot ? activeSnapshot.teamMetrics : liveData?.teamMetrics || null;
  const currentTeamAnalysis = activeSnapshot ? activeSnapshot.teamAnalysis : liveData?.teamFallbackAnalysis || null;
  const currentPeriodType = activeSnapshot ? activeSnapshot.periodType : periodType;
  const currentPeriodStart = activeSnapshot ? activeSnapshot.periodStart : liveData?.periodStart || anchorDate;
  const currentCutoffDate = activeSnapshot ? activeSnapshot.cutoffDate : liveData?.cutoffDate || anchorDate;
  const currentMonthStr = activeSnapshot ? activeSnapshot.month : liveData?.month || currentMonth;
  const currentTitle = activeSnapshot ? activeSnapshot.title : liveData?.title || 'Booking Review';

  const staffViewItems = useMemo(() => {
    if (activeSnapshot) {
      return activeSnapshot.staffEntries.map((entry) => ({
        metrics: entry.metrics,
        strengths: entry.strengths,
        improvements: entry.improvements,
        rankBadge: entry.rankBadge,
        commitmentStreak: entry.commitmentStreak,
        snapshotEntry: entry,
      }));
    }
    if (liveData) {
      return liveData.staffList.map((s) => ({
        metrics: s.metrics,
        strengths: s.strengths,
        improvements: s.improvements,
        rankBadge: s.rankBadge,
        commitmentStreak: s.commitmentStreak,
        liveFallbackSolutions: s.fallbackSolutions,
      }));
    }
    return [];
  }, [activeSnapshot, liveData]);

  const activeStaffItem =
    staffViewItems.find((i) => i.metrics.legacyStaffId === selectedStaffLegacyId) || staffViewItems[0] || null;

  const canSeeOversight = viewerRoleTier === 'ADMIN' || viewerRoleTier === 'LEADER';

  const aiBadge = activeSnapshot ? (
    activeSnapshot.aiStatus === 'ANALYZING_WIN_AG' ? (
      <StatusTag status="processing" label="AI Zorin AG đang phân tích..." />
    ) : activeSnapshot.aiSource === 'WIN_AG' ? (
      <StatusTag status="success" label="AI Zorin AG" />
    ) : activeSnapshot.aiSource === 'GEMINI_FALLBACK' ? (
      <StatusTag status="warning" label="Dự phòng Gemini" />
    ) : (
      <StatusTag status="default" label="Phân tích hệ thống" />
    )
  ) : (
    <StatusTag status="processing" label="Live Realtime" />
  );

  const wrapperClass = embedded ? 'w-full' : 'p-3 sm:p-5 max-w-[1440px] mx-auto';

  return (
    <div className={wrapperClass}>
      <div className="bk-arena-root space-y-5">
        <div className="bk-world-backdrop" data-world={selectedWorld} />
        <div className="bk-world-veil" />

        <BkReviewSceneryBar selectedWorld={selectedWorld} onSelectWorld={handleSelectWorld} />

        {/* Control Toolbar */}
        <div className="bk-glam-card p-4 space-y-3 wings-no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-amber-500" />
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold m-0 leading-tight">
                  Booking Review &amp; AI Coaching (BK Telesales)
                </h2>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Theo dõi KPI Ngày / Tuần / Tháng • Happy Call • Auto-Draft &amp; Closed-Loop Coaching cùng AI Zorin AG
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeSnapshot && (
                <StatusTag
                  status={activeSnapshot.publishStatus === 'DRAFT' ? 'warning' : 'success'}
                  label={activeSnapshot.publishStatus === 'DRAFT' ? 'NHÁP (DRAFT)' : 'ĐÃ PHÁT HÀNH'}
                />
              )}
              {aiBadge}
              {viewerIsAdmin && activeSnapshot && activeSnapshot.aiSource !== 'WIN_AG' && (
                <Button
                  size="small"
                  icon={<Bot className="w-3.5 h-3.5" />}
                  loading={reanalyzing}
                  onClick={handleReanalyze}
                >
                  Phân tích lại bằng Zorin AG
                </Button>
              )}
              {embedded && (
                <Button
                  icon={<Maximize2 className="w-4 h-4" />}
                  onClick={() =>
                    router.push(
                      selectedSnapshotId !== 'LIVE'
                        ? `/dashboard/telesale-review?snapshotId=${selectedSnapshotId}`
                        : '/dashboard/telesale-review'
                    )
                  }
                >
                  Mở toàn màn hình
                </Button>
              )}
              <Button
                icon={<Presentation className="w-4 h-4" />}
                disabled={!currentTeamMetrics}
                onClick={() => setPresentationOpen(true)}
              >
                Trình chiếu / In PDF
              </Button>
              {viewerIsAdmin && (
                <>
                  <Button icon={<Settings className="w-4 h-4" />} onClick={() => setConfigOpen(true)}>
                    Cấu hình KPI &amp; Lịch
                  </Button>
                  <Button type="primary" icon={<Camera className="w-4 h-4" />} onClick={() => setPublishOpen(true)}>
                    Chốt số liệu &amp; Chạy AI
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Filter & Snapshot Selector Row */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-slate-200 dark:border-slate-700/70">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
              {(['DAILY', 'WEEKLY', 'MONTHLY'] as BkReviewPeriodType[]).map((pt) => (
                <Button
                  key={pt}
                  size="small"
                  type={periodType === pt && selectedSnapshotId === 'LIVE' ? 'primary' : 'text'}
                  onClick={() => {
                    setPeriodType(pt);
                    setSelectedSnapshotId('LIVE');
                  }}
                >
                  {pt === 'DAILY' ? 'Ngày' : pt === 'WEEKLY' ? 'Tuần' : 'Tháng'}
                </Button>
              ))}
            </div>

            <DatePicker
              value={dayjs(anchorDate)}
              allowClear={false}
              format="DD/MM/YYYY"
              getPopupContainer={(node) => node.parentElement || document.body}
              onChange={(d) => {
                if (d) {
                  setAnchorDate(d.format('YYYY-MM-DD'));
                  setSelectedSnapshotId('LIVE');
                }
              }}
            />

            <Select
              className="min-w-[300px]"
              value={selectedSnapshotId}
              getPopupContainer={(node) => node.parentElement || document.body}
              onChange={(val) => setSelectedSnapshotId(val)}
              options={[
                { label: '⚡ Số liệu Live Realtime (Xem trước)', value: 'LIVE' },
                ...snapshotsList.map((s) => ({
                  label: `${s.publishStatus === 'DRAFT' ? '📝 [NHÁP] ' : '📌 '}${s.title} (${s.oversightSummary.committed}/${s.oversightSummary.total} cam kết)`,
                  value: s.id,
                })),
              ]}
            />

            <Button
              icon={<RotateCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />}
              onClick={() => {
                void loadSnapshotsList();
                if (selectedSnapshotId === 'LIVE') {
                  void loadLive(false);
                } else {
                  void loadSnapshotDetail(selectedSnapshotId, false);
                }
              }}
            >
              Làm mới
            </Button>
          </div>
        </div>

        {/* Draft Approval / Boss Team Note Banner */}
        {activeSnapshot && viewerIsAdmin && (
          <BkReviewDraftPublishBar
            snapshot={activeSnapshot}
            onSnapshotUpdated={(updated) => {
              setActiveSnapshot(updated);
              void loadSnapshotsList();
            }}
          />
        )}
        {activeSnapshot && !viewerIsAdmin && activeSnapshot.adminTeamNote && (
          <BkReviewDraftPublishBar snapshot={activeSnapshot} onSnapshotUpdated={setActiveSnapshot} />
        )}

        {/* Main Content */}
        {loading ? (
          <StatePanel kind="loading" title="Đang tải dữ liệu Booking Review..." />
        ) : !currentTeamMetrics ? (
          <StatePanel kind="empty" title="Chưa có dữ liệu Booking Review cho kỳ đã chọn" />
        ) : (
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: 'team',
                label: 'Tổng quan Team (01 & 02)',
                children: (
                  <div className="space-y-4">
                    <TeamReviewSlides
                      periodType={currentPeriodType}
                      periodStart={currentPeriodStart}
                      cutoffDate={currentCutoffDate}
                      month={currentMonthStr}
                      teamMetrics={currentTeamMetrics}
                      teamAnalysis={currentTeamAnalysis}
                    />
                    {currentTeamAnalysis && (
                      <div className="wings-card p-5 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-extrabold uppercase wings-num-ink">
                          <RefreshCw className="w-4 h-4 text-amber-500" />
                          PHÂN TÍCH TEAM &amp; GIẢI PHÁP CẢI THIỆN
                        </div>
                        <p className="text-sm text-slate-700 dark:text-slate-200 m-0">{currentTeamAnalysis.summary}</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          <div className="wings-strength-box p-4 space-y-1">
                            <div className="text-xs font-extrabold wings-num-green uppercase">ĐIỂM TỐT ✓</div>
                            <ul className="list-disc pl-4 m-0 text-xs sm:text-sm space-y-1">
                              {currentTeamAnalysis.strengths.map((s, idx) => (
                                <li key={idx}>{s}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="wings-improve-box p-4 space-y-1">
                            <div className="text-xs font-extrabold wings-num-red uppercase">CHƯA TỐT !</div>
                            <ul className="list-disc pl-4 m-0 text-xs sm:text-sm space-y-1">
                              {currentTeamAnalysis.improvements.map((s, idx) => (
                                <li key={idx}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ),
              },
              {
                key: 'staff',
                label: viewerIsAdmin ? 'Review Cá nhân & Giải pháp' : 'Review & Tự đoán của tôi',
                children: (
                  <div className="space-y-4">
                    {viewerIsAdmin && staffViewItems.length > 1 && (
                      <div className="flex flex-wrap gap-2.5">
                        {staffViewItems.map((item) => (
                          <BkReviewPortraitChip
                            key={item.metrics.legacyStaffId}
                            legacyStaffId={item.metrics.legacyStaffId}
                            staffName={item.metrics.staffName}
                            avatarUrl={item.metrics.avatarUrl}
                            doneActual={item.metrics.doneActual}
                            kpiDoneTarget={item.metrics.kpiDoneTarget}
                            rankBadge={item.rankBadge}
                            commitmentStreak={item.commitmentStreak}
                            isSelected={activeStaffItem?.metrics.legacyStaffId === item.metrics.legacyStaffId}
                            onClick={() => setSelectedStaffLegacyId(item.metrics.legacyStaffId)}
                          />
                        ))}
                      </div>
                    )}

                    {activeStaffItem ? (
                      <StaffReviewCard
                        periodType={currentPeriodType}
                        periodStart={currentPeriodStart}
                        cutoffDate={currentCutoffDate}
                        month={currentMonthStr}
                        metrics={activeStaffItem.metrics}
                        strengths={activeStaffItem.strengths}
                        improvements={activeStaffItem.improvements}
                        rankBadge={activeStaffItem.rankBadge}
                        commitmentStreak={activeStaffItem.commitmentStreak}
                        liveFallbackSolutions={
                          'liveFallbackSolutions' in activeStaffItem ? activeStaffItem.liveFallbackSolutions : undefined
                        }
                        snapshotEntry={'snapshotEntry' in activeStaffItem ? activeStaffItem.snapshotEntry : undefined}
                        snapshotPublishStatus={activeSnapshot?.publishStatus}
                        isAdmin={viewerIsAdmin}
                        onEntryUpdated={handleEntryUpdated}
                      />
                    ) : (
                      <StatePanel kind="empty" title="Chưa tìm thấy dữ liệu cá nhân trong kỳ Review này" />
                    )}
                  </div>
                ),
              },
              ...(canSeeOversight && activeSnapshot
                ? [
                    {
                      key: 'oversight',
                      label: `Bảng theo dõi & Duyệt (${activeSnapshot.oversightSummary.approved}/${activeSnapshot.oversightSummary.total} duyệt • ${activeSnapshot.oversightSummary.pendingApproval} chờ)`,
                      children: (
                        <AdminOversightTab
                          snapshot={activeSnapshot}
                          viewerRoleTier={viewerRoleTier}
                          onSelectStaffEntry={(legacyId) => {
                            setSelectedStaffLegacyId(legacyId);
                            setActiveTab('staff');
                          }}
                          onEntryUpdated={handleEntryUpdated}
                          onRefreshSnapshot={() => loadSnapshotDetail(activeSnapshot.id, true)}
                        />
                      ),
                    },
                  ]
                : []),
            ]}
          />
        )}

        {/* Modals */}
        <BkKpiConfigModal
          open={configOpen}
          month={currentMonthStr}
          onClose={() => setConfigOpen(false)}
          onSaved={async () => {
            if (selectedSnapshotId === 'LIVE') {
              await loadLive(false);
            }
          }}
        />

        <PublishSnapshotModal
          open={publishOpen}
          periodType={periodType}
          cutoffDate={anchorDate}
          month={currentMonthStr}
          defaultTitle={currentTitle}
          onClose={() => setPublishOpen(false)}
          onCreated={(snap) => {
            setActiveSnapshot(snap);
            setSelectedSnapshotId(snap.id);
            void loadSnapshotsList();
          }}
        />

        {currentTeamMetrics && (
          <ReviewPresentationModal
            open={presentationOpen}
            onClose={() => setPresentationOpen(false)}
            periodType={currentPeriodType}
            periodStart={currentPeriodStart}
            cutoffDate={currentCutoffDate}
            month={currentMonthStr}
            title={currentTitle}
            teamMetrics={currentTeamMetrics}
            teamAnalysis={currentTeamAnalysis}
            staffItems={staffViewItems}
            isAdmin={viewerIsAdmin}
          />
        )}
      </div>
    </div>
  );
}

export function BkReviewWorkspace({ embedded = false }: BkReviewWorkspaceProps) {
  return (
    <Suspense fallback={<StatePanel kind="loading" title="Đang khởi tạo không gian Review & AI..." />}>
      <BkReviewWorkspaceInner embedded={embedded} />
    </Suspense>
  );
}
