import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  isCanonicalSuperAdminIdentity,
  isCskhRole,
  isSuperAdminRole,
  isTelesalesRole,
  type OmiCallAccessMode,
  type OmiCallOutboundHotlineMode,
  type OmiCallSipPoolGroup,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';
import { encrypt } from '../../utils/crypto.js';
import { TeamService } from '../teams/team.service.js';
import {
  countActiveSharedSlotsInGroup,
  inferDefaultPoolGroup,
  normalizeAccessMode,
  normalizePoolGroup,
} from './omicall-sip-pool.service.js';

const VALID_HOTLINE_MODES = new Set<string>(['ROTATE', '0967525290', '0968900390', 'AUTO']);

export function normalizeHotlineMode(raw?: string | null): OmiCallOutboundHotlineMode {
  const value = String(raw || '').trim();
  return (VALID_HOTLINE_MODES.has(value) ? value : 'ROTATE') as OmiCallOutboundHotlineMode;
}

export type ResolvedSipConfigResult =
  | { kind: 'forbidden'; message: string }
  | { kind: 'not_found'; message: string }
  | {
      kind: 'shared_pool';
      sipRealm: string;
      poolGroup: OmiCallSipPoolGroup;
      outboundHotlineMode: OmiCallOutboundHotlineMode;
    }
  | {
      kind: 'ok';
      sipRealm: string;
      extension: string;
      phoneNumber: string;
      encryptedSipPassword: string | null;
      outboundHotlineMode: OmiCallOutboundHotlineMode;
    };

export async function resolveSipConfigForUser(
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

  const [initialConfig, teamCodes] = await Promise.all([
    fastify.prisma.crm.crmOmicallConfig.findUnique({
      where: { staffId: user.id },
      select: {
        extension: true,
        phoneNumber: true,
        sipPassword: true,
        isEnabled: true,
        accessMode: true,
        poolGroup: true,
        outboundHotlineMode: true,
      },
    }),
    TeamService.getActiveTeamCodesForStaff(fastify, user.id),
  ]);
  let config = initialConfig;

  const sipRealm = process.env.OMICALL_SIP_DOMAIN || 'quangnguyen2';
  const inferredPoolGroup = inferDefaultPoolGroup({ role: user.role, teamCodes });

  if (config && normalizeAccessMode(config.accessMode) === 'SHARED_POOL') {
    if (!isAdmin && !config.isEnabled) {
      return {
        kind: 'forbidden',
        message: 'Tài khoản chưa được Admin bật quyền gọi OmiCall.',
      };
    }
    const poolGroup = normalizePoolGroup(config.poolGroup) || inferredPoolGroup;
    const poolSlots = await countActiveSharedSlotsInGroup(fastify, poolGroup);
    if (poolSlots === 0) {
      return {
        kind: 'not_found',
        message: `Nhóm ${poolGroup} chưa có máy lẻ SIP hoạt động trong Pool.`,
      };
    }
    return {
      kind: 'shared_pool',
      sipRealm,
      poolGroup,
      outboundHotlineMode: normalizeHotlineMode(config.outboundHotlineMode),
    };
  }

  if (!isAdmin) {
    if (!config || !config.isEnabled || !config.extension || !config.sipPassword) {
      return {
        kind: 'forbidden',
        message: 'Tài khoản chưa được Admin bật quyền gọi OmiCall hoặc chưa được gán máy lẻ.',
      };
    }
  }

  if (isAdmin && !config) {
    const adminPoolSlots = await countActiveSharedSlotsInGroup(fastify, 'ADMIN');
    if (adminPoolSlots > 0) {
      return {
        kind: 'shared_pool',
        sipRealm,
        poolGroup: 'ADMIN',
        outboundHotlineMode: 'ROTATE',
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
        where: { staffId: { in: superAdminIds }, sipPassword: { not: null }, extension: { not: null } },
        orderBy: { staffId: 'asc' },
        select: {
          extension: true,
          phoneNumber: true,
          sipPassword: true,
          isEnabled: true,
          accessMode: true,
          poolGroup: true,
          outboundHotlineMode: true,
        },
      });
    }
  }

  if (!config || !config.extension) {
    return { kind: 'not_found', message: 'No OmiCall configuration found for your account' };
  }

  return {
    kind: 'ok',
    sipRealm,
    extension: config.extension,
    phoneNumber: config.phoneNumber || '',
    encryptedSipPassword: config.sipPassword || null,
    outboundHotlineMode: normalizeHotlineMode(config.outboundHotlineMode),
  };
}

