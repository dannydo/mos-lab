import {
  INBOX_IMPLEMENTATION_MODEL_TIERS,
  LEGACY_INBOX_MODEL_TIERS,
  getExecutionOwnerDisplayName,
  INBOX_IMPLEMENTATION_EXECUTION_OWNERS,
  type InboxImplementationModelTier,
  type InboxImplementationExecutionOwner,
} from '@mos-lab/shared';
import type { FastifyInstance } from 'fastify';

const tiers = [...INBOX_IMPLEMENTATION_MODEL_TIERS, ...LEGACY_INBOX_MODEL_TIERS];
const marker = String.raw`\[model:(${tiers.join('|')}|flash_lite|pro)\]`;
const readMarker = new RegExp(marker, 'i');
const stripMarkers = new RegExp(String.raw`\s*${marker}`, 'gi');

export function normalizeInboxModelTier(value: unknown): InboxImplementationModelTier | undefined {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (normalized === 'pro') return 'orchestrator_argon';
  if (normalized === 'flash_lite') return 'flash';
  return tiers.find((tier) => tier === normalized);
}

export function extractModelTierFromLabel(label?: string | null) {
  return normalizeInboxModelTier(label?.match(readMarker)?.[1]);
}

export function stripModelTierMarker(label?: string | null): string | null {
  return label?.replace(stripMarkers, '').trim() || null;
}

export function missionOwner(owner: string, tier?: InboxImplementationModelTier) {
  if (tier !== 'codex') return getExecutionOwnerDisplayName(owner);
  if (owner === 'AG_MAC') return 'Mac Codex';
  if (owner === 'AG_WIN') return 'Zorin Codex';
  return 'Codex (Zorin → Mac)';
}

// Both the candidate query and the atomic lease must respect the approved tool.
// Jobs predating explicit tool selection retain their original shared queue.
export function missionFilter(engine: 'AG' | 'CODEX' | 'IDE') {
  const excluded =
    engine === 'IDE' ? ['[model:codex]', '[model:gemini-'] : [engine === 'CODEX' ? '[model:gemini-' : '[model:codex]'];
  return excluded.map((contains) => ({
    OR: [{ progressLabel: null }, { progressLabel: { not: { contains } } }],
  }));
}

export async function pendingMission(
  app: FastifyInstance,
  reportId: number,
  owner?: InboxImplementationExecutionOwner,
  tier?: InboxImplementationModelTier
) {
  if (!tier && app.prisma.crm.crmBugReportAudit?.findFirst) {
    const audit = await app.prisma.crm.crmBugReportAudit.findFirst({
      where: { reportId, action: 'IMPLEMENTATION_APPROVED' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (audit?.afterJson) {
      const approval = JSON.parse(audit.afterJson) as { modelTier?: unknown; executionOwner?: unknown } | null;
      tier = normalizeInboxModelTier(approval?.modelTier);
      owner ??= INBOX_IMPLEMENTATION_EXECUTION_OWNERS.find((value) => value === approval?.executionOwner);
    }
  }
  owner ??= 'AG_WIN';
  const label = `Chờ ${missionOwner(owner, tier)} tạo handoff cục bộ.`;
  return { executionOwner: owner, progressLabel: tier ? `${label} [model:${tier}]` : label };
}

export async function retryMissionLabel(
  app: FastifyInstance,
  reportId: number,
  owner: InboxImplementationExecutionOwner,
  label?: string | null
) {
  const mission = await pendingMission(app, reportId, owner, extractModelTierFromLabel(label));
  return mission.progressLabel;
}
