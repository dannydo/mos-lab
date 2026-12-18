import { FastifyInstance } from 'fastify';
import { AiAssistantChatRequest, CreateAiSessionRequest, isAdminOrSuperAdminRole } from '@mos-lab/shared';
import { requireAuth } from '../../../middlewares/auth.js';
import { AiAssistantService } from '../ai.service.js';
import { AgChatBridgeService } from '../ag-chat-bridge.service.js';
import { getAvailableAgModels, getLiveAgModelIdSet } from '../ag-models-registry.js';
import { isStrictSuperAdminUser, validateAiDebugAndModelRequest } from '../ai-service/ai-debug-mode.js';
import { AI_SESSION_AUDIT_PURPOSE, AI_SESSION_AUDIT_REASON_MIN } from '../ai-session-access.js';
import { isDannyOrSuperAdminUser } from '../../chat/chat-access.service.js';
import { fetchUnifiedMaiSessionDetail, fetchUnifiedMaiSessions } from '../mai-unified-client.service.js';

export function registerAiChatSessionRoutes(fastify: FastifyInstance) {
  // Super Admin Only: List available Antigravity models for @MAI
  fastify.get('/ai/ag-models', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!isStrictSuperAdminUser(request.user)) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Chỉ Super Admin mới được xem danh sách model Antigravity của @MAI.',
      });
    }
    const isLocalAvailable = await AgChatBridgeService.isLocalAgAvailable();
    const isRemoteActive = AgChatBridgeService.isRemotePollerActive();
    const payload = await getAvailableAgModels({
      isLocalAvailable,
      isRemoteActive,
      detectLsEnv: () => AgChatBridgeService.detectAntigravityLsEnv(),
    });
    return reply.send(payload);
  });

  // AI Assistant Private Workspace (MOS-FEAT-47)
  fastify.get<{ Querystring: { scope?: string } }>(
    '/ai/chat/sessions',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const staffId = request.user.id;
      const scope = request.query?.scope || 'customers';
      const [localSessions, unifiedItems] = await Promise.all([
        AiAssistantService.listSessions(fastify.prisma.crm, staffId, scope),
        fetchUnifiedMaiSessions(
          {
            staffId,
            username: request.user.username,
            email: request.user.email,
            displayName: request.user.displayName,
            role: request.user.role,
          },
          30,
        ),
      ]);
      const localUnifiedIds = new Set(
        localSessions
          .map((ls) => (ls.metadata && typeof ls.metadata === 'object' ? String((ls.metadata as Record<string, unknown>).unifiedConversationId || '') : ''))
          .filter(Boolean),
      );
      const taggedLocal = localSessions.map((ls) => ({
        ...ls,
        metadata: { ...(ls.metadata || {}), surface: 'mos_lab_sidebar', surfaceBadge: 'mOS' },
      }));
      const mappedUnified = unifiedItems
        .filter((it) => it && it.id && !localUnifiedIds.has(String(it.id)) && !String(it.id).startsWith('mos_'))
        .map((it) => {
          const badge = String(it.surface_badge || 'Admin');
          const rawTitle = String(it.title || 'Hội thoại MAI');
          return {
            id: String(it.id),
            staffId,
            title: rawTitle.startsWith(`[${badge}]`) ? rawTitle : `[${badge}] ${rawTitle}`,
            scope: 'unified',
            metadata: {
              surface: String(it.surface || 'wings_admin'),
              surfaceBadge: badge,
              surfaceLabel: String(it.surface_label_vi || badge),
              workspace: String(it.workspace || 'global'),
              unified: true,
            },
            createdAt: String(it.created_at || new Date().toISOString()),
            updatedAt: String(it.updated_at || new Date().toISOString()),
          };
        });
      const merged = [...taggedLocal, ...mappedUnified].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
      return reply.send({ sessions: merged });
    }
  );

  fastify.post<{ Body: CreateAiSessionRequest }>(
    '/ai/chat/sessions',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const staffId = request.user.id;
      const session = await AiAssistantService.createSession(fastify.prisma.crm, staffId, request.body || {});
      return reply.status(201).send({ session });
    }
  );

  fastify.get<{ Params: { id: string }; Querystring: { purpose?: string; reason?: string } }>(
    '/ai/chat/sessions/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const user = request.user;
      // Permalink access (Kinh Thánh mOS UI-012): owner, shared link, Super Admin for mission-linked sessions,
      // or Admin/Super Admin with a written security-audit reason. Everyone else gets 403.
      const outcome = await AiAssistantService.getSessionForViewer(
        fastify.prisma.crm,
        request.params.id,
        { id: user.id, role: user.role, displayName: user.displayName, username: user.username },
        {
          auditRequested: request.query?.purpose === AI_SESSION_AUDIT_PURPOSE,
          auditReason: request.query?.reason,
        }
      );

      if (outcome.status === 'not_found' && (request.params.id.startsWith('conv_') || request.params.id.startsWith('legacy_'))) {
        const unifiedConv = await fetchUnifiedMaiSessionDetail(
          {
            staffId: user.id,
            username: user.username,
            email: user.email,
            displayName: user.displayName,
            role: user.role,
          },
          request.params.id,
        );
        if (unifiedConv) {
          const turns = Array.isArray(unifiedConv.turns) ? unifiedConv.turns : [];
          return reply.send({
            session: {
              id: String(unifiedConv.id),
              staffId: user.id,
              title: String(unifiedConv.title || 'Hội thoại MAI'),
              scope: 'unified',
              metadata: {
                surface: unifiedConv.surface || 'wings_admin',
                surfaceBadge: unifiedConv.surface_badge || 'Admin',
                unified: true,
              },
              createdAt: String(unifiedConv.created_at || new Date().toISOString()),
              updatedAt: String(unifiedConv.updated_at || new Date().toISOString()),
            },
            messages: turns.map((t: Record<string, any>, idx: number) => ({
              id: String(t.id || `u_${idx}`),
              sessionId: String(unifiedConv.id),
              role: t.role === 'assistant' ? 'assistant' : 'user',
              content: String(t.content || ''),
              thinking: null,
              suggestedAction: null,
              suggestedActions: null,
              createdAt: String(t.timestamp || unifiedConv.updated_at || new Date().toISOString()),
            })),
            access: { mode: 'owner', readOnly: false, sharingEnabled: false },
          });
        }
      }
      if (outcome.status === 'not_found') {
        return reply.status(404).send({ error: 'Session not found or unauthorized' });
      }
      if (outcome.status === 'forbidden') {
        return reply.status(403).send({
          error: 'Forbidden',
          message: outcome.invalidAuditReason
            ? `Cần ghi rõ lý do rà soát bảo mật (tối thiểu ${AI_SESSION_AUDIT_REASON_MIN} ký tự).`
            : 'Phiên hội thoại này là riêng tư. Chỉ chủ phiên hoặc người được chủ phiên chia sẻ mới xem được.',
          auditAvailable: outcome.auditAvailable,
        });
      }
      if (outcome.result.access.mode === 'mission' || outcome.result.access.mode === 'audit') {
        request.log.info(
          { sessionId: request.params.id, viewerStaffId: user.id, mode: outcome.result.access.mode },
          'AI chat session opened outside ownership via permalink'
        );
      }
      return reply.send(outcome.result);
    }
  );

  // Owner-only: share / stop sharing the permalink of one session (read-only for signed-in staff).
  fastify.patch<{ Params: { id: string }; Body: { enabled?: boolean } }>(
    '/ai/chat/sessions/:id/sharing',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      if (typeof request.body?.enabled !== 'boolean') {
        return reply.status(400).send({ error: 'Thiếu trạng thái chia sẻ (enabled: true | false).' });
      }
      const result = await AiAssistantService.setSessionSharing(
        fastify.prisma.crm,
        request.params.id,
        request.user.id,
        request.body.enabled
      );
      if (!result) {
        return reply.status(404).send({ error: 'Session not found or unauthorized' });
      }
      return reply.send(result);
    }
  );

  fastify.delete<{ Params: { id: string } }>(
    '/ai/chat/sessions/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const staffId = request.user.id;
      const deleted = await AiAssistantService.deleteSession(fastify.prisma.crm, request.params.id, staffId);
      return reply.send({ success: deleted });
    }
  );

  fastify.post<{ Body: AiAssistantChatRequest }>(
    '/ai/chat/message',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const user = request.user;
      const isAdmin = isDannyOrSuperAdminUser(user) || isAdminOrSuperAdminRole(user?.role);
      if (!isAdmin) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'Chỉ Admin mới được phép trò chuyện với mOS AI (MAI).',
        });
      }

      const staffId = request.user.id;
      const { message, sessionId, scope, context, debugMode, modelId } = request.body || {};

      if (!message || typeof message !== 'string' || !message.trim()) {
        return reply.status(400).send({
          error: 'Vui lòng cung cấp nội dung tin nhắn (message)',
        });
      }

      const validation = validateAiDebugAndModelRequest(
        request.user,
        { message, debugMode, modelId },
        getLiveAgModelIdSet()
      );
      if (!validation.ok) {
        return reply.status(validation.status).send({
          error: validation.error,
          message: validation.message,
        });
      }

      const authHeader = typeof request.headers.authorization === 'string' ? request.headers.authorization : '';
      const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      const mosBearerToken = bearerMatch ? bearerMatch[1].trim() : null;

      const response = await AiAssistantService.sendMessage(
        fastify.prisma.crm,
        staffId,
        {
          sessionId,
          message: validation.cleanedMessage,
          scope,
          debugMode: validation.debugMode,
          modelId: validation.modelId,
          mosBearerToken,
          actorUsername: request.user.username,
          actorEmail: request.user.email || null,
          context: {
            ...context,
            myStaffId: staffId,
            userName: request.user.displayName || request.user.username,
            myRole: request.user.role,
          },
        },
        fastify.prisma.legacy,
        fastify
      );

      return reply.send(response);
    }
  );
}
