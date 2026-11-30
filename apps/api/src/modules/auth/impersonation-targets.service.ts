import { FastifyInstance } from 'fastify';
import { ImpersonationTargetItem, SafeAny } from '@mos-lab/shared';
import { evaluateImpersonationPolicy, ImpersonationPrincipal } from './impersonation-policy.js';

interface LegacyProfileStoreRow {
  user_id: number;
  client_store_id: number | null;
}

/**
 * Loads active staff accounts that the given actor is permitted to impersonate,
 * enriched with lightweight branch code/name metadata without exposing PII or payroll fields.
 */
export async function listImpersonationTargets(
  fastify: FastifyInstance,
  actor: ImpersonationPrincipal
): Promise<ImpersonationTargetItem[]> {
  const activeStaffList = await fastify.prisma.crm.crmStaff.findMany({
    where: { isActive: true },
    orderBy: { displayName: 'asc' },
    select: {
      id: true,
      username: true,
      displayName: true,
      role: true,
      email: true,
      staffCode: true,
      avatarUrl: true,
      legacyStaffId: true,
      isActive: true,
    },
  });

  const allowedStaff = activeStaffList.filter(
    (staff) =>
      evaluateImpersonationPolicy({
        actor,
        target: { id: staff.id, role: staff.role, isActive: staff.isActive },
        isAlreadyImpersonating: false,
      }).allowed
  );

  if (allowedStaff.length === 0) return [];

  const legacyIds = Array.from(
    new Set(
      allowedStaff
        .map((s) => (s.legacyStaffId ? Number(s.legacyStaffId) : 0))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );

  const storeByLegacyId = new Map<number, { code: string; name: string }>();
  const staffStoreIdMap = new Map<number, number>();

  if (legacyIds.length > 0) {
    try {
      const storeFinder = (fastify.prisma as SafeAny)?.crm?.crmStore?.findMany;
      const legacyFinder = (fastify.prisma as SafeAny)?.legacy?.user_profile?.findMany;

      const [stores, legacyProfiles] = await Promise.all([
        typeof storeFinder === 'function'
          ? storeFinder({
              select: { legacyClientStoreId: true, code: true, name: true },
            })
          : Promise.resolve([]),
        typeof legacyFinder === 'function'
          ? legacyFinder({
              where: { user_id: { in: legacyIds } },
              select: { user_id: true, client_store_id: true },
            })
          : Promise.resolve([]),
      ]);

      for (const store of stores as Array<{ legacyClientStoreId?: number | null; code?: string; name?: string }>) {
        if (store.legacyClientStoreId && store.code) {
          storeByLegacyId.set(Number(store.legacyClientStoreId), {
            code: String(store.code),
            name: String(store.name || store.code),
          });
        }
      }

      for (const profile of legacyProfiles as LegacyProfileStoreRow[]) {
        if (profile.user_id && profile.client_store_id) {
          staffStoreIdMap.set(Number(profile.user_id), Number(profile.client_store_id));
        }
      }
    } catch {
      // Non-critical branch metadata enrichment; degrade cleanly if legacy DB is unavailable
    }
  }

  return allowedStaff.map((staff) => {
    const legacyStoreId = staff.legacyStaffId ? staffStoreIdMap.get(Number(staff.legacyStaffId)) : undefined;
    const storeInfo = legacyStoreId ? storeByLegacyId.get(legacyStoreId) : undefined;
    return {
      id: staff.id,
      username: staff.username,
      displayName: staff.displayName,
      role: staff.role,
      email: staff.email ?? null,
      staffCode: staff.staffCode ?? null,
      avatarUrl: staff.avatarUrl ?? null,
      storeCode: storeInfo?.code ?? null,
      storeName: storeInfo?.name ?? null,
    };
  });
}
