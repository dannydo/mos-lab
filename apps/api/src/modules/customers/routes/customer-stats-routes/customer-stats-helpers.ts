import { FastifyInstance } from 'fastify';
import { SafeAny } from '@mos-lab/shared';
import { TouchpointConfigItem } from './customer-stats.types.js';

export interface SimpleStaffScopeResolution {
  isEmpty: boolean;
  allowedUserIds: number[] | null;
  excludedUserIds: number[] | null;
}

/**
 * Creates a per-registration DB version resolver cached for 30 seconds so
 * `/customers/stats` cache keys stay aligned with recent legacy order/combo writes.
 */
export function createStatsDbVersionGetter(): (fastify: FastifyInstance) => Promise<string> {
  let lastStatsDbVersion = '';
  let lastStatsDbVersionCheckedAt = 0;

  return async function getStatsDbVersion(fastify: FastifyInstance): Promise<string> {
    const now = Date.now();
    if (lastStatsDbVersion && now - lastStatsDbVersionCheckedAt < 30_000) {
      return lastStatsDbVersion;
    }
    try {
      const rows = await fastify.prisma.legacy.$queryRawUnsafe<{ max_order_id: number; max_usb_id: number }[]>(`
      SELECT 
        (SELECT MAX(id) FROM \`order\`) as max_order_id,
        (SELECT MAX(id) FROM user_service_balance) as max_usb_id
    `);
      const r = rows && rows[0] ? rows[0] : { max_order_id: 0, max_usb_id: 0 };
      lastStatsDbVersion = `${r.max_order_id || 0}:${r.max_usb_id || 0}`;
      lastStatsDbVersionCheckedAt = now;
      return lastStatsDbVersion;
    } catch {
      return `${Date.now()}`;
    }
  };
}

/**
 * Resolves staff assignment filtering (`all` / `unassigned` / `me` / staffId)
 * for LoCa and NYC batch stats endpoints.
 */
export async function resolveSimpleStaffScope(
  fastify: FastifyInstance,
  adminUser: { id: number },
  effectiveAssignedStaffId: string | undefined
): Promise<SimpleStaffScopeResolution> {
  if (effectiveAssignedStaffId && effectiveAssignedStaffId !== 'all' && effectiveAssignedStaffId !== 'ALL') {
    if (effectiveAssignedStaffId === 'unassigned') {
      const allAssignments = await fastify.prisma.crm.crmCustomerAssignment.findMany({
        select: { legacyUserId: true },
      });
      return {
        isEmpty: false,
        allowedUserIds: null,
        excludedUserIds: allAssignments.map((a) => a.legacyUserId),
      };
    }

    let targetStaffId = adminUser.id;
    if (effectiveAssignedStaffId !== 'me') {
      targetStaffId = parseInt(effectiveAssignedStaffId, 10);
    }
    if (!isNaN(targetStaffId)) {
      const assignments = await fastify.prisma.crm.crmCustomerAssignment.findMany({
        where: { staffId: targetStaffId },
        select: { legacyUserId: true },
      });
      const allowedUserIds = assignments.map((a) => a.legacyUserId);
      return {
        isEmpty: allowedUserIds.length === 0,
        allowedUserIds,
        excludedUserIds: null,
      };
    }
  }

  return {
    isEmpty: false,
    allowedUserIds: null,
    excludedUserIds: null,
  };
}

export interface TouchpointSelectAlias {
  key: string;
  alias: string;
}

export interface BuiltTouchpointSelects {
  sql: string;
  aliasEntries: TouchpointSelectAlias[];
}

/**
 * Builds dynamic SUM(CASE ...) SELECT expressions for LoCa / NYC touchpoints
 * using positional SQL aliases (`tp_0`, `tp_1`, ...) so special characters in
 * user-configured keys (e.g. `K.1-10`) never trigger SQL syntax errors or injection.
 */
export function buildTouchpointSelects(
  touchpoints: readonly TouchpointConfigItem[] | SafeAny[],
  prefixPredicate = ''
): BuiltTouchpointSelects {
  const expressions: string[] = [];
  const aliasEntries: TouchpointSelectAlias[] = [];

  for (const tp of touchpoints) {
    const key = typeof tp?.key === 'string' ? tp.key.trim() : '';
    if (!key) continue;

    const rawMin = tp?.daysMin !== undefined && tp?.daysMin !== null && tp?.daysMin !== '' ? Number(tp.daysMin) : 0;
    const rawMax =
      tp?.daysMax !== undefined && tp?.daysMax !== null && tp?.daysMax !== '' ? Number(tp.daysMax) : rawMin;
    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) continue;

    const min = Math.trunc(rawMin);
    const max = Math.trunc(rawMax);
    const [lo, hi] = min <= max ? [min, max] : [max, min];
    const alias = `tp_${aliasEntries.length}`;

    if (lo === hi) {
      expressions.push(`SUM(CASE WHEN ${prefixPredicate}daysSinceLastVisit = ${lo} THEN 1 ELSE 0 END) as \`${alias}\``);
    } else {
      expressions.push(
        `SUM(CASE WHEN ${prefixPredicate}daysSinceLastVisit BETWEEN ${lo} AND ${hi} THEN 1 ELSE 0 END) as \`${alias}\``
      );
    }
    aliasEntries.push({ key, alias });
  }

  return {
    sql: expressions.join(',\n          '),
    aliasEntries,
  };
}

/**
 * Maps positional SQL alias columns back to their configured touchpoint keys.
 */
export function extractTouchpointCounts(
  row: Record<string, unknown>,
  aliasEntries: readonly TouchpointSelectAlias[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of aliasEntries) {
    counts[entry.key] = Number(row[entry.alias] || 0);
  }
  return counts;
}
