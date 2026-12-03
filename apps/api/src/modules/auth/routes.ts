import { FastifyInstance } from 'fastify';
import bcrypt from 'bcrypt';
import { requireAuth, JwtUserPayload } from '../../middlewares/auth.js';
import {
  getVietnamDateYmd,
  isAdminOrSuperAdminRole,
  isCanonicalSuperAdminIdentity,
  isSuperAdminRole,
  LoginRequest,
  LoginResponse,
} from '@mos-lab/shared';
import { GoogleIdentityError, verifyGoogleCredential } from './google-identity.service.js';
import { evaluateImpersonationPolicy } from './impersonation-policy.js';
import { listImpersonationTargets } from './impersonation-targets.service.js';
import { resolveGrowthAndOmiCallAccess, resolveOmicallAutoInit } from './auth-omicall-access.service.js';
import { TeamService } from '../teams/team.service.js';
import { CvlTrainingMentorshipService } from '../kpi/services/cvl-training-mentorship.service.js';

const IMPERSONATION_SESSION_MINUTES = 30;

export async function authRoutes(fastify: FastifyInstance) {
  const resolveLegacyClientStoreId = async (legacyStaffId?: number | null): Promise<number | null> => {
    if (!legacyStaffId) return null;
    try {
      const legacyFinder = (fastify.prisma as SafeAny)?.legacy?.user_profile?.findFirst;
      if (typeof legacyFinder !== 'function') return null;
      const legacyProfile = await legacyFinder({
        where: { user_id: Number(legacyStaffId) },
        select: { client_store_id: true },
      });
      return legacyProfile?.client_store_id ? Number(legacyProfile.client_store_id) : null;
    } catch {
      return null;
    }
  };

  const resolveActiveTrainingMenteeInfo = async (
    legacyStaffId?: number | null
  ): Promise<{ isTrainingMentee: boolean; trainingMentorName: string | null }> => {
    const numericLegacyId = Number(legacyStaffId || 0);
    if (!Number.isInteger(numericLegacyId) || numericLegacyId <= 0) {
      return { isTrainingMentee: false, trainingMentorName: null };
    }
    try {
      const todayVn = getVietnamDateYmd();
      const todayPairs = await CvlTrainingMentorshipService.getActivePairsForRange(fastify, todayVn, todayVn).catch(
        () => []
      );
      const matched = todayPairs.find(
        (p) =>
          p.isActive &&
          p.outcome !== 'RETURNED_TO_CV' &&
          p.outcome !== 'GRADUATED' &&
          p.menteeLegacyStaffId === numericLegacyId
      );
      return {
        isTrainingMentee: Boolean(matched),
        trainingMentorName: matched?.mentorDisplayName ?? null,
      };
    } catch {
      return { isTrainingMentee: false, trainingMentorName: null };
    }
  };

  const buildAuthUser = async (staffMember: SafeAny, includeTimestamps = true) => {
    const [access, teamCodes, clientStoreId, trainingInfo] = await Promise.all([
      resolveGrowthAndOmiCallAccess(fastify, staffMember),
      TeamService.getActiveTeamCodesForStaff(fastify, staffMember.id, staffMember.legacyStaffId),
      resolveLegacyClientStoreId(staffMember.legacyStaffId),
      resolveActiveTrainingMenteeInfo(staffMember.legacyStaffId),
    ]);
    return {
      user: {
        id: staffMember.id,
        username: staffMember.username,
        displayName: staffMember.displayName,
        role: staffMember.role as SafeAny,
        isActive: staffMember.isActive,
        avatarUrl: staffMember.avatarUrl,
        legacyStaffId: staffMember.legacyStaffId,
        clientStoreId,
        omicallAutoInit: staffMember.omicallAutoInit,
        isGrowthMember: access.isGrowthMember,
        canAccessOmiCall: access.canAccessOmiCall,
        omicallEnabled: access.omicallEnabled,
        omicallHotlineMode: access.omicallHotlineMode,
        omicallAccessMode: access.omicallAccessMode,
        omicallPoolGroup: access.omicallPoolGroup,
        teamCodes,
        isTrainingMentee: trainingInfo.isTrainingMentee,
        trainingMentorName: trainingInfo.trainingMentorName,
        createdAt: staffMember.createdAt.toISOString(),
        ...(includeTimestamps
          ? {
              lastLoginAt: staffMember.lastLoginAt ? staffMember.lastLoginAt.toISOString() : null,
              lastActiveAt: staffMember.lastActiveAt ? staffMember.lastActiveAt.toISOString() : null,
            }
          : {}),
      },
      resolvedOmicallAutoInit: await resolveOmicallAutoInit(fastify, staffMember),
    };
  };

  // GET /api/auth/dev-directory (Local Dev Only)
  if (process.env.NODE_ENV !== 'production') {
    fastify.get(
      '/auth/dev-directory',
      {
        schema: {
          tags: ['Auth'],
          summary: 'List active staff directory for local dev mock login',
        },
      },
      async (_request, reply) => {
        try {
          const staffs = await fastify.prisma.crm.crmStaff.findMany({
            where: { isActive: true },
            select: {
              id: true,
              username: true,
              displayName: true,
              role: true,
              email: true,
              avatarUrl: true,
              legacyStaffId: true,
            },
            orderBy: [{ role: 'asc' }, { displayName: 'asc' }],
          });

          return reply.send({ staffs });
        } catch (error: SafeAny) {
          fastify.log.error(error, 'Failed to fetch dev directory:');
          return reply.status(500).send({
            error: 'Internal Server Error',
            message: 'Failed to fetch dev directory',
          });
        }
      }
    );
  }

  // POST /api/auth/login
  fastify.post(
    '/auth/login',
    {
      schema: {
        tags: ['Auth'],
        summary: 'User login with username and password',
        body: {
          type: 'object',
          required: ['username'],
          properties: {
            username: { type: 'string', minLength: 1 },
            password: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const { username, password } = request.body as LoginRequest;

      if (!username) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: 'Username is required',
        });
      }

      try {
        // Find staff in CRM DB by username or email
        let staff = await fastify.prisma.crm.crmStaff.findUnique({
          where: { username },
        });

        if (!staff) {
          staff = await fastify.prisma.crm.crmStaff.findFirst({
            where: { email: username },
          });
        }

        if (!staff || !staff.isActive) {
          return reply.status(401).send({
            error: 'Unauthorized',
            message: 'Invalid username or password',
          });
        }

        const isSuperAdmin =
          isSuperAdminRole(staff.role) ||
          isCanonicalSuperAdminIdentity({ username: staff.username, email: staff.email });

        // On local dev: non-superadmin accounts require no password, superadmin requires 3264 (or real password)
        if (process.env.NODE_ENV !== 'production') {
          if (isSuperAdmin) {
            const isDevPassValid = password === '3264';
            const isRealPassValid =
              staff.passwordHash && password ? await bcrypt.compare(password, staff.passwordHash) : false;
            if (!isDevPassValid && !isRealPassValid) {
              return reply.status(401).send({
                error: 'Unauthorized',
                message: 'Mật khẩu Super Admin không đúng',
              });
            }
          } else {
            // Local dev mock: non-superadmin accounts bypass password check
          }
        } else {
          if (!password) {
            return reply.status(400).send({
              error: 'Bad Request',
              message: 'Username and password are required',
            });
          }
          const isPasswordValid = await bcrypt.compare(password, staff.passwordHash);
          if (!isPasswordValid) {
            return reply.status(401).send({
              error: 'Unauthorized',
              message: 'Invalid username or password',
            });
          }
        }

        const payload: JwtUserPayload = {
          id: staff.id,
          username: staff.username,
          displayName: staff.displayName,
          role: staff.role as SafeAny,
          email: staff.email || staff.username,
        };

        // Sign JWT
        const token = fastify.jwt.sign(payload, { expiresIn: '7d' });

        // Update lastLoginAt and lastActiveAt
        const now = new Date();
        const updatedStaff = await fastify.prisma.crm.crmStaff.update({
          where: { id: staff.id },
          data: { lastLoginAt: now, lastActiveAt: now },
        });

        const authPayload = await buildAuthUser(updatedStaff, true);
        const response: LoginResponse = {
          token,
          ...authPayload,
        };

        return response;
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Login error:');
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Something went wrong',
        });
      }
    }
  );

  // POST /api/auth/google
  fastify.post(
    '/auth/google',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Google OAuth login / Dev mock login',
        body: {
          type: 'object',
          properties: {
            credential: { type: 'string' },
            isMock: { type: 'boolean' },
            email: { type: 'string' },
            name: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const { credential, isMock, email: mockEmail, name: mockName } = request.body as SafeAny;

      if (!credential && !isMock) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: 'Google credential is required',
        });
      }

      try {
        let email: string;
        let name: string;
        let picture: string | null = null;

        if (isMock && process.env.NODE_ENV !== 'production') {
          email = mockEmail || 'danhdo@gmail.com';
          name = mockName || 'Danh Do (Mock Google)';
          picture = 'https://lh3.googleusercontent.com/a/default-user=s96-c';
        } else {
          const identity = await verifyGoogleCredential(credential);
          email = identity.email;
          name = identity.name;
          picture = identity.avatarUrl;
        }

        // A production database refresh can contain Danny's canonical account under
        // the historical `danhdo@gmail.com` username without the newer Wings Lashes
        // email. Resolve this BEFORE the generic lookup: an earlier local mock may
        // have created a second `danny.do@…` staff row with no reporter history.
        let staff =
          isMock && process.env.NODE_ENV !== 'production' && isCanonicalSuperAdminIdentity({ email })
            ? await fastify.prisma.crm.crmStaff.findFirst({
                where: { OR: [{ username: 'danhdo@gmail.com' }, { email: 'danhdo@gmail.com' }] },
              })
            : null;

        // Find staff in CRM DB
        if (!staff) {
          staff = await fastify.prisma.crm.crmStaff.findUnique({
            where: { username: email },
          });
        }

        if (!staff) {
          // Try to match email prefix (e.g., "bichphuong" from "bichphuong@gmail.com")
          const emailPrefix = email.split('@')[0];
          staff = await fastify.prisma.crm.crmStaff.findUnique({
            where: { username: emailPrefix },
          });
        }

        if (!staff) {
          // Try to match by the email field
          staff = await fastify.prisma.crm.crmStaff.findFirst({
            where: { email: email },
          });
        }

        if (!staff) {
          const isWingsLashes = email.endsWith('@wingslashes.com');
          const isDanny = isCanonicalSuperAdminIdentity({ username: email, email });

          // Auto-create for admin or @wingslashes.com domain
          if (email === 'danhdo@gmail.com' || isWingsLashes) {
            const passwordHash = await bcrypt.hash(Math.random().toString(36), 10);
            staff = await fastify.prisma.crm.crmStaff.create({
              data: {
                username: email,
                displayName: name,
                role: isDanny ? 'super_admin' : 'telesales',
                passwordHash,
                isActive: true,
                email: email,
                avatarUrl: picture,
              },
            });
          } else {
            return reply.status(403).send({
              error: 'Forbidden',
              message: `Email ${email} không có quyền truy cập Wings Lashes CRM. Vui lòng liên hệ Admin.`,
            });
          }
        } else {
          // Keep Danny Do's canonical account at the explicit Super Admin role.
          const shouldPromoteToSuperAdmin = isCanonicalSuperAdminIdentity({
            username: staff.username,
            email: staff.email || email,
          });
          if (
            (picture && staff.avatarUrl !== picture) ||
            (shouldPromoteToSuperAdmin && !isSuperAdminRole(staff.role))
          ) {
            staff = await fastify.prisma.crm.crmStaff.update({
              where: { id: staff.id },
              data: {
                ...(picture && staff.avatarUrl !== picture ? { avatarUrl: picture } : {}),
                ...(shouldPromoteToSuperAdmin && !isSuperAdminRole(staff.role) ? { role: 'super_admin' } : {}),
              },
            });
          }
        }

        if (!staff.isActive) {
          return reply.status(401).send({
            error: 'Unauthorized',
            message: 'Tài khoản đã bị khóa',
          });
        }

        const payload: JwtUserPayload = {
          id: staff.id,
          username: staff.username,
          displayName: staff.displayName,
          role: staff.role as SafeAny,
          email: staff.email || staff.username,
        };

        // Sign JWT
        const token = fastify.jwt.sign(payload, { expiresIn: '7d' });

        // Update lastLoginAt and lastActiveAt
        const now = new Date();
        const updatedStaff = await fastify.prisma.crm.crmStaff.update({
          where: { id: staff.id },
          data: { lastLoginAt: now, lastActiveAt: now },
        });

        const authPayload = await buildAuthUser(updatedStaff, true);
        const response: LoginResponse = {
          token,
          ...authPayload,
        };

        return response;
      } catch (error: SafeAny) {
        if (error instanceof GoogleIdentityError) {
          return reply.status(error.statusCode).send({
            error: error.name,
            message: error.message,
          });
        }
        fastify.log.error(error as Error, 'Google login error:');
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Something went wrong',
        });
      }
    }
  );

  // GET /api/auth/me
  fastify.get(
    '/auth/me',
    {
      preHandler: [requireAuth],
      schema: {
        tags: ['Auth'],
        summary: 'Get current authenticated user profile',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const user = request.user as JwtUserPayload;

      try {
        const staff = await fastify.prisma.crm.crmStaff.findUnique({
          where: { id: user.id },
        });

        if (!staff || !staff.isActive) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'User not found or inactive',
          });
        }

        return await buildAuthUser(staff, true);
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Get profile error:');
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Failed to retrieve profile',
        });
      }
    }
  );

  // GET /api/auth/impersonate/targets
  fastify.get('/auth/impersonate/targets', { preHandler: [requireAuth] }, async (request, reply) => {
    const currentUser = request.user as JwtUserPayload;
    if (currentUser.impersonatorId) {
      return reply
        .status(403)
        .send({ error: 'Forbidden', message: 'Hãy dùng phiên quản trị gốc để lấy danh sách nhân viên giả lập.' });
    }
    try {
      const actorStaff = await fastify.prisma.crm.crmStaff.findUnique({ where: { id: currentUser.id } });
      if (!actorStaff || !actorStaff.isActive || !isAdminOrSuperAdminRole(actorStaff.role)) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'Quyền truy cập bị từ chối. Chỉ Admin mới có thể thực hiện chức năng này.',
        });
      }
      const targets = await listImpersonationTargets(fastify, actorStaff);
      return { targets };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'List impersonation targets error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Không thể tải danh sách nhân viên' });
    }
  });

  // POST /api/auth/impersonate
  fastify.post(
    '/auth/impersonate',
    {
      preHandler: [requireAuth],
      schema: {
        tags: ['Auth'],
        summary: 'Switch into an active staff account for support',
        security: [{ bearerAuth: [] }],
        body: {
          type: 'object',
          required: ['userId'],
          properties: {
            userId: { type: 'integer' },
          },
        },
      },
    },
    async (request, reply) => {
      const currentUser = request.user as JwtUserPayload;
      const { userId } = request.body as { userId: number };

      if (!userId) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: 'Yêu cầu Target userId',
        });
      }

      try {
        // Re-read the actor from the database. This makes a newly promoted
        // Super Admin effective immediately even if their browser still has an
        // older Admin JWT.
        const [actorStaff, targetStaff] = await Promise.all([
          fastify.prisma.crm.crmStaff.findUnique({ where: { id: currentUser.id } }),
          fastify.prisma.crm.crmStaff.findUnique({ where: { id: userId } }),
        ]);

        const decision = evaluateImpersonationPolicy({
          actor: actorStaff,
          target: targetStaff,
          isAlreadyImpersonating: Boolean(currentUser.impersonatorId),
        });
        if (!decision.allowed) {
          const errorByStatus = {
            400: 'Bad Request',
            401: 'Unauthorized',
            403: 'Forbidden',
            404: 'Not Found',
            409: 'Conflict',
          } as const;
          return reply.status(decision.statusCode).send({
            error: errorByStatus[decision.statusCode],
            message: decision.message,
          });
        }

        // The policy guarantees both records are present and active here.
        if (!actorStaff || !targetStaff) {
          return reply.status(404).send({ error: 'Not Found', message: 'Không tìm thấy tài khoản.' });
        }

        const issuedAt = new Date();
        const expiresAt = new Date(issuedAt.getTime() + IMPERSONATION_SESSION_MINUTES * 60 * 1000);
        const audit = await fastify.prisma.crm.crmImpersonationAudit.create({
          data: {
            actorStaffId: actorStaff.id,
            targetStaffId: targetStaff.id,
            actorUsername: actorStaff.username,
            actorDisplayName: actorStaff.displayName,
            targetUsername: targetStaff.username,
            targetDisplayName: targetStaff.displayName,
            expiresAt,
          },
        });

        const payload: JwtUserPayload = {
          id: targetStaff.id,
          username: targetStaff.username,
          displayName: targetStaff.displayName,
          role: targetStaff.role as SafeAny,
          email: targetStaff.email || targetStaff.username,
          impersonatorId: actorStaff.id,
          impersonatorUsername: actorStaff.username,
          impersonationAuditId: audit.id,
        };

        const token = fastify.jwt.sign(payload, { expiresIn: `${IMPERSONATION_SESSION_MINUTES}m` });

        const authPayload = await buildAuthUser(targetStaff, false);
        return {
          token,
          ...authPayload,
          // Force OmiCall auto-init off while impersonating so debug sessions never hijack target staff SIP calls.
          resolvedOmicallAutoInit: false,
          impersonation: {
            auditId: audit.id,
            expiresAt: expiresAt.toISOString(),
          },
        };
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Impersonation error:');
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Đăng nhập giả lập thất bại',
        });
      }
    }
  );

  // POST /api/auth/impersonate/exit
  fastify.post(
    '/auth/impersonate/exit',
    {
      preHandler: [requireAuth],
      schema: {
        tags: ['Auth'],
        summary: 'Record a return from an account-switch session',
        security: [{ bearerAuth: [] }],
        body: {
          type: 'object',
          required: ['auditId'],
          properties: {
            auditId: { type: 'integer' },
          },
        },
      },
    },
    async (request, reply) => {
      const currentUser = request.user as JwtUserPayload;
      const { auditId } = request.body as { auditId: number };

      if (!auditId) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Yêu cầu auditId.' });
      }

      try {
        const updated = await fastify.prisma.crm.crmImpersonationAudit.updateMany({
          where: {
            id: auditId,
            actorStaffId: currentUser.id,
            endedAt: null,
          },
          data: { endedAt: new Date() },
        });

        return { success: updated.count > 0 };
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Impersonation exit audit error:');
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Không thể cập nhật lịch sử phiên giả lập.',
        });
      }
    }
  );
}
