import type { FastifyInstance } from 'fastify';
import {
  canAccessBkReview,
  isAdminOrSuperAdminRole,
  type BkReviewAdminReviewActionDto,
  type BkReviewAutoScheduleConfig,
  type BkReviewCreateSnapshotDto,
  type BkReviewPeriodType,
  type BkReviewPrevCommitmentCheck,
  type BkReviewPublishSnapshotDto,
  type BkReviewViewerRoleTier,
  type SafeAny,
  type TelesaleTargetConfigDto,
} from '@mos-lab/shared';
import { requireAuth } from '../../../middlewares/auth.js';
import { TelesaleTargetConfigService } from '../services/telesale-target-config.service.js';
import {
  buildLiveResponseForViewer,
  computeLiveReviewBundle,
} from '../services/bk-review/bk-review-metrics.service.js';
import { getAutoScheduleConfig, saveAutoScheduleConfig } from '../services/bk-review/bk-review-scheduler.service.js';
import {
  askEntryAiFollowUp,
  commitStaffEntryPlan,
  createBkReviewSnapshot,
  getBkReviewSnapshotById,
  listBkReviewSnapshots,
  markEntryOpened,
  publishBkReviewSnapshot,
  runSnapshotAiBackground,
  submitStaffGuess,
} from '../services/bk-review/bk-review-snapshot.service.js';
import {
  getAdminWorkflowSummary,
  listAdminNotifyRecipients,
  remindPendingStaffEntries,
  resolveBkViewerRoleTier,
  reviewStaffEntryByAdmin,
  updatePrevCommitmentCheck,
  updateSnapshotDraftNotes,
} from '../services/bk-review/bk-review-workflow.service.js';

interface RequestUserContext {
  crmStaffId: number;
  legacyStaffId: number | null;
  displayName: string;
  role: string;
  teamCodes: string[];
  isAdmin: boolean;
  roleTier: BkReviewViewerRoleTier;
}

async function resolveViewerContext(fastify: FastifyInstance, request: SafeAny): Promise<RequestUserContext> {
  const user = request.user || {};
  const crmStaffId = Number(user.staffId || user.id || 0);
  const role = String(user.role || '');
  const isAdmin = isAdminOrSuperAdminRole(role);

  let legacyStaffId: number | null = user.legacyStaffId ? Number(user.legacyStaffId) : null;
  let teamCodes: string[] = Array.isArray(user.teamCodes) ? user.teamCodes : [];
  let displayName = String(user.displayName || user.username || 'Staff');

  if (crmStaffId > 0 && (teamCodes.length === 0 || !legacyStaffId)) {
    const staffRow = await fastify.prisma.crm.crmStaff
      .findUnique({
        where: { id: crmStaffId },
        select: { displayName: true, legacyStaffId: true },
      })
      .catch(() => null);
    if (staffRow) {
      displayName = staffRow.displayName || displayName;
      legacyStaffId = staffRow.legacyStaffId ? Number(staffRow.legacyStaffId) : legacyStaffId;
    }
    const memberRows = await fastify.prisma.crm.crmTeamMember
      .findMany({
        where: {
          isActive: true,
          OR: [{ crmStaffId }, ...(legacyStaffId ? [{ legacyStaffId }] : [])],
        },
        include: { team: { select: { code: true } } },
      })
      .catch(() => []);
    if (memberRows.length > 0) {
      teamCodes = memberRows.map((m) => m.team.code);
    }
  }

  const roleTier = await resolveBkViewerRoleTier(fastify, { isAdmin, crmStaffId, legacyStaffId });
  return { crmStaffId, legacyStaffId, displayName, role, teamCodes, isAdmin, roleTier };
}

function assertBkReviewViewer(viewer: RequestUserContext): void {
  if (!canAccessBkReview(viewer.role, viewer.teamCodes)) {
    throw Object.assign(new Error('Chỉ Admin và nhân sự đội BK Telesales mới có quyền truy cập Booking Review.'), {
      statusCode: 403,
    });
  }
}

function assertAdmin(viewer: RequestUserContext): void {
  if (!viewer.isAdmin) {
    throw Object.assign(new Error('Chỉ Admin hoặc SuperAdmin mới có quyền thực hiện thao tác này.'), {
      statusCode: 403,
    });
  }
}

