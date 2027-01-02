'use client';

import { MissionReviewEvidence } from '~/components/mos-chat/shared/missions/MissionReviewEvidence';
import { Button, Dropdown, Popconfirm, Radio, Typography } from 'antd';
import { isMissionAgModel, needsCleanWorktree } from '@mos-lab/shared';
import type {
  BugPriority,
  BugReportDetail,
  BugReportPlanReviewCandidate,
  InboxImplementationModelTier,
  TriageBugReportRequest,
} from '@mos-lab/shared';
import { CheckCircle2, Clock, Gavel, HelpCircle, RefreshCw, Send } from 'lucide-react';
import { AppIcon } from '../../../../components/ui';
import { EXECUTION_OWNER_LABELS } from './BugReportImplementationStatusCards';
import styles from './BugReportDetailDrawer.module.css';

const { Text } = Typography;

export type BugReportDetailHeaderActionsProps = {
  detail: BugReportDetail;
  canTriage: boolean;
  isDeferred: boolean;
  saving: boolean;
  businessContext: string;
  approvalReceived: boolean;
  commitApprovalReceived: boolean;
  deployApprovalReceived: boolean;
  activeExecutionOwner: 'AG_WIN' | 'AUTO' | 'AG_MAC';
  onExecutionOwnerChange: (owner: 'AG_WIN' | 'AUTO' | 'AG_MAC') => void;
  activeModelTier: InboxImplementationModelTier;
  onModelTierChange: (tier: InboxImplementationModelTier) => void;
  onOpenDefer: () => void;
  onSaveTriage: (override: Partial<TriageBugReportRequest>) => void;
  onApproveCodeExecution: (owner: 'AG_WIN' | 'AUTO' | 'AG_MAC', tier: InboxImplementationModelTier) => void;
  onOpenPlanRevision: (plan: BugReportPlanReviewCandidate) => void;
  onRetryClarification: () => void;
  onAuthorizeBuildLockRecoveryRetry: () => void;
  onAuthorizeQualityGateRecoveryRetry: () => void;
  onAuthorizeSchemaRecoveryRetry: () => void;
  onAuthorizeWorkerRecoveryRetry: () => void;
  onOpenRetryConfirmation: () => void;
  onApproveCommit: () => void;
  onOpenChangesModal: () => void;
  onApproveDeploy: () => void;
  onOpenExceptionClose: () => void;
  onOpenShare?: () => void;
};

