import type {
  AiChatContext,
  AiExecutedToolResult,
  MarketingAssetApprovalStatus,
  MarketingAssetType,
  MarketingBudgetCategory,
  MarketingCampaignDetailDto,
  MarketingCampaignHealth,
  MarketingCampaignLifecycleStage,
  MarketingHubAiToolExecuteRequest,
  MarketingHubAiToolExecuteResponse,
  MarketingTaskPriority,
} from '@mos-lab/shared';
import type { PrismaClient } from '../../generated/crm-client/index.js';
import { CcCampaignError } from '../cc-campaigns/cc-campaign.mappers.js';
import { CcCampaignService } from '../cc-campaigns/cc-campaign.service.js';
import { MarketingHubService } from '../cc-campaigns/marketing-hub.service.js';

const MARKETING_KEYWORDS_RE =
  /ikonic|renew|marketing|chiến dịch|campaign|ngân sách|budget|launch|blocker|partner|đối tác|asset|task|deliverable|post-hub/i;

function shouldLoadMarketingHubContext(context?: AiChatContext, message?: string): boolean {
  if (context?.module === 'marketing-hub') return true;
  if (context?.pathname?.includes('/marketing-hub')) return true;
  if (context?.activeCampaignId && Number(context.activeCampaignId) > 0) return true;
  if (context?.activeCampaignName) return true;
  if (message && MARKETING_KEYWORDS_RE.test(message)) return true;
  return false;
}

function formatVnd(amount: number): string {
  return `${Math.round(Number(amount) || 0).toLocaleString('vi-VN')}đ`;
}

function summarizeCampaignDetail(detail: MarketingCampaignDetailDto): string {
  const { campaign, launchReadiness, tasks, assets, budgetItems, partner } = detail;
  const blockers = tasks.filter((t) => t.isLaunchBlocker && t.status !== 'DONE');
  const openTasks = tasks.filter((t) => t.status !== 'DONE');
  const approvedAssets = assets.filter((a) => a.approvalStatus === 'APPROVED');
  const budgetPlanned = Number(campaign.budgetPlanned || 0);
  const budgetSpent = Number(campaign.budgetSpent || 0);

  return [
    `<ACTIVE_CAMPAIGN_DETAIL id="${campaign.id}" code="${campaign.code}" name="${campaign.name}">`,
    `- Loại: ${campaign.campaignType} · Lifecycle: ${campaign.lifecycleStage || 'PLANNING'} · Health: ${campaign.healthStatus || 'ON_TRACK'} · Status: ${campaign.status}`,
    `- Owner: ${campaign.ownerName || '—'} · Timeline: ${campaign.startDate || '...'} -> ${campaign.endDate || '...'}`,
    `- Đối tác: ${partner?.name || campaign.partnerName || 'Không'} · Kênh: ${(campaign.channels || []).join(', ') || 'Chưa cấu hình'}`,
    `- Mục tiêu kinh doanh: ${campaign.businessGoal || campaign.description || 'Chưa nhập'}`,
    `- Doanh thu thực đạt / Target: ${formatVnd(campaign.metrics.totalRevenue)} / ${formatVnd(campaign.metrics.targetRevenue)} (${campaign.metrics.targetCompletionPct}%)`,
    `- Ngân sách đã chi / Dự toán: ${formatVnd(budgetSpent)} / ${formatVnd(budgetPlanned)} (${budgetItems.length} khoản mục)`,
    `- Launch Readiness: ${launchReadiness.ready ? 'PASSED (Đủ điều kiện LIVE)' : `CHƯA ĐẠT — Thiếu: ${launchReadiness.missingRequirements.join(' | ')}`}`,
    `- Tasks: ${tasks.length} tổng · ${openTasks.length} chưa xong · ${blockers.length} launch blocker đang mở`,
    openTasks.length > 0
      ? `  + Open Tasks: ${openTasks
          .slice(0, 8)
          .map((t) => `[#${t.id}] ${t.title} (${t.status}${t.isLaunchBlocker ? ', BLOCKER' : ''}${t.dueDate ? `, hạn ${t.dueDate}` : ''})`)
          .join(' ; ')}`
      : '  + Open Tasks: Không có',
    `- Assets: ${assets.length} tài liệu (${approvedAssets.length} đã duyệt)`,
    `</ACTIVE_CAMPAIGN_DETAIL>`,
  ].join('\n');
}

export async function buildMarketingHubContextText(
  crm: PrismaClient,
  context?: AiChatContext,
  userMessage?: string
): Promise<string> {
  if (!shouldLoadMarketingHubContext(context, userMessage)) return '';
  if (!crm?.crmCcCampaign || typeof crm.crmCcCampaign.findMany !== 'function') return '';

  try {
    const overview = await MarketingHubService.getOverview(crm);
    let activeCampaignId = context?.activeCampaignId ? Number(context.activeCampaignId) : undefined;

    if (!activeCampaignId && context?.activeCampaignName) {
      const needle = context.activeCampaignName.trim().toLowerCase();
      const matched = overview.campaigns.find(
        (c) => c.name.toLowerCase().includes(needle) || c.code.toLowerCase() === needle
      );
      if (matched) activeCampaignId = matched.id;
    }

    if (!activeCampaignId && userMessage) {
      const msgLower = userMessage.toLowerCase();
      const matched = overview.campaigns.find(
        (c) =>
          (c.name && msgLower.includes(c.name.toLowerCase())) ||
          (c.code && msgLower.includes(c.code.toLowerCase())) ||
          (c.partnerName && msgLower.includes(c.partnerName.toLowerCase()))
      );
      if (matched) activeCampaignId = matched.id;
    }

    const detailBlock = activeCampaignId
      ? await CcCampaignService.getCampaignDetail(crm, activeCampaignId)
          .then(summarizeCampaignDetail)
          .catch(() => '')
      : '';

    const campaignsBrief = overview.campaigns
      .slice(0, 10)
      .map(
        (c) =>
          `  • [#${c.id}] ${c.name} (${c.code}) | ${c.lifecycleStage || 'PLANNING'} | ${c.healthStatus || 'ON_TRACK'} | Chi ${formatVnd(c.budgetSpent || 0)}/${formatVnd(c.budgetPlanned || 0)} | Tasks ${c.taskStats?.done ?? 0}/${c.taskStats?.total ?? 0}`
      )
      .join('\n');

    return [
      `<LIVE_MARKETING_HUB_CONTEXT>`,
      `Tab đang xem: ${context?.activeTab || 'overview'}${context?.activeDrawerTab ? ` · Drawer tab: ${context.activeDrawerTab}` : ''}`,
      `Bộ lọc hiện tại: ${JSON.stringify(context?.filters || context?.currentFilter || {})}`,
      `Tổng quan Hub (Owner: ${overview.projectOwner}): ${overview.totalCampaigns} chiến dịch (${overview.liveCampaigns} LIVE), ${overview.totalPartners} đối tác (${overview.activePartners} active), ${overview.openTasks} open tasks (${overview.overdueTasks} quá hạn), ${overview.totalAssets} tài liệu.`,
      `Doanh thu toàn Hub: ${formatVnd(overview.totalActualRevenue)} / Target ${formatVnd(overview.totalTargetRevenue)} · Ngân sách: ${formatVnd(overview.totalBudgetSpent)} / ${formatVnd(overview.totalBudgetPlanned)}.`,
      `Danh sách chiến dịch:\n${campaignsBrief || '  (Chưa có chiến dịch)'}`,
      detailBlock,
      `</LIVE_MARKETING_HUB_CONTEXT>`,
    ]
      .filter(Boolean)
      .join('\n');
  } catch {
    return '';
  }
}

