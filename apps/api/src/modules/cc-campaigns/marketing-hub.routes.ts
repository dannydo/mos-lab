import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  type CreateCcCampaignTemplateDto,
  type CreateMarketingCampaignAssetDto,
  type CreateMarketingCampaignBudgetItemDto,
  type CreateMarketingCampaignTaskDto,
  type CreateMarketingPartnerDto,
  type CreateMarketingPartnerLogDto,
  type MarketingAssetApprovalStatus,
  type MarketingAssetType,
  type MarketingHubAiToolExecuteRequest,
  type UpdateMarketingCampaignAssetDto,
  type UpdateMarketingCampaignTaskDto,
  type UpdateMarketingPartnerDto,
} from '@mos-lab/shared';
import { requireAuth } from '../../middlewares/auth.js';
import { executeMarketingHubTool } from '../ai/marketing-hub-agent.service.js';
import { CcCampaignError } from './cc-campaign.mappers.js';
import {
  CcCampaignPosterStorage,
  CcCampaignPosterStorageError,
  MAX_CAMPAIGN_ASSET_BYTES,
} from './cc-campaign-poster.storage.js';
import { MarketingHubService } from './marketing-hub.service.js';

async function requireMarketingHubAdmin(request: FastifyRequest, reply: FastifyReply) {
  if (!isAdminOrSuperAdminRole(request.user?.role)) {
    return reply.status(403).send({
      error: 'Forbidden',
      message: 'Marketing & Sales Hub mặc định chỉ dành cho Admin / Super Admin.',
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

export async function marketingHubRoutes(fastify: FastifyInstance) {
  const adminPreHandler = [requireAuth, requireMarketingHubAdmin];

  fastify.get('/marketing-hub/overview', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      return await MarketingHubService.getOverview(fastify.prisma.crm);
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải tổng quan Marketing & Sales Hub.');
    }
  });

  fastify.get('/marketing-hub/templates', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const templates = await MarketingHubService.listTemplates(fastify.prisma.crm);
      return { templates };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải danh sách template chiến dịch.');
    }
  });

  fastify.post('/marketing-hub/templates', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const template = await MarketingHubService.createTemplate(
        fastify.prisma.crm,
        request.body as CreateCcCampaignTemplateDto,
        request.user
      );
      return { success: true, template };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tạo template chiến dịch.');
    }
  });

  fastify.get('/marketing-hub/partners', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const q = request.query as { stage?: string; search?: string };
      const partners = await MarketingHubService.listPartners(fastify.prisma.crm, q.stage, q.search);
      return { partners };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải danh sách đối tác.');
    }
  });

  fastify.post('/marketing-hub/partners', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const partner = await MarketingHubService.createPartner(
        fastify.prisma.crm,
        request.body as CreateMarketingPartnerDto,
        request.user
      );
      return { success: true, partner, message: 'Đã tạo hồ sơ đối tác mới!' };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tạo hồ sơ đối tác.');
    }
  });

  fastify.put('/marketing-hub/partners/:id', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID đối tác không hợp lệ.' });
    }
    try {
      const partner = await MarketingHubService.updatePartner(
        fastify.prisma.crm,
        id,
        request.body as UpdateMarketingPartnerDto
      );
      return { success: true, partner };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể cập nhật hồ sơ đối tác.');
    }
  });

  fastify.delete('/marketing-hub/partners/:id', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID đối tác không hợp lệ.' });
    }
    try {
      await MarketingHubService.deletePartner(fastify.prisma.crm, id);
      return { success: true };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể xóa đối tác.');
    }
  });

  fastify.get('/marketing-hub/partners/:id/logs', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    try {
      const logs = await MarketingHubService.listPartnerLogs(fastify.prisma.crm, id);
      return { logs };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải lịch sử trao đổi đối tác.');
    }
  });

  fastify.post('/marketing-hub/partners/:id/logs', { preHandler: adminPreHandler }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    try {
      const log = await MarketingHubService.createPartnerLog(
        fastify.prisma.crm,
        id,
        request.body as CreateMarketingPartnerLogDto,
        request.user
      );
      return { success: true, log };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể ghi nhận trao đổi đối tác.');
    }
  });

  fastify.get('/marketing-hub/tasks', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const q = request.query as { campaignId?: string; status?: string };
      const campaignId = q.campaignId ? Number(q.campaignId) : undefined;
      const tasks = await MarketingHubService.listTasks(fastify.prisma.crm, {
        campaignId: campaignId && Number.isInteger(campaignId) ? campaignId : undefined,
        status: q.status,
      });
      return { tasks };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải danh sách tasks.');
    }
  });

  fastify.post('/marketing-hub/tasks', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const task = await MarketingHubService.createTask(
        fastify.prisma.crm,
        request.body as CreateMarketingCampaignTaskDto,
        request.user
      );
      return { success: true, task };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tạo task chiến dịch.');
    }
  });

  fastify.patch('/marketing-hub/tasks/:taskId', { preHandler: adminPreHandler }, async (request, reply) => {
    const taskId = Number((request.params as { taskId: string }).taskId);
    try {
      const task = await MarketingHubService.updateTask(
        fastify.prisma.crm,
        taskId,
        request.body as UpdateMarketingCampaignTaskDto
      );
      return { success: true, task };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể cập nhật task.');
    }
  });

  fastify.delete('/marketing-hub/tasks/:taskId', { preHandler: adminPreHandler }, async (request, reply) => {
    const taskId = Number((request.params as { taskId: string }).taskId);
    try {
      await MarketingHubService.deleteTask(fastify.prisma.crm, taskId);
      return { success: true };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể xóa task.');
    }
  });

  fastify.get('/marketing-hub/assets', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const q = request.query as { campaignId?: string; partnerId?: string };
      const assets = await MarketingHubService.listAssets(fastify.prisma.crm, {
        campaignId: q.campaignId ? Number(q.campaignId) : undefined,
        partnerId: q.partnerId ? Number(q.partnerId) : undefined,
      });
      return { assets };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải thư viện Asset.');
    }
  });

  fastify.post('/marketing-hub/assets', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const asset = await MarketingHubService.createAsset(
        fastify.prisma.crm,
        request.body as CreateMarketingCampaignAssetDto,
        request.user
      );
      return { success: true, asset };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể thêm tài liệu.');
    }
  });

  fastify.post('/marketing-hub/assets/upload', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      let fileBuffer: Buffer | null = null;
      let originalFileName = '';
      let mimeType = '';
      const fields: Record<string, string> = {};

      for await (const part of request.parts({ limits: { fileSize: MAX_CAMPAIGN_ASSET_BYTES, files: 1 } })) {
        if (part.type === 'file') {
          fileBuffer = await part.toBuffer();
          originalFileName = part.filename || '';
          mimeType = part.mimetype || '';
        } else {
          fields[part.fieldname] = String(part.value ?? '').trim();
        }
      }

      if (!fileBuffer || fileBuffer.length === 0) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Vui lòng chọn hoặc kéo thả tệp cần tải lên.' });
      }

      const saved = await CcCampaignPosterStorage.saveBuffer({
        buffer: fileBuffer,
        mimeType,
        fileName: originalFileName,
      });

      const campaignId = fields.campaignId ? Number(fields.campaignId) : undefined;
      const partnerId = fields.partnerId ? Number(fields.partnerId) : undefined;
      const fallbackTitle = originalFileName.replace(/\.[^.]+$/, '') || saved.storedFileName;

      const asset = await MarketingHubService.createAsset(
        fastify.prisma.crm,
        {
          campaignId: campaignId && Number.isInteger(campaignId) && campaignId > 0 ? campaignId : null,
          partnerId: partnerId && Number.isInteger(partnerId) && partnerId > 0 ? partnerId : null,
          title: fields.title || fallbackTitle,
          assetType: (fields.assetType as MarketingAssetType) || 'POSTER',
          fileName: originalFileName || saved.storedFileName,
          assetUrl: saved.posterUrl,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          approvalStatus: (fields.approvalStatus as MarketingAssetApprovalStatus) || 'DRAFT',
          notes: fields.notes || null,
        },
        request.user
      );

      return { success: true, asset };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải lên tệp tài liệu.');
    }
  });

  fastify.patch('/marketing-hub/assets/:assetId', { preHandler: adminPreHandler }, async (request, reply) => {
    const assetId = Number((request.params as { assetId: string }).assetId);
    if (!Number.isInteger(assetId) || assetId <= 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID tài liệu không hợp lệ.' });
    }
    try {
      const body = (request.body || {}) as UpdateMarketingCampaignAssetDto;
      const asset = await MarketingHubService.updateAsset(fastify.prisma.crm, assetId, body);
      return { success: true, asset };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể cập nhật tài liệu.');
    }
  });

  fastify.delete('/marketing-hub/assets/:assetId', { preHandler: adminPreHandler }, async (request, reply) => {
    const assetId = Number((request.params as { assetId: string }).assetId);
    try {
      await MarketingHubService.deleteAsset(fastify.prisma.crm, assetId);
      return { success: true };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể xóa asset.');
    }
  });

  fastify.get('/marketing-hub/budget', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const q = request.query as { campaignId?: string };
      const budgetItems = await MarketingHubService.listBudgetItems(
        fastify.prisma.crm,
        q.campaignId ? Number(q.campaignId) : undefined
      );
      return { budgetItems };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể tải ngân sách chiến dịch.');
    }
  });

  fastify.post('/marketing-hub/budget', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const item = await MarketingHubService.createBudgetItem(
        fastify.prisma.crm,
        request.body as CreateMarketingCampaignBudgetItemDto,
        request.user
      );
      return { success: true, item };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể thêm khoản chi ngân sách.');
    }
  });

  fastify.delete('/marketing-hub/budget/:itemId', { preHandler: adminPreHandler }, async (request, reply) => {
    const itemId = Number((request.params as { itemId: string }).itemId);
    try {
      await MarketingHubService.deleteBudgetItem(fastify.prisma.crm, itemId);
      return { success: true };
    } catch (err) {
      return sendError(request, reply, err, 'Không thể xóa khoản chi ngân sách.');
    }
  });

  fastify.post('/marketing-hub/ai-tools/execute', { preHandler: adminPreHandler }, async (request, reply) => {
    try {
      const body = (request.body || {}) as MarketingHubAiToolExecuteRequest;
      const result = await executeMarketingHubTool(fastify.prisma.crm, body, request.user);
      return result;
    } catch (err) {
      return sendError(request, reply, err, 'Không thể thực thi tác vụ MAI AI trên Marketing Hub.');
    }
  });
}
