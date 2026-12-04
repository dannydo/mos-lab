'use client';

import React, { useMemo } from 'react';
import { Button, Checkbox, Form, Segmented } from 'antd';
import { Sparkles, Trophy } from 'lucide-react';
import type { BkGameCadenceType } from '@mos-lab/shared';
import { AdaptiveModal, AppIcon } from '~/components/ui';
import { BkGameCoreFieldsSection } from './bk-game-create-modal/BkGameCoreFieldsSection';
import { BkGameFormatConfigSection } from './bk-game-create-modal/BkGameFormatConfigSection';
import { BkGameParticipantsSection } from './bk-game-create-modal/BkGameParticipantsSection';
import type { BkGameCreateModalProps, StaffProfileOption } from './bk-game-create-modal/bkGameCreateUtils';
import { useBkGameCreateForm } from './bk-game-create-modal/useBkGameCreateForm';
import { BkGameEntryRulesEditor } from './bk-game-studio/BkGameEntryRulesEditor';
import { BkGameStagesEditor } from './bk-game-studio/BkGameStagesEditor';
import { buildStudioPresets } from './bk-game-studio/bkGameStudioPresets';

export type { BkGameCreateModalProps, StaffProfileOption };

export default function BkGameCreateModal({ open, onClose, onSuccess }: BkGameCreateModalProps) {
  const presets = useMemo(() => buildStudioPresets(), []);
  const {
    form,
    loading,
    staffLoading,
    initialValues,
    gameType,
    cadenceType,
    isTemplate,
    setIsTemplate,
    entryRulesConfig,
    setEntryRulesConfig,
    stages,
    setStages,
    watchedMetricType,
    teamKpiTimeWindowLabel,
    currentScoringRule,
    allStaffList,
    selectedRoleFilter,
    setSelectedRoleFilter,
    roleFilterOptions,
    filteredStaffList,
    selectedParticipantIds,
    selectedTeam1Ids,
    selectedTeam2Ids,
    participantOptions,
    team1Options,
    team2Options,
    doneBonusRules,
    setDoneBonusRules,
    teamBookingDoneBonusConfig,
    setTeamBookingDoneBonusConfig,
    handleGameTypeChange,
    handleCadenceChange,
    handleApplyPreset,
    handleAddAllFiltered,
    handleClearField,
    handleSubmit,
  } = useBkGameCreateForm({ open, onClose, onSuccess });

  return (
    <AdaptiveModal
      intent="form"
      open={open}
      onCancel={onClose}
      title={
        <div className="flex items-center gap-2">
          <AppIcon icon={Trophy} size="md" className="text-amber-500" />
          <span className="font-semibold text-base">Khởi Tạo Game BK Mới</span>
        </div>
      }
      footer={null}
      width={720}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={handleSubmit}
        initialValues={initialValues}
        className="mt-3 space-y-2"
      >
        {/* Studio Quick Presets & Cadence Bar */}
        <div className="p-3 rounded-xl border border-pink-200 dark:border-pink-900/50 bg-pink-50/40 dark:bg-pink-950/20 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-pink-700 dark:text-pink-300">
              ⚡ Mẫu Tạo Nhanh (Game Ngày / Tuần / Tháng 8 Chặng):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <Button
                  key={p.key}
                  size="small"
                  onClick={() => handleApplyPreset(p)}
                  data-testid={`studio-preset-${p.key}`}
                >
                  {p.label}
                </Button>
              ))}
            </div>
          </div>

          <Segmented
            block
            size="small"
            value={cadenceType}
            onChange={(val) => handleCadenceChange(val as BkGameCadenceType)}
            options={[
              { label: '🌸 Theo Ngày', value: 'DAILY' },
              { label: '💜 Theo Tuần', value: 'WEEKLY' },
              { label: '👑 Theo Tháng', value: 'MONTHLY' },
              { label: '✨ Tùy Chỉnh', value: 'CUSTOM' },
            ]}
          />
        </div>

        <BkGameCoreFieldsSection
          form={form}
          gameType={gameType}
          watchedMetricType={watchedMetricType}
          currentScoringRule={currentScoringRule}
          onGameTypeChange={handleGameTypeChange}
        />

        {/* Mandatory Pillar 1: Entry Rules */}
        <BkGameEntryRulesEditor value={entryRulesConfig} onChange={setEntryRulesConfig} />

        {/* Mandatory Pillars 2 & 3: Multi-Stage Reward & Penalty Editor */}
        {gameType !== 'TEAM_KPI' && <BkGameStagesEditor stages={stages} onChange={setStages} />}

        <BkGameFormatConfigSection
          gameType={gameType}
          teamKpiTimeWindowLabel={teamKpiTimeWindowLabel}
          doneBonusRules={doneBonusRules}
          onDoneBonusRulesChange={setDoneBonusRules}
          teamBookingDoneBonusConfig={teamBookingDoneBonusConfig}
          onTeamBookingDoneBonusConfigChange={setTeamBookingDoneBonusConfig}
        />

        <BkGameParticipantsSection
          gameType={gameType}
          staffLoading={staffLoading}
          allStaffList={allStaffList}
          filteredStaffList={filteredStaffList}
          selectedRoleFilter={selectedRoleFilter}
          onRoleFilterChange={setSelectedRoleFilter}
          roleFilterOptions={roleFilterOptions}
          selectedParticipantIds={selectedParticipantIds}
          selectedTeam1Ids={selectedTeam1Ids}
          selectedTeam2Ids={selectedTeam2Ids}
          participantOptions={participantOptions}
          team1Options={team1Options}
          team2Options={team2Options}
          onAddAllFiltered={handleAddAllFiltered}
          onClearField={handleClearField}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 mt-6 pt-3 border-t border-slate-200 dark:border-slate-800">
          <Checkbox checked={isTemplate} onChange={(e) => setIsTemplate(e.target.checked)}>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Lưu làm Mẫu tái sử dụng (Template)
            </span>
          </Checkbox>

          <div className="flex items-center gap-3">
            <Button onClick={onClose} disabled={loading}>
              Hủy
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={loading}
              icon={<AppIcon icon={Sparkles} size="sm" />}
              className="!bg-emerald-600 hover:!bg-emerald-500 !border-emerald-600"
            >
              Khởi Tạo Game
            </Button>
          </div>
        </div>
      </Form>
    </AdaptiveModal>
  );
}
