'use client';

import { Alert, Typography } from 'antd';
import {
  getExecutionOwnerDisplayName,
  MISSION_AG_MODELS,
  missionFailureCategory,
  MISSION_FAILURE_LABELS,
  isAgExecutionOwner,
  type BugReportDetail,
  type InboxImplementationModelTier,
} from '@mos-lab/shared';
import { SectionCard } from '../../../../components/ui';
import { formatDate } from '../bug-report-presenters';

const { Text } = Typography;

export const EXECUTION_OWNER_LABELS: Record<'AG_WIN' | 'AUTO' | 'AG_MAC', string> = {
  AG_WIN: '🖥️ Zorin (mặc định)',
  AUTO: '🔀 Auto-overflow (Zorin → tràn sang Mac)',
  AG_MAC: '💻 Mac (Máy Mac chính)',
};

export const MODEL_TIER_LABELS: Record<InboxImplementationModelTier, string> = {
  codex: 'Codex (cấu hình trên máy)',
  ...MISSION_AG_MODELS,
  hydrogen: 'Gemini Hydrogen',
  orchestrator_neon: 'Orchestrator (Neon)',
  orchestrator_carbon: 'Orchestrator (Carbon)',
  orchestrator_argon: 'Orchestrator (Argon)',
  flash: 'Gemini 3.8 Flash',
};

export function getModelTierLabel(tier: string | undefined): string | null {
  if (!tier) return null;
  if (tier in MODEL_TIER_LABELS) {
    return MODEL_TIER_LABELS[tier as InboxImplementationModelTier];
  }
  if (tier === 'pro') return MODEL_TIER_LABELS.orchestrator_argon;
  if (tier === 'flash_lite') return MODEL_TIER_LABELS.flash;
  return tier;
}

type BugReportImplementationStatusCardsProps = {
  implementation: BugReportDetail['implementation'];
};

