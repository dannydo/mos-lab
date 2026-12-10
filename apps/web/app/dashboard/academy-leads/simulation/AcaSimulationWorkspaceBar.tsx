'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createPortal } from 'react-dom';
import { Dropdown, Popconfirm, Select, Tooltip } from 'antd';
import {
  ChevronDown,
  Eye,
  FlaskConical,
  GraduationCap,
  History,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserCog,
  Users,
  WalletCards,
  X,
  Zap,
} from 'lucide-react';
import type { AcademySimulationRolePlay } from '@mos-lab/shared';
import { ACA_SANDBOX_MODE_OPTIONS, ACA_SIM_PERSONA_OPTIONS } from './acaSandboxPresetConfig';
import { useAcademySimulation } from './AcademySimulationContext';

export function AcaSimulationWorkspaceBar() {
  const pathname = usePathname();
  const {
    isSimulationMode,
    isBusy,
    simContext,
    instructors,
    targetStaffId,
    rolePlay,
    rolePlayInstructorId,
    isReadOnlyMentorView,
    activeEntity,
    attempts,
    simPresetMode,
    setIsModeModalOpen,
    openHistoryForEntity,
    selectTargetStaff,
    selectRolePlay,
    seedPresetPersona,
    executeSimAction,
    fastForwardActive,
    toggleSimulationMode,
  } = useAcademySimulation();

  if (!isSimulationMode) return null;

  const activePreset = ACA_SANDBOX_MODE_OPTIONS.find((m) => m.id === simPresetMode) || ACA_SANDBOX_MODE_OPTIONS[0];
  const attemptCount = Math.max(activeEntity?.attemptCount || 0, attempts.length);
  const fastForwardUnlocked = Boolean(activeEntity?.fastForwardUnlocked || attemptCount >= 1);
  const mentees = simContext?.mentees || [];
  const canInspect = Boolean(simContext?.canInspectOthers && mentees.length > 0);

  const isLeadPage = pathname?.startsWith('/dashboard/academy-leads/lead-manager');
  const isPaymentPage = pathname?.startsWith('/dashboard/academy-leads/payments');
  const isStudentPage = pathname === '/dashboard/academy-leads';

  return (
    <>
      <div
        data-testid="aca-simulation-workspace-bar"
        className="sticky top-0 z-40 px-3 py-1.5 border-b border-pink-300/80 dark:border-pink-400/30 bg-pink-50/95 dark:bg-pink-950/90 text-pink-950 dark:text-pink-100 backdrop-blur-sm flex items-center justify-between gap-2 flex-wrap shadow-xs"
      >
        {/* Left cluster: Sandbox identity / Mentee selector + PA badge + Mode */}
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          {canInspect ? (
            <Select
              size="small"
              value={targetStaffId ?? 0}
              onChange={(val) => selectTargetStaff(val && Number(val) > 0 ? Number(val) : null)}
              className="min-w-[175px] max-w-[220px]"
              popupMatchSelectWidth={false}
              options={[
                { value: 0, label: '🧪 Sandbox của tôi' },
                ...mentees.map((m) => ({
                  value: m.staffId,
                  label: `${m.displayName} (${m.activeAttemptsCount} PA · ${m.draftLeadsCount} nháp)`,
                })),
              ]}
            />
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-500/15 dark:bg-pink-500/25 text-pink-800 dark:text-pink-200 text-[11px] font-black uppercase tracking-wide">
              <FlaskConical className="w-3 h-3 text-pink-500" />
              <span>Mô phỏng ACA</span>
            </span>
          )}

          {isReadOnlyMentorView && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-200 text-[10.5px] font-bold">
              <Eye className="w-3 h-3" />
              <span>Xem &amp; Chấm bài</span>
            </span>
          )}

          {activeEntity && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/80 dark:bg-slate-900/70 border border-pink-200 dark:border-pink-500/30 text-[11px] font-bold tabular-nums max-w-[220px]">
              <span className="truncate">{activeEntity.name}</span>
              <span className="text-pink-600 dark:text-pink-300 shrink-0">· PA #{Math.max(1, attemptCount + 1)}</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => setIsModeModalOpen(true)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/90 dark:bg-slate-900 border border-pink-200 dark:border-pink-500/30 hover:bg-pink-100 dark:hover:bg-pink-500/20 text-[11px] font-bold cursor-pointer transition-colors"
            title="Chọn chế độ Sandbox & Check Hồ Sơ Bàn Giao"
          >
            <SlidersHorizontal className="w-3 h-3 text-pink-500" />
            <span>{activePreset.shortLabel}</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {/* Role-Play Switcher */}
          {simContext?.canSwitchRolePlay !== false && (
            <div className="inline-flex items-center gap-1">
              <Select
                size="small"
                value={rolePlay}
                disabled={isReadOnlyMentorView}
                onChange={(val: AcademySimulationRolePlay) =>
                  selectRolePlay(
                    val,
                    val === 'INSTRUCTOR' ? (rolePlayInstructorId ?? instructors[0]?.id ?? null) : null
                  )
                }
                className="min-w-[138px]"
                popupMatchSelectWidth={false}
                suffixIcon={<UserCog className="w-3 h-3 text-pink-500" />}
                options={[
                  { value: 'AUTO', label: 'Vai: Tự động (Full)' },
                  { value: 'SALES', label: 'Đóng vai: Sales' },
                  { value: 'INSTRUCTOR', label: 'Đóng vai: Giáo viên' },
                ]}
              />
              {rolePlay === 'INSTRUCTOR' && instructors.length > 0 && (
                <Select
                  size="small"
                  value={rolePlayInstructorId ?? instructors[0]?.id}
                  disabled={isReadOnlyMentorView}
                  onChange={(instId) => selectRolePlay('INSTRUCTOR', Number(instId))}
                  className="min-w-[140px]"
                  popupMatchSelectWidth={false}
                  options={instructors.map((i) => ({ value: i.id, label: `GV: ${i.displayName}` }))}
                />
              )}
            </div>
          )}

          {simContext?.lockedToInstructor && (
            <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-200">
              Góc nhìn Giáo viên (Đã khóa phạm vi)
            </span>
          )}
        </div>

        {/* Center/Right: Cross-screen nav + Personas + Fast-Forward + Revert + History + Exit */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="hidden xl:inline-flex items-center rounded-full bg-white/80 dark:bg-slate-900/70 border border-pink-200 dark:border-pink-500/30 p-0.5 text-[11px] font-semibold">
            <Link
              href="/dashboard/academy-leads/lead-manager"
              className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 transition-colors ${
                isLeadPage
                  ? 'bg-pink-600 text-white'
                  : 'text-pink-900 dark:text-pink-200 hover:bg-pink-100 dark:hover:bg-pink-500/20'
              }`}
            >
              <Users className="w-3 h-3" />
              <span>Lead Manager</span>
            </Link>
            <Link
              href="/dashboard/academy-leads/payments"
              className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 transition-colors ${
                isPaymentPage
                  ? 'bg-pink-600 text-white'
                  : 'text-pink-900 dark:text-pink-200 hover:bg-pink-100 dark:hover:bg-pink-500/20'
              }`}
            >
              <WalletCards className="w-3 h-3" />
              <span>Thu học phí</span>
            </Link>
            <Link
              href="/dashboard/academy-leads"
              className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 transition-colors ${
                isStudentPage
                  ? 'bg-pink-600 text-white'
                  : 'text-pink-900 dark:text-pink-200 hover:bg-pink-100 dark:hover:bg-pink-500/20'
              }`}
            >
              <GraduationCap className="w-3 h-3" />
              <span>Học viên</span>
            </Link>
          </div>

          {!isReadOnlyMentorView && (
            <>
              <Dropdown
                trigger={['click']}
                disabled={isBusy}
                menu={{
                  items: ACA_SIM_PERSONA_OPTIONS.map((p) => ({
                    key: p.id,
                    label: (
                      <div className="py-0.5 max-w-[260px]">
                        <div className="font-bold text-xs flex items-center justify-between gap-2">
                          <span>{p.label}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-pink-500/15 text-pink-600">
                            {p.badge}
                          </span>
                        </div>
                        <div className="text-[11px] opacity-70 whitespace-normal">{p.description}</div>
                      </div>
                    ),
                    onClick: () => void seedPresetPersona(p.id),
                  })),
                }}
              >
                <button
                  type="button"
                  disabled={isBusy}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-pink-200 dark:border-pink-500/30 hover:bg-pink-100 dark:hover:bg-pink-500/20 text-[11px] font-bold cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-pink-500" />
                  <span>+ Hồ sơ mẫu</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
              </Dropdown>

              <Dropdown
                trigger={['click']}
                disabled={isBusy || !activeEntity}
                menu={{
                  items: [
                    {
                      key: 'READY_FOR_HANDOVER',
                      disabled: !fastForwardUnlocked,
                      label: (
                        <div className="py-0.5 max-w-[260px]">
                          <div className="font-bold text-xs">⚡ Tua nhanh → Đã thu cọc · Chờ bàn giao</div>
                          <div className="text-[11px] opacity-70 whitespace-normal">
                            {fastForwardUnlocked
                              ? 'Tự chấm Tố Chất, in phiếu & xác nhận cọc ngay.'
                              : 'Khóa: Cần hoàn tất PA #1 đủ SOP để mở khóa.'}
                          </div>
                        </div>
                      ),
                      onClick: () => void fastForwardActive('READY_FOR_HANDOVER'),
                    },
                    {
                      key: 'READY_FOR_GRADUATION',
                      disabled: !fastForwardUnlocked,
                      label: (
                        <div className="py-0.5 max-w-[260px]">
                          <div className="font-bold text-xs">⚡ Tua nhanh → Đủ buổi · Mẫu · 0đ nợ</div>
                          <div className="text-[11px] opacity-70 whitespace-normal">
                            {fastForwardUnlocked
                              ? 'Hoàn thành buổi/mẫu & thu đủ học phí để xét Tốt nghiệp.'
                              : 'Khóa: Cần hoàn tất PA #1 đủ SOP để mở khóa.'}
                          </div>
                        </div>
                      ),
                      onClick: () => void fastForwardActive('READY_FOR_GRADUATION'),
                    },
                  ],
                }}
              >
                <Tooltip
                  title={
                    !activeEntity
                      ? 'Mở một Lead hoặc Học viên để dùng Tua nhanh'
                      : fastForwardUnlocked
                        ? 'Tua nhanh quy trình từ PA #2+'
                        : 'Hoàn tất PA #1 theo SOP để mở khóa Tua nhanh'
                  }
                >
                  <button
                    type="button"
                    disabled={isBusy || !activeEntity}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer disabled:opacity-50 ${
                      fastForwardUnlocked
                        ? 'bg-amber-400/20 border-amber-400/60 text-amber-800 dark:text-amber-200 hover:bg-amber-400/30'
                        : 'bg-white/60 dark:bg-slate-900/60 border-pink-200 dark:border-pink-500/25'
                    }`}
                  >
                    <Zap className="w-3 h-3 text-amber-500" />
                    <span>Tua nhanh</span>
                  </button>
                </Tooltip>
              </Dropdown>

              <Dropdown
                trigger={['click']}
                disabled={isBusy}
                menu={{
                  items: [
                    {
                      key: 'SIM_REVERT_TO_TALENT',
                      disabled: !activeEntity,
                      label: '↺ Quay lại Tố Chất & Báo giá (Lưu PA)',
                      onClick: () => void executeSimAction({ action: 'SIM_REVERT_TO_TALENT' }),
                    },
                    {
                      key: 'SIM_REVERT_TO_PENDING_TEACHER',
                      disabled: !activeEntity?.studentId,
                      label: '↺ Quay lại Chờ GV nhận lớp (Lưu PA)',
                      onClick: () => void executeSimAction({ action: 'SIM_REVERT_TO_PENDING_TEACHER' }),
                    },
                    {
                      key: 'SIM_RESET_ENTITY',
                      disabled: !activeEntity,
                      label: '⟲ Reset hồ sơ này về trạng thái gốc',
                      onClick: () => void executeSimAction({ action: 'SIM_RESET_ENTITY' }),
                    },
                    { type: 'divider' as const },
                    {
                      key: 'SIM_CLEAR_MY_SANDBOX',
                      danger: true,
                      icon: <Trash2 className="w-3.5 h-3.5" />,
                      label: (
                        <Popconfirm
                          title="Dọn trắng toàn bộ Sandbox cá nhân?"
                          description="Xóa toàn bộ Lead nháp, phiếu Tố Chất, cọc & tiến độ mô phỏng của bạn."
                          okText="Dọn trắng"
                          cancelText="Hủy"
                          okButtonProps={{ danger: true }}
                          onConfirm={() => void executeSimAction({ action: 'SIM_CLEAR_MY_SANDBOX' })}
                        >
                          <span>Dọn trắng toàn bộ Sandbox của tôi</span>
                        </Popconfirm>
                      ),
                    },
                  ],
                }}
              >
                <button
                  type="button"
                  disabled={isBusy}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-pink-200 dark:border-pink-500/30 hover:bg-pink-100 dark:hover:bg-pink-500/20 text-[11px] font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3 text-pink-500" />
                  <span>Hoàn tác</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
              </Dropdown>
            </>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={() => void openHistoryForEntity()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-pink-200 dark:border-pink-500/30 hover:bg-pink-100 dark:hover:bg-pink-500/20 text-[11px] font-bold tabular-nums cursor-pointer"
            title="So sánh các phương án PA #1, PA #2..."
          >
            <History className="w-3 h-3 text-pink-500" />
            <span>Lịch sử PA</span>
            {attemptCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-pink-500 text-white text-[10px] leading-tight">
                {attemptCount}
              </span>
            )}
          </button>

          <Tooltip title="Thoát chế độ Mô phỏng, quay về dữ liệu thực tế">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => toggleSimulationMode(false)}
              aria-label="Thoát chế độ Mô phỏng ACA"
              className="inline-flex items-center justify-center p-1 rounded-lg text-pink-700 dark:text-pink-300 hover:bg-pink-500/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-hidden="true"
            data-testid="aca-simulation-screen-border"
            className="pointer-events-none fixed inset-0 z-[95] border-2 border-pink-400/75"
          />,
          document.body
        )}
    </>
  );
}
