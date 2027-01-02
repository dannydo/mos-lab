import type { ComponentProps } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BugReportDetailDrawer } from './BugReportDetailDrawer';
import { capturedAt, makeDetail, makeImplementation } from '../__tests__/detail-fixtures';
import styles from './BugReportDetailDrawer.module.css';

const feedback = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock('antd', async (importOriginal) => ({
  ...(await importOriginal<typeof import('antd')>()),
  message: { useMessage: () => [feedback, null] },
}));

type Props = ComponentProps<typeof BugReportDetailDrawer>;
function propsFor(detail = makeDetail(), canTriage = true) {
  const receipt = { reportId: detail.id, implementationQueued: true, planRequested: false };
  return {
    reportId: detail.id,
    canTriage,
    onClose: vi.fn(),
    getDetail: vi.fn<Props['getDetail']>().mockResolvedValue(detail),
    triage: vi.fn<Props['triage']>().mockResolvedValue(detail),
    requestPlanChanges: vi.fn<Props['requestPlanChanges']>().mockResolvedValue(
      makeDetail({
        status: 'APPROVED',
        planReview: null,
        clarification: { status: 'PENDING_AGENT', summary: null, clarifiedAt: null },
      })
    ),
    requestImplementationChanges: vi
      .fn<Props['requestImplementationChanges']>()
      .mockResolvedValue(
        makeDetail({ status: 'APPROVED', clarification: { status: 'PENDING_AGENT', summary: null, clarifiedAt: null } })
      ),
    approveImplementation: vi.fn<Props['approveImplementation']>().mockResolvedValue(receipt),
    approveImplementationCommit: vi
      .fn<Props['approveImplementationCommit']>()
      .mockResolvedValue({ reportId: detail.id, commitQueued: true }),
    approveImplementationDeploy: vi
      .fn<Props['approveImplementationDeploy']>()
      .mockResolvedValue({ reportId: detail.id, deploymentQueued: true }),
    retryClarification: vi.fn<Props['retryClarification']>().mockResolvedValue(detail),
    retryImplementation: vi.fn<Props['retryImplementation']>().mockResolvedValue(receipt),
    authorizeWorkerRecoveryRetry: vi.fn<Props['authorizeWorkerRecoveryRetry']>().mockResolvedValue(receipt),
    authorizeSchemaRecoveryRetry: vi.fn<Props['authorizeSchemaRecoveryRetry']>().mockResolvedValue(receipt),
    authorizeQualityGateRecoveryRetry: vi.fn<Props['authorizeQualityGateRecoveryRetry']>().mockResolvedValue(receipt),
    authorizeBuildLockRecoveryRetry: vi.fn<Props['authorizeBuildLockRecoveryRetry']>().mockResolvedValue(receipt),
    confirmClose: vi.fn<Props['confirmClose']>().mockResolvedValue(detail),
    comment: vi.fn<Props['comment']>().mockResolvedValue({ report: detail, attachmentWarnings: [] }),
  } satisfies Props;
}

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
});

