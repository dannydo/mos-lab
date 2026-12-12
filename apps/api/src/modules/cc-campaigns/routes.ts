import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  type CcCampaignStatus,
  type CcPartnerEmailStatus,
  type CreateCcCampaignDto,
  type CreateCcCampaignLogDto,
  type MarketingCampaignHealth,
  type MarketingCampaignLifecycleStage,
  type UpdateCcCampaignDto,
} from '@mos-lab/shared';
import { requireAuth } from '../../middlewares/auth.js';
import { CcCampaignPosterStorage, CcCampaignPosterStorageError } from './cc-campaign-poster.storage.js';
import { CcCampaignError, CcCampaignService } from './cc-campaign.service.js';

async function requireCcCampaignAdmin(request: FastifyRequest, reply: FastifyReply) {
  if (!isAdminOrSuperAdminRole(request.user?.role)) {
    return reply.status(403).send({
      error: 'Forbidden',
      message: 'Quản lý Chiến dịch CC mặc định chỉ dành cho Admin / Super Admin.',
    });
  }
}

function sendError(request: FastifyRequest, reply: FastifyReply, err: unknown, fallbackMessage: string) {
  if (err instanceof CcCampaignError) {
    return reply.status(err.statusCode).send({ error: 'Bad Request', message: err.message });
  }
  if (err instanceof CcCampaignPosterStorageError) {
    return reply.status(400).send({ error: 'Bad Request', message: err.message });
  }
  request.log.error(err, fallbackMessage);
  return reply.status(500).send({ error: 'Internal Server Error', message: fallbackMessage });
}