export function BugReportImplementationStatusCards({ implementation }: BugReportImplementationStatusCardsProps) {
  if (!implementation) return null;

  const owner = implementation.executionOwner;
  const ownerDisplayName =
    owner === 'AG_WIN' ? 'Zorin' : owner === 'AG_MAC' ? 'Mac' : getExecutionOwnerDisplayName(owner);
  const agOwned = isAgExecutionOwner(owner);
  const issue = implementation.ideHandoff?.provisioningIssue;

  return (
    <>
      {implementation.ideHandoff && !['FAILED', 'EXPIRED', 'STALE'].includes(implementation.status) ? (
        <SectionCard
          title={
            agOwned
              ? `Handoff ${ownerDisplayName}`
              : owner === 'AUTO'
                ? 'Handoff Tự Động (Zorin → Mac)'
                : 'Handoff Codex IDE'
          }
        >
          <Alert
            type={issue ? 'warning' : 'info'}
            showIcon
            message={
              issue
                ? 'Lỗi khởi tạo Codex'
                : implementation.ideHandoff.taskId
                  ? `${agOwned ? ownerDisplayName : owner === 'IDE' ? 'Codex IDE' : 'Worker'} đang thực thi code & kiểm thử`
                  : implementation.ideHandoff.phase === 'IDE_PROVISIONING_PENDING'
                    ? owner === 'AUTO'
                      ? 'Đang chờ Zorin (hoặc tràn sang Mac) nhận task'
                      : `Chờ ${agOwned ? ownerDisplayName : 'Codex IDE'} tạo task`
                    : implementation.ideHandoff.phase === 'IDE_PROVISIONING_LEASED'
                      ? `${agOwned ? ownerDisplayName : owner === 'IDE' ? 'Codex IDE' : 'Worker'} đang tạo task`
                      : `Đang chờ ${
                          agOwned ? ownerDisplayName : owner === 'IDE' ? 'Codex IDE' : 'Worker (Zorin/Mac)'
                        } nhận handoff`
            }
            description={
              <div className="space-y-1">
                <div>
                  <Text strong>Mã tham chiếu: </Text>
                  <Text code>{implementation.ideHandoff.reference}</Text>
                </div>
                {implementation.modelTier ? (
                  <div>
                    <Text strong>Công cụ và model </Text>
                    <Text code>{getModelTierLabel(implementation.modelTier)}</Text>
                  </div>
                ) : null}
                {implementation.ideHandoff.taskId ? (
                  <div>
                    <Text strong>
                      {agOwned ? `Task ${ownerDisplayName}: ` : owner === 'IDE' ? 'Task Codex IDE: ' : 'Task Worker: '}
                    </Text>
                    <Text code>{implementation.ideHandoff.taskId}</Text>
                  </div>
                ) : null}
                <Text type={issue ? undefined : 'secondary'}>
                  {issue ??
                    (implementation.ideHandoff.phase === 'IDE_PROVISIONING_PENDING'
                      ? 'Companion cục bộ đã opt-in sẽ tạo task/worktree. Chưa cấp nonce hay quyền code/test.'
                      : implementation.ideHandoff.phase === 'IDE_PROVISIONING_LEASED'
                        ? 'Companion cục bộ đang tạo task/worktree với request ID bền vững. Mất kết nối sẽ retry cùng request, không tạo task thứ hai.'
                        : implementation.ideHandoff.phase === 'IDE_COMMIT_HANDOFF'
                          ? 'Chỉ ghi đúng một commit từ candidate Danny đã duyệt. Không cấp lease, push, merge, deploy hoặc migration.'
                          : implementation.ideHandoff.taskId
                            ? 'Agent đang trực tiếp thực thi code & kiểm thử trong worktree riêng.'
                            : 'Chỉ code/test theo scope đã duyệt. Không cấp lease thực thi, commit, push, merge, deploy hoặc migration.')}
                </Text>
              </div>
            }
          />
        </SectionCard>
      ) : null}

      {implementation.phase === 'DEPLOY_BLOCKED' ? (
        <Alert type="error" showIcon message="AutoDeploy đã dừng" description={implementation.progressLabel} />
      ) : null}

      {implementation.deploymentLane ? (
        <SectionCard title="Lộ trình phát hành đề xuất">
          <Alert
            type="info"
            showIcon
            message={`${implementation.deploymentLane.lane} · chỉ quan sát`}
            description={
              <div className="space-y-1">
                <Text>{implementation.deploymentLane.reason}</Text>
                <div>
                  <Text type="secondary">Sẽ chạy: {implementation.deploymentLane.willRun.join(' · ')}</Text>
                </div>
                {implementation.deploymentLane.willSkip.length ? (
                  <div>
                    <Text type="secondary">Bỏ qua: {implementation.deploymentLane.willSkip.join(' · ')}</Text>
                  </div>
                ) : null}
              </div>
            }
          />
        </SectionCard>
      ) : null}

      {implementation.canAuthorizeQualityGateRecoveryRetry ? (
        <Alert showIcon type="info" message="Bản sửa đã được xác minh. Chờ Danny duyệt chạy lại code/test." />
      ) : implementation.failure ? (
        <SectionCard
          title={MISSION_FAILURE_LABELS[missionFailureCategory(implementation.failure, implementation.failureCode)]}
        >
          <Alert
            type="warning"
            showIcon
            message={<span className="wrap-anywhere">{implementation.failure.summary}</span>}
            description={
              <div className="space-y-1">
                {implementation.failure.command ? (
                  <Text code className="wrap-anywhere">
                    {implementation.failure.command}
                  </Text>
                ) : null}
                <div>
                  <Text type="secondary" className="tabular-nums">
                    {implementation.failure.code ? `${implementation.failure.code} · ` : ''}
                    Ghi nhận {formatDate(implementation.failure.occurredAt)}. Commit và deploy đã bị chặn.
                  </Text>
                </div>
              </div>
            }
          />
        </SectionCard>
      ) : null}
    </>
  );
}