describe('BugReportDetailDrawer behavior', () => {
  it('shows all three plan gate actions, requires a reason, and refreshes without execution', async () => {
    const planReview = {
      planJobId: 'ae32a70f-8490-4247-aa4f-2f0e45bcdc40',
      sourceVersion: 'v1:s',
      planVersion: 'v1:p',
    };
    const props = propsFor(
      makeDetail({
        status: 'APPROVED',
        planReview,
        agentProgress: { stage: 'AWAITING_DANNY_IMPLEMENTATION_APPROVAL', note: null, updatedAt: capturedAt },
      })
    );
    render(<BugReportDetailDrawer {...props} />);
    const revise = (await screen.findByText('Yêu cầu sửa lại plan', { exact: true })).closest('button')!;
    expect(screen.getByText('Duyệt code/test', { exact: true }).closest('button')).toBeVisible();
    expect(screen.getByText('Đóng ngoại lệ', { exact: true }).closest('button')).toBeVisible();
    fireEvent.click(revise);
    const submit = screen.getByText('Gửi yêu cầu sửa plan', { exact: true }).closest('button')!;
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Lý do yêu cầu sửa plan'), {
      target: { value: 'Bổ sung tiêu chí nghiệm thu trong plan.' },
    });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() =>
      expect(props.requestPlanChanges).toHaveBeenCalledExactlyOnceWith(props.reportId, {
        ...planReview,
        acknowledged: true,
        reason: 'Bổ sung tiêu chí nghiệm thu trong plan.',
      })
    );
    await waitFor(() => expect(revise).not.toBeInTheDocument());
    expect(screen.queryByText('Duyệt code/test', { exact: true })).not.toBeInTheDocument();
    expect(props.approveImplementation).not.toHaveBeenCalled();
    expect(props.confirmClose).not.toHaveBeenCalled();
  }, 15000);

  it('displays code/test approval for reopened ticket with past settled implementation', async () => {
    const detail = makeDetail({
      status: 'APPROVED',
      priority: 'P1',
      clarification: { status: 'READY', summary: 'Đủ rõ', clarifiedAt: capturedAt },
      agentProgress: { stage: 'AWAITING_DANNY_IMPLEMENTATION_APPROVAL', note: null, updatedAt: capturedAt },
      implementation: {
        status: 'RELEASED',
        executionOwner: 'IDE',
        phase: 'REOPENED_BY_REPORTER',
        reviewCandidate: null,
        ideHandoff: null,
        progressLabel: null,
        lastProgressAt: null,
        progressCount: 0,
        checkpointCount: 0,
        failureCode: null,
        deploymentLane: null,
        retrySequence: 0,
        canRetryImplementation: false,
        canAuthorizeWorkerRecoveryRetry: false,
        canAuthorizeSchemaRecoveryRetry: false,
        canAuthorizeQualityGateRecoveryRetry: false,
        canAuthorizeBuildLockRecoveryRetry: false,
        failure: null,
        hasRetainedDraft: false,
        startedAt: capturedAt,
        completedAt: capturedAt,
        updatedAt: capturedAt,
      },
    });
    render(<BugReportDetailDrawer {...propsFor(detail)} />);
    expect(await screen.findByRole('button', { name: 'Duyệt code/test' })).toBeVisible();
  });

  it.each([false, true])('hides plan revision without server eligibility (viewer=%s)', async (canTriage) => {
    const detail = makeDetail({ planReview: null });
    render(<BugReportDetailDrawer {...propsFor(detail, canTriage)} />);
    await screen.findByText(detail.description);
    expect(screen.queryByRole('button', { name: 'Yêu cầu sửa lại plan' })).not.toBeInTheDocument();
  });

  it('requires an in-context reason before confirming an administrative close exception', async () => {
    const detail = makeDetail({ status: 'APPROVED' });
    const props = propsFor(detail);
    render(<BugReportDetailDrawer {...props} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Đóng ngoại lệ' }));
    const reason = screen.getByRole('textbox', { name: 'Lý do đóng ngoại lệ' });
    const close = screen.getByRole('button', { name: 'Xác nhận đóng ngoại lệ' });
    expect(close).toBeDisabled();
    expect(props.confirmClose).not.toHaveBeenCalled();

    fireEvent.change(reason, {
      target: { value: 'Đã kiểm tra release và nghiệm thu giao diện.' },
    });
    expect(close).toBeEnabled();
    fireEvent.click(close);

    await waitFor(() =>
      expect(props.confirmClose).toHaveBeenCalledExactlyOnceWith(detail.id, {
        businessContext: detail.businessContext,
        note: 'Đã kiểm tra release và nghiệm thu giao diện.',
      })
    );
  });
  it('requires a reason for request changes and never approves code, commit or closes', async () => {
    const candidate = {
      jobId: 'ae32a70f-8490-4247-aa4f-2f0e45bcdc40',
      sourceVersion: 'v1:source',
      planVersion: 'v1:plan',
    };
    const detail = makeDetail({
      status: 'IN_PROGRESS',
      agentProgress: { stage: 'AWAITING_DANNY_COMMIT_REVIEW', note: null, updatedAt: capturedAt },
      implementation: makeImplementation({ status: 'AWAITING_COMMIT_REVIEW', reviewCandidate: candidate }),
    });
    const props = propsFor(detail);
    render(<BugReportDetailDrawer {...props} />);
    fireEvent.click(await screen.findByText('Yêu cầu sửa lại', { exact: true }));
    const submit = screen.getByText('Gửi yêu cầu sửa lại', { exact: true }).closest('button')!;
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Lý do yêu cầu sửa lại'), {
      target: { value: 'Cần bổ sung toàn bộ tiêu chí đã duyệt.' },
    });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() =>
      expect(props.requestImplementationChanges).toHaveBeenCalledExactlyOnceWith(detail.id, {
        ...candidate,
        acknowledged: true,
        reason: 'Cần bổ sung toàn bộ tiêu chí đã duyệt.',
      })
    );
    expect(props.approveImplementation).not.toHaveBeenCalled();
    expect(props.approveImplementationCommit).not.toHaveBeenCalled();
    expect(props.confirmClose).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText('Duyệt commit', { exact: true })).not.toBeInTheDocument());
    expect(screen.queryByText('Duyệt code/test', { exact: true })).not.toBeInTheDocument();
  });

  it('does not offer duplicate code approval for an already queued implementation', async () => {
    const detail = makeDetail({ status: 'APPROVED', implementation: makeImplementation({ status: 'PENDING' }) });
    render(<BugReportDetailDrawer {...propsFor(detail)} />);
    await screen.findByText(detail.description);
    expect(screen.queryByRole('button', { name: 'Duyệt code/test' })).not.toBeInTheDocument();
  });

  it('surfaces an IDE-owned handoff with its durable reference and no execution lease', async () => {
    const detail = makeDetail({
      status: 'APPROVED',
      implementation: makeImplementation({
        status: 'PENDING',
        phase: 'IDE_HANDOFF_READY',
        ideHandoff: { reference: 'ide-handoff-job-30', phase: 'IDE_HANDOFF_READY', taskId: null },
      }),
      nextAction: {
        actor: 'AGENT',
        type: 'IMPLEMENT',
        label: 'Chờ Codex IDE nhận handoff',
        detail: 'Handoff Codex IDE ide-handoff-job-30 đã sẵn sàng.',
        waitingSince: capturedAt,
      },
    });
    render(<BugReportDetailDrawer {...propsFor(detail)} />);
    expect(await screen.findByText('Handoff Codex IDE')).toBeVisible();
    expect(screen.getByText('ide-handoff-job-30')).toBeVisible();
    expect(screen.getByText(/Không cấp lease thực thi/)).toBeVisible();
  });

  it('projects a pending local Codex task provisioning request without exposing a nonce', async () => {
    const detail = makeDetail({
      status: 'APPROVED',
      implementation: makeImplementation({
        status: 'PENDING',
        phase: 'IDE_PROVISIONING_PENDING',
        ideHandoff: { reference: 'ide-provisioning-job-31', phase: 'IDE_PROVISIONING_PENDING', taskId: null },
      }),
    });
    render(<BugReportDetailDrawer {...propsFor(detail)} />);
    expect(await screen.findByText('Chờ Codex IDE tạo task')).toBeVisible();
    expect(screen.getByText(/Chưa cấp nonce hay quyền code\/test/)).toBeVisible();
    expect(screen.queryByText(/receiptNonce/i)).not.toBeInTheDocument();
  });

  it('shows a startup failure and automatic retry in the handoff card', async () => {
    const phase = 'IDE_PROVISIONING_PENDING';
    const provisioningIssue = 'Mac · lần 3. Quá thời gian khởi tạo Codex. Tự thử lại, ưu tiên Zorin.';
    const detail = makeDetail({
      status: 'APPROVED',
      implementation: makeImplementation({
        status: 'PENDING',
        executionOwner: 'AUTO',
        phase,
        ideHandoff: { reference: 'job-31', phase, taskId: null, provisioningIssue },
      }),
    });
    render(<BugReportDetailDrawer {...propsFor(detail)} />);
    expect(await screen.findByText('Lỗi khởi tạo Codex')).toBeVisible();
    expect(screen.getByText(provisioningIssue)).toBeVisible();
    expect(screen.queryByText(/Đang chờ Zorin/)).not.toBeInTheDocument();
  });

  it('keeps code approval hidden while the revised native plan is still being prepared', async () => {
    const detail = makeDetail({
      status: 'APPROVED',
      agentProgress: { stage: 'CHECKING_BUSINESS_LOGIC', note: 'Đang lập plan mới', updatedAt: capturedAt },
    });
    render(<BugReportDetailDrawer {...propsFor(detail)} />);
    await screen.findByText(detail.description);
    expect(screen.queryByText('Duyệt code/test', { exact: true })).not.toBeInTheDocument();
  });
  it('keeps read-only viewers out of every mutation and preserves detail/context/audit display', async () => {
    const detail = makeDetail({
      audits: [
        { id: 1, action: 'CREATED', actor: null, note: 'Audit đầu', before: null, after: null, createdAt: capturedAt },
        {
          id: 2,
          action: 'AGENT_PLAN_POSTED',
          actor: null,
          note: 'Audit sau',
          before: null,
          after: null,
          createdAt: capturedAt,
        },
      ],
    });
    const props = propsFor(detail, false);
    render(<BugReportDetailDrawer {...props} />);
    await screen.findByText(detail.description);
    expect(screen.getByText('Xem plan hiện tại.')).toBeVisible();
    expect(screen.getByText('Context tự động')).toBeVisible();
    expect(screen.getByText('/dashboard/bk')).toBeVisible();
    expect(screen.getByText('Không ghi nhận API lỗi gần đây.')).toBeVisible();
    expect(screen.getByText('Không ghi nhận JavaScript error gần đây.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Duyệt triển khai' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu triage' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gửi bình luận' })).not.toBeInTheDocument();
    expect(
      screen.getByText('Audit sau').compareDocumentPosition(screen.getByText('Audit đầu')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).not.toBe(0);
    expect(props.triage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it.each([
    { requestType: 'BUG' as const, ready: false, businessContext: '', enabled: false },
    { requestType: 'BUG' as const, ready: false, businessContext: 'Nghiệp vụ đúng đã rõ', enabled: true },
    { requestType: 'FEATURE' as const, ready: false, businessContext: 'Nghiệp vụ đúng đã rõ', enabled: false },
    { requestType: 'FEATURE' as const, ready: true, businessContext: '', enabled: true },
  ])(
    'preserves $requestType approval clarity gate (ready=$ready, context=$businessContext)',
    async ({ requestType, ready, businessContext, enabled }) => {
      const detail = makeDetail({
        requestType,
        businessContext,
        clarification: { status: ready ? 'READY' : 'PENDING_AGENT', summary: null, clarifiedAt: null },
      });
      render(<BugReportDetailDrawer {...propsFor(detail)} />);
      const button = await screen.findByRole('button', {
        name: 'Duyệt triển khai',
      });
      if (enabled) expect(button).toBeEnabled();
      else expect(button).toBeDisabled();
    }
  );

  it('requires the code/test confirmation before invoking the existing approval callback', async () => {
    const props = propsFor(
      makeDetail({
        status: 'APPROVED',
        agentProgress: {
          stage: 'AWAITING_DANNY_IMPLEMENTATION_APPROVAL',
          note: null,
          updatedAt: capturedAt,
        },
      })
    );
    render(<BugReportDetailDrawer {...props} />);
    const trigger = await screen.findByRole('button', { name: 'Duyệt code/test' });
    expect(props.approveImplementation).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    await screen.findByText('Duyệt AI chạy code/test?');
    expect(props.approveImplementation).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Duyệt code/test' }).at(-1)!);
    await waitFor(() =>
      expect(props.approveImplementation).toHaveBeenCalledExactlyOnceWith(props.reportId, undefined, 'AG_WIN', 'codex')
    );
  });

  it('selects a machine, tool and supported Antigravity model for code/test', async () => {
    const props = propsFor(
      makeDetail({
        status: 'APPROVED',
        priority: 'P2',
        agentProgress: {
          stage: 'AWAITING_DANNY_IMPLEMENTATION_APPROVAL',
          note: null,
          updatedAt: capturedAt,
        },
      })
    );
    render(<BugReportDetailDrawer {...props} />);
    const trigger = await screen.findByRole('button', { name: 'Duyệt code/test' });
    fireEvent.click(trigger);
    await screen.findByText('Duyệt AI chạy code/test?');

    const macRadio = screen.getByRole('radio', { name: /Máy Mac chính/i });
    fireEvent.click(macRadio);
    const radio = (name: string) => screen.getByRole('radio', { name });
    expect(radio('Codex')).toBeChecked();
    expect(screen.queryByText('Gemini Helium')).toBeNull();
    fireEvent.click(radio('Antigravity'));
    expect(radio('Gemini Helium')).toBeChecked();
    expect(radio('High')).toBeChecked();
    expect(screen.queryByText(/Orchestrator|Flash 3\.8|Carbon|Neon|Argon/i)).toBeNull();
    fireEvent.click(radio('Gemini Hydrogen'));
    fireEvent.click(radio('XHigh'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Duyệt code/test' }).at(-1)!);
    await waitFor(() =>
      expect(props.approveImplementation).toHaveBeenCalledExactlyOnceWith(
        props.reportId,
        undefined,
        'AG_MAC',
        'gemini-4-hydrogen-xhigh'
      )
    );
  });

  it('locks the code/test confirmation trigger while approval is in flight to prevent double activation', async () => {
    let resolveApproval!: (receipt: unknown) => void;
    const approvalPromise = new Promise((resolve) => {
      resolveApproval = resolve;
    });
    const props = propsFor(
      makeDetail({
        status: 'APPROVED',
        agentProgress: {
          stage: 'AWAITING_DANNY_IMPLEMENTATION_APPROVAL',
          note: null,
          updatedAt: capturedAt,
        },
      })
    );
    props.approveImplementation = vi.fn().mockReturnValue(approvalPromise);
    render(<BugReportDetailDrawer {...props} />);
    const trigger = await screen.findByRole('button', { name: 'Duyệt code/test' });
    fireEvent.click(trigger);
    await screen.findByText('Duyệt AI chạy code/test?');
    const okBtn = screen.getAllByRole('button', { name: 'Duyệt code/test' }).at(-1)!;
    fireEvent.click(okBtn);

    // Repeated clicks while in-flight do not trigger duplicate calls
    fireEvent.click(okBtn);
    expect(props.approveImplementation).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Đã duyệt · Đang xếp hàng code\/test/ })).toBeDisabled();
    });
    expect(props.approveImplementation).toHaveBeenCalledTimes(1);
    resolveApproval({ reportId: props.reportId, implementationQueued: true, planRequested: false });
  });

  it.each([
    ['AWAITING_DANNY_IMPLEMENTATION_APPROVAL', 'Duyệt code/test', 'approveImplementation'],
    ['AWAITING_DANNY_COMMIT_REVIEW', 'Duyệt commit', 'approveImplementationCommit'],
  ] as const)('keeps the %s popup root scoped and cancellation side-effect free', async (stage, label, action) => {
    const props = propsFor(
      makeDetail({
        status: stage === 'AWAITING_DANNY_IMPLEMENTATION_APPROVAL' ? 'APPROVED' : 'IN_PROGRESS',
        agentProgress: { stage, note: null, updatedAt: capturedAt },
      })
    );
    render(<BugReportDetailDrawer {...props} />);
    const trigger = await screen.findByRole('button', { name: label });
    fireEvent.click(trigger);
    const cancel = await screen.findByRole('button', { name: 'Chưa duyệt' });
    const popup = cancel.closest('.ant-popover');
    expect(popup).toHaveClass(styles.confirmationPopup);
    fireEvent.click(cancel);
    // Assert closed interaction state here; real-browser QA covers placement and animation completion.
    await waitFor(() => expect(trigger).not.toHaveClass('ant-popover-open'));
    expect(popup).toHaveStyle({ pointerEvents: 'none' });
    expect(props[action]).not.toHaveBeenCalled();
    expect(props.triage).not.toHaveBeenCalled();
  });

  const recoveryCases = [
    ['canAuthorizeBuildLockRecoveryRetry', 'authorizeBuildLockRecoveryRetry', 'Cho phép retry sau khi sửa lock build'],
    ['canAuthorizeQualityGateRecoveryRetry', 'authorizeQualityGateRecoveryRetry', 'Duyệt chạy lại code/test'],
    ['canAuthorizeSchemaRecoveryRetry', 'authorizeSchemaRecoveryRetry', 'Cho phép retry sau khi sửa schema'],
    ['canAuthorizeWorkerRecoveryRetry', 'authorizeWorkerRecoveryRetry', 'Cho phép retry sau khi sửa Worker'],
    ['canRetryImplementation', 'retryImplementation', 'Chạy tiếp code/test'],
  ] as const;

  it.each([true, false])('keeps rework available after QA failure with retry=%s', async (canRetryImplementation) => {
    const props = propsFor(
      makeDetail({
        status: 'APPROVED',
        agentProgress: { stage: 'IMPLEMENTATION_FAILED', note: null, updatedAt: capturedAt },
        implementation: makeImplementation({
          retrySequence: canRetryImplementation ? 2 : 3,
          canRetryImplementation,
          reviewCandidate: { jobId: 'failed', sourceVersion: 'v1:source', planVersion: 'v1:plan' },
        }),
      })
    );
    render(<BugReportDetailDrawer {...props} />);
    const revise = await screen.findByRole('button', { name: 'Yêu cầu sửa lại' });
    expect(Boolean(screen.queryByRole('button', { name: 'Chạy tiếp code/test' }))).toBe(canRetryImplementation);
    expect(screen.queryByRole('button', { name: 'Duyệt commit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Duyệt deploy' })).not.toBeInTheDocument();
    fireEvent.click(revise);
    expect(await screen.findByLabelText('Lý do yêu cầu sửa lại')).toBeInTheDocument();
    expect(props.requestImplementationChanges).not.toHaveBeenCalled();
    expect(props.retryImplementation).not.toHaveBeenCalled();
  });

  it.each(recoveryCases)(
    'preserves server recovery precedence for %s and requires confirmation',
    async (flag, action, label) => {
      const index = recoveryCases.findIndex((item) => item[0] === flag);
      const flags = Object.fromEntries(recoveryCases.map((item, current) => [item[0], current >= index]));
      const props = propsFor(
        makeDetail({
          status: 'IN_PROGRESS',
          agentProgress: { stage: 'IMPLEMENTATION_FAILED', note: null, updatedAt: capturedAt },
          implementation: makeImplementation(flags),
        })
      );
      render(<BugReportDetailDrawer {...props} />);
      const trigger = await screen.findByRole('button', { name: label });
      for (const item of recoveryCases) {
        if (item[0] !== flag) expect(screen.queryByRole('button', { name: item[2] })).not.toBeInTheDocument();
        expect(props[item[1]]).not.toHaveBeenCalled();
      }
      fireEvent.click(trigger);
      const confirmation = await screen.findByRole('button', {
        name: flag === 'canRetryImplementation' ? 'Duyệt chạy' : 'Cho phép retry',
      });
      expect(props[action]).not.toHaveBeenCalled();
      fireEvent.click(confirmation);
      await waitFor(() => expect(props[action]).toHaveBeenCalledExactlyOnceWith(props.reportId));
    }
  );

  it.each([
    ['AWAITING_DANNY_COMMIT_REVIEW', 'Duyệt commit', 'approveImplementationCommit'],
    ['AWAITING_DANNY_DEPLOY_APPROVAL', 'Duyệt deploy', 'approveImplementationDeploy'],
  ] as const)('preserves the %s checkpoint without automatic release', async (stage, label, action) => {
    const props = propsFor(
      makeDetail({ status: 'IN_PROGRESS', agentProgress: { stage, note: null, updatedAt: capturedAt } })
    );
    render(<BugReportDetailDrawer {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: label }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: label })).toHaveLength(2));
    expect(props[action]).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: label }).at(-1)!);
    await waitFor(() => expect(props[action]).toHaveBeenCalledExactlyOnceWith(props.reportId));
  });

  it('renders green in-progress button when stage is QUEUED_FOR_DEPLOY', async () => {
    const props = propsFor(
      makeDetail({
        status: 'IN_PROGRESS',
        agentProgress: { stage: 'QUEUED_FOR_DEPLOY', note: 'Đang triển khai...', updatedAt: capturedAt },
      })
    );
    render(<BugReportDetailDrawer {...props} />);
    const button = await screen.findByRole('button', { name: /Đã duyệt deploy · Đang triển khai/i });
    expect(button).toBeInTheDocument();
    expect(button).toBeDisabled();
  });

  it('keeps reporter acceptance out of the administrative close exception', async () => {
    render(
      <BugReportDetailDrawer
        {...propsFor(
          makeDetail({
            status: 'FIXED',
            agentProgress: { stage: 'AWAITING_REPORTER_ACCEPTANCE', note: null, updatedAt: capturedAt },
          })
        )}
      />
    );
    await screen.findByText(makeDetail().description);
    expect(screen.queryByRole('button', { name: 'Đóng ngoại lệ' })).not.toBeInTheDocument();
  });

  it('keeps detail retry UI and recovers from a read error', async () => {
    const props = propsFor();
    props.getDetail.mockRejectedValueOnce(new Error('Lỗi đọc tổng hợp.'));
    render(<BugReportDetailDrawer {...props} />);
    await screen.findByText('Lỗi đọc tổng hợp.');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText(makeDetail().description);
    expect(props.getDetail).toHaveBeenCalledTimes(2);
  });

  it('renders client-error evidence through theme-aware typography without changing the stack text', async () => {
    const detail = makeDetail();
    detail.context.recentClientErrors = [
      { occurredAt: capturedAt, name: 'TypeError', message: 'Synthetic diagnostic', stack: 'Frame one\n  Frame two' },
    ];
    render(<BugReportDetailDrawer {...propsFor(detail, false)} />);
    const stack = await screen.findByText('Frame one Frame two');
    expect(stack.textContent).toBe('Frame one\n  Frame two');
    expect(stack).toHaveClass('ant-typography-secondary', 'font-mono', 'whitespace-pre-wrap');
    expect(screen.getByText(detail.description)).toHaveClass('![font-size:var(--text-base)]');
  });

  it('passes the conversation payload through and hydrates the returned report', async () => {
    const props = propsFor();
    props.comment.mockResolvedValueOnce({ report: makeDetail({ title: 'Đã nhận bình luận' }), attachmentWarnings: [] });
    render(<BugReportDetailDrawer {...props} />);
    const input = await screen.findByPlaceholderText(
      'Bổ sung chi tiết hoặc bằng chứng cho Agent; có thể dán ảnh trực tiếp…'
    );
    fireEvent.change(input, { target: { value: '  Bằng chứng bổ sung  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi bình luận' }));
    await waitFor(() =>
      expect(props.comment).toHaveBeenCalledExactlyOnceWith(props.reportId, {
        body: 'Bằng chứng bổ sung',
        attachments: [],
      })
    );
    await screen.findByText('MOS-BUG-900001 · Đã nhận bình luận');
  });

  it('allows deferring an active ticket with quick reasons and prefixes note with [Tạm hoãn]', async () => {
    const props = propsFor(makeDetail({ status: 'NEW' }));
    render(<BugReportDetailDrawer {...props} />);

    const deferButton = await screen.findByRole('button', { name: 'Tạm hoãn' });
    expect(deferButton).toBeVisible();

    fireEvent.click(deferButton);

    const submitButton = screen.getByRole('button', { name: 'Xác nhận tạm hoãn' });
    expect(submitButton).toBeDisabled();

    // Click quick reason chip
    const quickChip = screen.getByRole('button', { name: 'Chưa có kế hoạch trong vài tháng tới' });
    fireEvent.click(quickChip);

    expect(submitButton).toBeEnabled();
    fireEvent.click(submitButton);

    await waitFor(() =>
      expect(props.triage).toHaveBeenCalledWith(props.reportId, {
        status: 'REJECTED',
        priority: 'P1',
        businessContext: 'Kết quả đúng đã được ghi nhận.',
        note: '[Tạm hoãn] Chưa có kế hoạch trong vài tháng tới',
        duplicateOfId: undefined,
      })
    );
  });

  it('displays deferred banner and allows reopening a deferred ticket', async () => {
    const deferredDetail = makeDetail({
      status: 'REJECTED',
      triageNote: '[Tạm hoãn] Chưa có kế hoạch trong vài tháng tới',
    });
    const props = propsFor(deferredDetail);
    render(<BugReportDetailDrawer {...props} />);

    await screen.findByText("Ticket đang ở trạng thái Tạm hoãn (Won't Do Now)");
    expect(screen.getByText('Chưa có kế hoạch trong vài tháng tới')).toBeInTheDocument();

    const reopenButtons = screen.getAllByRole('button', { name: 'Mở lại ticket' });
    expect(reopenButtons.length).toBeGreaterThanOrEqual(1);

    // Click reopen header button and confirm
    fireEvent.click(reopenButtons[0]);
    const confirmButton = await screen.findByRole('button', { name: 'Mở lại' });
    fireEvent.click(confirmButton);

    await waitFor(() =>
      expect(props.triage).toHaveBeenCalledWith(props.reportId, {
        status: 'NEW',
        priority: 'P1',
        businessContext: 'Kết quả đúng đã được ghi nhận.',
        note: 'Mở lại ticket sau thời gian tạm hoãn',
        duplicateOfId: undefined,
      })
    );
  });

  it('deduplicates overlapping status and agent-progress badges and groups header actions into a toolbar', async () => {
    const detail = makeDetail({
      requestType: 'FEATURE',
      status: 'IN_PROGRESS',
      priority: 'P1',
      agentProgress: { stage: 'AWAITING_DANNY_COMMIT_REVIEW', note: null, updatedAt: capturedAt },
      implementation: makeImplementation({
        status: 'AWAITING_COMMIT_REVIEW',
        reviewCandidate: {
          jobId: 'ae32a70f-8490-4247-aa4f-2f0e45bcdc40',
          sourceVersion: 'v1:source',
          planVersion: 'v1:plan',
        },
      }),
    });
    render(<BugReportDetailDrawer {...propsFor(detail)} />);

    const badges = await screen.findAllByText('Chờ Danny duyệt commit');
    expect(badges).toHaveLength(1);

    const toolbar = screen.getByRole('toolbar', { name: 'Thao tác ticket' });
    expect(toolbar).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Hành động quy trình' })).toContainElement(
      screen.getByRole('button', { name: 'Duyệt commit' })
    );
    expect(screen.getByRole('group', { name: 'Tác vụ bổ sung' })).toContainElement(
      screen.getByRole('button', { name: 'Chia sẻ vào mOS Chat' })
    );
  });
});