export async function listMergedOmicallConfigs(fastify: FastifyInstance) {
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
        accessMode: true,
        poolGroup: true,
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

  // Detect active staff sharing the same DEDICATED SIP extension
  const extensionHolders = new Map<string, Array<{ staffId: number; displayName: string }>>();
  for (const s of staff) {
    const cfg = configMap.get(s.id);
    if (normalizeAccessMode(cfg?.accessMode) !== 'DEDICATED') continue;
    const ext = cfg?.extension?.trim();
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
    const accessMode: OmiCallAccessMode = normalizeAccessMode(config?.accessMode);
    const poolGroup = normalizePoolGroup(config?.poolGroup) || inferDefaultPoolGroup({ role: s.role, teamCodes });
    const ext = accessMode === 'SHARED_POOL' ? null : config?.extension?.trim() || null;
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
      accessMode,
      poolGroup,
      outboundHotlineMode: normalizeHotlineMode(config?.outboundHotlineMode),
      isBkTelesales,
      isCskhTeam,
      teamCodes,
      duplicateExtensionStaffNames,
    };
  });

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
}

export type ServiceMutationResult<T> =
  { kind: 'ok'; data: T } | { kind: 'bad_request'; message: string } | { kind: 'conflict'; message: string };

export async function upsertOmicallStaffConfig(
  fastify: FastifyInstance,
  body: {
    staffId: number;
    extension?: string | null;
    phoneNumber?: string | null;
    sipPassword?: string;
    isEnabled?: boolean;
    outboundHotlineMode?: string;
    accessMode?: string;
    poolGroup?: string | null;
  }
): Promise<ServiceMutationResult<Record<string, unknown>>> {
  const { staffId, extension, phoneNumber, sipPassword, isEnabled, outboundHotlineMode, accessMode, poolGroup } = body;
  const [existingSelf, staffMember, teamCodes] = await Promise.all([
    fastify.prisma.crm.crmOmicallConfig.findUnique({
      where: { staffId },
      select: {
        extension: true,
        sipPassword: true,
        isEnabled: true,
        accessMode: true,
        poolGroup: true,
        outboundHotlineMode: true,
      },
    }),
    fastify.prisma.crm.crmStaff.findUnique({
      where: { id: staffId },
      select: { id: true, role: true },
    }),
    TeamService.getActiveTeamCodesForStaff(fastify, staffId),
  ]);

  const nextAccessMode = normalizeAccessMode(accessMode ?? existingSelf?.accessMode);
  const nextPoolGroup =
    normalizePoolGroup(poolGroup) ||
    normalizePoolGroup(existingSelf?.poolGroup) ||
    inferDefaultPoolGroup({ role: staffMember?.role, teamCodes });
  const nextIsEnabled = isEnabled !== undefined ? Boolean(isEnabled) : Boolean(existingSelf?.isEnabled);
  const nextHotlineMode =
    outboundHotlineMode !== undefined
      ? normalizeHotlineMode(outboundHotlineMode)
      : normalizeHotlineMode(existingSelf?.outboundHotlineMode);
  const cleanPhoneNumber = phoneNumber?.trim() || null;

  if (nextAccessMode === 'SHARED_POOL') {
    if (nextIsEnabled) {
      const activeSlots = await countActiveSharedSlotsInGroup(fastify, nextPoolGroup);
      if (activeSlots === 0) {
        return {
          kind: 'bad_request',
          message: `Nhóm ${nextPoolGroup} chưa có máy lẻ SIP trong Kho Pool. Vui lòng thêm ít nhất 1 SIP trước khi bật.`,
        };
      }
    }

    const config = await fastify.prisma.crm.crmOmicallConfig.upsert({
      where: { staffId },
      update: {
        extension: null,
        phoneNumber: cleanPhoneNumber,
        isEnabled: nextIsEnabled,
        accessMode: 'SHARED_POOL',
        poolGroup: nextPoolGroup,
        outboundHotlineMode: nextHotlineMode,
      },
      create: {
        staffId,
        extension: null,
        phoneNumber: cleanPhoneNumber,
        sipPassword: null,
        isEnabled: nextIsEnabled,
        accessMode: 'SHARED_POOL',
        poolGroup: nextPoolGroup,
        outboundHotlineMode: nextHotlineMode,
      },
    });

    return {
      kind: 'ok',
      data: {
        id: config.id,
        staffId: config.staffId,
        extension: config.extension,
        phoneNumber: config.phoneNumber,
        hasSipPassword: !!config.sipPassword,
        isEnabled: config.isEnabled,
        accessMode: normalizeAccessMode(config.accessMode),
        poolGroup: normalizePoolGroup(config.poolGroup) || nextPoolGroup,
        outboundHotlineMode: normalizeHotlineMode(config.outboundHotlineMode),
      },
    };
  }

  const trimmedExtension = String(extension || '').trim();
  if (!trimmedExtension) {
    return {
      kind: 'bad_request',
      message: 'Vui lòng nhập mã máy lẻ extension khi chọn chế độ 1-1 cố định.',
    };
  }

  if (existingSelf?.extension !== trimmedExtension || normalizeAccessMode(existingSelf?.accessMode) !== 'DEDICATED') {
    const conflictingConfigs = await fastify.prisma.crm.crmOmicallConfig.findMany({
      where: { extension: trimmedExtension, accessMode: 'DEDICATED', staffId: { not: staffId } },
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
        return {
          kind: 'conflict',
          message: `Máy lẻ ${trimmedExtension} đang được gán cho ${conflictingActiveStaff.displayName}. Mỗi nhân sự 1-1 cần 1 máy lẻ riêng để tránh xung đột SIP.`,
        };
      }
    }
  }

  const encryptedPassword = sipPassword ? encrypt(sipPassword) : undefined;
  if (nextIsEnabled && !encryptedPassword && !existingSelf?.sipPassword) {
    return {
      kind: 'bad_request',
      message: 'Vui lòng nhập mật khẩu SIP WebRTC trước khi bật quyền gọi OmiCall.',
    };
  }

  const updateData: SafeAny = {
    extension: trimmedExtension,
    phoneNumber: cleanPhoneNumber,
    isEnabled: nextIsEnabled,
    accessMode: 'DEDICATED',
    poolGroup: nextPoolGroup,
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
    accessMode: 'DEDICATED',
    poolGroup: nextPoolGroup,
    outboundHotlineMode: nextHotlineMode,
  };

  const config = await fastify.prisma.crm.crmOmicallConfig.upsert({
    where: { staffId },
    update: updateData,
    create: createData,
  });

  return {
    kind: 'ok',
    data: {
      id: config.id,
      staffId: config.staffId,
      extension: config.extension,
      phoneNumber: config.phoneNumber,
      hasSipPassword: !!config.sipPassword,
      isEnabled: config.isEnabled,
      accessMode: normalizeAccessMode(config.accessMode),
      poolGroup: normalizePoolGroup(config.poolGroup) || nextPoolGroup,
      outboundHotlineMode: normalizeHotlineMode(config.outboundHotlineMode),
    },
  };
}

