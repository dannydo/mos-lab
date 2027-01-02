import { prepareChatMission } from './mission-bridge/mission-bridge-create.js';
import { analyzeMission } from './mission-bridge/mission-analysis.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { MosChatConversation, MosChatMessage, MosChatThreadReply, SafeAny } from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';
import { InboxImplementationService } from '../bug-reports/inbox-implementation.service.js';
import { buildMissionSummaryFromReport, ChatMissionBridgeService } from './chat-mission-bridge.service.js';
import { deduplicateMovedMessagesInConversation } from './chat-repository.service.js';
import { deduplicateTasks, moveChatThreadItemInMemory } from './routes.js';

async function approveTestMessage(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  sourceMessage: MosChatMessage,
  title?: string
) {
  const prepared = await prepareChatMission(
    fastify,
    user,
    {
      conversationId: sourceMessage.conversationId,
      messageId: sourceMessage.id,
      sourceMessage,
      type: 'FEATURE',
      title,
    },
    [],
    [],
    [{ id: 1, displayName: 'Danny Do', role: 'super_admin' } as SafeAny],
    '/tmp'
  );
  assert.ok(prepared.source);
  const draft = await analyzeMission(prepared.source, '');
  return {
    ...draft,
    outcome: 'Kiểm tra phiên MAI',
    audience: 'Danny',
    path: '/chat',
    criteria: ['Mở đúng phiên đã chọn'],
    answers: draft.questions.map(() => 'Đã xác nhận'),
  };
}