export async function ccCampaignRoutes(fastify: FastifyInstance) {
  const adminPreHandler = [requireAuth, requireCcCampaignAdmin];

  fastify.get('/cc/campaigns', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const query = request.query as {
        type?: string;
        status?: string;
        lifecycleStage?: string;
        healthStatus?: string;
        partnerId?: string;
        dateFrom?: string;
        dateTo?: string;
        search?: string;
      };
      const partnerId = query.partnerId ? Number(query.partnerId) : undefined;
      const campaigns = await CcCampaignService.listCampaigns(fastify.prisma.crm, {
        ...query,
        partnerId: partnerId && Number.isInteger(partnerId) && partnerId > 0 ? partnerId : undefined,
      });
      return { campaigns };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải danh sách chiến dịch CC.');
    }
  });

  fastify.get('/cc/campaigns/report', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const query = request.query as { dateFrom?: string; dateTo?: string; campaignId?: string };
      const campaignId = query.campaignId ? Number(query.campaignId) : undefined;
      return await CcCampaignService.getReport(fastify.prisma.crm, {
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
        campaignId: campaignId && Number.isInteger(campaignId) && campaignId > 0 ? campaignId : undefined,
      });
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tổng hợp báo cáo chiến dịch CC.');
    }
  });

  fastify.post('/cc/campaigns', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const campaign = await CcCampaignService.createCampaign(
        fastify.prisma.crm,
        request.body as CreateCcCampaignDto,
        request.user
      );
      return { success: true, campaign, message: 'Đã tạo chiến dịch CC thành công!' };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tạo chiến dịch CC.');
    }
  });

  fastify.put('/cc/campaigns/:id', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID chiến dịch không hợp lệ.' });
    }
    try {
      const campaign = await CcCampaignService.updateCampaign(
        fastify.prisma.crm,
        id,
        request.body as UpdateCcCampaignDto,
        request.user
      );
      return { success: true, campaign, message: 'Đã cập nhật chiến dịch CC!' };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể cập nhật chiến dịch CC.');
    }
  });

  fastify.get('/cc/campaigns/:id/detail', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID chiến dịch không hợp lệ.' });
    }
    try {
      const detail = await CcCampaignService.getCampaignDetail(fastify.prisma.crm, id);
      return { detail };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải chi tiết chiến dịch.');
    }
  });

  fastify.post('/cc/campaigns/:id/clone', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID chiến dịch không hợp lệ.' });
    }
    try {
      const campaign = await CcCampaignService.cloneCampaign(fastify.prisma.crm, id, request.user);
      return { success: true, campaign, message: 'Đã nhân bản chiến dịch thành bản nháp mới!' };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể nhân bản chiến dịch.');
    }
  });

  fastify.patch('/cc/campaigns/:id/lifecycle', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID chiến dịch không hợp lệ.' });
    }
    try {
      const body = request.body as {
        lifecycleStage?: MarketingCampaignLifecycleStage;
        healthStatus?: MarketingCampaignHealth;
        status?: CcCampaignStatus;
      };
      const campaign = await CcCampaignService.transitionLifecycle(fastify.prisma.crm, id, body, request.user);
      return { success: true, campaign, message: 'Đã cập nhật lifecycle chiến dịch.' };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể cập nhật lifecycle chiến dịch.');
    }
  });

  fastify.patch('/cc/campaigns/:id/status', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID chiến dịch không hợp lệ.' });
    }
    try {
      const body = request.body as { status?: CcCampaignStatus; emailStatus?: CcPartnerEmailStatus };
      const campaign = await CcCampaignService.updateCampaignStatus(fastify.prisma.crm, id, body, request.user);
      return { success: true, campaign, message: 'Đã cập nhật trạng thái chiến dịch.' };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể cập nhật trạng thái chiến dịch.');
    }
  });

  fastify.delete('/cc/campaigns/:id', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID chiến dịch không hợp lệ.' });
    }
    try {
      await CcCampaignService.softDeleteCampaign(fastify.prisma.crm, id);
      return { success: true, message: 'Đã xóa chiến dịch CC.' };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể xóa chiến dịch CC.');
    }
  });

  fastify.get('/cc/campaigns/:id/logs', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID chiến dịch không hợp lệ.' });
    }
    try {
      const query = request.query as { dateFrom?: string; dateTo?: string };
      const logs = await CcCampaignService.listLogs(fastify.prisma.crm, id, query);
      return { logs };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải lịch sử phát sinh chiến dịch.');
    }
  });

  fastify.post('/cc/campaigns/:id/logs', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID chiến dịch không hợp lệ.' });
    }
    try {
      const log = await CcCampaignService.createLog(
        fastify.prisma.crm,
        id,
        request.body as CreateCcCampaignLogDto,
        request.user
      );
      return { success: true, log, message: 'Đã ghi nhận phát sinh chiến dịch!' };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể ghi nhận phát sinh chiến dịch.');
    }
  });

  fastify.delete('/cc/campaigns/logs/:logId', { preHandler: adminPreHandler }, async (request, reply) => {
    const logId = Number((request.params as { logId: string }).logId);
    if (!Number.isInteger(logId) || logId <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID bản ghi phát sinh không hợp lệ.' });
    }
    try {
      await CcCampaignService.deleteLog(fastify.prisma.crm, logId);
      return { success: true, message: 'Đã xóa bản ghi phát sinh.' };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể xóa bản ghi phát sinh.');
    }
  });

  fastify.post('/cc/campaigns/posters/upload', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const body = request.body as {
        fileName?: string;
        mimeType: string;
        sizeBytes: number;
        dataBase64: string;
      };
      const saved = await CcCampaignPosterStorage.save(body);
      return { success: true, ...saved };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải lên ảnh poster chiến dịch.');
    }
  });

  fastify.get('/cc/campaigns/posters/:fileName', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const { fileName } = request.params as { fileName: string };
      const { download } = request.query as { download?: string };
      const { buffer, contentType } = await CcCampaignPosterStorage.read(fileName);
      if (download === '1' || download === 'true') {
        reply.header('Content-Disposition', `attachment; filename="${fileName}"`);
      } else {
        reply.header('Content-Disposition', `inline; filename="${fileName}"`);
      }
      return reply.header('Content-Type', contentType).header('Cache-Control', 'private, max-age=3600').send(buffer);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return reply.status(404).send({ error: 'Not Found', message: 'Không tìm thấy file poster.' });
      }
      return sendError(request, reply, err, 'Không thể đọc ảnh poster.');
    }
  });
}
