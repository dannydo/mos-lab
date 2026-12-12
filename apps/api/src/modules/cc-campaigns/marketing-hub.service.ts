import type { PrismaClient } from '../../generated/crm-client/index.js';
import {
  DEFAULT_PROJECT_OWNER_NAME,
  MARKETING_LIFECYCLE_ORDER,
  type CcCampaignTemplateDto,
  type CreateCcCampaignTemplateDto,
  type CreateMarketingCampaignAssetDto,
  type CreateMarketingCampaignBudgetItemDto,
  type CreateMarketingCampaignTaskDto,
  type CreateMarketingPartnerDto,
  type CreateMarketingPartnerLogDto,
  type MarketingAssetApprovalStatus,
  type MarketingCampaignAssetDto,
  type UpdateMarketingCampaignAssetDto,
  type MarketingCampaignBudgetItemDto,
  type MarketingCampaignHealth,
  type MarketingCampaignLifecycleStage,
  type MarketingCampaignTaskDto,
  type MarketingHubOverviewResponse,
  type MarketingPartnerDto,
  type MarketingPartnerLogDto,
  type MarketingPartnerPipelineStage,
  type SafeAny,
  type UpdateMarketingCampaignTaskDto,
  type UpdateMarketingPartnerDto,
} from '@mos-lab/shared';
import { CcCampaignError, mapCampaignRow, parseDateOnly, VALID_TYPES } from './cc-campaign.mappers.js';
import { CcCampaignPosterStorage } from './cc-campaign-poster.storage.js';
import {
  mapAssetRow,
  mapBudgetItemRow,
  mapPartnerLogRow,
  mapPartnerRow,
  mapTaskRow,
  mapTemplateRow,
  SYSTEM_TEMPLATE_SEEDS,
} from './marketing-hub.mappers.js';

const VALID_PARTNER_STAGES = new Set<MarketingPartnerPipelineStage>([
  'LEAD',
  'CONTACTED',
  'NEGOTIATING',
  'ACTIVE',
  'PAUSED',
  'CLOSED',
]);
const VALID_ASSET_STATUSES = new Set<MarketingAssetApprovalStatus>(['DRAFT', 'REVIEW', 'APPROVED', 'REJECTED']);

export class MarketingHubService {
  static async ensureSystemTemplates(crm: PrismaClient): Promise<void> {
    for (const seed of SYSTEM_TEMPLATE_SEEDS) {
      const existing = await crm.crmCcCampaignTemplate.findUnique({ where: { code: seed.code }, select: { id: true } });
      if (!existing) {
        await crm.crmCcCampaignTemplate.create({
          data: {
            code: seed.code,
            name: seed.name,
            campaignType: seed.campaignType,
            description: seed.description,
            isSystem: true,
            isActive: true,
            defaultCounterJson: seed.defaultCounterConfig ? JSON.stringify(seed.defaultCounterConfig) : null,
            defaultPartnerJson: seed.defaultPartnerConfig ? JSON.stringify(seed.defaultPartnerConfig) : null,
            defaultChecklistJson: JSON.stringify(seed.defaultChecklist),
            createdByName: DEFAULT_PROJECT_OWNER_NAME,
          },
        });
      }
    }
  }

  static async listTemplates(crm: PrismaClient): Promise<CcCampaignTemplateDto[]> {
    await this.ensureSystemTemplates(crm);
    const rows = await crm.crmCcCampaignTemplate.findMany({
      where: { isActive: true },
      orderBy: [{ isSystem: 'desc' }, { id: 'asc' }],
    });
    return rows.map(mapTemplateRow);
  }

