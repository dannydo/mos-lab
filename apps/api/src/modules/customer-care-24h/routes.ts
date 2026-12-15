import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type {
  CompleteFollowUpDto,
  CreateCareIssueDto,
  CreateFollowUpDto,
  CustomerCare24hDashboardQuery,
  CustomerCare24hSettings,
  CustomerCareAuditEntityType,
  SafeAny,
  SubmitCareWorkstationDto,
  TransitionCareIssueDto,
} from '@mos-lab/shared';
import { requireAuth, requireRole } from '../../middlewares/auth.js';
import { listCareAuditLogs } from './customer-care-24h-audit.service.js';
import { scanAndCreateDueTasks } from './customer-care-24h-automation.service.js';
import {
  getCareHistoryTimeline,
  getCustomerCare24hDashboard,
  listCareHistory,
} from './customer-care-24h-dashboard.service.js';
import { fetchActiveCareStores, fetchActiveStaffOptions } from './customer-care-24h-enrichment.helper.js';
import {
  cancelFollowUpRecord,
  completeFollowUpRecord,
  createFollowUpRecord,
  listFollowUps,
} from './customer-care-24h-follow-up.service.js';
import {
  createCareIssue,
  getCareIssueDetail,
  listCareIssues,
  transitionCareIssueStage,
} from './customer-care-24h-issue.service.js';
import {
  claimNextCustomer,
  getCurrentWorkstation,
  releaseCareTaskLock,
  submitCareResult,
} from './customer-care-24h-pool.service.js';
import { getCustomerCare24hSettings, updateCustomerCare24hSettings } from './customer-care-24h-settings.service.js';

function getActor(request: FastifyRequest) {
  const u = request.user;
  if (!u?.id) throw new Error('Unauthorized');
  return {
    id: u.id,
    displayName: u.displayName || u.username || `Staff #${u.id}`,
    role: u.role,
  };
}

function sendRouteError(fastify: FastifyInstance, reply: FastifyReply, error: unknown, fallbackMessage: string) {
  const message = error instanceof Error ? error.message : fallbackMessage;
  const status = message === 'Unauthorized' ? 401 : 400;
  if (status >= 500) fastify.log.error(error);
  return reply.status(status).send({ success: false, message });
}

