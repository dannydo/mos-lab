import {
  DEFAULT_MAI_CHAT_MODEL_ID,
  DEFAULT_MAI_DEBUG_MODEL_ID,
  findAgModelOption,
  type AiAssistantChatResponse,
  type AiChatContext,
} from '@mos-lab/shared';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient as CrmPrismaClient } from '../../../generated/crm-client/index.js';
import type { PrismaClient as LegacyPrismaClient } from '../../../generated/legacy-client/index.js';
import {
  loadLiveContextsForMessage,
  resolveOrCreateChatSession,
  resolveTargetChatScope,
  saveUserMessageAndLoadHistory,
} from './ai-chat-context.js';
import { deliverBotReplyToChatScope, persistAssistantReplyAndMetadata } from './ai-chat-delivery.js';
import { loadRecentRoomContextForDebug } from './ai-debug-mode.js';
import { runAssistantEngines, type AgBridgeClient } from './ai-engine-runner.js';
import { callUnifiedMaiCoreChat, emitTrustCenterTelemetry, isUnifiedMaiCoreEnabled } from '../mai-unified-client.service.js';
import { extractThinkingAndAction } from './ai-prompt-and-parser.js';
import { runAutoDiagnosticBkTools } from '../bk-report-agent.service.js';
import { runAutoDiagnosticMarketingTools } from '../marketing-hub-agent.service.js';