async function resolveTargetCampaignId(
  crm: PrismaClient,
  req: MarketingHubAiToolExecuteRequest
): Promise<number | undefined> {
  if (req.campaignId && Number.isInteger(Number(req.campaignId)) && Number(req.campaignId) > 0) {
    return Number(req.campaignId);
  }
  const needle = String(req.campaignName || req.payload?.campaignName || '').trim().toLowerCase();
  if (!needle) return undefined;
  const rows = await crm.crmCcCampaign.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, code: true },
    take: 50,
  });
  const match = rows.find((r) => r.name.toLowerCase().includes(needle) || r.code.toLowerCase().includes(needle));
  return match?.id;
}

export async function executeMarketingHubTool(
  crm: PrismaClient,
  req: MarketingHubAiToolExecuteRequest,
  actor: { id?: number; displayName?: string; username?: string }
): Promise<MarketingHubAiToolExecuteResponse> {
  const payload = req.payload || {};

  if (req.tool === 'CHECK_BUDGET') {
    const campaignId = await resolveTargetCampaignId(crm, req);
    const items = await MarketingHubService.listBudgetItems(crm, campaignId);
    const plannedTotal = items.reduce((s, i) => s + Number(i.plannedAmount || 0), 0);
    const actualTotal = items.reduce((s, i) => s + Number(i.actualAmount || 0), 0);
    const remaining = plannedTotal - actualTotal;
    const byCategory = items.reduce<Record<string, { planned: number; actual: number }>>((acc, item) => {
      const cat = item.category || 'OTHER';
      if (!acc[cat]) acc[cat] = { planned: 0, actual: 0 };
      acc[cat].planned += Number(item.plannedAmount || 0);
      acc[cat].actual += Number(item.actualAmount || 0);
      return acc;
    }, {});

    return {
      success: true,
      tool: 'CHECK_BUDGET',
      summary: campaignId
        ? `Ngân sách chiến dịch #${campaignId}: Thực chi ${formatVnd(actualTotal)} / Dự toán ${formatVnd(plannedTotal)} (Còn lại: ${formatVnd(remaining)}, ${items.length} khoản mục).`
        : `Ngân sách toàn Marketing Hub: Thực chi ${formatVnd(actualTotal)} / Dự toán ${formatVnd(plannedTotal)} (Còn lại: ${formatVnd(remaining)}, ${items.length} khoản mục).`,
      data: { campaignId: campaignId ?? null, plannedTotal, actualTotal, remaining, itemCount: items.length, byCategory },
    };
  }

  const campaignId = await resolveTargetCampaignId(crm, req);
  if (!campaignId) {
    if (req.tool === 'AUDIT_CAMPAIGN') {
      const overview = await MarketingHubService.getOverview(crm);
      return {
        success: true,
        tool: 'AUDIT_CAMPAIGN',
        summary: `Toàn Hub có ${overview.totalCampaigns} chiến dịch (${overview.liveCampaigns} LIVE), ${overview.byHealth.AT_RISK} At Risk, ${overview.byHealth.BLOCKED} Blocked, ${overview.openTasks} tasks đang mở (${overview.overdueTasks} quá hạn).`,
        data: {
          totalCampaigns: overview.totalCampaigns,
          liveCampaigns: overview.liveCampaigns,
          openTasks: overview.openTasks,
          overdueTasks: overview.overdueTasks,
        },
      };
    }
    throw new CcCampaignError('Vui lòng chọn chiến dịch mục tiêu trước khi thực thi tác vụ.', 400);
  }

  if (req.tool === 'AUDIT_CAMPAIGN') {
    const detail = await CcCampaignService.getCampaignDetail(crm, campaignId);
    const openBlockers = detail.tasks.filter((t) => t.isLaunchBlocker && t.status !== 'DONE').length;
    const unapprovedAssets = detail.assets.filter((a) => a.approvalStatus !== 'APPROVED').length;
    return {
      success: true,
      tool: 'AUDIT_CAMPAIGN',
      summary: detail.launchReadiness.ready
        ? `Chiến dịch "${detail.campaign.name}" đã đạt Launch Readiness (${detail.tasks.length} tasks, ${detail.assets.length} tài liệu).`
        : `Chiến dịch "${detail.campaign.name}" thiếu điều kiện Launch: ${detail.launchReadiness.missingRequirements.join(' · ')}`,
      data: {
        campaignId: detail.campaign.id,
        campaignName: detail.campaign.name,
        ready: detail.launchReadiness.ready,
        missingRequirements: detail.launchReadiness.missingRequirements,
        openBlockers,
        unapprovedAssets,
        budgetPlanned: detail.campaign.budgetPlanned || 0,
        budgetSpent: detail.campaign.budgetSpent || 0,
      },
    };
  }

  if (req.tool === 'CREATE_TASK') {
    const title = String(payload.title || '').trim() || 'Kiểm tra và hoàn thiện checklist chiến dịch';
    const task = await MarketingHubService.createTask(
      crm,
      {
        campaignId,
        title,
        description: payload.description ? String(payload.description) : undefined,
        priority: (payload.priority as MarketingTaskPriority) || 'HIGH',
        assigneeName: payload.assigneeName ? String(payload.assigneeName) : undefined,
        dueDate: payload.dueDate ? String(payload.dueDate) : undefined,
        isMilestone: Boolean(payload.isMilestone),
        isLaunchBlocker: Boolean(payload.isLaunchBlocker),
      },
      actor
    );
    return {
      success: true,
      tool: 'CREATE_TASK',
      summary: `Đã tạo task "${task.title}" cho chiến dịch ${task.campaignName || `#${campaignId}`}.`,
      data: { task },
    };
  }

  if (req.tool === 'UPDATE_CAMPAIGN') {
    const lifecycleStage = payload.lifecycleStage as MarketingCampaignLifecycleStage | undefined;
    const healthStatus = payload.healthStatus as MarketingCampaignHealth | undefined;
    const businessGoal = typeof payload.businessGoal === 'string' ? payload.businessGoal.trim() : undefined;
    const description = typeof payload.description === 'string' ? payload.description.trim() : undefined;

    if (businessGoal !== undefined || description !== undefined) {
      await crm.crmCcCampaign.update({
        where: { id: campaignId },
        data: {
          ...(businessGoal !== undefined ? { businessGoal } : {}),
          ...(description !== undefined ? { description } : {}),
          updatedByStaffId: actor.id ?? null,
        },
      });
    }

    const updated =
      lifecycleStage || healthStatus
        ? await CcCampaignService.transitionLifecycle(crm, campaignId, { lifecycleStage, healthStatus }, actor)
        : (await CcCampaignService.getCampaignDetail(crm, campaignId)).campaign;

    return {
      success: true,
      tool: 'UPDATE_CAMPAIGN',
      summary: `Đã cập nhật chiến dịch "${updated.name}" (${updated.lifecycleStage || 'PLANNING'} · ${updated.healthStatus || 'ON_TRACK'}).`,
      data: { campaign: updated },
    };
  }

  if (req.tool === 'ADD_BUDGET_ITEM') {
    const title = String(payload.title || '').trim() || 'Khoản chi bổ sung do MAI đề xuất';
    const item = await MarketingHubService.createBudgetItem(
      crm,
      {
        campaignId,
        category: (payload.category as MarketingBudgetCategory) || 'OTHER',
        title,
        plannedAmount: Number(payload.plannedAmount) || 0,
        actualAmount: Number(payload.actualAmount) || 0,
        spentAt: payload.spentAt ? String(payload.spentAt) : undefined,
        note: payload.note ? String(payload.note) : undefined,
      },
      actor
    );
    return {
      success: true,
      tool: 'ADD_BUDGET_ITEM',
      summary: `Đã thêm khoản ngân sách "${item.title}" (${formatVnd(item.plannedAmount)} dự toán).`,
      data: { item },
    };
  }

  if (req.tool === 'CREATE_ASSET') {
    const title = String(payload.title || '').trim() || 'Tài liệu chiến dịch mới';
    const assetUrl = String(payload.assetUrl || '').trim() || 'https://lab.masteros.app/dashboard/marketing-hub';
    const asset = await MarketingHubService.createAsset(
      crm,
      {
        campaignId,
        title,
        assetType: (payload.assetType as MarketingAssetType) || 'BRIEF',
        assetUrl,
        approvalStatus: (payload.approvalStatus as MarketingAssetApprovalStatus) || 'DRAFT',
        notes: payload.notes ? String(payload.notes) : undefined,
      },
      actor
    );
    return {
      success: true,
      tool: 'CREATE_ASSET',
      summary: `Đã thêm tài liệu "${asset.title}" vào Asset Library.`,
      data: { asset },
    };
  }

  throw new CcCampaignError('Công cụ MAI AI không được hỗ trợ.', 400);
}

