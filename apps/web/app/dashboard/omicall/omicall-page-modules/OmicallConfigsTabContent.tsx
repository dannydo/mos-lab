'use client';

import React, { useMemo } from 'react';
import { Collapse, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Headphones, PhoneCall, Users } from 'lucide-react';
import type { OmiCallSipPoolGroup, OmiCallSipPoolSlotPayload, OmiCallSipPoolStatusPayload } from '@mos-lab/shared';
import { OMICALL_TEAM_CALL_HOTLINES } from '@mos-lab/shared';
import type { FormInstance } from 'antd';
import { AppIcon, DataTable, StatusTag } from '~/components/ui';
import { OmicallSipPoolSection } from './OmicallSipPoolSection';
import type { OmicallConfigRow } from './omicallPageTypes';
import type { OmicallSipPoolFormValues } from './useOmicallSipPoolAdmin';

const { Paragraph, Text } = Typography;

export interface OmicallConfigsTabContentProps {
  columns: ColumnsType<OmicallConfigRow>;
  configs: OmicallConfigRow[];
  loadingConfigs: boolean;
  poolSlots: OmiCallSipPoolSlotPayload[];
  poolSummaryByGroup: Record<string, OmiCallSipPoolStatusPayload>;
  loadingPool: boolean;
  poolModalOpen: boolean;
  editingSlot: OmiCallSipPoolSlotPayload | null;
  poolForm: FormInstance<OmicallSipPoolFormValues>;
  submittingSlot: boolean;
  releasingSlotId: number | null;
  onRefreshPool: () => void;
  onOpenPoolModal: (slot?: OmiCallSipPoolSlotPayload | null, defaultGroup?: OmiCallSipPoolGroup) => void;
  onClosePoolModal: () => void;
  onSavePoolSlot: () => void | Promise<void>;
  onDeletePoolSlot: (slot: OmiCallSipPoolSlotPayload) => void | Promise<void>;
  onForceReleaseSlot: (slot: OmiCallSipPoolSlotPayload) => void | Promise<void>;
}

export function OmicallConfigsTabContent({
  columns,
  configs,
  loadingConfigs,
  poolSlots,
  poolSummaryByGroup,
  loadingPool,
  poolModalOpen,
  editingSlot,
  poolForm,
  submittingSlot,
  releasingSlotId,
  onRefreshPool,
  onOpenPoolModal,
  onClosePoolModal,
  onSavePoolSlot,
  onDeletePoolSlot,
  onForceReleaseSlot,
}: OmicallConfigsTabContentProps) {
  const bkTelesalesConfigs = useMemo(() => configs.filter((c) => c.isBkTelesales), [configs]);
  const cskhConfigs = useMemo(() => configs.filter((c) => !c.isBkTelesales && c.isCskhTeam), [configs]);
  const otherConfigs = useMemo(() => configs.filter((c) => !c.isBkTelesales && !c.isCskhTeam), [configs]);
  const eligibleCount = bkTelesalesConfigs.length + cskhConfigs.length;
  const enabledEligibleCount = useMemo(
    () => bkTelesalesConfigs.filter((c) => c.isEnabled).length + cskhConfigs.filter((c) => c.isEnabled).length,
    [bkTelesalesConfigs, cskhConfigs]
  );
  const simulatedEligibleCount = Math.max(0, eligibleCount - enabledEligibleCount);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface-raised,var(--mos-surface))] px-4 py-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 font-semibold text-sm text-[var(--mos-text-primary)]">
            <AppIcon icon={PhoneCall} size={16} className="text-emerald-500" />
            <span>Cấp quyền gọi OmiCall cho đội ngũ BK Telesales &amp; CSKH</span>
            <StatusTag
              status={enabledEligibleCount > 0 ? 'success' : 'default'}
              label={`OmiCall thật: ${enabledEligibleCount}/${eligibleCount}`}
            />
            <StatusTag status="processing" label={`Mô phỏng (ĐT ngoài): ${simulatedEligibleCount}`} />
          </div>
          <Paragraph className="!mb-0 text-xs text-[var(--mos-text-secondary)]">
            Nhân sự chưa bật OmiCall thật sẽ chạy chế độ Mô phỏng (ĐT ngoài). Nhân sự được Admin BẬT gọi qua Kho 5 SIP
            (3 SIP Chung Telesales · 1 SIP CSKH · 1 SIP Admin), xoay vòng 2 đầu số Team Call 1 &amp; 2 và bắt buộc chờ
            khi Pool đang bận.
          </Paragraph>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {OMICALL_TEAM_CALL_HOTLINES.map((hotline) => (
            <div
              key={hotline.number}
              className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs"
            >
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">{hotline.label}: </span>
              <span className="font-mono font-bold tabular-nums text-[var(--mos-text-primary)]">{hotline.number}</span>
            </div>
          ))}
        </div>
      </div>

      <OmicallSipPoolSection
        slots={poolSlots}
        summaryByGroup={poolSummaryByGroup}
        loadingPool={loadingPool}
        poolModalOpen={poolModalOpen}
        editingSlot={editingSlot}
        poolForm={poolForm}
        submittingSlot={submittingSlot}
        releasingSlotId={releasingSlotId}
        onRefresh={onRefreshPool}
        onOpenModal={onOpenPoolModal}
        onCloseModal={onClosePoolModal}
        onSaveModal={onSavePoolSlot}
        onDeleteSlot={onDeletePoolSlot}
        onForceRelease={onForceReleaseSlot}
      />

      <div>
        <div className="mb-3 flex items-center gap-2">
          <AppIcon icon={Users} size={16} className="text-[var(--color-primary)]" />
          <Text strong className="text-sm">
            Nhóm BK Telesales ({bkTelesalesConfigs.length} nhân sự)
          </Text>
        </div>
        <DataTable<OmicallConfigRow>
          columns={columns}
          dataSource={bkTelesalesConfigs}
          loading={loadingConfigs}
          rowKey="staffId"
          pagination={false}
        />
      </div>

      <div>
        <div className="mb-3 flex items-center gap-2">
          <AppIcon icon={Headphones} size={16} className="text-sky-500" />
          <Text strong className="text-sm">
            Nhóm CSKH — BK_CS / Control / CoCa ({cskhConfigs.length} nhân sự)
          </Text>
        </div>
        <DataTable<OmicallConfigRow>
          columns={columns}
          dataSource={cskhConfigs}
          loading={loadingConfigs}
          rowKey="staffId"
          pagination={false}
        />
      </div>

      {otherConfigs.length > 0 && (
        <Collapse
          ghost
          items={[
            {
              key: 'other-staff',
              label: (
                <Text strong className="text-sm text-[var(--mos-text-secondary)]">
                  Nhân sự khác — Admin / Quản lý / Bộ phận khác ({otherConfigs.length} người)
                </Text>
              ),
              children: (
                <DataTable<OmicallConfigRow>
                  columns={columns}
                  dataSource={otherConfigs}
                  loading={loadingConfigs}
                  rowKey="staffId"
                  pagination={{ pageSize: 15, showSizeChanger: false }}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
