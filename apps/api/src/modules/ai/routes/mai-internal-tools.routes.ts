/* ═══════════════════════════════════════════════════════════════════════
   mOS Lab Internal Domain Tools API (Phase 2 — Called by Unified MAI Core)
   - Strictly restricted to loopback IP + timing-safe X-MAI-Internal-Secret.
   - Exposes live read-only mOS domain analytics (BK Report, Marketing Hub,
     Post Hub, Staff Career Path, Customer Buckets, Google Workspace/Canva)
     to Unified MAI Core (`wings-cms/api`).
   ═══════════════════════════════════════════════════════════════════════ */

import type { FastifyInstance } from "fastify";
import { verifyInternalBridgeRequest, type UnifiedBridgeActor } from "../mai-unified-client.service.js";
import { buildBkReportContextText } from "../bk-report-agent.service.js";
import { buildMarketingHubContextText, executeMarketingHubTool } from "../marketing-hub-agent.service.js";
import { LiveCustomerContextService } from "../live-customer-context.service.js";
import { StaffCareerContextService } from "../staff-career-context.service.js";
import { PostHubService } from "../../post-hub/post-hub.service.js";
import { ChatGoogleWorkspaceService } from "../../chat/chat-google-workspace.service.js";

export function registerMaiInternalToolsRoutes(fastify: FastifyInstance) {
  // 1. BK Report Analytics
  fastify.post("/internal/mai-tools/bk-report", async (request, reply) => {
    if (!verifyInternalBridgeRequest(request, reply)) return;
    const body = (request.body || {}) as {
      actor?: UnifiedBridgeActor;
      query?: string;
      dateFrom?: string | null;
      dateTo?: string | null;
      periodLabel?: string | null;
    };
    const context: Record<string, any> = {
      module: "bk-report",
      pathname: "/dashboard/bk-report",
      dateFrom: body.dateFrom || undefined,
      dateTo: body.dateTo || undefined,
      periodLabel: body.periodLabel || undefined,
      userName: body.actor?.displayName || undefined,
      myRole: body.actor?.role || "staff",
    };
    const text = await buildBkReportContextText(fastify, context as any, body.query || "báo cáo đội booking");
    return reply.send({
      ok: true,
      context_text: text,
      summary: text ? "Đã truy xuất báo cáo đội Booking trực tiếp từ mOS." : "Chưa có dữ liệu báo cáo BK trong kỳ yêu cầu.",
    });
  });

  // 2. Marketing Hub Inspect (overview / audit_campaign / check_budget)
  fastify.post("/internal/mai-tools/marketing-hub", async (request, reply) => {
    if (!verifyInternalBridgeRequest(request, reply)) return;
    const body = (request.body || {}) as {
      actor?: UnifiedBridgeActor;
      action?: string;
      campaignId?: number | null;
      campaignName?: string | null;
      query?: string;
    };
    const crm = (fastify as any).prisma?.crm;
    const actionUpper = String(body.action || "overview").toUpperCase();
    const actor = {
      id: body.actor?.staffId ?? undefined,
      displayName: body.actor?.displayName ?? undefined,
      username: body.actor?.username ?? undefined,
    };

    let toolResult: any = null;
    if (actionUpper === "CHECK_BUDGET" || actionUpper === "AUDIT_CAMPAIGN") {
      try {
        toolResult = await executeMarketingHubTool(
          crm,
          {
            tool: actionUpper as "CHECK_BUDGET" | "AUDIT_CAMPAIGN",
            campaignId: body.campaignId ?? undefined,
            campaignName: body.campaignName ?? undefined,
          },
          actor,
        );
      } catch (err: any) {
        toolResult = { success: false, error: err?.message || "Không thể chạy công cụ Marketing Hub" };
      }
    }

    const contextText = await buildMarketingHubContextText(
      crm,
      {
        module: "marketing-hub",
        pathname: "/dashboard/marketing-hub",
        activeCampaignId: body.campaignId ?? undefined,
        activeCampaignName: body.campaignName ?? undefined,
      } as any,
      body.query || "kiểm tra chiến dịch marketing hub",
    );

    return reply.send({
      ok: true,
      tool_result: toolResult,
      context_text: contextText,
      summary: toolResult?.summary || "Đã tải dữ liệu Marketing Hub trực tiếp từ mOS.",
    });
  });

  // 3. Post Hub Summary
  fastify.post("/internal/mai-tools/post-hub", async (request, reply) => {
    if (!verifyInternalBridgeRequest(request, reply)) return;
    const crm = (fastify as any).prisma?.crm;
    const raw = await PostHubService.getAgentRawData(crm);
    return reply.send({
      ok: true,
      data: raw,
      summary: `Post Hub (${raw.period}): ${raw.countsByStatus.pending} chờ duyệt, ${raw.countsByStatus.approved} đã duyệt, ${raw.countsByStatus.needsReview} cần xem lại.`,
    });
  });

  // 4. Staff Career Path
  fastify.post("/internal/mai-tools/staff-career", async (request, reply) => {
    if (!verifyInternalBridgeRequest(request, reply)) return;
    const body = (request.body || {}) as { actor?: UnifiedBridgeActor; query?: string };
    const staffId = Number(body.actor?.staffId || 0);
    const role = String(body.actor?.role || "staff");
    const text = await StaffCareerContextService.getStaffCareerContext(
      fastify,
      staffId,
      role,
      body.query || "lộ trình thăng tiến CV",
    );
    return reply.send({
      ok: true,
      context_text: text,
      summary: text ? "Đã tải lộ trình thăng tiến CV từ mOS." : "Không tìm thấy hồ sơ lộ trình sự nghiệp tương ứng.",
    });
  });

  // 5. Customer Buckets Summary (with fixed NOT_COMBO_LIVE definition)
  fastify.post("/internal/mai-tools/customer-buckets", async (request, reply) => {
    if (!verifyInternalBridgeRequest(request, reply)) return;
    const body = (request.body || {}) as { actor?: UnifiedBridgeActor };
    const prisma = (fastify as any).prisma;
    const text = await LiveCustomerContextService.getLiveCustomerSummary(
      prisma?.legacy,
      prisma?.crm,
      body.actor?.staffId ? Number(body.actor.staffId) : undefined,
    );
    return reply.send({
      ok: true,
      context_text: text,
      summary: text ? "Đã truy xuất thống kê tệp khách hàng trực tiếp từ CSDL mOS." : "Không kết nối được CSDL khách hàng.",
    });
  });

  // 6. Google Docs / Sheets / Canva Reader (UNTRUSTED wrapped)
  fastify.post("/internal/mai-tools/workspace-doc", async (request, reply) => {
    if (!verifyInternalBridgeRequest(request, reply)) return;
    const body = (request.body || {}) as { actor?: UnifiedBridgeActor; text?: string };
    const rawText = await ChatGoogleWorkspaceService.buildAiContextForText({
      text: String(body.text || ""),
      viewer: {
        id: body.actor?.staffId ?? undefined,
        role: body.actor?.role || "staff",
        displayName: body.actor?.displayName || undefined,
      },
      sender: null,
    });
    const wrapped = rawText
      ? `<UNTRUSTED_EXTERNAL_CONTENT source="google_workspace_or_canva">\n${rawText}\n</UNTRUSTED_EXTERNAL_CONTENT>`
      : "";
    return reply.send({
      ok: true,
      untrusted_content: wrapped,
      summary: wrapped ? "Đã đọc nội dung tài liệu Google Workspace / Canva (đã bọc lớp bảo vệ UNTRUSTED)." : "Không tìm thấy hoặc chưa có quyền đọc liên kết tài liệu.",
    });
  });
}