  static async createTemplate(
    crm: PrismaClient,
    input: CreateCcCampaignTemplateDto,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<CcCampaignTemplateDto> {
    const name = String(input?.name || '').trim();
    if (!name) throw new CcCampaignError('Tên template chiến dịch không được để trống.');
    if (!VALID_TYPES.has(input.campaignType)) {
      throw new CcCampaignError('Loại template chiến dịch không hợp lệ.');
    }
    const code =
      String(input.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]+/g, '-') || `TPL-${Date.now().toString(36).toUpperCase()}`;

    const created = await crm.crmCcCampaignTemplate.create({
      data: {
        code,
        name,
        campaignType: input.campaignType,
        description: input.description ? String(input.description).trim() : null,
        isSystem: false,
        isActive: true,
        defaultCounterJson: input.defaultCounterConfig ? JSON.stringify(input.defaultCounterConfig) : null,
        defaultPartnerJson: input.defaultPartnerConfig ? JSON.stringify(input.defaultPartnerConfig) : null,
        defaultChecklistJson: JSON.stringify(input.defaultChecklist || []),
        createdByStaffId: actor.id ?? null,
        createdByName: actor.displayName || actor.username || 'admin',
      },
    });
    return mapTemplateRow(created);
  }

  static async listPartners(crm: PrismaClient, stage?: string, search?: string): Promise<MarketingPartnerDto[]> {
    const rows = await crm.crmMarketingPartner.findMany({
      where: {
        deletedAt: null,
        ...(stage && VALID_PARTNER_STAGES.has(stage as MarketingPartnerPipelineStage) ? { pipelineStage: stage } : {}),
      },
      include: {
        campaigns: {
          where: { deletedAt: null },
          include: { logs: true },
        },
      },
      orderBy: [{ updatedAt: 'desc' }],
    });

    const mapped = rows.map(mapPartnerRow);
    const q = String(search || '')
      .trim()
      .toLowerCase();
    if (!q) return mapped;
    return mapped.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.contactPerson || '').toLowerCase().includes(q)
    );
  }

  static async createPartner(
    crm: PrismaClient,
    input: CreateMarketingPartnerDto,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<MarketingPartnerDto> {
    const name = String(input?.name || '').trim();
    if (!name) throw new CcCampaignError('Tên đối tác không được để trống.');
    const pipelineStage: MarketingPartnerPipelineStage =
      input.pipelineStage && VALID_PARTNER_STAGES.has(input.pipelineStage) ? input.pipelineStage : 'LEAD';

    const baseCode =
      String(input.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]+/g, '-') || `PRT-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    const existingCode = await crm.crmMarketingPartner.findUnique({ where: { code: baseCode }, select: { id: true } });
    const code = existingCode ? `${baseCode}-${Math.floor(Math.random() * 900 + 100)}` : baseCode;

    const created = await crm.crmMarketingPartner.create({
      data: {
        code,
        name,
        industry: input.industry ? String(input.industry).trim() : null,
        website: input.website ? String(input.website).trim() : null,
        contactPerson: input.contactPerson ? String(input.contactPerson).trim() : null,
        contactEmail: input.contactEmail ? String(input.contactEmail).trim() : null,
        contactPhone: input.contactPhone ? String(input.contactPhone).trim() : null,
        contactChannel: input.contactChannel ? String(input.contactChannel).trim() : null,
        pipelineStage,
        defaultOfferSummary: input.defaultOfferSummary ? String(input.defaultOfferSummary).trim() : null,
        notes: input.notes ? String(input.notes).trim() : null,
        ownerStaffId: input.ownerStaffId ?? actor.id ?? null,
        ownerName: input.ownerName || actor.displayName || DEFAULT_PROJECT_OWNER_NAME,
      },
      include: { campaigns: { include: { logs: true } } },
    });
    return mapPartnerRow(created);
  }

  static async updatePartner(
    crm: PrismaClient,
    id: number,
    input: UpdateMarketingPartnerDto
  ): Promise<MarketingPartnerDto> {
    const existing = await crm.crmMarketingPartner.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new CcCampaignError('Không tìm thấy hồ sơ đối tác.', 404);
    if (input.pipelineStage && !VALID_PARTNER_STAGES.has(input.pipelineStage)) {
      throw new CcCampaignError('Trạng thái pipeline đối tác không hợp lệ.');
    }

    const updated = await crm.crmMarketingPartner.update({
      where: { id },
      data: {
        name: input.name !== undefined ? String(input.name).trim() || existing.name : existing.name,
        industry: input.industry !== undefined ? input.industry : existing.industry,
        website: input.website !== undefined ? input.website : existing.website,
        contactPerson: input.contactPerson !== undefined ? input.contactPerson : existing.contactPerson,
        contactEmail: input.contactEmail !== undefined ? input.contactEmail : existing.contactEmail,
        contactPhone: input.contactPhone !== undefined ? input.contactPhone : existing.contactPhone,
        contactChannel: input.contactChannel !== undefined ? input.contactChannel : existing.contactChannel,
        pipelineStage: input.pipelineStage ?? existing.pipelineStage,
        defaultOfferSummary:
          input.defaultOfferSummary !== undefined ? input.defaultOfferSummary : existing.defaultOfferSummary,
        notes: input.notes !== undefined ? input.notes : existing.notes,
        ownerName: input.ownerName !== undefined ? input.ownerName : existing.ownerName,
      },
      include: { campaigns: { where: { deletedAt: null }, include: { logs: true } } },
    });
    return mapPartnerRow(updated);
  }

  static async deletePartner(crm: PrismaClient, id: number): Promise<void> {
    const existing = await crm.crmMarketingPartner.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!existing) throw new CcCampaignError('Không tìm thấy đối tác.', 404);
    await crm.crmMarketingPartner.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  static async listPartnerLogs(crm: PrismaClient, partnerId: number): Promise<MarketingPartnerLogDto[]> {
    const rows = await crm.crmMarketingPartnerLog.findMany({
      where: { partnerId },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(mapPartnerLogRow);
  }

  static async createPartnerLog(
    crm: PrismaClient,
    partnerId: number,
    input: CreateMarketingPartnerLogDto,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<MarketingPartnerLogDto> {
    const partner = await crm.crmMarketingPartner.findFirst({ where: { id: partnerId, deletedAt: null } });
    if (!partner) throw new CcCampaignError('Không tìm thấy đối tác.', 404);
    const summary = String(input?.summary || '').trim();
    if (!summary) throw new CcCampaignError('Nội dung trao đổi/deliverable đối tác không được trống.');

    const created = await crm.crmMarketingPartnerLog.create({
      data: {
        partnerId,
        campaignId: input.campaignId ?? null,
        logType: String(input.logType || 'NOTE').trim(),
        summary,
        deliverableRef: input.deliverableRef ? String(input.deliverableRef).trim() : null,
        occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
        actorStaffId: actor.id ?? null,
        actorName: actor.displayName || actor.username || 'admin',
      },
    });
    return mapPartnerLogRow(created);
  }

  static async listTasks(
    crm: PrismaClient,
    query: { campaignId?: number; status?: string }
  ): Promise<MarketingCampaignTaskDto[]> {
    const rows = await crm.crmMarketingCampaignTask.findMany({
      where: {
        ...(query.campaignId ? { campaignId: query.campaignId } : {}),
        ...(query.status ? { status: query.status } : {}),
        campaign: { deletedAt: null },
      },
      include: { campaign: { select: { name: true } } },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { id: 'desc' }],
    });
    return rows.map(mapTaskRow);
  }

  static async createTask(
    crm: PrismaClient,
    input: CreateMarketingCampaignTaskDto,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<MarketingCampaignTaskDto> {
    const title = String(input?.title || '').trim();
    if (!title) throw new CcCampaignError('Tên task không được để trống.');
    const campaign = await crm.crmCcCampaign.findFirst({ where: { id: input.campaignId, deletedAt: null } });
    if (!campaign) throw new CcCampaignError('Chiến dịch không tồn tại.', 404);

    const status = input.status || 'TODO';
    const created = await crm.crmMarketingCampaignTask.create({
      data: {
        campaignId: input.campaignId,
        title,
        description: input.description ? String(input.description).trim() : null,
        status,
        priority: input.priority || 'MEDIUM',
        assigneeStaffId: input.assigneeStaffId ?? null,
        assigneeName: input.assigneeName ? String(input.assigneeName).trim() : null,
        dueDate: parseDateOnly(input.dueDate, 'Hạn hoàn thành'),
        isMilestone: Boolean(input.isMilestone),
        isLaunchBlocker: Boolean(input.isLaunchBlocker),
        completedAt: status === 'DONE' ? new Date() : null,
        createdByStaffId: actor.id ?? null,
        createdByName: actor.displayName || actor.username || 'admin',
      },
      include: { campaign: { select: { name: true } } },
    });
    return mapTaskRow(created);
  }

  static async updateTask(
    crm: PrismaClient,
    taskId: number,
    input: UpdateMarketingCampaignTaskDto
  ): Promise<MarketingCampaignTaskDto> {
    const existing = await crm.crmMarketingCampaignTask.findUnique({ where: { id: taskId } });
    if (!existing) throw new CcCampaignError('Không tìm thấy task.', 404);
    const nextStatus = input.status ?? existing.status;
    const updated = await crm.crmMarketingCampaignTask.update({
      where: { id: taskId },
      data: {
        title: input.title !== undefined ? String(input.title).trim() || existing.title : existing.title,
        description: input.description !== undefined ? input.description : existing.description,
        status: nextStatus,
        priority: input.priority ?? existing.priority,
        assigneeName: input.assigneeName !== undefined ? input.assigneeName : existing.assigneeName,
        dueDate: input.dueDate !== undefined ? parseDateOnly(input.dueDate, 'Hạn hoàn thành') : existing.dueDate,
        isMilestone: input.isMilestone !== undefined ? input.isMilestone : existing.isMilestone,
        isLaunchBlocker: input.isLaunchBlocker !== undefined ? input.isLaunchBlocker : existing.isLaunchBlocker,
        completedAt: nextStatus === 'DONE' ? existing.completedAt || new Date() : null,
      },
      include: { campaign: { select: { name: true } } },
    });
    return mapTaskRow(updated);
  }

  static async deleteTask(crm: PrismaClient, taskId: number): Promise<void> {
    const existing = await crm.crmMarketingCampaignTask.findUnique({ where: { id: taskId }, select: { id: true } });
    if (!existing) throw new CcCampaignError('Không tìm thấy task.', 404);
    await crm.crmMarketingCampaignTask.delete({ where: { id: taskId } });
  }

  static async listAssets(
    crm: PrismaClient,
    query: { campaignId?: number; partnerId?: number }
  ): Promise<MarketingCampaignAssetDto[]> {
    const rows = await crm.crmMarketingCampaignAsset.findMany({
      where: {
        ...(query.campaignId ? { campaignId: query.campaignId } : {}),
        ...(query.partnerId ? { partnerId: query.partnerId } : {}),
      },
      include: {
        campaign: { select: { name: true } },
        partner: { select: { name: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
    return rows.map(mapAssetRow);
  }

  static async createAsset(
    crm: PrismaClient,
    input: CreateMarketingCampaignAssetDto,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<MarketingCampaignAssetDto> {
    const title = String(input?.title || '').trim();
    const assetUrl = String(input?.assetUrl || '').trim();
    if (!title) throw new CcCampaignError('Tên tài liệu / Asset không được để trống.');
    if (!assetUrl) throw new CcCampaignError('Đường dẫn tài liệu / Poster không được để trống.');

    const created = await crm.crmMarketingCampaignAsset.create({
      data: {
        campaignId: input.campaignId ?? null,
        partnerId: input.partnerId ?? null,
        title,
        assetType: input.assetType || 'POSTER',
        fileName: input.fileName ?? null,
        assetUrl,
        mimeType: input.mimeType ?? null,
        sizeBytes: input.sizeBytes ?? null,
        approvalStatus:
          input.approvalStatus && VALID_ASSET_STATUSES.has(input.approvalStatus) ? input.approvalStatus : 'DRAFT',
        notes: input.notes ? String(input.notes).trim() : null,
        uploadedByStaffId: actor.id ?? null,
        uploadedByName: actor.displayName || actor.username || 'admin',
      },
      include: { campaign: { select: { name: true } }, partner: { select: { name: true } } },
    });
    return mapAssetRow(created);
  }

  static async updateAsset(
    crm: PrismaClient,
    assetId: number,
    input: UpdateMarketingCampaignAssetDto
  ): Promise<MarketingCampaignAssetDto> {
    const existing = await crm.crmMarketingCampaignAsset.findUnique({ where: { id: assetId } });
    if (!existing) throw new CcCampaignError('Không tìm thấy tài liệu.', 404);

    if (input.approvalStatus !== undefined && !VALID_ASSET_STATUSES.has(input.approvalStatus)) {
      throw new CcCampaignError('Trạng thái duyệt tài liệu không hợp lệ.');
    }

    const nextTitle = input.title !== undefined ? String(input.title).trim() : existing.title;
    if (!nextTitle) throw new CcCampaignError('Tên tài liệu không được để trống.');

    const updated = await crm.crmMarketingCampaignAsset.update({
      where: { id: assetId },
      data: {
        title: nextTitle,
        assetType: input.assetType !== undefined ? input.assetType : existing.assetType,
        campaignId: input.campaignId !== undefined ? input.campaignId : existing.campaignId,
        partnerId: input.partnerId !== undefined ? input.partnerId : existing.partnerId,
        approvalStatus: input.approvalStatus !== undefined ? input.approvalStatus : existing.approvalStatus,
        notes: input.notes !== undefined ? (input.notes ? String(input.notes).trim() : null) : existing.notes,
      },
      include: { campaign: { select: { name: true } }, partner: { select: { name: true } } },
    });
    return mapAssetRow(updated);
  }

  static async updateAssetApproval(
    crm: PrismaClient,
    assetId: number,
    approvalStatus: MarketingAssetApprovalStatus
  ): Promise<MarketingCampaignAssetDto> {
    return this.updateAsset(crm, assetId, { approvalStatus });
  }

  static async deleteAsset(crm: PrismaClient, assetId: number): Promise<void> {
    const existing = await crm.crmMarketingCampaignAsset.findUnique({
      where: { id: assetId },
      select: { id: true, assetUrl: true },
    });
    if (!existing) throw new CcCampaignError('Không tìm thấy tài liệu.', 404);
    await crm.crmMarketingCampaignAsset.delete({ where: { id: assetId } });
    await CcCampaignPosterStorage.removeByUrl(existing.assetUrl);
  }

  static async listBudgetItems(crm: PrismaClient, campaignId?: number): Promise<MarketingCampaignBudgetItemDto[]> {
    const rows = await crm.crmMarketingCampaignBudgetItem.findMany({
      where: {
        ...(campaignId ? { campaignId } : {}),
        campaign: { deletedAt: null },
      },
      include: { campaign: { select: { name: true } } },
      orderBy: [{ createdAt: 'desc' }],
    });
    return rows.map(mapBudgetItemRow);
  }

  static async createBudgetItem(
    crm: PrismaClient,
    input: CreateMarketingCampaignBudgetItemDto,
    actor: { displayName?: string; username?: string }
  ): Promise<MarketingCampaignBudgetItemDto> {
    const title = String(input?.title || '').trim();
    if (!title) throw new CcCampaignError('Tên khoản chi ngân sách không được để trống.');
    const campaign = await crm.crmCcCampaign.findFirst({ where: { id: input.campaignId, deletedAt: null } });
    if (!campaign) throw new CcCampaignError('Chiến dịch không tồn tại.', 404);

    const created = await crm.crmMarketingCampaignBudgetItem.create({
      data: {
        campaignId: input.campaignId,
        category: input.category || 'OTHER',
        title,
        plannedAmount: Math.max(0, Number(input.plannedAmount) || 0),
        actualAmount: Math.max(0, Number(input.actualAmount) || 0),
        spentAt: parseDateOnly(input.spentAt, 'Ngày chi'),
        note: input.note ? String(input.note).trim() : null,
        createdByName: actor.displayName || actor.username || 'admin',
      },
      include: { campaign: { select: { name: true } } },
    });
    return mapBudgetItemRow(created);
  }

  static async deleteBudgetItem(crm: PrismaClient, itemId: number): Promise<void> {
    await crm.crmMarketingCampaignBudgetItem.delete({ where: { id: itemId } });
  }

  static async getOverview(crm: PrismaClient): Promise<MarketingHubOverviewResponse> {
    const [campaignRows, partners, tasks, assetsCount] = await Promise.all([
      crm.crmCcCampaign.findMany({
        where: { deletedAt: null },
        include: {
          partner: { select: { name: true } },
          giftTiers: { orderBy: { thresholdAmount: 'asc' } },
          logs: true,
          tasks: true,
          assets: { select: { id: true } },
          budgetItems: true,
        },
        orderBy: [{ updatedAt: 'desc' }],
      }),
      crm.crmMarketingPartner.findMany({ where: { deletedAt: null }, select: { id: true, pipelineStage: true } }),
      crm.crmMarketingCampaignTask.findMany({
        where: { campaign: { deletedAt: null } },
        include: { campaign: { select: { name: true } } },
        orderBy: [{ dueDate: 'asc' }, { id: 'desc' }],
      }),
      crm.crmMarketingCampaignAsset.count(),
    ]);

    const campaigns = campaignRows.map((row: SafeAny) => mapCampaignRow(row, row.logs || []));
    const byLifecycle = Object.fromEntries(MARKETING_LIFECYCLE_ORDER.map((k) => [k, 0])) as Record<
      MarketingCampaignLifecycleStage,
      number
    >;
    const byHealth: Record<MarketingCampaignHealth, number> = { ON_TRACK: 0, AT_RISK: 0, BLOCKED: 0 };

    let liveCampaigns = 0;
    let totalBudgetPlanned = 0;
    let totalBudgetSpent = 0;
    let totalActualRevenue = 0;
    let totalTargetRevenue = 0;

    for (const c of campaigns) {
      const stage = c.lifecycleStage || 'PLANNING';
      if (stage in byLifecycle) byLifecycle[stage] += 1;
      const health = c.healthStatus || 'ON_TRACK';
      if (health in byHealth) byHealth[health] += 1;
      if (stage === 'LIVE' || c.status === 'ACTIVE') liveCampaigns += 1;
      totalBudgetPlanned += Number(c.budgetPlanned || 0);
      totalBudgetSpent += Number(c.budgetSpent || 0);
      totalActualRevenue += Number(c.metrics.totalRevenue || 0);
      totalTargetRevenue += Number(c.metrics.targetRevenue || 0);
    }

    const mappedTasks = tasks.map(mapTaskRow);
    const todayStr = new Date().toISOString().slice(0, 10);
    const openTasks = mappedTasks.filter((t) => t.status !== 'DONE').length;
    const overdueTasks = mappedTasks.filter((t) => t.status !== 'DONE' && t.dueDate && t.dueDate < todayStr).length;
    const upcomingMilestones = mappedTasks.filter((t) => t.isMilestone && t.status !== 'DONE').slice(0, 8);

    return {
      projectOwner: DEFAULT_PROJECT_OWNER_NAME,
      totalCampaigns: campaigns.length,
      liveCampaigns,
      totalPartners: partners.length,
      activePartners: partners.filter((p) => p.pipelineStage === 'ACTIVE').length,
      openTasks,
      overdueTasks,
      totalAssets: assetsCount,
      totalBudgetPlanned,
      totalBudgetSpent,
      totalActualRevenue,
      totalTargetRevenue,
      byLifecycle,
      byHealth,
      campaigns,
      upcomingMilestones,
    };
  }
}