export async function customerCare24hRoutes(fastify: FastifyInstance) {
  const adminOnly = [requireAuth, requireRole(['admin'])];

  fastify.get('/customer-care-24h/meta', { preHandler: adminOnly }, async (_request, reply) => {
    try {
      const [stores, staffs] = await Promise.all([fetchActiveCareStores(fastify), fetchActiveStaffOptions(fastify)]);
      return reply.send({ success: true, data: { stores, staffs } });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải danh mục CSKH 24h');
    }
  });

  fastify.get('/customer-care-24h/dashboard', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const data = await getCustomerCare24hDashboard(fastify, (request.query || {}) as CustomerCare24hDashboardQuery);
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải bảng điều khiển CSKH 24h');
    }
  });

  fastify.post('/customer-care-24h/automation/scan', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const data = await scanAndCreateDueTasks(fastify, getActor(request));
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Quét đơn Done 24h thất bại');
    }
  });

  fastify.get('/customer-care-24h/workstation/current', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const query = (request.query || {}) as { storeId?: string };
      const storeId = query.storeId && query.storeId !== 'ALL' ? Number(query.storeId) : undefined;
      const data = await getCurrentWorkstation(fastify, getActor(request), { storeId });
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải Care Workstation');
    }
  });

  fastify.post('/customer-care-24h/workstation/next', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const body = (request.body || {}) as { storeId?: number | string };
      const storeId = body.storeId && body.storeId !== 'ALL' ? Number(body.storeId) : undefined;
      const data = await claimNextCustomer(fastify, getActor(request), { storeId });
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể nhận khách tiếp theo từ Data Pool');
    }
  });

  fastify.post('/customer-care-24h/workstation/:taskId/release', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const taskId = Number((request.params as { taskId: string }).taskId);
      const body = (request.body || {}) as { reason?: string };
      const data = await releaseCareTaskLock(fastify, taskId, getActor(request), body.reason);
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể nhả khóa nhiệm vụ');
    }
  });

  fastify.post('/customer-care-24h/workstation/:taskId/submit', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const taskId = Number((request.params as { taskId: string }).taskId);
      const data = await submitCareResult(fastify, taskId, request.body as SubmitCareWorkstationDto, getActor(request));
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể lưu kết quả chăm sóc');
    }
  });

  fastify.get('/customer-care-24h/follow-ups', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const result = await listFollowUps(fastify, (request.query || {}) as SafeAny);
      return reply.send({ success: true, ...result });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải danh sách Follow Up');
    }
  });

  fastify.post('/customer-care-24h/follow-ups', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const data = await createFollowUpRecord(fastify, request.body as CreateFollowUpDto, getActor(request));
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tạo Follow Up');
    }
  });

  fastify.post('/customer-care-24h/follow-ups/:id/complete', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const id = Number((request.params as { id: string }).id);
      const data = await completeFollowUpRecord(fastify, id, request.body as CompleteFollowUpDto, getActor(request));
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể hoàn tất Follow Up');
    }
  });

  fastify.post('/customer-care-24h/follow-ups/:id/cancel', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const id = Number((request.params as { id: string }).id);
      const body = (request.body || {}) as { reason?: string };
      const data = await cancelFollowUpRecord(fastify, id, body.reason, getActor(request));
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể hủy Follow Up');
    }
  });

  fastify.get('/customer-care-24h/issues', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const result = await listCareIssues(fastify, (request.query || {}) as SafeAny);
      return reply.send({ success: true, ...result });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải danh sách vấn đề khách hàng');
    }
  });

  fastify.get('/customer-care-24h/issues/:id', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const id = Number((request.params as { id: string }).id);
      const data = await getCareIssueDetail(fastify, id);
      if (!data) return reply.status(404).send({ success: false, message: 'Không tìm thấy vấn đề khách hàng' });
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải chi tiết vấn đề');
    }
  });

  fastify.post('/customer-care-24h/issues', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const data = await createCareIssue(fastify, request.body as CreateCareIssueDto, getActor(request));
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tạo vấn đề khách hàng');
    }
  });

  fastify.patch('/customer-care-24h/issues/:id/stage', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const id = Number((request.params as { id: string }).id);
      const data = await transitionCareIssueStage(
        fastify,
        id,
        request.body as TransitionCareIssueDto,
        getActor(request)
      );
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể cập nhật trạng thái xử lý vấn đề');
    }
  });

  fastify.get('/customer-care-24h/history', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const result = await listCareHistory(fastify, (request.query || {}) as SafeAny);
      return reply.send({ success: true, ...result });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải lịch sử chăm sóc');
    }
  });

  fastify.get('/customer-care-24h/history/:taskId/timeline', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const taskId = Number((request.params as { taskId: string }).taskId);
      const data = await getCareHistoryTimeline(fastify, taskId);
      if (!data) return reply.status(404).send({ success: false, message: 'Không tìm thấy hồ sơ chăm sóc' });
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải chi tiết hồ sơ chăm sóc');
    }
  });

  fastify.get('/customer-care-24h/audit-logs', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const q = (request.query || {}) as SafeAny;
      const result = await listCareAuditLogs(fastify, {
        entityType: q.entityType as CustomerCareAuditEntityType | undefined,
        entityId: q.entityId ? Number(q.entityId) : undefined,
        careTaskId: q.careTaskId ? Number(q.careTaskId) : undefined,
        customerId: q.customerId ? Number(q.customerId) : undefined,
        action: q.action,
        actorStaffId: q.actorStaffId ? Number(q.actorStaffId) : undefined,
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
        page: q.page ? Number(q.page) : undefined,
        pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      });
      return reply.send({ success: true, ...result });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải Audit Log');
    }
  });

  fastify.get('/customer-care-24h/settings', { preHandler: adminOnly }, async (_request, reply) => {
    try {
      const data = await getCustomerCare24hSettings(fastify);
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể tải cấu hình CSKH 24h');
    }
  });

  fastify.put('/customer-care-24h/settings', { preHandler: adminOnly }, async (request, reply) => {
    try {
      const data = await updateCustomerCare24hSettings(
        fastify,
        (request.body || {}) as Partial<CustomerCare24hSettings>,
        getActor(request)
      );
      return reply.send({ success: true, data });
    } catch (error) {
      return sendRouteError(fastify, reply, error, 'Không thể lưu cấu hình CSKH 24h');
    }
  });
}