export async function updateOmicallStaffAccess(
  fastify: FastifyInstance,
  parsedStaffId: number,
  body: {
    isEnabled?: boolean;
    outboundHotlineMode?: string;
    accessMode?: string;
    poolGroup?: string | null;
  }
): Promise<ServiceMutationResult<Record<string, unknown>>> {
  const [existing, staffMember, teamCodes] = await Promise.all([
    fastify.prisma.crm.crmOmicallConfig.findUnique({
      where: { staffId: parsedStaffId },
      select: {
        id: true,
        extension: true,
        sipPassword: true,
        isEnabled: true,
        accessMode: true,
        poolGroup: true,
        outboundHotlineMode: true,
      },
    }),
    fastify.prisma.crm.crmStaff.findUnique({
      where: { id: parsedStaffId },
      select: { id: true, role: true },
    }),
    TeamService.getActiveTeamCodesForStaff(fastify, parsedStaffId),
  ]);

  const inferredGroup = inferDefaultPoolGroup({ role: staffMember?.role, teamCodes });
  const targetPoolGroup =
    normalizePoolGroup(body.poolGroup) || normalizePoolGroup(existing?.poolGroup) || inferredGroup;

  const targetAccessMode = body.accessMode
    ? normalizeAccessMode(body.accessMode)
    : existing
      ? normalizeAccessMode(existing.accessMode)
      : 'SHARED_POOL';

  if (targetAccessMode === 'SHARED_POOL') {
    if (body.isEnabled === true) {
      const activeSlots = await countActiveSharedSlotsInGroup(fastify, targetPoolGroup);
      if (activeSlots === 0) {
        return {
          kind: 'bad_request',
          message: `Nhóm ${targetPoolGroup} chưa có SIP trong Kho Pool. Hãy thêm SIP vào Pool hoặc gán máy lẻ 1-1.`,
        };
      }
    }

    const upserted = await fastify.prisma.crm.crmOmicallConfig.upsert({
      where: { staffId: parsedStaffId },
      update: {
        accessMode: 'SHARED_POOL',
        poolGroup: targetPoolGroup,
        ...(body.isEnabled !== undefined ? { isEnabled: Boolean(body.isEnabled) } : {}),
        ...(body.outboundHotlineMode !== undefined
          ? { outboundHotlineMode: normalizeHotlineMode(body.outboundHotlineMode) }
          : {}),
      },
      create: {
        staffId: parsedStaffId,
        extension: null,
        sipPassword: null,
        isEnabled: Boolean(body.isEnabled),
        accessMode: 'SHARED_POOL',
        poolGroup: targetPoolGroup,
        outboundHotlineMode: normalizeHotlineMode(body.outboundHotlineMode),
      },
    });

    return {
      kind: 'ok',
      data: {
        id: upserted.id,
        staffId: upserted.staffId,
        isEnabled: upserted.isEnabled,
        accessMode: normalizeAccessMode(upserted.accessMode),
        poolGroup: normalizePoolGroup(upserted.poolGroup) || targetPoolGroup,
        outboundHotlineMode: normalizeHotlineMode(upserted.outboundHotlineMode),
      },
    };
  }

  if (!existing) {
    return {
      kind: 'bad_request',
      message: 'Cần gán mã máy lẻ và mật khẩu SIP hoặc chọn Pool chung trước khi bật quyền gọi OmiCall.',
    };
  }

  if (body.isEnabled === true && (!existing.extension || !existing.sipPassword)) {
    return {
      kind: 'bad_request',
      message: 'Nhân sự chưa có đủ mã máy lẻ và mật khẩu SIP WebRTC.',
    };
  }

  const updated = await fastify.prisma.crm.crmOmicallConfig.update({
    where: { staffId: parsedStaffId },
    data: {
      ...(body.isEnabled !== undefined ? { isEnabled: Boolean(body.isEnabled) } : {}),
      ...(body.outboundHotlineMode !== undefined
        ? { outboundHotlineMode: normalizeHotlineMode(body.outboundHotlineMode) }
        : {}),
      ...(body.poolGroup !== undefined ? { poolGroup: targetPoolGroup } : {}),
    },
  });

  return {
    kind: 'ok',
    data: {
      id: updated.id,
      staffId: updated.staffId,
      isEnabled: updated.isEnabled,
      accessMode: normalizeAccessMode(updated.accessMode),
      poolGroup: normalizePoolGroup(updated.poolGroup) || targetPoolGroup,
      outboundHotlineMode: normalizeHotlineMode(updated.outboundHotlineMode),
    },
  };
}
