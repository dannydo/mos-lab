import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  isCanonicalSuperAdminIdentity,
  isCskhRole,
  isSuperAdminRole,
  isTelesalesRole,
  OMICALL_TEAM_CALL_HOTLINES,
  type OmiCallOutboundHotlineMode,
} from '@mos-lab/shared';
import { requireAuth, requireRole, type JwtUserPayload } from '../../../middlewares/auth.js';
import { decrypt, encrypt } from '../../../utils/crypto.js';
import { TeamService } from '../../teams/team.service.js';

const VALID_HOTLINE_MODES = new Set<string>(['ROTATE', '0967525290', '0968900390', 'AUTO']);

function normalizeHotlineMode(raw?: string | null): OmiCallOutboundHotlineMode {
  const value = String(raw || '').trim();
  return (VALID_HOTLINE_MODES.has(value) ? value : 'ROTATE') as OmiCallOutboundHotlineMode;
}

type ResolvedSipConfigResult =
  | { kind: 'forbidden'; message: string }
  | { kind: 'not_found'; message: string }
  | {
      kind: 'ok';
      sipRealm: string;
      extension: string;
      phoneNumber: string;
      encryptedSipPassword: string | null;
      outboundHotlineMode: OmiCallOutboundHotlineMode;
    };

async function resolveSipConfigForUser(
  fastify: FastifyInstance,
  user: JwtUserPayload
): Promise<ResolvedSipConfigResult> {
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
      message: 'Tài khoản không thuộc bộ phận Growth, Booking hoặc CSKH để truy cập OmiCall',
    };
  }

  let config = await fastify.prisma.crm.crmOmicallConfig.findUnique({
    where: { staffId: user.id },
    select: {
      extension: true,
      phoneNumber: true,
      sipPassword: true,
      isEnabled: true,
      outboundHotlineMode: true,
    },
  });

  if (!isAdmin) {
    if (!config || !config.isEnabled || !config.extension || !config.sipPassword) {
      return {
        kind: 'forbidden',
        message: 'Tài khoản chưa được Admin bật quyền gọi OmiCall hoặc chưa được gán máy lẻ.',
      };
    }
  }

  if (!config && isSuperAdmin) {
    const superAdmins = await fastify.prisma.crm.crmStaff.findMany({
      where: { isActive: true, role: 'super_admin' },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const superAdminIds = superAdmins.map((s) => s.id);
    if (superAdminIds.length > 0) {
      config = await fastify.prisma.crm.crmOmicallConfig.findFirst({
        where: { staffId: { in: superAdminIds }, sipPassword: { not: null } },
        orderBy: { staffId: 'asc' },
        select: {
          extension: true,
          phoneNumber: true,
          sipPassword: true,
          isEnabled: true,
          outboundHotlineMode: true,
        },
      });
    }
  }

  if (!config) {
    return { kind: 'not_found', message: 'No OmiCall configuration found for your account' };
  }

  return {
    kind: 'ok',
    sipRealm: process.env.OMICALL_SIP_DOMAIN || 'quangnguyen2',
    extension: config.extension,
    phoneNumber: config.phoneNumber || '',
    encryptedSipPassword: config.sipPassword || null,
    outboundHotlineMode: normalizeHotlineMode(config.outboundHotlineMode),
  };
}

export function registerOmicallConfigRoutes(fastify: FastifyInstance): void {
  // GET /api/omicall/config
  // Get all OmiCall configs merged with active staff list, team membership, and duplicate extension flags (Admin only)
  fastify.get('/omicall/config', { preHandler: [requireAuth, requireRole(['admin'])] }, async (_request, reply) => {
    try {
      // These independent reference reads are intentionally concurrent.
      const [staff, configs, teams, members] = await Promise.all([
        fastify.prisma.crm.crmStaff.findMany({
          where: { isActive: true },
          select: { id: true, displayName: true, username: true, role: true, legacyStaffId: true },
        }),
        fastify.prisma.crm.crmOmicallConfig.findMany({
          select: {
            id: true,
            staffId: true,
            extension: true,
            phoneNumber: true,
            sipPassword: true,
            isEnabled: true,
            outboundHotlineMode: true,
          },
        }),
        fastify.prisma.crm.crmTeam.findMany({
          select: { id: true, code: true },
        }),
        fastify.prisma.crm.crmTeamMember.findMany({
          where: { isActive: true },
          select: { teamId: true, crmStaffId: true, legacyStaffId: true },
        }),
      ]);

      const configMap = new Map(configs.map((c) => [c.staffId, c]));
      const teamCodeById = new Map(teams.map((t) => [t.id, t.code]));
      const legacyToStaffId = new Map<number, number>();
      const staffById = new Map(staff.map((s) => [s.id, s]));
      for (const s of staff) {
        if (s.legacyStaffId) legacyToStaffId.set(s.legacyStaffId, s.id);
      }

      const teamCodesByStaffId = new Map<number, string[]>();
      for (const m of members) {
        const sid = m.crmStaffId ?? (m.legacyStaffId ? legacyToStaffId.get(m.legacyStaffId) : undefined);
        const code = teamCodeById.get(m.teamId);
        if (!sid || !code) continue;
        const arr = teamCodesByStaffId.get(sid) || [];
        if (!arr.includes(code)) arr.push(code);
        teamCodesByStaffId.set(sid, arr);
      }

      // Detect active staff sharing the same SIP extension
      const extensionHolders = new Map<string, Array<{ staffId: number; displayName: string }>>();
      for (const s of staff) {
        const ext = configMap.get(s.id)?.extension?.trim();
        if (!ext) continue;
        const list = extensionHolders.get(ext) || [];
        list.push({ staffId: s.id, displayName: s.displayName });
        extensionHolders.set(ext, list);
      }

      const merged = staff.map((s) => {
        const config = configMap.get(s.id);
        const teamCodes = teamCodesByStaffId.get(s.id) || [];
        const isBkTelesales = teamCodes.includes('BK_TELESALES') || isTelesalesRole(s.role);
        const isCskhTeam = teamCodes.includes('BK_CS') || teamCodes.includes('BK_CONTROL') || isCskhRole(s.role);
        const ext = config?.extension?.trim() || null;
        const holders = ext ? extensionHolders.get(ext) || [] : [];
        const duplicateExtensionStaffNames = holders.filter((h) => h.staffId !== s.id).map((h) => h.displayName);

        return {
          id: config?.id || null,
          staffId: s.id,
          displayName: s.displayName,
          username: s.username,
          role: s.role,
          extension: ext,
          phoneNumber: config?.phoneNumber || null,
          hasSipPassword: !!config?.sipPassword,
          isEnabled: Boolean(config?.isEnabled),
          outboundHotlineMode: normalizeHotlineMode(config?.outboundHotlineMode),
          isBkTelesales,
          isCskhTeam,
          teamCodes,
          duplicateExtensionStaffNames,
        };
      });

      // Sort: BK Telesales first, then CSKH, then enabled staff, then alphabetical displayName
      merged.sort((a, b) => {
        if (a.isBkTelesales !== b.isBkTelesales) return a.isBkTelesales ? -1 : 1;
        if (a.isCskhTeam !== b.isCskhTeam) return a.isCskhTeam ? -1 : 1;
        if (a.isEnabled !== b.isEnabled) return a.isEnabled ? -1 : 1;
        return (staffById.get(a.staffId)?.displayName || '').localeCompare(
          staffById.get(b.staffId)?.displayName || '',
          'vi'
        );
      });

      return merged;
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Get OmiCall configs error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // POST /api/omicall/config
  // Add or update an OmiCall config (Admin only, enforces 1-to-1 extension uniqueness for new/changed assignments)
  fastify.post('/omicall/config', { preHandler: [requireAuth, requireRole(['admin'])] }, async (request, reply) => {
    const { staffId, extension, phoneNumber, sipPassword, isEnabled, outboundHotlineMode } = request.body as {
      staffId: number;
      extension: string;
      phoneNumber?: string | null;
      sipPassword?: string;
      isEnabled?: boolean;
      outboundHotlineMode?: string;
    };

    const trimmedExtension = String(extension || '').trim();
    if (!staffId || !trimmedExtension) {
      return reply.status(400).send({ error: 'Bad Request', message: 'staffId and extension are required' });
    }

    try {
      const existingSelf = await fastify.prisma.crm.crmOmicallConfig.findUnique({
        where: { staffId },
        select: { extension: true, sipPassword: true, isEnabled: true, outboundHotlineMode: true },
      });

      // Enforce 1-to-1 extension uniqueness when assigning a new or changed extension
      if (existingSelf?.extension !== trimmedExtension) {
        const conflictingConfigs = await fastify.prisma.crm.crmOmicallConfig.findMany({
          where: { extension: trimmedExtension, staffId: { not: staffId } },
          select: { staffId: true },
        });
        if (conflictingConfigs.length > 0) {
          const conflictingActiveStaff = await fastify.prisma.crm.crmStaff.findFirst({
            where: {
              id: { in: conflictingConfigs.map((c) => c.staffId) },
              isActive: true,
            },
            select: { displayName: true },
          });
          if (conflictingActiveStaff) {
            return reply.status(409).send({
              error: 'Conflict',
              message: `Máy lẻ ${trimmedExtension} đang được gán cho ${conflictingActiveStaff.displayName}. Mỗi nhân sự cần 1 máy lẻ riêng để tránh xung đột SIP.`,
            });
          }
        }
      }

      const encryptedPassword = sipPassword ? encrypt(sipPassword) : undefined;
      const nextIsEnabled = isEnabled !== undefined ? Boolean(isEnabled) : Boolean(existingSelf?.isEnabled);
      if (nextIsEnabled && !encryptedPassword && !existingSelf?.sipPassword) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: 'Vui lòng nhập mật khẩu SIP WebRTC trước khi bật quyền gọi OmiCall.',
        });
      }

      const nextHotlineMode =
        outboundHotlineMode !== undefined
          ? normalizeHotlineMode(outboundHotlineMode)
          : normalizeHotlineMode(existingSelf?.outboundHotlineMode);

      const cleanPhoneNumber = phoneNumber?.trim() || null;
      const updateData: SafeAny = {
        extension: trimmedExtension,
        phoneNumber: cleanPhoneNumber,
        isEnabled: nextIsEnabled,
        outboundHotlineMode: nextHotlineMode,
      };
      if (encryptedPassword !== undefined) {
        updateData.sipPassword = encryptedPassword;
      }

      const createData: SafeAny = {
        staffId,
        extension: trimmedExtension,
        phoneNumber: cleanPhoneNumber,
        sipPassword: encryptedPassword || null,
        isEnabled: nextIsEnabled,
        outboundHotlineMode: nextHotlineMode,
      };

      const config = await fastify.prisma.crm.crmOmicallConfig.upsert({
        where: { staffId },
        update: updateData,
        create: createData,
      });

      return {
        id: config.id,
        staffId: config.staffId,
        extension: config.extension,
        phoneNumber: config.phoneNumber,
        hasSipPassword: !!config.sipPassword,
        isEnabled: config.isEnabled,
        outboundHotlineMode: normalizeHotlineMode(config.outboundHotlineMode),
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Upsert OmiCall config error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // PATCH /api/omicall/config/:staffId/access
  // Quick toggle for per-staff manual OmiCall enablement & outbound hotline mode (Admin only)
  fastify.patch(
    '/omicall/config/:staffId/access',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const { staffId } = request.params as { staffId: string };
      const parsedStaffId = parseInt(staffId, 10);
      if (isNaN(parsedStaffId)) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Invalid staffId' });
      }

      const body = (request.body || {}) as { isEnabled?: boolean; outboundHotlineMode?: string };

      try {
        const existing = await fastify.prisma.crm.crmOmicallConfig.findUnique({
          where: { staffId: parsedStaffId },
          select: { id: true, extension: true, sipPassword: true, isEnabled: true, outboundHotlineMode: true },
        });

        if (!existing) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Cần gán mã máy lẻ và mật khẩu SIP trước khi bật quyền gọi OmiCall.',
          });
        }

        if (body.isEnabled === true && (!existing.extension || !existing.sipPassword)) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Nhân sự chưa có đủ mã máy lẻ và mật khẩu SIP WebRTC.',
          });
        }

        const updated = await fastify.prisma.crm.crmOmicallConfig.update({
          where: { staffId: parsedStaffId },
          data: {
            ...(body.isEnabled !== undefined ? { isEnabled: Boolean(body.isEnabled) } : {}),
            ...(body.outboundHotlineMode !== undefined
              ? { outboundHotlineMode: normalizeHotlineMode(body.outboundHotlineMode) }
              : {}),
          },
        });

        return {
          id: updated.id,
          staffId: updated.staffId,
          isEnabled: updated.isEnabled,
          outboundHotlineMode: normalizeHotlineMode(updated.outboundHotlineMode),
        };
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Update OmiCall access error:');
        return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
      }
    }
  );

  // GET /api/omicall/sip-config
  // Get decrypted SIP configuration for the currently logged-in Telesales/Staff (requireAuth)
  fastify.get('/omicall/sip-config', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    try {
      const resolved = await resolveSipConfigForUser(fastify, user);
      if (resolved.kind === 'forbidden') {
        return reply.status(403).send({ error: 'Forbidden', message: resolved.message });
      }
      if (resolved.kind === 'not_found') {
        return reply.status(404).send({ error: 'Not Found', message: resolved.message });
      }

      let decryptedPassword = '';
      if (resolved.encryptedSipPassword) {
        try {
          decryptedPassword = decrypt(resolved.encryptedSipPassword);
        } catch (err: SafeAny) {
          fastify.log.warn(
            err,
            `Failed to decrypt SIP password for staffId ${user.id}. Invalid key or corrupted data.`
          );
        }
      }

      return {
        sipRealm: resolved.sipRealm,
        sipUser: resolved.extension,
        sipPassword: decryptedPassword,
        phoneNumber: resolved.phoneNumber,
        outboundHotlineMode: resolved.outboundHotlineMode,
        teamCallHotlines: OMICALL_TEAM_CALL_HOTLINES,
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Get SIP config error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // DELETE /api/omicall/config/:staffId
  // Delete an OmiCall config (Admin only)
  fastify.delete(
    '/omicall/config/:staffId',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const { staffId } = request.params as { staffId: string };
      const parsedStaffId = parseInt(staffId, 10);

      if (isNaN(parsedStaffId)) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Invalid staffId' });
      }

      try {
        await fastify.prisma.crm.crmOmicallConfig.delete({
          where: { staffId: parsedStaffId },
        });
        return { success: true };
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Delete OmiCall config error:');
        return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
      }
    }
  );

  // GET /api/omicall/diagnostic
  // Real SIP gateway reachability & user SIP credential check (never exposes sipPassword)
  fastify.get('/omicall/diagnostic', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    try {
      const resolved = await resolveSipConfigForUser(fastify, user);
      if (resolved.kind === 'forbidden') {
        return reply.status(403).send({ error: 'Forbidden', message: resolved.message });
      }

      let hasSipCredentials = false;
      if (resolved.kind === 'ok' && resolved.extension && resolved.encryptedSipPassword) {
        try {
          hasSipCredentials = Boolean(decrypt(resolved.encryptedSipPassword));
        } catch {
          hasSipCredentials = false;
        }
      }

      let gatewayReachable = false;
      let gatewayHttpStatus: number | null = null;
      try {
        const gatewayRes = await fetch('https://sig.omicrm.com', {
          method: 'GET',
          signal: AbortSignal.timeout(5000),
        });
        gatewayHttpStatus = gatewayRes.status;
        // Nginx SIP WebSocket proxy returns 400/426 for plain HTTP GET when alive
        gatewayReachable = gatewayRes.status > 0 && gatewayRes.status < 500;
      } catch (err) {
        fastify.log.warn(err, 'OmiCall SIP gateway reachability check failed');
      }

      const apiKey = (process.env.OMICALL_API_KEY || '').trim();
      const apiKeyConfigured = Boolean(apiKey && apiKey !== 'mock_omicall_api_key_for_dev');
      const status = gatewayReachable && hasSipCredentials ? 'ok' : !hasSipCredentials ? 'not_configured' : 'degraded';

      return {
        status,
        gatewayReachable,
        gatewayHttpStatus,
        hasSipCredentials,
        sipRealm: resolved.kind === 'ok' ? resolved.sipRealm : process.env.OMICALL_SIP_DOMAIN || 'quangnguyen2',
        sipUser: resolved.kind === 'ok' ? resolved.extension : null,
        configuredHotline: resolved.kind === 'ok' ? resolved.phoneNumber || null : null,
        apiKeyConfigured,
        endpoint: 'wss://sig.omicrm.com',
        checkedAt: new Date().toISOString(),
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'OmiCall SIP diagnostic error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });
}