export function BugReportDetailHeaderActions({
  detail,
  canTriage,
  isDeferred,
  saving,
  businessContext,
  approvalReceived,
  commitApprovalReceived,
  deployApprovalReceived,
  activeExecutionOwner,
  onExecutionOwnerChange,
  activeModelTier,
  onModelTierChange,
  onOpenDefer,
  onSaveTriage,
  onApproveCodeExecution,
  onOpenPlanRevision,
  onRetryClarification,
  onAuthorizeBuildLockRecoveryRetry,
  onAuthorizeQualityGateRecoveryRetry,
  onAuthorizeSchemaRecoveryRetry,
  onAuthorizeWorkerRecoveryRetry,
  onOpenRetryConfirmation,
  onApproveCommit,
  onOpenChangesModal,
  onApproveDeploy,
  onOpenExceptionClose,
  onOpenShare,
}: BugReportDetailHeaderActionsProps) {
  const agModel = isMissionAgModel(activeModelTier) ? activeModelTier : 'gemini-helium-high';
  const family = agModel.startsWith('gemini-helium-') ? 'gemini-helium' : 'gemini-4-hydrogen';
  const effort = agModel.slice(family.length + 1);
  const selectAgModel = (id: string) => {
    if (isMissionAgModel(id)) onModelTierChange(id);
  };
  const approvalItems = (['P0', 'P1', 'P2', 'P3'] as BugPriority[]).map((item) => ({
    key: item,
    label: `Duyệt triển khai ${item}`,
    onClick: () => onSaveTriage({ status: 'APPROVED', priority: item }),
  }));

  const showReopenDeferred = canTriage && isDeferred;
  const showApproveTriage = canTriage && detail.status === 'NEW';
  const showApproveCodeExecution =
    canTriage &&
    detail.status === 'APPROVED' &&
    detail.agentProgress.stage === 'AWAITING_DANNY_IMPLEMENTATION_APPROVAL' &&
    (!detail.implementation ||
      !['PENDING', 'LEASED', 'RUNNING', 'AWAITING_COMMIT_REVIEW', 'AWAITING_DEPLOY_REVIEW'].includes(
        detail.implementation.status
      )) &&
    !approvalReceived &&
    Boolean(detail.priority) &&
    detail.clarification.status === 'READY';
  const showQueuedCodeExecution = canTriage && approvalReceived;
  const showPlanRevision = canTriage && Boolean(detail.planReview) && !approvalReceived;
  const failedImplementation =
    canTriage &&
    detail.agentProgress.stage === 'IMPLEMENTATION_FAILED' &&
    Boolean(detail.priority) &&
    detail.clarification.status === 'READY';
  const showRecoveryActions =
    failedImplementation &&
    Boolean(
      detail.implementation?.canAuthorizeBuildLockRecoveryRetry ||
      detail.implementation?.canAuthorizeQualityGateRecoveryRetry ||
      detail.implementation?.canAuthorizeSchemaRecoveryRetry ||
      detail.implementation?.canAuthorizeWorkerRecoveryRetry ||
      detail.implementation?.canRetryImplementation
    );
  const showQueuedCommit = canTriage && (detail.agentProgress.stage === 'QUEUED_FOR_COMMIT' || commitApprovalReceived);
  const showCommitReview =
    canTriage && detail.agentProgress.stage === 'AWAITING_DANNY_COMMIT_REVIEW' && !commitApprovalReceived;
  const showRequestChanges = (failedImplementation || showCommitReview) && detail.implementation?.reviewCandidate;
  const showQueuedDeploy = canTriage && (detail.agentProgress.stage === 'QUEUED_FOR_DEPLOY' || deployApprovalReceived);
  const showDeployApproval =
    canTriage && detail.agentProgress.stage === 'AWAITING_DANNY_DEPLOY_APPROVAL' && !deployApprovalReceived;

  const hasWorkflowActions =
    showReopenDeferred ||
    showApproveTriage ||
    showApproveCodeExecution ||
    showQueuedCodeExecution ||
    showPlanRevision ||
    showRecoveryActions ||
    showRequestChanges ||
    showQueuedCommit ||
    showCommitReview ||
    showQueuedDeploy ||
    showDeployApproval;

  const showRetryClarification =
    canTriage && !approvalReceived && !['CLOSED', 'REJECTED', 'CANCELLED'].includes(detail.status);
  const showDefer = canTriage && !isDeferred && ['NEW', 'APPROVED'].includes(detail.status);
  const showExceptionClose =
    canTriage &&
    ['APPROVED', 'IN_PROGRESS', 'FIXED'].includes(detail.status) &&
    detail.agentProgress.stage !== 'AWAITING_REPORTER_ACCEPTANCE';

  const hasUtilityActions = Boolean(onOpenShare || showRetryClarification || showDefer || showExceptionClose);

  if (!hasWorkflowActions && !hasUtilityActions) {
    return null;
  }

  return (
    <div role="toolbar" aria-label="Thao tác ticket" className="flex w-full min-w-0 flex-wrap items-center gap-2">
      {hasWorkflowActions && (
        <div role="group" aria-label="Hành động quy trình" className="flex min-w-0 flex-wrap items-center gap-2">
          {showReopenDeferred && (
            <Popconfirm
              classNames={{ root: styles.confirmationPopup }}
              title="Mở lại ticket này?"
              description="Ticket sẽ được chuyển về trạng thái Mới (NEW) để Agent và Danny tiếp tục xử lý."
              okText="Mở lại"
              cancelText="Để sau"
              onConfirm={() => onSaveTriage({ status: 'NEW', note: 'Mở lại ticket sau thời gian tạm hoãn' })}
            >
              <Button type="primary" loading={saving} icon={<AppIcon icon={RefreshCw} size="sm" />}>
                Mở lại ticket
              </Button>
            </Popconfirm>
          )}
          {showApproveTriage && (
            <Dropdown menu={{ items: approvalItems }} trigger={['click']}>
              <Button
                type="primary"
                loading={saving}
                disabled={
                  detail.requestType === 'FEATURE'
                    ? detail.clarification.status !== 'READY'
                    : detail.clarification.status !== 'READY' && businessContext.trim().length < 10
                }
                title={
                  detail.requestType === 'FEATURE'
                    ? 'Agent phải xác nhận yêu cầu đã đủ rõ trước khi Danny duyệt triển khai'
                    : 'Cần Agent xác nhận đủ rõ hoặc nhập biz logic/kết quả đúng trước khi duyệt triển khai'
                }
                icon={<AppIcon icon={Send} size="sm" />}
              >
                Duyệt triển khai
              </Button>
            </Dropdown>
          )}
          {showApproveCodeExecution && (
            <Popconfirm
              classNames={{ root: styles.confirmationPopup }}
              title="Duyệt AI chạy code/test?"
              description={
                <div className="max-w-md space-y-2.5">
                  <div>
                    Ticket sẽ chờ đúng công cụ trên máy đã chọn chạy code/test trong worktree riêng, sau đó chờ Danny
                    duyệt commit.
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <Text strong className="block text-xs">
                      Máy thực thi
                    </Text>
                    <Radio.Group
                      name="mission-machine"
                      value={activeExecutionOwner}
                      onChange={(e) => onExecutionOwnerChange(e.target.value as 'AG_WIN' | 'AUTO' | 'AG_MAC')}
                      className="flex flex-col gap-1.5"
                    >
                      <Radio value="AG_WIN" className="whitespace-nowrap">
                        {EXECUTION_OWNER_LABELS.AG_WIN}
                      </Radio>
                      <Radio value="AUTO" className="whitespace-nowrap">
                        {EXECUTION_OWNER_LABELS.AUTO}
                      </Radio>
                      <Radio value="AG_MAC" className="whitespace-nowrap">
                        {EXECUTION_OWNER_LABELS.AG_MAC}
                      </Radio>
                    </Radio.Group>
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <Text strong className="block text-xs">
                      Công cụ
                    </Text>
                    <Radio.Group
                      name="mission-engine"
                      aria-label="Công cụ"
                      value={activeModelTier === 'codex' ? 'codex' : 'ag'}
                      onChange={(e) => onModelTierChange(e.target.value === 'codex' ? 'codex' : 'gemini-helium-high')}
                    >
                      <Radio value="codex">Codex</Radio>
                      <Radio value="ag">Antigravity</Radio>
                    </Radio.Group>
                  </div>
                  {activeModelTier === 'codex' ? (
                    <Text type="secondary">Codex dùng model đã cấu hình trên máy thực thi.</Text>
                  ) : (
                    <div className="space-y-1.5">
                      <Text strong className="block text-xs">
                        Model Antigravity
                      </Text>
                      <Radio.Group
                        name="mission-model"
                        aria-label="Model Antigravity"
                        value={family}
                        onChange={(e) => selectAgModel(`${e.target.value}-${effort}`)}
                      >
                        <Radio value="gemini-helium">Gemini Helium</Radio>
                        <Radio value="gemini-4-hydrogen">Gemini Hydrogen</Radio>
                      </Radio.Group>
                      <Text strong className="block text-xs">
                        Mức suy luận
                      </Text>
                      <Radio.Group
                        name="mission-effort"
                        aria-label="Mức suy luận"
                        value={effort}
                        onChange={(e) => selectAgModel(`${family}-${e.target.value}`)}
                        optionType="button"
                        options={['Low', 'Medium', 'High', 'XHigh'].map((label) => ({
                          label,
                          value: label.toLowerCase(),
                        }))}
                      />
                    </div>
                  )}
                </div>
              }
              okText="Duyệt code/test"
              cancelText="Chưa duyệt"
              okButtonProps={{ loading: saving, disabled: saving || approvalReceived }}
              onConfirm={() => onApproveCodeExecution(activeExecutionOwner, activeModelTier)}
            >
              <Button
                type="primary"
                loading={saving}
                disabled={saving || approvalReceived}
                icon={<AppIcon icon={Gavel} size="sm" />}
              >
                Duyệt code/test
              </Button>
            </Popconfirm>
          )}
          {showQueuedCodeExecution && (
            <Button disabled type="dashed" icon={<AppIcon icon={RefreshCw} size="sm" className="animate-spin" />}>
              Đã duyệt · Đang xếp hàng code/test...
            </Button>
          )}
          {showPlanRevision && detail.planReview && (
            <Button
              disabled={saving}
              icon={<AppIcon icon={RefreshCw} size="sm" />}
              onClick={() => onOpenPlanRevision(detail.planReview!)}
            >
              Yêu cầu sửa lại plan
            </Button>
          )}
          {showRecoveryActions &&
            (detail.implementation?.canAuthorizeBuildLockRecoveryRetry ? (
              <Popconfirm
                classNames={{ root: styles.confirmationPopup }}
                title="Cho phép một retry sau khi sửa lock build?"
                description="Đúng lỗi lock output Next đã được sửa và kiểm chứng. Hệ thống tạo đúng một worktree code/test mới; commit, push, merge, deploy và migration vẫn không tự chạy."
                okText="Cho phép retry"
                cancelText="Chưa cho phép"
                onConfirm={onAuthorizeBuildLockRecoveryRetry}
              >
                <Button type="primary" loading={saving} icon={<AppIcon icon={RefreshCw} size="sm" />}>
                  Cho phép retry sau khi sửa lock build
                </Button>
              </Popconfirm>
            ) : detail.implementation?.canAuthorizeQualityGateRecoveryRetry ? (
              <Popconfirm
                classNames={{ root: styles.confirmationPopup }}
                title="Duyệt một lượt khôi phục?"
                description="Worker đã xác minh bản sửa. Lượt này sẽ chạy lại code/test trong worktree riêng, sau đó chờ duyệt commit."
                okText="Cho phép retry"
                cancelText="Chưa cho phép"
                onConfirm={onAuthorizeQualityGateRecoveryRetry}
              >
                <Button type="primary" loading={saving} icon={<AppIcon icon={RefreshCw} size="sm" />}>
                  Duyệt chạy lại code/test
                </Button>
              </Popconfirm>
            ) : detail.implementation?.canAuthorizeSchemaRecoveryRetry ? (
              <Popconfirm
                classNames={{ root: styles.confirmationPopup }}
                title="Cho phép một retry sau khi đã sửa schema?"
                description="Chỉ áp dụng cho lỗi schema đã được chẩn đoán chỉ-đọc và xác minh. Hệ thống tạo worktree code/test mới, không commit, push, merge, deploy hay chạy migration. Quyền này chỉ dùng một lần cho lượt hiện tại."
                okText="Cho phép retry"
                cancelText="Chưa cho phép"
                onConfirm={onAuthorizeSchemaRecoveryRetry}
              >
                <Button type="primary" loading={saving} icon={<AppIcon icon={RefreshCw} size="sm" />}>
                  Cho phép retry sau khi sửa schema
                </Button>
              </Popconfirm>
            ) : detail.implementation?.canAuthorizeWorkerRecoveryRetry ? (
              <Popconfirm
                classNames={{ root: styles.confirmationPopup }}
                title="Cho phép một retry sau khi đã sửa Worker?"
                description="Chỉ áp dụng cho lỗi hạ tầng đã nhận diện sau hai retry thường. Hệ thống tạo worktree code/test mới, không commit, push, merge, deploy hay chạy migration. Quyền này chỉ dùng một lần cho lượt hiện tại."
                okText="Cho phép retry"
                cancelText="Chưa cho phép"
                onConfirm={onAuthorizeWorkerRecoveryRetry}
              >
                <Button type="primary" loading={saving} icon={<AppIcon icon={RefreshCw} size="sm" />}>
                  Cho phép retry sau khi sửa Worker
                </Button>
              </Popconfirm>
            ) : (
              <Button
                type="primary"
                loading={saving}
                icon={<AppIcon icon={RefreshCw} size="sm" />}
                onClick={onOpenRetryConfirmation}
              >
                {needsCleanWorktree(detail.implementation?.failureCode ?? null)
                  ? 'Tạo retry sạch'
                  : 'Chạy tiếp code/test'}
              </Button>
            ))}
          {(showCommitReview || showDeployApproval) && <MissionReviewEvidence key={detail.id} reportId={detail.id} />}
          {showQueuedCommit && (
            <Button disabled type="dashed" icon={<AppIcon icon={RefreshCw} size="sm" className="animate-spin" />}>
              Đã duyệt commit · Chờ worker...
            </Button>
          )}
          {showCommitReview && (
            <>
              <Popconfirm
                classNames={{ root: styles.confirmationPopup }}
                title="Duyệt commit bản đã review?"
                description="Worker Mac chỉ stage đúng các tệp đã ghi trong review, commit vào branch riêng rồi dừng. Không push, merge hay deploy."
                okText="Duyệt commit"
                cancelText="Chưa duyệt"
                okButtonProps={{ loading: saving, disabled: saving || commitApprovalReceived }}
                onConfirm={onApproveCommit}
              >
                <Button
                  type="primary"
                  loading={saving}
                  disabled={saving || commitApprovalReceived}
                  icon={<AppIcon icon={CheckCircle2} size="sm" />}
                >
                  Duyệt commit
                </Button>
              </Popconfirm>
            </>
          )}
          {showRequestChanges && (
            <Button
              disabled={saving || commitApprovalReceived}
              icon={<AppIcon icon={RefreshCw} size="sm" />}
              onClick={onOpenChangesModal}
            >
              Yêu cầu sửa lại
            </Button>
          )}
          {showQueuedDeploy && (
            <Button
              disabled
              className="!border-emerald-500 !text-emerald-600 dark:!text-emerald-400 !bg-emerald-50 dark:!bg-emerald-950/40 font-semibold cursor-default"
              icon={<AppIcon icon={CheckCircle2} size="sm" />}
            >
              Đã duyệt deploy · Đang triển khai...
            </Button>
          )}
          {showDeployApproval && (
            <Popconfirm
              classNames={{ root: styles.confirmationPopup }}
              title="Duyệt deploy commit đã review?"
              description="AutoDeploy kiểm tra đúng commit đã duyệt và chỉ bàn giao khi xác minh được phiên bản production."
              okText="Duyệt deploy"
              cancelText="Chưa duyệt"
              okButtonProps={{ loading: saving, disabled: saving || deployApprovalReceived }}
              onConfirm={onApproveDeploy}
            >
              <Button
                type="primary"
                loading={saving}
                disabled={saving || deployApprovalReceived}
                icon={<AppIcon icon={CheckCircle2} size="sm" />}
              >
                {detail.implementation?.phase === 'DEPLOY_BLOCKED' ? 'Duyệt chạy lại deploy' : 'Duyệt deploy'}
              </Button>
            </Popconfirm>
          )}
        </div>
      )}

      {hasUtilityActions && (
        <div role="group" aria-label="Tác vụ bổ sung" className="flex min-w-0 flex-wrap items-center gap-2 sm:ml-auto">
          {showRetryClarification && (
            <Popconfirm
              classNames={{ root: styles.confirmationPopup }}
              title="Yêu cầu AG làm rõ lại ticket?"
              description="Ticket sẽ chuyển về PENDING_AGENT để Antigravity (AG) rà soát sâu mã nguồn và đặt câu hỏi cho người báo."
              okText="Làm rõ lại (AG)"
              cancelText="Hủy"
              okButtonProps={{ loading: saving }}
              onConfirm={onRetryClarification}
            >
              <Button disabled={saving} icon={<AppIcon icon={HelpCircle} size="sm" />}>
                Yêu cầu AG làm rõ
              </Button>
            </Popconfirm>
          )}
          {onOpenShare && (
            <Button icon={<AppIcon icon={Send} size="sm" />} onClick={onOpenShare}>
              Chia sẻ vào mOS Chat
            </Button>
          )}
          {showDefer && (
            <Button loading={saving} icon={<AppIcon icon={Clock} size="sm" />} onClick={onOpenDefer}>
              Tạm hoãn
            </Button>
          )}
          {showExceptionClose && (
            <Button loading={saving} icon={<AppIcon icon={CheckCircle2} size="sm" />} onClick={onOpenExceptionClose}>
              Đóng ngoại lệ
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
