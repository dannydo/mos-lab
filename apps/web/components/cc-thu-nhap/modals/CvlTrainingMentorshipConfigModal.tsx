'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Input, Segmented, Select, message } from 'antd';
import { GraduationCap, Plus, Search, ShieldCheck } from 'lucide-react';
import type {
  CvlMenteeLifecycleSummary,
  CvlTrainingMentorshipPair,
  CvlTrainingMentorshipStaffOption,
} from '@mos-lab/shared';
import {
  DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG,
  isDateRangeOverlapping,
  removeVietnameseTones,
  validateStrictOneToOneMentorshipPairs,
} from '@mos-lab/shared';
import { AdaptiveModal, AdaptiveOverlayFooter } from '~/components/ui';
import { CvFeather1Badge } from '~/app/ios-app/components/ui-kit/CvFeatherLabels';
import { apiClient } from '~/lib/api-client';
import { CvlTrainingMentorshipPairCard, type ResolveMentorshipOutcomePayload } from './CvlTrainingMentorshipPairCard';

export interface CvlTrainingMentorshipConfigModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

type ModalPairTab = 'ACTIVE' | 'HISTORY';

const BRANCH_FILTER_OPTIONS = [
  { value: 'ALL', label: 'Tất cả CN' },
  { value: 'DT', label: 'Đề Thám (DT)' },
  { value: 'EP', label: 'Estella Place (EP)' },
];

