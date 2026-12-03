import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  isCanonicalSuperAdminIdentity,
  isCskhRole,
  isSuperAdminRole,
  isTelesalesRole,
  OMICALL_SIP_POOL_GROUPS,
  validateVietnamDialpadPhone,
  type OmiCallOutboundHotlineMode,
  type OmiCallSipPoolGroup,
} from '@mos-lab/shared';
import { requireAuth, requireRole, type JwtUserPayload } from '../../../middlewares/auth.js';
import { encrypt } from '../../../utils/crypto.js';
import { TeamService } from '../../teams/team.service.js';
import { parseDialSourceValue, parsePositiveIntValue } from '../omicall-call-intent.service.js';
import {
  acquirePoolLease,
  countActiveSharedSlotsInGroup,
  forceReleasePoolSlot,
  getPoolGroupStatus,
  heartbeatPoolLease,
  inferDefaultPoolGroup,
  listPoolSlotsWithStatus,
  normalizeAccessMode,
  normalizePoolGroup,
  releasePoolLease,
} from '../omicall-sip-pool.service.js';

const VALID_HOTLINE_MODES = new Set<string>(['ROTATE', '0967525290', '0968900390', 'AUTO']);

function normalizeHotlineMode(raw?: string | null): OmiCallOutboundHotlineMode {
  const value = String(raw || '').trim();
  return (VALID_HOTLINE_MODES.has(value) ? value : 'ROTATE') as OmiCallOutboundHotlineMode;
}