export async function sendAiAssistantMessage(
  crm: CrmPrismaClient,
  staffId: number,
  params: {
    sessionId?: string;
    message: string;
    scope?: string;
    context?: AiChatContext;
    debugMode?: boolean;
    modelId?: string;
    mosBearerToken?: string | null;
    actorUsername?: string | null;
    actorEmail?: string | null;
  },
  agBridge: AgBridgeClient,
  legacyPrisma?: LegacyPrismaClient,
  fastify?: FastifyInstance
): Promise<AiAssistantChatResponse> {
  const { message, scope = 'customers', context, debugMode = false, modelId, mosBearerToken = null, actorUsername = null, actorEmail = null } = params;
  const startedAtMs = Date.now();
  const trimmedMessage = message.trim();

  // 1. Resolve or create session
  const { session, sessionMetadata, agConversationId, agModelId, agDebugMode } = await resolveOrCreateChatSession(
    crm,
    staffId,
    {
      sessionId: params.sessionId,
      trimmedMessage,
      scope,
      context,
    }
  );

  // 2. Save user message and retrieve recent session history (up to last 10 messages)
  const recentMessages = await saveUserMessageAndLoadHistory(crm, session.id, trimmedMessage);

  // 3. Resolve chat scope & fetch live contexts
  const { targetChatConvId, targetChatThreadId } = resolveTargetChatScope(scope);
  const [
    {
      liveCustomerText,
      liveStaffCareerText,
      liveGoogleWorkspaceText,
      liveMarketingHubText,
      liveBkReportText,
      livePostHubText,
      liveScreenContextText,
    },
    liveRoomContextText,
    marketingTools,
    bkTools,
  ] = await Promise.all([
    loadLiveContextsForMessage({
      crm,
      staffId,
      trimmedMessage,
      recentMessages,
      context,
      targetChatConvId,
      legacyPrisma,
      fastify,
    }),
    debugMode && targetChatConvId
      ? loadRecentRoomContextForDebug({ fastify, targetChatConvId, targetChatThreadId })
      : Promise.resolve(''),
    runAutoDiagnosticMarketingTools({
      crm,
      context,
      message: trimmedMessage,
      actor: {
        id: staffId,
        displayName: context?.userName,
      },
    }),
    runAutoDiagnosticBkTools({
      fastify,
      context,
      message: trimmedMessage,
    }),
  ]);
  const executedTools = [...marketingTools, ...bkTools];

  const effectiveModelId = modelId || (debugMode ? DEFAULT_MAI_DEBUG_MODEL_ID : undefined);
  const effectiveModelLabel =
    findAgModelOption(effectiveModelId || DEFAULT_MAI_CHAT_MODEL_ID)?.label || effectiveModelId;

  const isModeChanged = Boolean(agConversationId) && Boolean(debugMode) !== Boolean(agDebugMode);
  const isModelChanged =
    Boolean(agConversationId) &&
    Boolean(effectiveModelId || agModelId) &&
    (effectiveModelId || DEFAULT_MAI_CHAT_MODEL_ID) !== (agModelId || DEFAULT_MAI_CHAT_MODEL_ID);
  const isModelOrModeSwitch = isModeChanged || isModelChanged;
  const activeAgConversationId = isModelOrModeSwitch ? undefined : agConversationId;

  // 4. Phase 2 Unified MAI Core Routing:
  //    - Normal chat (debugMode === false) routes to Unified MAI Core (wings-cms/api) when enabled.
  //    - Super Admin AG Debug Mode (debugMode === true) stays on AG Desktop Bridge and reports telemetry to Trust Center.
  const surfaceForUnified: 'mos_lab_sidebar' | 'mos_chat_mention' = targetChatConvId ? 'mos_chat_mention' : 'mos_lab_sidebar';
  let unifiedHandled = false;
  let unifiedConversationId: string | null =
    typeof (sessionMetadata as Record<string, unknown>)?.unifiedConversationId === 'string'
      ? String((sessionMetadata as Record<string, unknown>).unifiedConversationId)
      : null;
  let unifiedToolsUsed: string[] = [];
  let unifiedBlocks: unknown[] = [];
  let engineResult: Awaited<ReturnType<typeof runAssistantEngines>> | null = null;

  if (!debugMode && isUnifiedMaiCoreEnabled()) {
    const historyForCore = recentMessages.slice(-8).map((m) => ({
      role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: String(m.content || ''),
    }));
    const coreRes = await callUnifiedMaiCoreChat({
      surface: surfaceForUnified,
      actor: {
        staffId,
        username: actorUsername,
        email: actorEmail,
        displayName: context?.userName,
        role: context?.myRole,
      },
      mosBearerToken,
      conversationId: unifiedConversationId,
      messages: historyForCore.length > 0 ? historyForCore : [{ role: 'user', content: trimmedMessage }],
      mode: 'auto',
      screenRoute: context?.pathname || null,
      screenSnapshot: context ? (context as unknown as Record<string, unknown>) : null,
      context: context
        ? {
            label: context.moduleLabel || context.module || context.pathname || 'mOS Lab',
            kind: context.module || 'mos_lab',
            data: context.workspaceSnapshot || null,
          }
        : null,
    });
    if (coreRes && coreRes.ok && coreRes.content) {
      unifiedHandled = true;
      if (coreRes.conversation_id) {
        unifiedConversationId = coreRes.conversation_id;
        (sessionMetadata as Record<string, unknown>).unifiedConversationId = coreRes.conversation_id;
      }
      if (Array.isArray(coreRes.tools_used)) {
        unifiedToolsUsed = coreRes.tools_used;
      }
      if (Array.isArray(coreRes.blocks)) {
        unifiedBlocks = coreRes.blocks;
      }
      const parsed = extractThinkingAndAction(coreRes.content);
      if (!parsed.thinking && coreRes.thinking) {
        parsed.thinking = coreRes.thinking;
      }
      engineResult = {
        parsedResponse: parsed,
        source: 'gemini',
        agConversationId: activeAgConversationId,
      };
    }
  }

  // Fallback / AG Debug Mode -> local engine runner
  if (!engineResult) engineResult = await runAssistantEngines({
    sessionId: session.id,
    staffId,
    trimmedMessage,
    scope,
    context,
    recentMessages,
    liveCustomerText,
    liveStaffCareerText,
    liveGoogleWorkspaceText,
    liveMarketingHubText,
    liveBkReportText,
    livePostHubText,
    liveScreenContextText,
    liveRoomContextText,
    agConversationId: activeAgConversationId,
    targetChatConvId,
    targetChatThreadId,
    debugMode,
    modelId: effectiveModelId,
    includeRecentHistory: isModelOrModeSwitch,
    agBridge,
  });

  // 5. Persist assistant message and update session metadata
  const { assistantMessageRecord, updatedMetadata } = await persistAssistantReplyAndMetadata({
    crm,
    sessionId: session.id,
    sessionMetadata,
    parsedResponse: engineResult.parsedResponse,
    source: engineResult.source,
    agConversationId: engineResult.agConversationId,
    agModelId: effectiveModelId || DEFAULT_MAI_CHAT_MODEL_ID,
    agDebugMode: Boolean(debugMode),
  });

  // 6. Auto-deliver to chat space or thread if this message was triggered in a group/DM chat
  await deliverBotReplyToChatScope({
    crm,
    fastify,
    targetChatConvId,
    targetChatThreadId,
    parsedResponse: engineResult.parsedResponse,
    userName: context?.userName,
    debugMode,
    modelLabel: effectiveModelLabel,
  });

  // Emit Trust Center telemetry when handled by AG Debug Mode or local fallback (Unified Core already logs its own run)
  if (!unifiedHandled) {
    void emitTrustCenterTelemetry({
      surface: debugMode ? 'mos_ag_debug' : surfaceForUnified,
      engine_source: engineResult.source === 'ag' ? 'ag_bridge' : engineResult.source,
      actor: {
        staffId,
        username: actorUsername,
        email: actorEmail,
        displayName: context?.userName,
        role: context?.myRole,
      },
      workspace: context?.module || 'operations',
      mode: debugMode ? 'deep_think' : 'ask',
      external_session_id: session.id,
      conversation_id: unifiedConversationId,
      user_message: trimmedMessage,
      assistant_reply: assistantMessageRecord.content,
      status: engineResult.source === 'fallback' ? 'partial_result' : 'completed',
      tools_used: [...executedTools.map((t) => t.toolName), ...unifiedToolsUsed],
      duration_ms: Date.now() - startedAtMs,
      context_label: context?.moduleLabel || context?.pathname || scope,
      persist_conversation: true,
    });
  }

  return {
    sessionId: session.id,
    source: engineResult.source,
    engine: engineResult.source,
    debugMode: Boolean(debugMode),
    modelId: effectiveModelId,
    modelLabel: effectiveModelLabel,
    session: {
      id: session.id,
      staffId: session.staffId,
      title: session.title,
      scope: session.scope,
      metadata: updatedMetadata,
      createdAt: session.createdAt.toISOString(),
      updatedAt: new Date().toISOString(),
    },
    message: {
      id: assistantMessageRecord.id,
      sessionId: assistantMessageRecord.sessionId,
      role: 'assistant',
      content: assistantMessageRecord.content,
      thinking: assistantMessageRecord.thinking,
      suggestedAction: engineResult.parsedResponse.suggestedAction,
      suggestedActions: engineResult.parsedResponse.suggestedActions,
      executedTools: executedTools.length > 0 ? executedTools : null,
      ...(unifiedBlocks.length > 0 ? { blocks: unifiedBlocks } : {}),
      source: engineResult.source,
      debugMode: Boolean(debugMode),
      modelId: effectiveModelId,
      modelLabel: effectiveModelLabel,
      createdAt: assistantMessageRecord.createdAt.toISOString(),
    },
  };
}
