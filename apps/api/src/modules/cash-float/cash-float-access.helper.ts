import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { canManageBranchCashFloat, isAdminOrSuperAdminRole, resolveAssignedSalonStoreId } from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';

export interface CashFloatManagerScope {
  isAdmin: boolean;
  restrictedStoreId: number | null;
}

export async function resolveCashFloatManagerScope(
  fastify: FastifyInstance,
  user?: JwtUserPayload | null
): Promise<CashFloatManagerScope> {
  if (!user || !canManageBranchCashFloat(user.role)) {
    throw Object.assign(new Error('Chỉ Quản lý chi nhánh (FM) hoặc Admin được truy cập.'), { statusCode: 403 });
  }
  if (isAdminOrSuperAdminRole(user.role)) {
    return { isAdmin: true, restrictedStoreId: null };
  }

  let restrictedStoreId: number | null = null;
  try {
    const crmStaff = await fastify.prisma.crm.crmStaff.findUnique({
      where: { id: Number(user.id) },
      select: { legacyStaffId: true },
    });
    const legacyId = Number(crmStaff?.legacyStaffId || 0);
    if (legacyId > 0) {
      const legacyPrisma = (
        fastify.prisma as unknown as {
          legacy?: {
            user_profile?: { findFirst?: (args: unknown) => Promise<{ client_store_id?: number | null } | null> };
          };
        }
      ).legacy;
      const profile = legacyPrisma?.user_profile?.findFirst
        ? await legacyPrisma.user_profile.findFirst({
            where: { user_id: legacyId },
            select: { client_store_id: true },
          })
        : null;
      const rawStoreId = Number(profile?.client_store_id || 0);
      if (rawStoreId > 0) {
        restrictedStoreId = resolveAssignedSalonStoreId(rawStoreId);
      }
    }
  } catch {
    restrictedStoreId = null;
  }

  return { isAdmin: false, restrictedStoreId };
}

export function createRequireCashFloatManagerHook(fastify: FastifyInstance) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const scope = await resolveCashFloatManagerScope(fastify, request.user as JwtUserPayload);
      (request as FastifyRequest & { cashFloatScope?: CashFloatManagerScope }).cashFloatScope = scope;
    } catch (err) {
      const code = Number((err as { statusCode?: number })?.statusCode || 403);
      return reply.status(code).send({
        success: false,
        error: err instanceof Error ? err.message : 'Forbidden',
      });
    }
  };
}

export function getRequestManagerScope(request: FastifyRequest): CashFloatManagerScope {
  return (
    (request as FastifyRequest & { cashFloatScope?: CashFloatManagerScope }).cashFloatScope || {
      isAdmin: true,
      restrictedStoreId: null,
    }
  );
}

export function assertStoreScopeAllowed(scope: CashFloatManagerScope, storeId?: number | null): void {
  if (!scope.isAdmin && scope.restrictedStoreId && storeId && Number(storeId) !== scope.restrictedStoreId) {
    throw Object.assign(new Error('FM chỉ được thao tác quỹ tiền mặt trong chi nhánh mình phụ trách.'), {
      statusCode: 403,
    });
  }
}