function getLocalTodayYmd(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

function isResolvedPair(pair: CvlTrainingMentorshipPair): boolean {
  return pair.outcome === 'GRADUATED' || pair.outcome === 'EXTENDED' || pair.outcome === 'RETURNED_TO_CV';
}

function activePairSortRank(pair: CvlTrainingMentorshipPair, todayYmd: string): number {
  if (!pair.isActive) return 3;
  if (todayYmd > pair.endDate) return 0; // Pending graduation first
  if (todayYmd >= pair.startDate) return 1; // Currently active training
  return 2; // Upcoming
}

export default function CvlTrainingMentorshipConfigModal({
  open,
  onClose,
  onSaved,
}: CvlTrainingMentorshipConfigModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resolvingPairId, setResolvingPairId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [pairs, setPairs] = useState<CvlTrainingMentorshipPair[]>([]);
  const [savedPairIds, setSavedPairIds] = useState<Set<string>>(new Set());
  const [ccMentors, setCcMentors] = useState<CvlTrainingMentorshipStaffOption[]>([]);
  const [cvlMentees, setCvlMentees] = useState<CvlTrainingMentorshipStaffOption[]>([]);
  const [menteeLifecycleByStaffId, setMenteeLifecycleByStaffId] = useState<Record<number, CvlMenteeLifecycleSummary>>(
    {}
  );
  const [updatedMeta, setUpdatedMeta] = useState<{ updatedAt?: string; updatedBy?: string }>({});
  const [activeTab, setActiveTab] = useState<ModalPairTab>('ACTIVE');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const applyResponse = useCallback((res: Awaited<ReturnType<typeof apiClient.kpi.getCvlTrainingMentorshipConfig>>) => {
    const nextPairs = res.config?.pairs || DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs;
    setPairs(nextPairs);
    setSavedPairIds(new Set(nextPairs.map((p) => p.id)));
    setCcMentors(res.staffOptions?.ccMentors || []);
    setCvlMentees(res.staffOptions?.cvlMentees || []);
    setMenteeLifecycleByStaffId(res.menteeLifecycleByStaffId || {});
    setUpdatedMeta({
      updatedAt: res.config?.updatedAt,
      updatedBy: res.config?.updatedBy,
    });
    setValidationError(null);
  }, []);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.kpi.getCvlTrainingMentorshipConfig();
      applyResponse(res);
    } catch (err) {
      console.error('Failed to load CVL training mentorship config:', err);
      message.error('Không thể tải cấu hình kèm cặp đào tạo Chuyên Viên Tự Chủ.');
    } finally {
      setLoading(false);
    }
  }, [applyResponse]);

  useEffect(() => {
    if (open) {
      void loadConfig();
    }
  }, [open, loadConfig]);

  const updatePairAt = (index: number, patch: Partial<CvlTrainingMentorshipPair>) => {
    setValidationError(null);
    setPairs((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const todayYmd = getLocalTodayYmd();

  const handleAddPair = () => {
    const [yStr, mStr] = todayYmd.split('-');
    const yearNum = Number(yStr) || new Date().getFullYear();
    const monthNum = Number(mStr) || new Date().getMonth() + 1;
    const ym = `${yearNum}-${String(monthNum).padStart(2, '0')}`;
    const lastDay = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
    const monthStart = `${ym}-01`;
    const monthEnd = `${ym}-${String(lastDay).padStart(2, '0')}`;

    const overlappingActive = pairs.filter(
      (p) => p.isActive && !isResolvedPair(p) && isDateRangeOverlapping(p.startDate, p.endDate, monthStart, monthEnd)
    );
    const busyMentorIds = new Set(overlappingActive.map((p) => p.mentorLegacyStaffId));
    const busyMenteeIds = new Set(overlappingActive.map((p) => p.menteeLegacyStaffId));

    const firstMentor = ccMentors.find((m) => !busyMentorIds.has(m.legacyStaffId)) || ccMentors[0];
    const firstMentee =
      cvlMentees.find((m) => {
        if (busyMenteeIds.has(m.legacyStaffId)) return false;
        if (firstMentor && m.legacyStaffId === firstMentor.legacyStaffId) return false;
        const lifecycle = menteeLifecycleByStaffId[m.legacyStaffId];
        return !lifecycle || lifecycle.status === 'CV';
      }) ||
      cvlMentees.find(
        (m) => !busyMenteeIds.has(m.legacyStaffId) && (!firstMentor || m.legacyStaffId !== firstMentor.legacyStaffId)
      ) ||
      cvlMentees[0];

    const newPair: CvlTrainingMentorshipPair = {
      id: `pair-${Date.now()}`,
      mentorLegacyStaffId: firstMentor?.legacyStaffId || 46092,
      mentorDisplayName: firstMentor?.displayName || 'Quang Khải CC',
      mentorRoleGroup:
        firstMentor?.roleGroup === 'CVL' || firstMentor?.roleGroup === 'CVLL' ? firstMentor.roleGroup : 'CC',
      menteeLegacyStaffId: firstMentee?.legacyStaffId || 47510,
      menteeDisplayName: firstMentee?.displayName || 'HânEmBé',
      storeCode: firstMentee?.storeCode || firstMentor?.storeCode || 'EP',
      startDate: monthStart,
      endDate: monthEnd,
      fixedAllowanceVnd: 1_000_000,
      menteeBonusShareRate: 0.5,
      minComboRateThreshold: 0.2,
      isActive: true,
      outcome: 'ACTIVE',
      note: `Kỳ Training CVL ${ym}`,
    };
    setValidationError(null);
    setActiveTab('ACTIVE');
    setBranchFilter('ALL');
    setSearchQuery('');
    setPairs((prev) => [...prev, newPair]);
  };

  const handleRemovePair = (index: number) => {
    setValidationError(null);
    setPairs((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSave = async () => {
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      if (!p.mentorLegacyStaffId || !p.menteeLegacyStaffId) {
        message.error(`Cặp #${i + 1}: Vui lòng chọn đầy đủ Mentor và Mentee CVL.`);
        return;
      }
      if (p.mentorLegacyStaffId === p.menteeLegacyStaffId) {
        message.error(`Cặp #${i + 1}: Mentor và Mentee CVL không được trùng một người.`);
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(p.endDate)) {
        message.error(`Cặp #${i + 1}: Ngày bắt đầu / kết thúc phải đúng định dạng YYYY-MM-DD.`);
        return;
      }
      if (p.startDate > p.endDate) {
        message.error(`Cặp #${i + 1}: Ngày bắt đầu không được lớn hơn ngày kết thúc.`);
        return;
      }
    }

    const strictCheck = validateStrictOneToOneMentorshipPairs(pairs);
    if (!strictCheck.valid) {
      const errMsg = strictCheck.errors[0] || 'Cấu hình Mentor – Mentee 1-kèm-1 bị trùng lịch.';
      setValidationError(errMsg);
      message.error(errMsg);
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.kpi.updateCvlTrainingMentorshipConfig({ pairs });
      applyResponse(res);
      message.success('Đã lưu cấu hình Đào tạo Chuyên Viên Tự Chủ & cập nhật hạch toán lương!');
      onSaved?.();
      onClose();
    } catch (err: unknown) {
      const apiMsg =
        typeof err === 'object' &&
        err !== null &&
        'response' in err &&
        typeof (err as { response?: { data?: { error?: string } } }).response?.data?.error === 'string'
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : null;
      if (apiMsg) setValidationError(apiMsg);
      message.error(apiMsg || 'Không thể lưu cấu hình đào tạo Chuyên Viên Tự Chủ.');
    } finally {
      setSaving(false);
    }
  };

  const handleResolveOutcome = async (payload: ResolveMentorshipOutcomePayload) => {
    setResolvingPairId(payload.pairId);
    setValidationError(null);
    try {
      const res = await apiClient.kpi.resolveCvlTrainingMentorship(payload);
      applyResponse(res);
      message.success('Đã cập nhật trạng thái tốt nghiệp / gia hạn kỳ Training CVL!');
      onSaved?.();
    } catch (err: unknown) {
      const apiMsg =
        typeof err === 'object' &&
        err !== null &&
        'response' in err &&
        typeof (err as { response?: { data?: { error?: string } } }).response?.data?.error === 'string'
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : null;
      if (apiMsg) setValidationError(apiMsg);
      message.error(apiMsg || 'Không thể cập nhật kết quả đào tạo CVL.');
    } finally {
      setResolvingPairId(null);
    }
  };

  const { activeCount, historyCount, visibleEntries } = useMemo(() => {
    const indexed = pairs.map((pair, originalIndex) => ({ pair, originalIndex }));
    const activeItems = indexed.filter((item) => !isResolvedPair(item.pair));
    const historyItems = indexed.filter((item) => isResolvedPair(item.pair));

    const sourceList = activeTab === 'ACTIVE' ? activeItems : historyItems;
    const normalizedSearch = removeVietnameseTones(searchQuery.trim());

    const filtered = sourceList.filter(({ pair }) => {
      if (branchFilter !== 'ALL' && pair.storeCode !== branchFilter) return false;
      if (!normalizedSearch) return true;
      const haystack = removeVietnameseTones(
        `${pair.mentorDisplayName} ${pair.menteeDisplayName} ${pair.storeCode} ${pair.note || ''}`
      );
      return haystack.includes(normalizedSearch);
    });

    const sorted = [...filtered].sort((a, b) => {
      if (activeTab === 'ACTIVE') {
        const rankDiff = activePairSortRank(a.pair, todayYmd) - activePairSortRank(b.pair, todayYmd);
        if (rankDiff !== 0) return rankDiff;
        return b.pair.startDate.localeCompare(a.pair.startDate);
      }
      const endDiff = b.pair.endDate.localeCompare(a.pair.endDate);
      if (endDiff !== 0) return endDiff;
      return String(b.pair.resolvedAt || '').localeCompare(String(a.pair.resolvedAt || ''));
    });

    return {
      activeCount: activeItems.length,
      historyCount: historyItems.length,
      visibleEntries: sorted,
    };
  }, [pairs, activeTab, branchFilter, searchQuery, todayYmd]);

  return (
    <AdaptiveModal
      intent="data"
      open={open}
      onCancel={onClose}
      width={920}
      title={
        <div className="flex items-center gap-2.5 pr-6">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
            <GraduationCap className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
              <span>Gán Mentor 1-kèm-1 &amp; Đào Tạo CVL</span>
              <CvFeather1Badge className="text-xs text-amber-500" />
            </div>
            <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
              Điều răn CC-006 v1.3.0 &amp; CV-002 v2.12.0 · 1 Mentor kèm tối đa 1 Mentee trong cùng kỳ
            </div>
          </div>
        </div>
      }
      footer={
        <AdaptiveOverlayFooter>
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button onClick={handleAddPair} disabled={loading || saving}>
              <span className="inline-flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm cặp Mentor – Mentee</span>
              </span>
            </Button>
            <div className="flex items-center gap-2">
              <Button onClick={onClose} disabled={saving}>
                Đóng
              </Button>
              <Button type="primary" loading={saving} onClick={handleSave}>
                Lưu &amp; Tính Lại Bảng Lương
              </Button>
            </div>
          </div>
        </AdaptiveOverlayFooter>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-slate-700 dark:text-slate-200">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div className="space-y-1">
              <div className="font-semibold text-amber-700 dark:text-amber-300">
                Quy chế Mentor 1-kèm-1 &amp; Quyền lợi trong / sau Training:
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-300">
                <li>
                  Mentor gồm <strong>CC</strong>, <strong>CVL</strong> hoặc <strong>CVLL Chính thức</strong> (ràng buộc
                  chặt 1 Mentor kèm tối đa 1 Mentee trong khoảng thời gian giao nhau). Gán Training tự mở quyền vào{' '}
                  <code>/ios-app</code> cho Mentee.
                </li>
                <li>
                  <strong>Trong Training:</strong> Mentee nhận trọn 100% Combo, Dưỡng mi, Thu nợ &ge;500K, 90% Tip và
                  +2k/h; Mentor (kể cả CC hay CVL) nhận 0đ trên đơn Mentee và được tổng kết{' '}
                  <strong className="tabular-nums">1.000.000đ + 50%</strong> thu nhập tăng thêm khi Mentee đạt Combo
                  &ge; <strong className="tabular-nums">20.0%</strong>.
                </li>
                <li>
                  <strong>Sau khi Duyệt lên CVL Chính thức (từ 01/12/2026):</strong> 100% CV Xoay, 0đ CC Xoay; Tip{' '}
                  <strong className="tabular-nums">70% nối mi + 20% tư vấn chia 50/50 IN-OUT</strong>; Combo / Thu nợ /
                  Dưỡng mi &amp; tử số % Combo tính <strong className="tabular-nums">100%</strong> khi tự IN&amp;OUT
                  hoặc <strong className="tabular-nums">50%</strong> khi chỉ làm IN hoặc OUT.
                </li>
              </ul>
            </div>
          </div>
        </div>

        {validationError && <Alert type="error" showIcon message={validationError} />}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-900/50">
          <Segmented<ModalPairTab>
            size="small"
            value={activeTab}
            onChange={(val) => setActiveTab(val)}
            options={[
              {
                value: 'ACTIVE',
                label: (
                  <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                    <span>Đang hoạt động &amp; Chờ chốt</span>
                    <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                      {activeCount}
                    </span>
                  </span>
                ),
              },
              {
                value: 'HISTORY',
                label: (
                  <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                    <span>Lịch sử đã chốt</span>
                    <span className="rounded-full bg-slate-500/20 px-1.5 py-0.2 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      {historyCount}
                    </span>
                  </span>
                ),
              },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Select
              size="small"
              className="w-36"
              value={branchFilter}
              onChange={(val) => setBranchFilter(val)}
              options={BRANCH_FILTER_OPTIONS}
            />
            <Input
              size="small"
              allowClear
              className="w-44"
              prefix={<Search className="h-3.5 w-3.5 text-slate-400" />}
              placeholder="Tìm Mentor / Mentee..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Đang tải cấu hình cặp đào tạo...
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            {pairs.length === 0
              ? 'Chưa có cặp đào tạo nào. Nhấn “Thêm cặp Mentor – Mentee” để cấu hình.'
              : activeTab === 'ACTIVE'
                ? 'Không có cặp đào tạo đang chạy phù hợp bộ lọc. Nhấn “Thêm cặp Mentor – Mentee” để mở đợt mới.'
                : 'Chưa có cặp đào tạo nào được chốt vào lịch sử phù hợp bộ lọc.'}
          </div>
        ) : (
          <div className="space-y-3">
            {visibleEntries.map(({ pair, originalIndex }) => (
              <CvlTrainingMentorshipPairCard
                key={pair.id || originalIndex}
                pair={pair}
                index={originalIndex}
                isSavedPair={savedPairIds.has(pair.id)}
                resolvingPairId={resolvingPairId}
                todayYmd={todayYmd}
                ccMentors={ccMentors}
                cvlMentees={cvlMentees}
                menteeLifecycleByStaffId={menteeLifecycleByStaffId}
                onUpdate={updatePairAt}
                onRemove={handleRemovePair}
                onResolveOutcome={handleResolveOutcome}
              />
            ))}
          </div>
        )}

        {updatedMeta.updatedAt && (
          <div className="text-right text-[11px] tabular-nums text-slate-400">
            Cập nhật gần nhất: {new Date(updatedMeta.updatedAt).toLocaleString('vi-VN')} bởi{' '}
            {updatedMeta.updatedBy || 'Admin'}
          </div>
        )}
      </div>
    </AdaptiveModal>
  );
}
