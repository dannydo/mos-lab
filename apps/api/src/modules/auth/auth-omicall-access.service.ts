import type { FastifyInstance } from 'fastify';
import { isAdminOrSuperAdminRole, isCanonicalSuperAdminIdentity, isSuperAdminRole } from '@mos-lab/shared';
import { TeamService } from '../teams/team.service.js';

export interface GrowthAndOmiCallAccess {
  isGrowthMember: boolean;
  canAccessOmiCall: boolean;
  isAdmin: boolean;
  omicallEnabled: boolean;
  omicallHotlineMode: string;
}

/**
 * Resolves Growth membership and per-staff manual OmiCall enablement for auth user payloads.
 */
export async function resolveGrowthAndOmiCallAccess(
  fastify: FastifyInstance,
  staffMember: SafeAny
): Promise<GrowthAndOmiCallAccess> {
  const isSuperAdmin =
    isSuperAdminRole(staffMember.role) ||
    isCanonicalSuperAdminIdentity({ username: staffMember.username, email: staffMember.email });
  const isAdmin = isAdminOrSuperAdminRole(staffMember.role) || isSuperAdmin;
  const normalizedRole = String(staffMember.role || '').toLowerCase();
  const isTelesalesRole = normalizedRole === 'telesales' || normalizedRole === 'booker';
  const isGrowthTeamMember = await TeamService.isActiveCrmStaffMemberInDepartment(fastify, 'GROWTH', staffMember.id);
  const isGrowthMember = isTelesalesRole || isGrowthTeamMember;

  let omicallConfig: {
    isEnabled: boolean;
    extension: string;
    sipPassword: string | null;
    outboundHotlineMode: string;
  } | null = null;
  if (typeof (fastify.prisma as SafeAny)?.crm?.crmOmicallConfig?.findUnique === 'function') {
    try {
      omicallConfig = await fastify.prisma.crm.crmOmicallConfig.findUnique({
        where: { staffId: staffMember.id },
        select: { isEnabled: true, extension: true, sipPassword: true, outboundHotlineMode: true },
      });
    } catch {
      omicallConfig = null;
    }
  }

  const omicallEnabled = Boolean(omicallConfig?.isEnabled && omicallConfig?.extension && omicallConfig?.sipPassword);
  // Growth staff can always use Simulation (External Phone) mode even when real OmiCall SIP is disabled
  const canAccessOmiCall = isAdmin || omicallEnabled || isGrowthMember;
  const omicallHotlineMode = omicallConfig?.outboundHotlineMode || 'ROTATE';

  return { isGrowthMember, canAccessOmiCall, isAdmin, omicallEnabled, omicallHotlineMode };
}

/**
 * Resolves whether OmiCall WebRTC should auto-initialize upon login for this staff member.
 */
export async function resolveOmicallAutoInit(fastify: FastifyInstance, staffMember: SafeAny): Promise<boolean> {
  const access = await resolveGrowthAndOmiCallAccess(fastify, staffMember);
  if (!access.isAdmin && !access.omicallEnabled) return false;

  // Admin is off by default unless explicitly configured true on their staff record
  if (access.isAdmin && staffMember.omicallAutoInit !== true) {
    return false;
  }

  if (staffMember.omicallAutoInit === true) return true;
  if (staffMember.omicallAutoInit === false) return false;

  // Inherit from role (or default true when Admin explicitly enabled OmiCall for this staff)
  const roleRecord = await fastify.prisma.crm.crmRole.findUnique({
    where: { key: staffMember.role },
  });
  return roleRecord ? !!roleRecord.omicallAutoInit : access.omicallEnabled;
}
