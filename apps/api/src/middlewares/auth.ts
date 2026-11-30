import { FastifyRequest, FastifyReply } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  isCanonicalSuperAdminIdentity,
  isSuperAdminRole,
  SafeAny,
  UserRole,
} from '@mos-lab/shared';
import { MenuAccessService } from '../modules/menu-access/menu-access.service.js';

// Interface for JWT payload
export interface JwtUserPayload {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  email?: string;
  /** Present only on a short-lived session issued through account switching. */
  impersonatorId?: number;
  impersonatorUsername?: string;
  impersonationAuditId?: number;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtUserPayload;
    user: JwtUserPayload;
  }
}

const throttleCache = new Map<number, number>();
const MAX_THROTTLE_CACHE_ENTRIES = 500;

function recordLastActiveThrottle(userId: number, now: number): void {
  if (throttleCache.size >= MAX_THROTTLE_CACHE_ENTRIES) {
    for (const [id, ts] of throttleCache) {
      if (now - ts > 300_000) throttleCache.delete(id);
    }
    while (throttleCache.size >= MAX_THROTTLE_CACHE_ENTRIES) {
      const oldest = throttleCache.keys().next().value;
      if (oldest === undefined) break;
      throttleCache.delete(oldest);
    }
  }
  throttleCache.set(userId, now);
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();

    // Asynchronously update lastActiveAt once per minute
    const user = request.user;
    if (user && user.id) {
      // A newly promoted Danny Do session may still carry an older Admin JWT.
      // Resolve the canonical account's current persisted role before guards run
      // so a browser refresh is sufficient; no forced logout is required.
      if (!isSuperAdminRole(user.role) && isCanonicalSuperAdminIdentity(user)) {
        const currentStaff = await request.server.prisma.crm.crmStaff.findUnique({
          where: { id: user.id },
          select: { role: true, isActive: true },
        });
        if (!currentStaff?.isActive) {
          return reply.status(401).send({ error: 'Unauthorized', message: 'User not found or inactive' });
        }
        if (isSuperAdminRole(currentStaff.role)) {
          user.role = 'super_admin';
        }
      }

      const now = Date.now();
      const lastUpdated = throttleCache.get(user.id) || 0;
      if (now - lastUpdated > 60000) {
        // 60 seconds throttle
        recordLastActiveThrottle(user.id, now);

        /**
         * DATABASE SCHEMA REFERENCE:
         * We update the CrmStaff model's lastActiveAt field (apps/api/prisma/crm.prisma)
         */
        request.server.prisma?.crm?.crmStaff
          ?.update?.({
            where: { id: user.id },
            data: { lastActiveAt: new Date() },
          })
          ?.catch?.((err: SafeAny) => {
            request.log.error('Failed to update lastActiveAt in middleware:', err);
          });
      }

      // Enforce Unified Permission Matrix & CV API Lockdown at the API layer
      const rawUrl = request.raw?.url || request.url || '/';
      const accessCheck = await MenuAccessService.checkApiAccess(
        request.server,
        {
          id: user.id,
          role: user.role,
          username: user.username,
          displayName: user.displayName,
          email: user.email,
        },
        rawUrl,
        request.method
      );
      if (!accessCheck.allowed) {
        void MenuAccessService.recordSecurityBlock(
          request.server,
          {
            id: user.id,
            role: user.role,
            username: user.username,
            displayName: user.displayName,
            email: user.email,
          },
          {
            moduleKey: accessCheck.moduleKey,
            method: request.method,
            path: rawUrl,
            reason: accessCheck.message || 'Forbidden by Unified Permission Matrix',
            ip: request.ip,
          }
        );
        return reply.status(403).send({
          error: 'Forbidden',
          message: accessCheck.message || 'Bạn không có quyền truy cập tài nguyên này.',
        });
      }
    }
  } catch (err: SafeAny) {
    request.log.error('JWT verification failed:', (err as SafeAny).message, err.stack);
    reply.status(401).send({ error: 'Unauthorized', message: 'Token is missing or invalid' });
  }
}

export function requireRole(allowedRoles: UserRole | UserRole[]) {
  const rolesArray = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  return async (request: FastifyRequest, reply: FastifyReply) => {
    // Ensure auth ran first and populated request.user
    const user = request.user as JwtUserPayload | undefined;

    if (!user) {
      return reply.status(401).send({ error: 'Unauthorized', message: 'Authentication required' });
    }

    const isAllowed =
      rolesArray.includes(user.role) || (rolesArray.includes('admin') && isAdminOrSuperAdminRole(user.role));

    if (!isAllowed) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: `Role "${user.role}" does not have permission to access this resource`,
      });
    }
  };
}

/** Use for controls which ordinary Admins must not access. */
export async function requireSuperAdmin(request: FastifyRequest, reply: FastifyReply) {
  const user = request.user as JwtUserPayload | undefined;

  if (!user) {
    return reply.status(401).send({ error: 'Unauthorized', message: 'Authentication required' });
  }

  const isSuper =
    isSuperAdminRole(user.role) || isCanonicalSuperAdminIdentity({ username: user.username, email: user.email });

  if (!isSuper) {
    return reply.status(403).send({
      error: 'Forbidden',
      message: 'Chỉ Super Admin (Danny) mới có quyền thực hiện thao tác này.',
    });
  }
}

export async function requireCatalogAdmin(request: FastifyRequest, reply: FastifyReply) {
  const user = request.user as JwtUserPayload | undefined;

  if (!user) {
    return reply.status(401).send({ error: 'Unauthorized', message: 'Authentication required' });
  }

  const isAuthorized =
    isAdminOrSuperAdminRole(user.role) ||
    user.username?.toLowerCase() === 'admin' ||
    user.username?.toLowerCase() === 'danhdo@gmail.com' ||
    user.email?.toLowerCase() === 'danhdo@gmail.com';

  if (!isAuthorized) {
    return reply.status(403).send({
      error: 'Forbidden',
      message: 'Chỉ có tài khoản Admin mới có quyền thêm, sửa, xóa Catalog',
    });
  }
}

export async function requireCampaignAdmin(request: FastifyRequest, reply: FastifyReply) {
  const user = request.user as JwtUserPayload | undefined;

  if (!user) {
    return reply.status(401).send({ error: 'Unauthorized', message: 'Authentication required' });
  }

  if (!canManageCampaign(user)) {
    return reply.status(403).send({
      error: 'Forbidden',
      message: 'Chỉ có tài khoản Admin / Quản lý mới có quyền quản lý Chiến dịch',
    });
  }
}

/**
 * Campaign managers retain access to archived records so they can audit,
 * restore, or reopen them. All other authenticated staff receive the
 * employee-facing campaign surface, where archived campaigns are hidden.
 */
export function canManageCampaign(user: Pick<JwtUserPayload, 'role' | 'username' | 'email'>): boolean {
  return (
    isAdminOrSuperAdminRole(user.role) ||
    user.role === 'manager' ||
    user.role === 'oc' ||
    user.role === 'ls' ||
    user.username?.toLowerCase() === 'admin' ||
    user.username?.toLowerCase() === 'danhdo@gmail.com' ||
    user.email?.toLowerCase() === 'danhdo@gmail.com'
  );
}
