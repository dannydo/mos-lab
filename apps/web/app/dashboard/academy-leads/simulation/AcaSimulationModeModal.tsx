'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'antd';
import { ArrowRight, Check, ClipboardCheck, GraduationCap, SlidersHorizontal, Users, WalletCards } from 'lucide-react';
import { AdaptiveModal, AppIcon } from '~/components/ui';
import { ACA_SANDBOX_MODE_OPTIONS } from './acaSandboxPresetConfig';
import { useAcademySimulation } from './AcademySimulationContext';

export function AcaSimulationModeModal() {
  const router = useRouter();
  const {
    isModeModalOpen,
    setIsModeModalOpen,
    simPresetMode,
    selectSimPresetMode,
    handoverChecklist,
    toggleChecklistItem,
    activeEntity,
  } = useAcademySimulation();

  const checkedCount = useMemo(() => handoverChecklist.filter((i) => i.checked).length, [handoverChecklist]);

  return (
    <AdaptiveModal
      intent="form"
      open={isModeModalOpen}
      onCancel={() => setIsModeModalOpen(false)}
      title={
        <span className="inline-flex items-center gap-2 text-pink-600 dark:text-pink-300 font-bold">
          <AppIcon icon={SlidersHorizontal} className="w-4 h-4" />
          <span>Đa Chế Độ Sandbox ACA · Tập Luyện &amp; Kiểm Tra Hồ Sơ</span>
        </span>
      }
      footer={
        <div className="flex justify-end">
          <Button type="primary" onClick={() => setIsModeModalOpen(false)}>
            Xong
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-pink-500">
            1. Chọn mục tiêu bài tập Sandbox
          </div>
          {ACA_SANDBOX_MODE_OPTIONS.map((opt) => {
            const isSelected = simPresetMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => selectSimPresetMode(opt.id)}
                className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-pink-50 dark:bg-pink-500/15 border-pink-400 text-pink-950 dark:text-pink-100'
                    : 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{opt.title}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-pink-500 shrink-0" />}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 mb-0">{opt.description}</p>
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            2. Di chuyển nhanh 3 màn hình liên thông
            {activeEntity ? ` · ${activeEntity.name}` : ''}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setIsModeModalOpen(false);
                router.push('/dashboard/academy-leads/lead-manager');
              }}
              className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-between cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-purple-500" />
                <span>Lead Manager</span>
              </span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsModeModalOpen(false);
                router.push('/dashboard/academy-leads/payments');
              }}
              className="px-2.5 py-2 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-xs font-semibold flex items-center justify-between cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <WalletCards className="w-3.5 h-3.5 text-amber-500" />
                <span>Thu học phí</span>
              </span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsModeModalOpen(false);
                router.push(
                  activeEntity?.studentId
                    ? `/dashboard/academy-leads?studentId=${activeEntity.studentId}`
                    : '/dashboard/academy-leads'
                );
              }}
              className="px-2.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-xs font-semibold flex items-center justify-between cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5 text-emerald-500" />
                <span>Học viên GV</span>
              </span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>3. Check Hồ Sơ Bàn Giao Chuẩn SOP</span>
            </span>
            <span className="text-[11px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {checkedCount}/{handoverChecklist.length} Đạt
            </span>
          </div>
          <div className="space-y-1.5">
            {handoverChecklist.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleChecklistItem(item.id)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-left text-xs cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">{item.label}</div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">{item.note}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10.5px] font-bold shrink-0 ${
                    item.checked
                      ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {item.checked ? 'Đủ ✓' : 'Kiểm tra'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </AdaptiveModal>
  );
}
