import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  isCanonicalSuperAdminIdentity,
  isCskhRole,
  isSuperAdminRole,
  isTelesalesRole,
  type OmiCallAccessMode,
  type OmiCallSipPoolGroup,
} from '@mos-lab/shared';
import {
  countActiveSharedSlotsInGroup,
  inferDefaultPoolGroup,
  normalizeAccessMode,
  normalizePoolGroup,
} from '../omicall/omicall-sip-pool.service.js';
import { TeamService } from '../teams/team.service.js';

export interface GrowthAndOmiCallAccess {
  isGrowthMember: boolean;
  canAccessOmiCall: boolean;
  isAdmin: boolean;
  omicallEnabled: boolean;
  omicallHotlineMode: string;
  omicallAccessMode: OmiCallAccessMode;
  omicallPoolGroup: OmiCallSipPoolGroup | null;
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
  const isTelesalesOrCskhRole = isTelesalesRole(staffMember.role) || isCskhRole(staffMember.role);
  const [isGrowthTeamMember, teamCodes] = await Promise.all([
    TeamService.isActiveCrmStaffMemberInDepartment(fastify, 'GROWTH', staffMember.id),
    typeof TeamService.getActiveTeamCodesForStaff === 'function'
      ? TeamService.getActiveTeamCodesForStaff(fastify, staffMember.id, staffMember.legacyStaffId).catch(() => [])
      : Promise.resolve([]),
  ]);
  const isGrowthMember = isTelesalesOrCskhRole || isGrowthTeamMember;

  let omicallConfig: {
    isEnabled: boolean;
    extension: string | null;
    sipPassword: string | null;
    accessMode?: string | null;
    poolGroup?: string | null;
    outboundHotlineMode: string;
  } | null = null;
  if (typeof (fastify.prisma as SafeAny)?.crm?.crmOmicallConfig?.findUnique === 'function') {
    try {
      omicallConfig = await fastify.prisma.crm.crmOmicallConfig.findUnique({
        where: { staffId: staffMember.id },
        select: {
          isEnabled: true,
          extension: true,
          sipPassword: true,
          accessMode: true,
          poolGroup: true,
          outboundHotlineMode: true,
        },
      });
    } catch {
      omicallConfig = null;
    }
  }

  let omicallAccessMode: OmiCallAccessMode = normalizeAccessMode(omicallConfig?.accessMode);
  let omicallPoolGroup: OmiCallSipPoolGroup | null = normalizePoolGroup(omicallConfig?.poolGroup);
  let omicallEnabled = false;

  if (omicallConfig && omicallAccessMode === 'SHARED_POOL') {
    const targetGroup = omicallPoolGroup || inferDefaultPoolGroup({ role: staffMember.role, teamCodes });
    omicallPoolGroup = targetGroup;
    if (omicallConfig.isEnabled) {
      const slotCount = await countActiveSharedSlotsInGroup(fastify, targetGroup);
      omicallEnabled = slotCount > 0;
    }
  } else {
    omicallEnabled = Boolean(omicallConfig?.isEnabled && omicallConfig?.extension && omicallConfig?.sipPassword);
    if (isAdmin && !omicallConfig) {
      const adminPoolCount = await countActiveSharedSlotsInGroup(fastify, 'ADMIN');
      if (adminPoolCount > 0) {
        omicallAccessMode = 'SHARED_POOL';
        omicallPoolGroup = 'ADMIN';
        omicallEnabled = true;
      }
    }
  }

  // Growth staff can always use Simulation (External Phone) mode even when real OmiCall SIP is disabled
  const canAccessOmiCall = isAdmin || omicallEnabled || isGrowthMember;
  const omicallHotlineMode = omicallConfig?.outboundHotlineMode || 'ROTATE';

  return {
    isGrowthMember,
    canAccessOmiCall,
    isAdmin,
    omicallEnabled,
    omicallHotlineMode,
    omicallAccessMode,
    omicallPoolGroup,
  };
}

/**
 * Resolves whether OmiCall WebRTC should auto-initialize upon login for this staff member.
 */
export async function resolveOmicallAutoInit(fastify: FastifyInstance, staffMember: SafeAny): Promise<boolean> {
  const access = await resolveGrowthAndOmiCallAccess(fastify, staffMember);
  if (access.omicallAccessMode === 'SHARED_POOL') return false;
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