export async function registerBkReviewRoutes(fastify: FastifyInstance) {
  // 1. Live Review Preview (Daily / Weekly / Monthly)
  fastify.get('/kpi/bk-review/live', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertBkReviewViewer(viewer);

      const query = request.query as {
        periodType?: BkReviewPeriodType;
        date?: string;
        month?: string;
        teamCode?: string;
      };
      const periodType: BkReviewPeriodType =
        query.periodType === 'DAILY' || query.periodType === 'WEEKLY' || query.periodType === 'MONTHLY'
          ? query.periodType
          : 'MONTHLY';

      const bundle = await computeLiveReviewBundle(fastify, {
        periodType,
        date: query.date,
        month: query.month,
        teamCode: query.teamCode,
      });

      return reply.send(buildLiveResponseForViewer(bundle, viewer));
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 500).send({ error: err.message || 'Internal Server Error' });
    }
  });

  // 2. Get KPI Config + Auto-Schedule Config
  fastify.get('/kpi/bk-review/config', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertBkReviewViewer(viewer);
      const { month } = request.query as { month?: string };
      const targetMonth = month || new Date().toISOString().slice(0, 7);
      const [config, autoSchedule] = await Promise.all([
        TelesaleTargetConfigService.getConfig(fastify, targetMonth),
        getAutoScheduleConfig(fastify),
      ]);
      return reply.send({ config, autoSchedule });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 500).send({ error: err.message || 'Internal Server Error' });
    }
  });

  // 3. Save Extended KPI Config (Admin / SuperAdmin ONLY)
  fastify.post('/kpi/bk-review/config', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertAdmin(viewer);

      const body = request.body as TelesaleTargetConfigDto;
      if (!body.month || !body.teamDoneTarget) {
        return reply.status(400).send({ error: 'Thiếu thông tin tháng hoặc KPI Done Team.' });
      }
      const saved = await TelesaleTargetConfigService.saveConfig(fastify, body, { autoScaleStages: true });
      return reply.send({ success: true, config: saved });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to save config' });
    }
  });

  // 4. Save Auto-Snapshot Schedule (Admin / SuperAdmin ONLY)
  fastify.post('/kpi/bk-review/schedule', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertAdmin(viewer);
      const body = request.body as Partial<BkReviewAutoScheduleConfig>;
      const autoSchedule = await saveAutoScheduleConfig(fastify, body);
      return reply.send({ success: true, autoSchedule });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to save schedule' });
    }
  });

  // 5. List Snapshots
  fastify.get('/kpi/bk-review/snapshots', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertBkReviewViewer(viewer);
      const query = request.query as { periodType?: BkReviewPeriodType; month?: string; limit?: string };
      const items = await listBkReviewSnapshots(
        fastify,
        {
          periodType: query.periodType,
          month: query.month,
          limit: query.limit ? Number(query.limit) : 20,
        },
        viewer
      );
      return reply.send({ snapshots: items });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 500).send({ error: err.message || 'Internal Server Error' });
    }
  });

  // 6. Create Immutable Snapshot & Trigger Zorin AG AI Review (Admin / SuperAdmin ONLY)
  fastify.post('/kpi/bk-review/snapshots', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertAdmin(viewer);
      const body = (request.body || {}) as BkReviewCreateSnapshotDto;
      const periodType: BkReviewPeriodType =
        body.periodType === 'DAILY' || body.periodType === 'WEEKLY' || body.periodType === 'MONTHLY'
          ? body.periodType
          : 'MONTHLY';
      const snapshot = await createBkReviewSnapshot(
        fastify,
        { ...body, periodType },
        { crmStaffId: viewer.crmStaffId, displayName: viewer.displayName }
      );
      return reply.send({ success: true, snapshot });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to create snapshot' });
    }
  });

  // 7. Get Snapshot Detail (Redacted for non-admin until guess submitted)
  fastify.get('/kpi/bk-review/snapshots/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertBkReviewViewer(viewer);
      const snapshotId = Number((request.params as { id: string }).id);
      if (!Number.isInteger(snapshotId) || snapshotId <= 0) {
        return reply.status(400).send({ error: 'Snapshot ID không hợp lệ' });
      }
      const snapshot = await getBkReviewSnapshotById(fastify, snapshotId, viewer);
      if (!snapshot) {
        return reply.status(404).send({ error: 'Không tìm thấy kỳ Review đã chốt' });
      }
      return reply.send({ snapshot });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 500).send({ error: err.message || 'Internal Server Error' });
    }
  });

  // 8. Re-run AI Analysis via Zorin AG (Admin / SuperAdmin ONLY)
  fastify.post('/kpi/bk-review/snapshots/:id/reanalyze', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertAdmin(viewer);
      const snapshotId = Number((request.params as { id: string }).id);
      if (!Number.isInteger(snapshotId) || snapshotId <= 0) {
        return reply.status(400).send({ error: 'Snapshot ID không hợp lệ' });
      }
      void runSnapshotAiBackground(fastify, snapshotId);
      return reply.send({ success: true, status: 'ANALYZING_WIN_AG' });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to reanalyze' });
    }
  });

  // 9. Send mOS Chat Reminders (Admin / SuperAdmin / Leader BK)
  fastify.post('/kpi/bk-review/snapshots/:id/remind', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      if (viewer.roleTier !== 'ADMIN' && viewer.roleTier !== 'LEADER') {
        return reply.status(403).send({ error: 'Chỉ Admin hoặc Leader BK mới có quyền gửi nhắc nhở.' });
      }
      const snapshotId = Number((request.params as { id: string }).id);
      const body = (request.body || {}) as { entryId?: number };
      const res = await remindPendingStaffEntries(fastify, snapshotId, body.entryId);
      return reply.send({ success: true, ...res });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to send reminders' });
    }
  });

  // 9B. Admin Workflow Summary (Sidebar badge & Dashboard quick card)
  fastify.get('/kpi/bk-review/admin-summary', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertAdmin(viewer);
      const summary = await getAdminWorkflowSummary(fastify);
      return reply.send(summary);
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 500).send({ error: err.message || 'Failed to load admin summary' });
    }
  });

  // 9C. Admin DM Recipients List
  fastify.get('/kpi/bk-review/admin-recipients', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertAdmin(viewer);
      const admins = await listAdminNotifyRecipients(fastify);
      return reply.send({ admins });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 500).send({ error: err.message || 'Failed to load admin recipients' });
    }
  });

  // 9D. Publish Draft Snapshot & Notify BK Team (Admin ONLY)
  fastify.post('/kpi/bk-review/snapshots/:id/publish', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertAdmin(viewer);
      const snapshotId = Number((request.params as { id: string }).id);
      const body = (request.body || {}) as BkReviewPublishSnapshotDto;
      const snapshot = await publishBkReviewSnapshot(fastify, snapshotId, body, {
        crmStaffId: viewer.crmStaffId,
        displayName: viewer.displayName,
      });
      return reply.send({ success: true, snapshot });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to publish snapshot' });
    }
  });

  // 9E. Update Boss Team Note & Per-Staff Draft Notes (Admin ONLY)
  fastify.patch('/kpi/bk-review/snapshots/:id/notes', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertAdmin(viewer);
      const snapshotId = Number((request.params as { id: string }).id);
      const body = (request.body || {}) as { adminTeamNote?: string; staffNotes?: Record<string, string> };
      await updateSnapshotDraftNotes(fastify, snapshotId, body);
      const snapshot = await getBkReviewSnapshotById(fastify, snapshotId, viewer);
      return reply.send({ success: true, snapshot });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to update notes' });
    }
  });

  // 9F. 1-Tap Admin Review Action: APPROVE or REQUEST_REVISION (Admin ONLY)
  fastify.post(
    '/kpi/bk-review/entries/:entryId/admin-review',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const viewer = await resolveViewerContext(fastify, request);
        assertAdmin(viewer);
        const entryId = Number((request.params as { entryId: string }).entryId);
        const body = (request.body || {}) as BkReviewAdminReviewActionDto;
        const entry = await reviewStaffEntryByAdmin(fastify, entryId, body, {
          crmStaffId: viewer.crmStaffId,
          displayName: viewer.displayName,
        });
        return reply.send({ success: true, entry });
      } catch (err: SafeAny) {
        return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to submit admin review' });
      }
    }
  );

  // 9G. Tick Previous Period Commitment Check (Admin ONLY)
  fastify.patch(
    '/kpi/bk-review/entries/:entryId/prev-commitment',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const viewer = await resolveViewerContext(fastify, request);
        assertAdmin(viewer);
        const entryId = Number((request.params as { entryId: string }).entryId);
        const body = (request.body || {}) as { items?: BkReviewPrevCommitmentCheck['items'] };
        const entry = await updatePrevCommitmentCheck(fastify, entryId, body.items || [], {
          displayName: viewer.displayName,
        });
        return reply.send({ success: true, entry });
      } catch (err: SafeAny) {
        return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to update check' });
      }
    }
  );

  // 10. Staff marks entry opened
  fastify.post('/kpi/bk-review/entries/:entryId/open', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertBkReviewViewer(viewer);
      const entryId = Number((request.params as { entryId: string }).entryId);
      const entry = await markEntryOpened(fastify, entryId, viewer);
      return reply.send({ success: true, entry });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to mark opened' });
    }
  });

  // 11. Staff submits guess -> unlocks AI solutions & triggers Zorin AG comparison
  fastify.post('/kpi/bk-review/entries/:entryId/guess', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertBkReviewViewer(viewer);
      const entryId = Number((request.params as { entryId: string }).entryId);
      const body = (request.body || {}) as { solutions?: unknown; reasoning?: unknown };
      const entry = await submitStaffGuess(
        fastify,
        entryId,
        { solutions: body.solutions, reasoning: body.reasoning },
        viewer
      );
      return reply.send({ success: true, entry });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to submit guess' });
    }
  });

  // 12. Staff asks AI Zorin AG follow-up question
  fastify.post('/kpi/bk-review/entries/:entryId/ask-ai', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertBkReviewViewer(viewer);
      const entryId = Number((request.params as { entryId: string }).entryId);
      const body = (request.body || {}) as { question?: string };
      const entry = await askEntryAiFollowUp(fastify, entryId, body.question || '', viewer);
      return reply.send({ success: true, entry });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to ask AI' });
    }
  });

  // 13. Staff confirms understanding & commits actions
  fastify.post('/kpi/bk-review/entries/:entryId/commit', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const viewer = await resolveViewerContext(fastify, request);
      assertBkReviewViewer(viewer);
      const entryId = Number((request.params as { entryId: string }).entryId);
      const body = (request.body || {}) as { committedActions?: unknown };
      const entry = await commitStaffEntryPlan(fastify, entryId, body.committedActions, viewer);
      return reply.send({ success: true, entry });
    } catch (err: SafeAny) {
      return reply.status(err.statusCode || 400).send({ error: err.message || 'Failed to commit plan' });
    }
  });
}