export async function runAutoDiagnosticMarketingTools(params: {
  crm: PrismaClient;
  context?: AiChatContext;
  message: string;
  actor: { id?: number; displayName?: string; username?: string };
}): Promise<AiExecutedToolResult[]> {
  const { crm, context, message, actor } = params;
  if (!shouldLoadMarketingHubContext(context, message)) return [];
  if (!crm?.crmCcCampaign || typeof crm.crmCcCampaign.findMany !== 'function') return [];

  const lower = message.toLowerCase();
  const results: AiExecutedToolResult[] = [];
  const wantsAudit =
    lower.includes('/audit-campaign') ||
    lower.includes('kiểm tra chiến dịch') ||
    lower.includes('nội dung còn thiếu') ||
    lower.includes('launch readiness') ||
    lower.includes('blocker');
  const wantsBudget =
    lower.includes('/budget-check') ||
    lower.includes('ngân sách') ||
    lower.includes('budget') ||
    lower.includes('chi phí');

  try {
    if (wantsAudit) {
      const res = await executeMarketingHubTool(
        crm,
        {
          tool: 'AUDIT_CAMPAIGN',
          campaignId: context?.activeCampaignId ?? undefined,
          campaignName: context?.activeCampaignName ?? undefined,
        },
        actor
      );
      results.push({
        id: `tool-audit-${Date.now()}`,
        toolName: res.tool,
        label: 'Kiểm tra Launch Readiness & Nội dung chiến dịch',
        status: res.data?.ready === false ? 'WARNING' : 'SUCCESS',
        summary: res.summary,
        details: res.data,
      });
    }
    if (wantsBudget) {
      const res = await executeMarketingHubTool(
        crm,
        {
          tool: 'CHECK_BUDGET',
          campaignId: context?.activeCampaignId ?? undefined,
          campaignName: context?.activeCampaignName ?? undefined,
        },
        actor
      );
      results.push({
        id: `tool-budget-${Date.now()}`,
        toolName: res.tool,
        label: 'Kiểm tra Ngân sách & Dự toán',
        status: 'SUCCESS',
        summary: res.summary,
        details: res.data,
      });
    }
  } catch {
    // non-blocking diagnostic enrichment
  }

  return results;
}
