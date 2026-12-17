/* ═══════════════════════════════════════════════════════════════════════
   MAI Unified Core Client & Internal Bridge Guard (mOS Lab <-> Wings CMS)
   - Routes normal mOS MAI chat (`debugMode=false`) to Unified MAI Core
     (`http://127.0.0.1:5055/api/mai/internal/unified-chat`) when
     `MAI_UNIFIED_CORE_ENABLED=true`.
   - Emits non-blocking telemetry for `mos_ag_debug`, `mos_voice`, and
     fallback turns to Central Trust Center (`wingslashes.com/admin/mai`).
   - Fetches unified cross-app conversation history (`Admin` / `CMS` / `mOS`).
   - Verifies loopback + timing-safe `X-MAI-Internal-Secret` on internal
     mOS domain tool endpoints called by Unified MAI Core.
   ═══════════════════════════════════════════════════════════════════════ */

import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";

export interface UnifiedBridgeActor {
  staffId?: number | null;
  username?: string | null;
  email?: string | null;
  displayName?: string | null;
  role?: string | null;
}

export function getMaiInternalSharedSecret(): string {
  const explicit = String(process.env.MAI_INTERNAL_SECRET || "").trim();
  if (explicit.length >= 16) return explicit;
  return createHash("sha256")
    .update(`wings-mai-internal-v1:${process.env.JWT_SECRET || "dev-secret"}`)
    .digest("hex");
}

export function isLoopbackIp(ip?: string | null): boolean {
  const v = String(ip || "").trim();
  if (!v) return false;
  return v === "127.0.0.1" || v === "::1" || v === "::ffff:127.0.0.1" || v.startsWith("127.");
}

export function verifyInternalBridgeRequest(request: FastifyRequest, reply: FastifyReply): boolean {
  const ip = request.socket?.remoteAddress || request.ip || "";
  if (!isLoopbackIp(ip)) {
    void reply.status(403).send({ ok: false, error: "INTERNAL_LOOPBACK_ONLY" });
    return false;
  }
  const provided = String(request.headers["x-mai-internal-secret"] || "").trim();
  if (!provided) {
    void reply.status(401).send({ ok: false, error: "MISSING_INTERNAL_SECRET" });
    return false;
  }
  const expected = getMaiInternalSharedSecret();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    void reply.status(401).send({ ok: false, error: "INVALID_INTERNAL_SECRET" });
    return false;
  }
  return true;
}

export function getUnifiedMaiCoreBaseUrl(): string {
  const configured = String(process.env.MAI_UNIFIED_CORE_URL || "").trim();
  if (configured) return configured.replace(/\/+$/, "");
  return "http://127.0.0.1:5055/api/mai";
}

export function isUnifiedMaiCoreEnabled(): boolean {
  if (process.env.NODE_ENV === "test") return false;
  const flag = String(process.env.MAI_UNIFIED_CORE_ENABLED || "").trim().toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes";
}

export function isUnifiedTelemetryEnabled(): boolean {
  if (process.env.NODE_ENV === "test") return false;
  const flag = String(process.env.MAI_UNIFIED_TELEMETRY_ENABLED ?? "true").trim().toLowerCase();
  return flag !== "0" && flag !== "false" && flag !== "no";
}

// Lightweight circuit breaker so a brief Wings CMS restart never adds latency to mOS
let consecutiveFailures = 0;
let circuitOpenUntil = 0;

function isCircuitOpen(): boolean {
  if (consecutiveFailures < 3) return false;
  if (Date.now() > circuitOpenUntil) {
    consecutiveFailures = 0;
    return false;
  }
  return true;
}

function recordBridgeSuccess(): void {
  consecutiveFailures = 0;
  circuitOpenUntil = 0;
}

function recordBridgeFailure(): void {
  consecutiveFailures++;
  if (consecutiveFailures >= 3) {
    circuitOpenUntil = Date.now() + 20_000;
  }
}