describe('ChatMissionBridgeService.buildMissionSummaryFromReport', () => {
  const baseReport = {
    id: 142,
    requestType: 'FEATURE',
    title: 'Bổ sung tệp khách hàng bảo lưu Combo Elsa',
    status: 'APPROVED',
    clarificationStatus: 'READY',
    clarificationSummary: 'Đã rõ yêu cầu từ luồng chat với Bảo Hân.',
    implementationApprovedAt: new Date('2026-10-17T10:00:00Z'),
    implementationActiveJobId: 'job-elsa-1',
    reporterStaffId: 13,
    reporter: { id: 13, displayName: 'Bảo Hân' },
    resolution: null,
    comments: [],
    updatedAt: new Date('2026-10-17T10:05:00Z'),
  };

  it('rejects an unauthorized, unconfirmed or stale retry before enqueuing', async () => {
    const fastify = { prisma: { crm: { crmBugReport: { findUnique: async () => baseReport } } } };
    const user: JwtUserPayload = { id: 1, username: 'admin', role: 'super_admin', displayName: 'Danny Do' };
    const retry = (actor: JwtUserPayload, failedJobId?: string) =>
      ChatMissionBridgeService.executeMissionActionFromChat(
        fastify as never,
        actor,
        baseReport.id,
        { action: 'RETRY_IMPLEMENTATION', retry: failedJobId ? { acknowledged: true, failedJobId } : undefined },
        [],
        []
      );
    await assert.rejects(retry({ ...user, username: 'other' }, 'old'), { statusCode: 403 });
    await assert.rejects(retry(user), { statusCode: 422 });
    await assert.rejects(retry(user, 'old'), { statusCode: 409 });
  });

  it('offers the correct action after repeated QA or combined technical failures', () => {
    for (const [retrySequence, failures] of [
      [3, ['MISSION_ACCEPTANCE']],
      [2, ['UI_CONTRACT_FAILED', 'VERIFY_QUICK_FAILED']],
      [7, ['FOCUSED_TEST_FAILED']],
    ] as const) {
      const job = {
        id: baseReport.implementationActiveJobId,
        status: 'FAILED',
        executionPhase: 'FAILED',
        commitSha: null,
        retrySequence,
        failureCode: 'QUALITY_GATE_FAILED',
        testsJson: JSON.stringify(
          failures.map((failureCode) => ({
            command: failureCode === 'MISSION_ACCEPTANCE' ? 'Mission QA' : 'pnpm verify:quick',
            status: 'FAILED',
            failureCode,
          }))
        ),
        changedFilesJson: null,
        diffStat: null,
        summary: null,
        progressLabel: null,
        updatedAt: new Date(),
      };
      const summary = buildMissionSummaryFromReport(baseReport, job);
      assert.equal(summary.superAdminActions?.canRetryImplementation, true);
      assert.equal(summary.superAdminActions?.canApproveImplementation, false);
      assert.equal(summary.canSuperAdminApproveCommit, false);
      assert.equal(summary.canSuperAdminApproveDeploy, false);
      assert.equal(
        buildMissionSummaryFromReport(baseReport, { ...job, id: 'old' }).superAdminActions?.canRetryImplementation,
        false
      );
      assert.equal(
        buildMissionSummaryFromReport(baseReport, { ...job, testsJson: '[]' }).superAdminActions
          ?.canRetryImplementation,
        false
      );
    }
  });

  it('maps APPROVED report with active job to BUILDING stage in plain human language', () => {
    const summary = buildMissionSummaryFromReport(baseReport, {
      id: 'job-elsa-1',
      status: 'RUNNING',
      executionPhase: 'IMPLEMENTING',
      commitSha: null,
      changedFilesJson: JSON.stringify(['apps/web/components/mos-chat/MosGoogleChatPortal.tsx']),
      diffStat: '1 file changed, 24 insertions(+)',
      summary: null,
      progressLabel: 'Đang code',
      updatedAt: new Date('2026-10-17T10:06:00Z'),
    });

    assert.equal(summary.missionCode, 'MSN-142');
    assert.equal(summary.key, 'MOS-FEAT-142');
    assert.equal(summary.stage, 'BUILDING');
    assert.equal(summary.stepIndex, 2);
    assert.equal(summary.humanBadge.includes('Đang xây dựng tính năng'), true);
    assert.equal(summary.reporterName, 'Bảo Hân');
  });

  it('exposes Gate 2 (canApproveCommit) and Gate 3 (canApproveDeploy) inline actions for Super Admin', () => {
    const gate2Summary = buildMissionSummaryFromReport(baseReport, {
      id: 'job-elsa-1',
      status: 'AWAITING_COMMIT_REVIEW',
      executionPhase: 'AWAITING_COMMIT_REVIEW',
      commitSha: null,
      changedFilesJson: JSON.stringify(['a.ts', 'b.ts']),
      diffStat: '2 files changed',
      summary: 'Đã bổ sung tab Combo Elsa Bảo Lưu.',
      progressLabel: null,
      updatedAt: new Date('2026-10-17T10:15:00Z'),
    });

    assert.equal(gate2Summary.stage, 'AWAITING_RELEASE');
    assert.equal(gate2Summary.superAdminActions?.canApproveCommit, true);
    assert.equal(gate2Summary.superAdminActions?.canApproveDeploy, false);

    const gate3Summary = buildMissionSummaryFromReport(baseReport, {
      id: 'job-elsa-1',
      status: 'AWAITING_DEPLOY_REVIEW',
      executionPhase: 'AWAITING_DEPLOY_REVIEW',
      commitSha: 'abc1234',
      changedFilesJson: JSON.stringify(['a.ts', 'b.ts']),
      diffStat: '2 files changed',
      summary: 'Đã bổ sung tab Combo Elsa Bảo Lưu.',
      progressLabel: null,
      updatedAt: new Date('2026-10-17T10:20:00Z'),
    });

    assert.equal(gate3Summary.stage, 'AWAITING_RELEASE');
    assert.equal(gate3Summary.superAdminActions?.canApproveCommit, false);
    assert.equal(gate3Summary.superAdminActions?.canApproveDeploy, true);
  });

  it('maps FIXED and CLOSED reports to READY_FOR_REVIEW and COMPLETED stages', () => {
    const fixedSummary = buildMissionSummaryFromReport({
      ...baseReport,
      status: 'FIXED',
      resolution: {
        solutionSummary: 'Đã thêm bộ lọc khách hàng bảo lưu Combo Elsa vào danh sách.',
        verificationSummary: 'Đã kiểm thử tự động.',
        releaseUrl: 'https://lab.masteros.app/dashboard/customers',
      },
    });

    assert.equal(fixedSummary.stage, 'READY_FOR_REVIEW');
    assert.equal(fixedSummary.stepIndex, 3);
    assert.equal(fixedSummary.reporterActions?.canAcceptOrReopen, true);

    const closedSummary = buildMissionSummaryFromReport({
      ...baseReport,
      status: 'CLOSED',
      resolution: {
        solutionSummary: 'Đã thêm bộ lọc khách hàng bảo lưu Combo Elsa vào danh sách.',
        verificationSummary: 'Bảo Hân đã nghiệm thu.',
        releaseUrl: 'https://lab.masteros.app/dashboard/customers',
      },
    });

    assert.equal(closedSummary.stage, 'COMPLETED');
    assert.equal(closedSummary.stepIndex, 4);
    assert.equal(closedSummary.reporterActions?.canAcceptOrReopen, true);

    const reopenedForUpgradeSummary = buildMissionSummaryFromReport(
      {
        ...baseReport,
        status: 'NEW',
        implementationApprovedAt: null,
        implementationActiveJobId: null,
        resolution: {
          solutionSummary: 'Đã thêm bộ lọc khách hàng bảo lưu Combo Elsa vào danh sách.',
          verificationSummary: 'Bảo Hân đã nghiệm thu.',
          releaseUrl: 'https://lab.masteros.app/dashboard/customers',
        },
        comments: [
          {
            id: 501,
            authorType: 'STAFF',
            kind: 'COMMENT',
            body: 'Bổ sung thêm cột ghi chú lý do bảo lưu ngay ngoài bảng danh sách Elsa nhé',
            createdAt: new Date('2026-10-19T04:20:00Z'),
          },
        ],
      },
      null
    );

    assert.equal(reopenedForUpgradeSummary.stage, 'RECEIVED');
    assert.equal(reopenedForUpgradeSummary.stepIndex, 1);
    assert.equal(reopenedForUpgradeSummary.superAdminActions?.canApproveImplementation, true);
    assert.equal(reopenedForUpgradeSummary.humanBadge.includes('Có yêu cầu nâng cấp'), true);
  });

  it('rejects non-Danny users (staff or regular admin) when dispatching a mission from mOS Chat', async () => {
    await assert.rejects(
      () =>
        ChatMissionBridgeService.createMissionFromChat(
          {} as never,
          { id: 13, username: 'baohan', role: 'admin', displayName: 'Bảo Hân' },
          { conversationId: 'conv-1', messageId: 'msg-1' },
          [],
          [],
          [],
          '/tmp'
        ),
      (err: Error & { statusCode?: number }) => {
        assert.equal(err.statusCode, 403);
        assert.match(err.message, /Chỉ Super Admin Danny/);
        return true;
      }
    );
  });

  it('deduplicates repeated tasks on the same sourceMessageId and merges mission metadata', () => {
    const tasks = [
      {
        id: 'task-87cc2a5c',
        conversationId: 'dm-13-1',
        conversationName: 'Bảo Hân',
        sourceMessageId: 'msg-9ad077de',
        sourceAuthorName: 'Danny Do',
        title: 'Khi đặt lịch cho CV, khung time matrix: Bổ sung nút lọc những khung giờ CV trống lịch',
        assigneeName: 'Danny Do',
        creatorName: 'Danny Do',
        priority: 'HIGH' as const,
        remindAt: '2026-10-18T15:39:10Z',
        done: false,
        fired: false,
        createdAt: '2026-10-18T01:39:10Z',
        missionId: 113,
        missionKey: 'MOS-FEAT-113',
      },
      {
        id: 'task-e0e0f83e',
        conversationId: 'dm-13-1',
        conversationName: 'Bảo Hân',
        sourceMessageId: 'msg-9ad077de',
        sourceAuthorName: 'Danny Do',
        title: 'Khi đặt lịch cho CV, khung time matrix: Bổ sung nút lọc những khung giờ CV trống lịch',
        assigneeName: 'Danny Do',
        creatorName: 'Danny Do',
        priority: 'HIGH' as const,
        remindAt: '2026-10-18T01:38:38Z',
        done: false,
        fired: true,
        createdAt: '2026-10-18T01:38:33Z',
      },
      {
        id: 'task-d6f551f3',
        conversationId: 'dm-13-1',
        conversationName: 'Bảo Hân',
        sourceMessageId: 'msg-9ad077de',
        sourceAuthorName: 'Danny Do',
        title: 'Khi đặt lịch cho CV, khung time matrix: Bổ sung nút lọc những khung giờ CV trống lịch',
        assigneeName: 'Hà My (CC)',
        creatorName: 'Danny Do',
        priority: 'HIGH' as const,
        remindAt: '2026-10-18T01:37:44Z',
        done: false,
        fired: true,
        createdAt: '2026-10-18T01:37:39Z',
      },
    ];

    const result = deduplicateTasks(tasks);
    assert.equal(result.changed, true);
    assert.equal(result.tasks.length, 1);
    assert.equal(result.tasks[0]?.id, 'task-87cc2a5c');
    assert.equal(result.tasks[0]?.missionId, 113);
    assert.equal(result.tasks[0]?.assigneeName, 'Danny Do');
  });

  it('strips resigned mock staff (Hà My) tasks and mOS Reminder spam messages from conversations', () => {
    const tasks = [
      {
        id: 'task-seed-1',
        conversationId: 'space-cc',
        conversationName: '# tu-van-cc',
        sourceMessageId: 'msg-cc-1',
        sourceAuthorName: 'Hà My',
        title: 'Theo dõi khách chị Lan Anh sau trải nghiệm dịch vụ Mi Thiết Kế',
        assigneeName: 'Hà My (CC)',
        creatorName: 'Danny Do',
        priority: 'URGENT' as const,
        remindAt: '2026-10-18T01:30:00Z',
        done: false,
        fired: true,
        createdAt: '2026-10-18T01:25:00Z',
      },
      {
        id: 'task-real-1',
        conversationId: 'dm-13-1',
        conversationName: 'Bảo Hân',
        sourceMessageId: 'msg-real-1',
        sourceAuthorName: 'Bảo Hân',
        title: 'Kiểm tra lịch hẹn CV trống khung giờ 14h',
        assigneeName: 'Bảo Hân',
        creatorName: 'Danny Do',
        priority: 'HIGH' as const,
        remindAt: '2026-10-18T10:00:00Z',
        done: false,
        fired: true,
        createdAt: '2026-10-18T09:00:00Z',
      },
    ];

    const conversations = [
      {
        id: 'dm-13-1',
        type: 'dm' as const,
        name: 'Bảo Hân',
        avatar: 'BH',
        color: '#38bdf8',
        unreadCount: 0,
        updatedAt: '2026-10-18T09:00:00Z',
        messages: [
          {
            id: 'msg-real-1',
            conversationId: 'dm-13-1',
            senderId: 13,
            senderName: 'Bảo Hân',
            senderRole: 'Admin',
            senderAvatar: 'BH',
            roleColor: '#38bdf8',
            text: 'Kiểm tra lịch hẹn CV trống khung giờ 14h',
            timeLabel: '09:00',
            createdAt: '2026-10-18T09:00:00Z',
          },
          {
            id: 'msg-rem-1',
            conversationId: 'dm-13-1',
            senderId: 'system-reminder',
            senderName: 'mOS Reminder',
            senderRole: 'Auto',
            senderAvatar: 'AL',
            roleColor: '#f59e0b',
            text: 'Đến giờ nhắc việc: "Kiểm tra lịch hẹn CV..." (@Hà My (CC))',
            timeLabel: '09:01',
            createdAt: '2026-10-18T09:01:00Z',
            isSystemReminder: true,
          },
        ],
      },
    ];

    const result = deduplicateTasks(tasks, conversations);
    assert.equal(result.changed, true);
    assert.equal(result.convChanged, true);
    assert.equal(result.tasks.length, 1);
    assert.equal(result.tasks[0]?.id, 'task-real-1');
    assert.equal(conversations[0]?.messages.length, 1);
    assert.equal(conversations[0]?.messages[0]?.id, 'msg-real-1');
  });

  it('merges a standalone root message (with attachments and child replies) into a target subthread and cleans up root feed', () => {
    const conv = {
      id: 'space-ops',
      type: 'space' as const,
      name: '# van-hanh',
      avatar: 'VH',
      color: '#d4a84b',
      unreadCount: 0,
      updatedAt: '2026-10-19T08:40:00Z',
      messages: [
        {
          id: 'msg-cycle-fix',
          conversationId: 'space-ops',
          senderId: 15,
          senderName: 'Tâm Nguyễn',
          senderRole: 'Manager',
          senderAvatar: 'TN',
          roleColor: '#f59e0b',
          text: 'Fix công thức bộ đếm chu kỳ làm mi của khách hàng',
          timeLabel: '14:21',
          createdAt: '2026-10-19T07:21:00Z',
          taskId: 'task-cycle',
          thread: [
            {
              id: 'th-1',
              senderId: 1,
              senderName: 'Danny Do',
              senderRole: 'Super Admin',
              senderAvatar: 'DD',
              text: 'Em gửi ví dụ cụ thể nhé',
              timeLabel: '14:30',
              createdAt: '2026-10-19T07:30:00Z',
            },
          ],
        },
        {
          id: 'msg-stray-root',
          conversationId: 'space-ops',
          senderId: 15,
          senderName: 'Tâm Nguyễn',
          senderRole: 'Manager',
          senderAvatar: 'TN',
          roleColor: '#f59e0b',
          text: 'Khách hàng 0866996096 lần cuối đến là 17/05/2025, lịch kế tiếp 08/08/2026 -> Chu kỳ hiển thị 448 ngày',
          timeLabel: '15:39',
          createdAt: '2026-10-19T08:39:00Z',
          attachments: [
            {
              id: 'img-1',
              name: 'lich-su-khach.png',
              url: '/uploads/chat/lich-su-khach.png',
              mimeType: 'image/png' as const,
              sizeBytes: 120400,
              source: 'clipboard' as const,
              createdAt: '2026-10-19T08:39:00Z',
            },
          ],
          thread: [
            {
              id: 'th-child-1',
              senderId: 15,
              senderName: 'Tâm Nguyễn',
              senderRole: 'Manager',
              senderAvatar: 'TN',
              text: 'Nên loại trừ các lịch hẹn huỷ (Canceled) khi tính chu kỳ.',
              timeLabel: '15:40',
              createdAt: '2026-10-19T08:40:00Z',
            },
          ],
        },
      ],
    };

    const tasks = [
      {
        id: 'task-stray',
        conversationId: 'space-ops',
        conversationName: '# van-hanh',
        sourceMessageId: 'msg-stray-root',
        sourceAuthorName: 'Tâm Nguyễn',
        title: 'Kiểm tra khách 0866996096',
        assigneeName: 'Danny Do',
        creatorName: 'Tâm Nguyễn',
        priority: 'HIGH' as const,
        remindAt: '2026-10-19T10:00:00Z',
        done: false,
        fired: false,
        createdAt: '2026-10-19T08:39:30Z',
      },
    ];

    const res = moveChatThreadItemInMemory(conv, tasks, {
      mode: 'MERGE_ROOT_TO_THREAD',
      sourceMessageId: 'msg-stray-root',
      targetMessageId: 'msg-cycle-fix',
    });

    assert.equal(conv.messages.length, 1);
    assert.equal(conv.messages[0]?.id, 'msg-cycle-fix');
    assert.equal(conv.messages[0]?.thread?.length, 3);
    assert.equal(res.movedReplies.length, 2);
    assert.equal(res.movedReplies[0]?.attachments?.length, 1);
    assert.equal(res.movedReplies[0]?.attachments?.[0]?.name, 'lich-su-khach.png');
    assert.equal(tasks[0]?.sourceMessageId, 'msg-cycle-fix');
  });

  it('preserves customerCard when merging root message into subthread and promoting reply to root [MOS-BUG-178]', () => {
    const sampleCustomerCard = {
      customerId: 5678,
      name: 'Nadhira Ulya',
      meta: 'Booking 12:20 · Thiết Kế Mi Tự Nhiên',
      cvName: 'Chi nhánh Estella',
      phone: '0901234567',
    };

    const conv: MosChatConversation = {
      id: 'space-test',
      type: 'space' as const,
      name: 'Test Space',
      avatar: 'TS',
      color: '#38bdf8',
      unreadCount: 0,
      updatedAt: '2026-10-29T10:00:00Z',
      messages: [
        {
          id: 'msg-root-customer',
          conversationId: 'space-test',
          senderId: '6',
          senderName: 'Nguyễn Quang Khải',
          senderRole: 'ADMIN',
          text: 'Đính kèm thẻ khách hàng Nadhira Ulya :',
          customerCard: sampleCustomerCard,
          timeLabel: '12:21',
          createdAt: '2026-10-29T05:21:00Z',
          thread: [] as MosChatThreadReply[],
        },
        {
          id: 'msg-target-thread',
          conversationId: 'space-test',
          senderId: 'wings-ai-copilot',
          senderName: '🤖 MAI',
          senderRole: 'mOS AI',
          text: 'Luồng thảo luận hỗ trợ kỹ thuật',
          timeLabel: '11:28',
          createdAt: '2026-10-29T04:28:00Z',
          thread: [] as MosChatThreadReply[],
        },
      ],
    };

    // 1. Merge root message with customerCard into target subthread
    const mergeRes = moveChatThreadItemInMemory(conv, [], {
      mode: 'MERGE_ROOT_TO_THREAD',
      sourceMessageId: 'msg-root-customer',
      targetMessageId: 'msg-target-thread',
    });

    const targetMsg = conv.messages.find((m) => m.id === 'msg-target-thread');
    assert.ok(targetMsg);
    assert.equal(targetMsg.thread?.length, 1);
    assert.equal(targetMsg.thread?.[0]?.customerCard?.customerId, 5678);
    assert.equal(targetMsg.thread?.[0]?.customerCard?.name, 'Nadhira Ulya');

    // 2. Promote reply with customerCard back to root message
    const promoteRes = moveChatThreadItemInMemory(conv, [], {
      mode: 'PROMOTE_REPLY_TO_ROOT',
      sourceMessageId: 'msg-target-thread',
      replyId: targetMsg.thread![0].id,
    });

    assert.ok(promoteRes.promotedMessage);
    assert.equal(promoteRes.promotedMessage.customerCard?.customerId, 5678);
    assert.equal(promoteRes.promotedMessage.customerCard?.name, 'Nadhira Ulya');
  });

  it('promotes a subthread reply to a standalone root message and moves a reply between threads', () => {
    const conv = {
      id: 'space-ops',
      type: 'space' as const,
      name: '# van-hanh',
      avatar: 'VH',
      color: '#d4a84b',
      unreadCount: 0,
      updatedAt: '2026-10-19T08:40:00Z',
      messages: [
        {
          id: 'msg-1',
          conversationId: 'space-ops',
          senderId: 13,
          senderName: 'Bảo Hân',
          senderRole: 'Admin',
          senderAvatar: 'BH',
          text: 'Luồng 1',
          timeLabel: '10:00',
          createdAt: '2026-10-19T03:00:00Z',
          thread: [
            {
              id: 'rep-a',
              senderId: 15,
              senderName: 'Tâm Nguyễn',
              senderRole: 'Manager',
              senderAvatar: 'TN',
              text: 'Câu trả lời A cần tách ra luồng chính',
              timeLabel: '10:05',
              createdAt: '2026-10-19T03:05:00Z',
            },
            {
              id: 'rep-b',
              senderId: 15,
              senderName: 'Tâm Nguyễn',
              senderRole: 'Manager',
              senderAvatar: 'TN',
              text: 'Câu trả lời B cần chuyển sang Luồng 2',
              timeLabel: '10:06',
              createdAt: '2026-10-19T03:06:00Z',
            },
          ],
        },
        {
          id: 'msg-2',
          conversationId: 'space-ops',
          senderId: 1,
          senderName: 'Danny Do',
          senderRole: 'Super Admin',
          senderAvatar: 'DD',
          text: 'Luồng 2',
          timeLabel: '10:10',
          createdAt: '2026-10-19T03:10:00Z',
          thread: [],
        },
      ],
    };

    // 1. Promote rep-a to standalone root message
    const promoteRes = moveChatThreadItemInMemory(conv, [], {
      mode: 'PROMOTE_REPLY_TO_ROOT',
      sourceMessageId: 'msg-1',
      replyId: 'rep-a',
    });
    assert.ok(promoteRes.promotedMessage);
    assert.equal(conv.messages.length, 3);
    assert.equal(conv.messages[0]?.thread?.length, 1);

    // 2. Move rep-b from msg-1 to msg-2's thread
    const moveRes = moveChatThreadItemInMemory(conv, [], {
      mode: 'MOVE_REPLY_TO_THREAD',
      sourceMessageId: 'msg-1',
      replyId: 'rep-b',
      targetMessageId: 'msg-2',
    });
    assert.equal(moveRes.movedReplies.length, 1);
    const msg1 = conv.messages.find((m) => m.id === 'msg-1');
    const msg2 = conv.messages.find((m) => m.id === 'msg-2');
    assert.equal(msg1?.thread?.length, 0);
    assert.equal(msg2?.thread?.length, 1);
    assert.equal(msg2?.thread?.[0]?.text, 'Câu trả lời B cần chuyển sang Luồng 2');
  });

  it('syncChatReplyToMission does NOT reset ticket status or clear approvals when ticket is FIXED or CLOSED', async () => {
    let updatedReport: SafeAny = null;
    let createdPlanJob: SafeAny = null;

    const mockReport = {
      id: 112,
      reporterStaffId: 1,
      requestType: 'BUG',
      title: 'Customer Note issue',
      description: 'details',
      sourcePath: '/dashboard',
      status: 'FIXED',
      statusSort: 0,
      priority: 'P1',
      prioritySort: 1,
      clarificationStatus: 'READY',
      approvedAt: new Date(),
      businessContext: null,
      updatedAt: new Date(),
      createdAt: new Date(),
      reporter: { id: 1, displayName: 'Danny Do' },
      approvedBy: { id: 1, displayName: 'Danny Do' },
      implementationApprovedBy: null,
      duplicateOf: null,
      attachments: [],
      comments: [
        {
          id: 999,
          reportId: 112,
          authorStaffId: 1,
          authorType: 'STAFF',
          kind: 'COMMENT',
          body: '@Bảo Hân em kiểm tra xem đã chỉnh lại đúng chưa nhé',
          createdAt: new Date(),
          author: { id: 1, displayName: 'Danny Do' },
          attachments: [],
        },
      ],
      audits: [],
      resolution: null,
      inboxImplementationJobs: [],
    };

    const fastify = {
      prisma: {
        crm: {
          crmBugReport: {
            findUnique: async () => mockReport,
            findFirst: async () => mockReport,
            update: async ({ data }: { data: Record<string, unknown> }) => {
              updatedReport = data;
              return data;
            },
          },
          crmBugReportComment: {
            count: async () => 0,
            create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 999, ...data }),
          },
          crmBugReportAudit: {
            create: async () => ({}),
          },
          crmBugReportAttachment: {
            findMany: async () => [],
          },
          crmInboxPlanJob: {
            create: async ({ data }: { data: Record<string, unknown> }) => {
              createdPlanJob = data;
              return data;
            },
          },
          crmInboxFollowUpJob: {
            create: async () => ({}),
          },
          $transaction: async (cb: (tx: SafeAny) => Promise<SafeAny>) => cb(fastify.prisma.crm),
        },
      },
      log: { warn: () => {} },
    };

    const msg: SafeAny = {
      id: 'msg-root-112',
      missionId: 112,
      missionSyncedCommentIds: [],
      missionSyncedStage: 'READY_FOR_REVIEW',
    };

    const replyItem: SafeAny = {
      id: 'reply-1',
      text: '@Bảo Hân em kiểm tra xem đã chỉnh lại đúng chưa nhé',
    };

    const user: SafeAny = {
      id: 1,
      username: 'dannydo',
      role: 'super_admin',
    };

    await ChatMissionBridgeService.syncChatReplyToMission(fastify as never, user, msg, replyItem, '/tmp');

    // Must NOT reset status to NEW or clear approvals
    assert.equal(updatedReport?.status, undefined, 'Report status must NOT be modified by normal chat reply');
    assert.equal(updatedReport?.implementationApprovedByStaffId, undefined, 'Approvals must NOT be wiped');
    assert.equal(createdPlanJob, null, 'InboxPlanJob must NOT be created for FIXED ticket chat reply');
    assert.equal(msg.missionSyncedStage, 'READY_FOR_REVIEW', 'Mission stage must remain intact');
    assert.ok(msg.missionSyncedCommentIds.includes(999), 'Comment id must be recorded');
  });

  it('creates a milestone thread reply when a mission transitions back to RECEIVED upon reopen', async () => {
    const fastify: SafeAny = {
      prisma: {
        crm: {
          crmBugReport: {
            findMany: async () => [
              {
                id: 138,
                requestType: 'FEATURE',
                title: 'Soạn thảo phong phú',
                status: 'NEW',
                clarificationStatus: 'READY',
                clarificationSummary: null,
                implementationApprovedAt: null,
                implementationActiveJobId: null,
                reporterStaffId: 6,
                reporter: { id: 6, displayName: 'Nguyễn Quang Khải' },
                resolution: null,
                comments: [
                  {
                    id: 498,
                    authorType: 'STAFF',
                    kind: 'COMMENT',
                    body: 'tôi cần 1 bản gọn để type nhanh nữa',
                    createdAt: new Date('2026-10-24T07:12:16.000Z'),
                  },
                ],
                updatedAt: new Date('2026-10-24T07:15:00.000Z'),
              },
            ],
          },
        },
      },
      log: { warn: () => {} },
    };

    const conv: SafeAny = {
      id: 'dm-pair-1-6',
      messages: [
        {
          id: 'msg-101454cb',
          missionId: 138,
          missionSyncedStage: 'READY_FOR_REVIEW',
          missionSyncedCommentIds: [],
          thread: [
            {
              id: 'th-msn-ready',
              isMissionMilestone: true,
              missionStage: 'READY_FOR_REVIEW',
              text: 'Đã deploy bản thay đổi đã duyệt',
            },
          ],
        },
      ],
    };

    const mutated = await ChatMissionBridgeService.syncLinkedMissionsIntoChatState(fastify as never, [conv], []);

    assert.equal(mutated, true);
    const msg = conv.messages[0];
    assert.equal(msg.missionSyncedStage, 'RECEIVED');
    assert.equal(msg.thread.length, 2);
    const lastReply = msg.thread[1];
    assert.equal(lastReply.isMissionMilestone, true);
    assert.equal(lastReply.missionStage, 'RECEIVED');
    assert.ok(lastReply.text.includes('tôi cần 1 bản gọn để type nhanh nữa'));
    assert.ok(lastReply.text.includes('#MSN-138'));
  });

  it('allows non-Danny chat peer (e.g. Bảo Hân) to submit upgrade proposal (REPORTER_REOPEN) on a CLOSED ticket without permission or locking error', async () => {
    let createdComment: SafeAny = null;
    let createdAudit: SafeAny = null;
    let updatedReportData: SafeAny = null;
    let notificationRecipient: SafeAny = null;

    const fastify: SafeAny = {
      prisma: {
        crm: {
          crmBugReport: {
            findUnique: async () => ({
              id: 114,
              requestType: 'BUG',
              title: 'Cập nhật thông tin khách hàng (note) và đổi lịch trên mOS',
              status: 'CLOSED',
              clarificationStatus: 'READY',
              clarificationSummary: 'Đã hoàn tất',
              reporterStaffId: 1, // Danny
              reporter: { id: 1, displayName: 'Danny Do' },
              resolution: { solutionSummary: 'Đã sửa', verificationSummary: 'Đã nghiệm thu', releaseUrl: null },
              comments: [],
              updatedAt: new Date(),
            }),
            update: async ({ data }: SafeAny) => {
              updatedReportData = data;
              return {
                id: 114,
                ...data,
                reporterStaffId: 1,
              };
            },
          },
          crmBugReportComment: {
            create: async ({ data }: SafeAny) => {
              createdComment = data;
              return { id: 888, ...data };
            },
          },
          crmInboxImplementationJob: {
            updateMany: async () => ({ count: 1 }),
          },
          crmBugReportAudit: {
            create: async ({ data }: SafeAny) => {
              createdAudit = data;
              return { id: 999, ...data };
            },
          },
          crmBugReportNotification: {
            updateMany: async () => ({ count: 0 }),
            create: async ({ data }: SafeAny) => {
              notificationRecipient = data;
              return { id: 777, ...data };
            },
          },
          crmInboxFollowUpJob: {
            upsert: async () => ({ id: 'fu-1' }),
            findMany: async () => [],
          },
          crmInboxPlanJob: {
            upsert: async () => ({ id: 'plan-1' }),
            findMany: async () => [],
          },
          $transaction: async (fn: SafeAny) => {
            return fn(fastify.prisma.crm);
          },
        },
      },
      log: { error: () => {}, warn: () => {} },
    };

    const user: SafeAny = {
      id: '13',
      username: 'bao-han',
      role: 'staff',
    };

    const conv: SafeAny = {
      id: 'dm-1-13',
      messages: [
        {
          id: 'msg-114',
          missionId: 114,
          missionSyncedStage: 'COMPLETED',
          thread: [],
        },
      ],
    };

    const res = await ChatMissionBridgeService.executeMissionActionFromChat(
      fastify as never,
      user,
      114,
      {
        conversationId: 'dm-1-13',
        messageId: 'msg-114',
        action: 'REPORTER_REOPEN',
        feedback: 'Em cần nâng cấp thêm ở mục chọn chuyên viên',
      },
      [conv],
      []
    );

    assert.ok(res.mission);
    assert.equal(createdComment.reportId, 114);
    assert.equal(createdComment.authorStaffId, 13);
    assert.ok(createdComment.body.includes('Em cần nâng cấp thêm ở mục chọn chuyên viên'));
    assert.equal(updatedReportData.status, 'NEW');
    assert.equal(updatedReportData.clarificationStatus, 'READY');
    assert.equal(updatedReportData.closedAt, null);
    assert.equal(createdAudit.action, 'REPORTER_REOPENED');
    assert.equal(createdAudit.actorStaffId, 13);
    assert.equal(notificationRecipient?.recipientStaffId, 1);
    assert.equal(conv.messages[0].missionSyncedStage, 'RECEIVED');
    assert.ok(conv.messages[0].thread[0].text.includes('Yêu cầu nâng cấp / chỉnh thêm'));
  });

  it('MOS-BUG-148: returns deletedMessageIds on MERGE_ROOT_TO_THREAD and deduplicates zombie moved root messages', () => {
    const conv: SafeAny = {
      id: 'space-daily-report',
      name: 'Báo Cáo Kết Ca - Hằng Ngày',
      type: 'space',
      color: '#1a73e8',
      unreadCount: 0,
      messages: [
        {
          id: 'msg-bf5499b3',
          conversationId: 'space-daily-report',
          senderId: '6',
          senderName: 'Nguyễn Quang Khải',
          senderRole: 'manager',
          text: '',
          taskId: 'task-b7ffc4e2',
          timeLabel: '22:12',
          createdAt: '2026-04-19T15:12:48.940Z',
          thread: [],
        },
        {
          id: 'msg-18533f3c',
          conversationId: 'space-daily-report',
          senderId: '6',
          senderName: 'Nguyễn Quang Khải',
          senderRole: 'manager',
          text: 'Doanh thu hôm nay là của 8 khách, hay là còn khách chưa kết bill thế em',
          timeLabel: '22:13',
          createdAt: '2026-04-19T15:13:34.187Z',
          thread: [],
        },
      ],
    };

    const moveResult = moveChatThreadItemInMemory(conv, [], {
      mode: 'MERGE_ROOT_TO_THREAD',
      sourceMessageId: 'msg-18533f3c',
      targetMessageId: 'msg-bf5499b3',
    });

    assert.equal(moveResult.targetMessage?.id, 'msg-bf5499b3');
    assert.deepEqual(moveResult.deletedMessageIds, ['msg-18533f3c']);
    assert.equal(conv.messages.length, 1);
    assert.equal(conv.messages[0].id, 'msg-bf5499b3');
    assert.equal(conv.messages[0].thread[0].id, 'th-mv-18533f3c');

    // Simulate relational DB reload where zombie root message msg-18533f3c was still in crm_chat_messages
    conv.messages.push({
      id: 'msg-18533f3c',
      conversationId: 'space-daily-report',
      senderId: '6',
      senderName: 'Nguyễn Quang Khải',
      senderRole: 'manager',
      text: 'Doanh thu hôm nay là của 8 khách, hay là còn khách chưa kết bill thế em',
      timeLabel: '22:13',
      createdAt: '2026-04-19T15:13:34.187Z',
      thread: [],
    });

    const dedupResult = deduplicateMovedMessagesInConversation(conv);
    assert.deepEqual(dedupResult.removedMessageIds, ['msg-18533f3c']);
    assert.equal(dedupResult.changed, true);
    assert.equal(conv.messages.length, 1);
    assert.equal(conv.messages[0].id, 'msg-bf5499b3');
  });

  it('successfully creates a mission from AI Copilot conversation (dm-wings-ai-copilot)', async () => {
    let createdReportData: Record<string, unknown> | null = null;

    const mockReport = {
      id: 999,
      requestType: 'FEATURE',
      title: 'Khi MAI được mở mắt để đọc trực tiếp dữ liệu live từ hệ thống',
      status: 'APPROVED',
      priority: 'P1',
      clarificationStatus: 'READY',
      clarificationSummary: 'Tạo từ MAI',
      businessContext: 'Yêu cầu từ MAI',
      reporterStaffId: 1,
      reporter: { id: 1, displayName: 'Danny Do' },
      resolution: null,
      comments: [],
      updatedAt: new Date(),
    };

    const fastify = {
      prisma: {
        crm: {
          crmBugReport: {
            create: async ({ data }: { data: Record<string, unknown> }) => {
              createdReportData = data;
              return { id: 999, ...data, updatedAt: new Date() };
            },
            findUnique: async () => mockReport,
            findFirst: async () => mockReport,
            findMany: async () => [mockReport],
          },
          crmBugReportComment: {
            create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 1001, ...data }),
            count: async () => 0,
          },
          crmBugReportAudit: {
            create: async () => ({}),
          },
          crmBugReportAttachment: {
            create: async () => ({}),
            findMany: async () => [],
          },
          crmInboxPlanJob: {
            upsert: async ({ create }: { create: Record<string, unknown> }) => create,
          },
          crmInboxImplementationJob: {
            findMany: async () => [],
          },
          crmStaff: {
            findUnique: async () => ({ id: 1, displayName: 'Danny Do' }),
          },
          $transaction: async (cb: (tx: SafeAny) => Promise<SafeAny>) => cb(fastify.prisma.crm),
        },
      },
      log: { warn: () => {}, error: () => {} },
    } as unknown as FastifyInstance;

    const user: JwtUserPayload = {
      id: 1,
      username: 'dannydo',
      role: 'super_admin',
      displayName: 'Danny Do',
    };

    const sourceMessage: MosChatMessage = {
      id: 'msg-ai-12345',
      conversationId: 'dm-wings-ai-copilot',
      senderId: 'wings-ai-copilot',
      senderName: '🤖 MAI',
      senderRole: 'mOS AI',
      text: 'Dạ tuyệt vời quá anh @Danny Do ơi! Khi MAI được mở mắt để đọc trực tiếp dữ liệu live',
      timeLabel: '07:15',
      createdAt: new Date().toISOString(),
      thread: [],
      reactions: {},
    };

    const origApprove = InboxImplementationService.approve;
    InboxImplementationService.approve = (async () => ({})) as SafeAny;

    try {
      const result = await ChatMissionBridgeService.createMissionFromChat(
        fastify,
        user,
        {
          conversationId: 'dm-wings-ai-copilot',
          messageId: 'msg-ai-12345',
          brief: await approveTestMessage(
            fastify,
            user,
            sourceMessage,
            'Khi MAI được mở mắt để đọc trực tiếp dữ liệu live'
          ),
          title: 'Khi MAI được mở mắt để đọc trực tiếp dữ liệu live',
          type: 'FEATURE',
          sourceMessage,
        },
        [], // conversations is empty, AI conv is virtual!
        [],
        [{ id: 1, name: 'Danny Do', displayName: 'Danny Do', role: 'super_admin' } as SafeAny],
        '/tmp'
      );

      assert.ok(result);
      assert.ok(result.mission);
      assert.equal(result.mission.reportId, 999);
      assert.equal(result.mission.missionKey, 'MOS-FEAT-999');
      assert.equal(result.mission.stage, 'RECEIVED');
      assert.equal(result.message.id, 'msg-ai-12345');
      assert.equal(result.message.missionId, 999);
      assert.ok(createdReportData);
      assert.equal((createdReportData as SafeAny).reporterStaffId, 1);
      assert.match((createdReportData as SafeAny).description, /Trò chuyện với 🤖 MAI/);
    } finally {
      InboxImplementationService.approve = origApprove;
    }
  });

  it('stores the MAI session permalink (chatSessionId) in the ticket context when the mission comes from an AI session', async () => {
    let createdReportData: Record<string, unknown> | null = null;
    const SESSION_ID = '3f2b8c1e-9d4a-4e0b-8a57-1c2d3e4f5a6b';
    const storedSession: { id: string; metadataJson: string | null } = {
      id: SESSION_ID,
      metadataJson: JSON.stringify({ lastEngine: 'ag' }),
    };

    const mockReport = {
      id: 255,
      requestType: 'FEATURE',
      title: 'Tạo từ MAI session',
      status: 'APPROVED',
      priority: 'P1',
      clarificationStatus: 'READY',
      clarificationSummary: 'Tạo từ MAI',
      businessContext: 'Yêu cầu từ MAI',
      reporterStaffId: 1,
      reporter: { id: 1, displayName: 'Danny Do' },
      resolution: null,
      comments: [],
      updatedAt: new Date(),
    };

    const fastify = {
      prisma: {
        crm: {
          crmAiChatMessage: {
            findFirst: async ({ where }: { where: { id: string } }) =>
              where.id === 'ai-msg-1' ? { sessionId: SESSION_ID } : null,
          },
          crmAiChatSession: {
            findFirst: async ({ where }: { where: { id: string } }) => (where.id === SESSION_ID ? storedSession : null),
            update: async ({ data }: { data: { metadataJson: string } }) => {
              storedSession.metadataJson = data.metadataJson;
              return storedSession;
            },
          },
          crmBugReport: {
            create: async ({ data }: { data: Record<string, unknown> }) => {
              createdReportData = data;
              return { id: 255, ...data, updatedAt: new Date() };
            },
            findUnique: async () => mockReport,
            findFirst: async () => mockReport,
            findMany: async () => [mockReport],
          },
          crmBugReportComment: {
            create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 1001, ...data }),
            count: async () => 0,
          },
          crmBugReportAudit: { create: async () => ({}) },
          crmBugReportAttachment: { create: async () => ({}), findMany: async () => [] },
          crmInboxPlanJob: { upsert: async ({ create }: { create: Record<string, unknown> }) => create },
          crmInboxImplementationJob: { findMany: async () => [] },
          crmStaff: { findUnique: async () => ({ id: 1, displayName: 'Danny Do' }) },
          $transaction: async (cb: (tx: SafeAny) => Promise<SafeAny>) => cb(fastify.prisma.crm),
        },
      },
      log: { warn: () => {}, error: () => {} },
    } as unknown as FastifyInstance;

    const user: JwtUserPayload = { id: 1, username: 'dannydo', role: 'super_admin', displayName: 'Danny Do' };
    const sourceMessage: MosChatMessage = {
      id: 'ai-msg-1',
      conversationId: 'dm-wings-ai-copilot',
      senderId: 'wings-ai-copilot',
      senderName: '🤖 MAI',
      senderRole: 'mOS AI',
      text: 'Nâng cấp mOS Chat: mọi session đều có perm link',
      timeLabel: '07:15',
      createdAt: new Date().toISOString(),
      thread: [],
      reactions: {},
    };

    const origApprove = InboxImplementationService.approve;
    InboxImplementationService.approve = (async () => ({})) as SafeAny;
    try {
      await ChatMissionBridgeService.createMissionFromChat(
        fastify,
        user,
        {
          conversationId: 'dm-wings-ai-copilot',
          messageId: 'ai-msg-1',
          brief: await approveTestMessage(fastify, user, sourceMessage),
          type: 'FEATURE',
          sourceMessage,
          // A stale/forged client hint must lose against the session stored with the message.
          aiSessionId: 'client-hint-session-id',
        },
        [],
        [],
        [{ id: 1, name: 'Danny Do', displayName: 'Danny Do', role: 'super_admin' } as SafeAny],
        '/tmp'
      );

      assert.ok(createdReportData);
      const context = JSON.parse((createdReportData as SafeAny).contextJson);
      assert.equal(context.query.chatSessionId, SESSION_ID);
      assert.equal(context.query.chatConvId, 'dm-wings-ai-copilot');
      assert.match((createdReportData as SafeAny).description, new RegExp(`sessionId=${SESSION_ID}`));
      // The session is now mission-linked (lets the Super Admin reopen it) and its other metadata is preserved.
      const storedMeta = JSON.parse(storedSession.metadataJson as string);
      assert.deepEqual(storedMeta.missionReportIds, [255]);
      assert.equal(storedMeta.lastEngine, 'ag');
    } finally {
      InboxImplementationService.approve = origApprove;
    }
  });
});