function parseJsonBodySafely(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

async function resolveCallerPoolContext(
  fastify: FastifyInstance,
  user: JwtUserPayload
): Promise<
  | { kind: 'forbidden'; message: string }
  | { kind: 'not_shared'; message: string }
  | { kind: 'ok'; poolGroup: OmiCallSipPoolGroup; outboundHotlineMode: OmiCallOutboundHotlineMode }
> {
  const isSuperAdmin =
    isSuperAdminRole(user.role) || isCanonicalSuperAdminIdentity({ username: user.username, email: user.email });
  const isAdmin = isAdminOrSuperAdminRole(user.role) || isSuperAdmin;
  const isEligibleCallingTeam =
    isTelesalesRole(user.role) ||
    isCskhRole(user.role) ||
    (await TeamService.isActiveCrmStaffMemberInDepartment(fastify, 'GROWTH', user.id));

  if (!isAdmin && !isEligibleCallingTeam) {
    return {
      kind: 'forbidden',
      message: 'Tài khoản không thuộc bộ phận Growth, Booking hoặc CSKH để sử dụng Pool OmiCall.',
    };
  }

  const [config, teamCodes] = await Promise.all([
    fastify.prisma.crm.crmOmicallConfig.findUnique({
      where: { staffId: user.id },
      select: {
        isEnabled: true,
        accessMode: true,
        poolGroup: true,
        outboundHotlineMode: true,
      },
    }),
    TeamService.getActiveTeamCodesForStaff(fastify, user.id),
  ]);

  const inferredGroup = inferDefaultPoolGroup({ role: user.role, teamCodes });
  const poolGroup = normalizePoolGroup(config?.poolGroup) || inferredGroup;

  if (!isAdmin) {
    if (!config || !config.isEnabled) {
      return {
        kind: 'forbidden',
        message: 'Tài khoản chưa được Admin cấp quyền gọi OmiCall.',
      };
    }
    if (normalizeAccessMode(config.accessMode) !== 'SHARED_POOL') {
      return {
        kind: 'not_shared',
        message: 'Tài khoản đang cấu hình máy lẻ cố định 1-1, không dùng Pool dùng chung.',
      };
    }
  } else if (config && normalizeAccessMode(config.accessMode) !== 'SHARED_POOL') {
    const adminPoolCount = await countActiveSharedSlotsInGroup(fastify, 'ADMIN');
    if (adminPoolCount === 0) {
      return {
        kind: 'not_shared',
        message: 'Tài khoản Admin đang dùng máy lẻ cố định 1-1.',
      };
    }
  }

  return {
    kind: 'ok',
    poolGroup,
    outboundHotlineMode: normalizeHotlineMode(config?.outboundHotlineMode),
  };
}

export function registerOmicallPoolRoutes(fastify: FastifyInstance): void {
  // GET /api/omicall/pool/admin
  fastify.get('/omicall/pool/admin', { preHandler: [requireAuth, requireRole(['admin'])] }, async (_request, reply) => {
    try {
      const [slots, telesalesStatus, cskhStatus, adminStatus] = await Promise.all([
        listPoolSlotsWithStatus(fastify),
        getPoolGroupStatus(fastify, 'TELESALES_POOL'),
        getPoolGroupStatus(fastify, 'CSKH'),
        getPoolGroupStatus(fastify, 'ADMIN'),
      ]);

      return {
        slots,
        groups: OMICALL_SIP_POOL_GROUPS,
        summaryByGroup: {
          TELESALES_POOL: telesalesStatus,
          CSKH: cskhStatus,
          ADMIN: adminStatus,
        },
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Get OmiCall SIP pool admin error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // POST /api/omicall/pool/admin
  fastify.post('/omicall/pool/admin', { preHandler: [requireAuth, requireRole(['admin'])] }, async (request, reply) => {
    const body = (request.body || {}) as {
      id?: number;
      extension?: string;
      sipPassword?: string;
      phoneNumber?: string | null;
      poolGroup?: string;
      allocationMode?: string;
      dedicatedStaffId?: number | null;
      isActive?: boolean;
    };

    const trimmedExt = String(body.extension || '').trim();
    if (!trimmedExt || !/^[0-9]{2,20}$/.test(trimmedExt)) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'Mã máy lẻ (extension) phải gồm các chữ số (2-20 ký tự).',
      });
    }

    const poolGroup = normalizePoolGroup(body.poolGroup) || 'TELESALES_POOL';
    const allocationMode = normalizeAccessMode(body.allocationMode || 'SHARED_POOL');
    const cleanPhone = body.phoneNumber ? String(body.phoneNumber).trim() || null : null;
    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;
    const dedicatedStaffId =
      allocationMode === 'DEDICATED' && body.dedicatedStaffId ? Number(body.dedicatedStaffId) : null;

    try {
      const existing = body.id
        ? await fastify.prisma.crm.crmOmicallSipPool.findUnique({ where: { id: Number(body.id) } })
        : await fastify.prisma.crm.crmOmicallSipPool.findUnique({ where: { extension: trimmedExt } });

      if (existing && existing.extension !== trimmedExt) {
        const dup = await fastify.prisma.crm.crmOmicallSipPool.findUnique({
          where: { extension: trimmedExt },
          select: { id: true },
        });
        if (dup && dup.id !== existing.id) {
          return reply.status(409).send({
            error: 'Conflict',
            message: `Máy lẻ ${trimmedExt} đã tồn tại trong Pool SIP.`,
          });
        }
      }

      const rawPassword = body.sipPassword ? String(body.sipPassword).trim() : '';
      if (!existing && !rawPassword) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: 'Vui lòng nhập mật khẩu SIP WebRTC khi thêm máy lẻ mới vào Pool.',
        });
      }

      const encryptedPassword = rawPassword ? encrypt(rawPassword) : undefined;
      const switchingToDedicated = allocationMode === 'DEDICATED' || !isActive;

      let saved;
      if (existing) {
        saved = await fastify.prisma.crm.crmOmicallSipPool.update({
          where: { id: existing.id },
          data: {
            extension: trimmedExt,
            ...(encryptedPassword !== undefined ? { sipPassword: encryptedPassword } : {}),
            phoneNumber: cleanPhone,
            poolGroup,
            allocationMode,
            dedicatedStaffId,
            isActive,
            ...(switchingToDedicated
              ? {
                  leasedByStaffId: null,
                  leaseToken: null,
                  leasedAt: null,
                  leaseExpiresAt: null,
                  lastCallUuid: null,
                }
              : {}),
          },
        });
      } else {
        saved = await fastify.prisma.crm.crmOmicallSipPool.create({
          data: {
            extension: trimmedExt,
            sipPassword: encryptedPassword!,
            phoneNumber: cleanPhone,
            poolGroup,
            allocationMode,
            dedicatedStaffId,
            isActive,
          },
        });
      }

      return {
        id: saved.id,
        extension: saved.extension,
        phoneNumber: saved.phoneNumber,
        hasSipPassword: Boolean(saved.sipPassword),
        poolGroup: saved.poolGroup,
        allocationMode: saved.allocationMode,
        dedicatedStaffId: saved.dedicatedStaffId,
        isActive: saved.isActive,
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Upsert OmiCall SIP pool slot error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // DELETE /api/omicall/pool/admin/:id
  fastify.delete(
    '/omicall/pool/admin/:id',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const slotId = parseInt(id, 10);
      if (isNaN(slotId)) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Invalid slot id' });
      }

      try {
        await fastify.prisma.crm.crmOmicallSipLeaseLog
          .updateMany({
            where: { poolSlotId: slotId, releasedAt: null },
            data: { releasedAt: new Date(), releaseReason: 'admin_deleted' },
          })
          .catch(() => {});
        await fastify.prisma.crm.crmOmicallSipPool.delete({ where: { id: slotId } });
        return { success: true };
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Delete OmiCall SIP pool slot error:');
        return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
      }
    }
  );

  // POST /api/omicall/pool/admin/:id/force-release
  fastify.post(
    '/omicall/pool/admin/:id/force-release',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const slotId = parseInt(id, 10);
      if (isNaN(slotId)) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Invalid slot id' });
      }
      try {
        const res = await forceReleasePoolSlot(fastify, slotId);
        return { success: res.released };
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Force release OmiCall SIP pool slot error:');
        return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
      }
    }
  );

  // GET /api/omicall/pool/status
  fastify.get('/omicall/pool/status', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    try {
      const ctx = await resolveCallerPoolContext(fastify, user);
      if (ctx.kind === 'forbidden') {
        return reply.status(403).send({ error: 'Forbidden', message: ctx.message });
      }
      if (ctx.kind === 'not_shared') {
        return reply.status(400).send({ error: 'Bad Request', message: ctx.message });
      }
      return await getPoolGroupStatus(fastify, ctx.poolGroup);
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Get OmiCall pool status error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // POST /api/omicall/pool/acquire
  fastify.post('/omicall/pool/acquire', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const body = parseJsonBodySafely(request.body);
    let customerPhone = typeof body.phone === 'string' ? body.phone.trim() || null : null;
    const dialSource = parseDialSourceValue(body.dialSource);
    const legacyUserId = parsePositiveIntValue(body.legacyUserId);

    if ((dialSource === 'DIALPAD' || dialSource === 'ALTERNATE_PHONE') && customerPhone) {
      const validation = validateVietnamDialpadPhone(customerPhone);
      if (!validation.valid) {
        return reply.status(400).send({
          error: 'Bad Request',
          code: validation.code || 'INVALID_PHONE',
          message: validation.reason || 'Số điện thoại không hợp lệ.',
        });
      }
      customerPhone = validation.normalized;
    }

    try {
      const ctx = await resolveCallerPoolContext(fastify, user);
      if (ctx.kind === 'forbidden') {
        return reply.status(403).send({ error: 'Forbidden', message: ctx.message });
      }
      if (ctx.kind === 'not_shared') {
        return reply.status(400).send({ error: 'Bad Request', message: ctx.message });
      }

      const result = await acquirePoolLease(fastify, {
        staffId: user.id,
        poolGroup: ctx.poolGroup,
        customerPhone,
        legacyUserId,
        dialSource,
        outboundHotlineMode: ctx.outboundHotlineMode,
      });

      if (result.kind === 'no_slots') {
        return reply.status(400).send({
          error: 'Bad Request',
          code: 'POOL_NO_SLOTS',
          message: `Nhóm ${ctx.poolGroup} chưa được cấu hình máy lẻ SIP hoạt động trong Pool.`,
        });
      }

      if (result.kind === 'exhausted') {
        return reply.status(409).send({
          error: 'Conflict',
          code: 'POOL_EXHAUSTED',
          message: `Tất cả ${result.status.busySlots}/${result.status.totalSlots} đường dây OmiCall (${ctx.poolGroup}) đang có người gọi. Vui lòng chờ đường dây trống.`,
          status: result.status,
        });
      }

      return result.lease;
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Acquire OmiCall pool lease error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // POST /api/omicall/pool/heartbeat
  fastify.post('/omicall/pool/heartbeat', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const body = parseJsonBodySafely(request.body);
    const leaseToken = typeof body.leaseToken === 'string' ? body.leaseToken.trim() : '';
    const callUuid = typeof body.callUuid === 'string' ? body.callUuid : null;
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone : null;

    if (!leaseToken) {
      return reply.status(400).send({ error: 'Bad Request', message: 'leaseToken is required' });
    }

    try {
      const res = await heartbeatPoolLease(fastify, {
        staffId: user.id,
        leaseToken,
        callUuid,
        customerPhone,
      });
      if (!res.ok) {
        return reply.status(409).send({
          error: 'Conflict',
          code: 'LEASE_EXPIRED',
          message: 'Phiên mượn máy lẻ OmiCall đã hết hạn hoặc đã bị thu hồi.',
        });
      }
      return res;
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Heartbeat OmiCall pool lease error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // POST /api/omicall/pool/release
  fastify.post('/omicall/pool/release', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const body = parseJsonBodySafely(request.body);
    const leaseToken = typeof body.leaseToken === 'string' ? body.leaseToken.trim() : null;
    const reason = typeof body.reason === 'string' ? body.reason : 'client_release';

    try {
      return await releasePoolLease(fastify, {
        staffId: user.id,
        leaseToken,
        reason,
      });
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Release OmiCall pool lease error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });
}