export async function emitTrustCenterTelemetry(payload: {
  surface: "mos_lab_sidebar" | "mos_chat_mention" | "mos_voice" | "mos_ag_debug";
  engine_source: string;
  actor: UnifiedBridgeActor;
  workspace?: string;
  mode?: string;
  external_session_id?: string | null;
  conversation_id?: string | null;
  user_message: string;
  assistant_reply: string;
  status?: "completed" | "failed" | "partial_result" | "needs_review";
  error_message?: string | null;
  tools_used?: string[];
  duration_ms?: number | null;
  context_label?: string | null;
  persist_conversation?: boolean;
}): Promise<void> {
  if (!isUnifiedTelemetryEnabled() || isCircuitOpen()) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const resp = await fetch(`${getUnifiedMaiCoreBaseUrl()}/internal/telemetry/ingest`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-MAI-Internal-Secret": getMaiInternalSharedSecret(),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (resp.ok) recordBridgeSuccess();
    else recordBridgeFailure();
  } catch {
    recordBridgeFailure();
  } finally {
    clearTimeout(timer);
  }
}

export interface UnifiedCoreChatResult {
  ok: boolean;
  owner_key?: string;
  surface?: string;
  conversation_id?: string | null;
  work_run_id?: string | null;
  workspace?: string;
  mode?: string;
  content: string;
  thinking?: string | null;
  blocks?: unknown[];
  artifacts?: unknown[];
  action_card?: Record<string, unknown> | null;
  tools_used?: string[];
  source?: string;
}

export async function callUnifiedMaiCoreChat(params: {
  surface: "mos_lab_sidebar" | "mos_chat_mention";
  actor: UnifiedBridgeActor;
  mosBearerToken?: string | null;
  conversationId?: string | null;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  mode?: "auto" | "ask" | "deep_think" | "deep_work";
  screenRoute?: string | null;
  screenSnapshot?: Record<string, unknown> | null;
  context?: Record<string, unknown> | null;
  timeoutMs?: number;
}): Promise<UnifiedCoreChatResult | null> {
  if (!isUnifiedMaiCoreEnabled() || isCircuitOpen()) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs || 90_000);
  try {
    const resp = await fetch(`${getUnifiedMaiCoreBaseUrl()}/internal/unified-chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-MAI-Internal-Secret": getMaiInternalSharedSecret(),
      },
      body: JSON.stringify({
        surface: params.surface,
        actor: params.actor,
        mos_bearer_token: params.mosBearerToken || null,
        conversation_id: params.conversationId || undefined,
        messages: params.messages,
        mode: params.mode || "auto",
        screen_route: params.screenRoute || undefined,
        screen_snapshot: params.screenSnapshot || null,
        context: params.context || undefined,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      recordBridgeFailure();
      return null;
    }
    const json = (await resp.json()) as UnifiedCoreChatResult;
    if (!json || !json.ok || !json.content) {
      recordBridgeFailure();
      return null;
    }
    recordBridgeSuccess();
    return json;
  } catch {
    recordBridgeFailure();
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchUnifiedMaiSessions(
  actor: UnifiedBridgeActor,
  limit = 30,
): Promise<Array<Record<string, any>>> {
  if (!isUnifiedMaiCoreEnabled() || isCircuitOpen()) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const resp = await fetch(`${getUnifiedMaiCoreBaseUrl()}/internal/unified-sessions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-MAI-Internal-Secret": getMaiInternalSharedSecret(),
      },
      body: JSON.stringify({ actor, limit }),
      signal: controller.signal,
    });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { ok?: boolean; items?: Array<Record<string, any>> };
    return Array.isArray(json?.items) ? json.items : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchUnifiedMaiSessionDetail(
  actor: UnifiedBridgeActor,
  conversationId: string,
): Promise<Record<string, any> | null> {
  if (!isUnifiedMaiCoreEnabled() || isCircuitOpen()) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const resp = await fetch(
      `${getUnifiedMaiCoreBaseUrl()}/internal/unified-sessions/${encodeURIComponent(conversationId)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-MAI-Internal-Secret": getMaiInternalSharedSecret(),
        },
        body: JSON.stringify({ actor }),
        signal: controller.signal,
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as { ok?: boolean; conversation?: Record<string, any> };
    return json?.conversation || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
