import type { FastifyInstance } from 'fastify';
import {
  isAdminOrSuperAdminRole,
  isCskhRole,
  isCvRole,
  isOmicallQaReviewerRole,
  isTelesalesRole,
  OMICALL_PEER_LEARNING_TEAM_CODES,
  type UserRole,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';

const TELESALES_TEAM_CODE_SET = new Set<string>(['BK', 'BK_TELESALES']);
const CSKH_TEAM_CODE_SET = new Set<string>(['BK_CS', 'BK_CONTROL']);
const PEER_LEARNING_TEAM_CODE_SET = new Set<string>(OMICALL_PEER_LEARNING_TEAM_CODES);

export type OmicallStaffTeamGroup = 'TELESALES' | 'CSKH' | 'OTHER';

export interface OmicallStaffOption {
  id: number;
  displayName: string;
  teamGroup: OmicallStaffTeamGroup;
  isSelf?: boolean;
}

export interface OmicallViewerScope {
  viewerStaffId: number;
  isAdmin: boolean;
  isQaReviewer: boolean;
  canViewPeerCalls: boolean;
  allowedStaffIds: number[];
  telesalesStaffIds: number[];
  cskhStaffIds: number[];
  selfAssessmentStaffIds: number[];
  canViewUnassignedCalls: boolean;
  hasExtension: boolean;
}

interface StaffClassificationRow {
  id: number;
  displayName: string;
  role: string;
  isActive?: boolean | null;
  legacyStaffId?: number | null;
}

interface PeerCohortSnapshot {
  staffRows: StaffClassificationRow[];
  telesalesStaffIds: number[];
  cskhStaffIds: number[];
  peerPoolIds: number[];
  teamGroupByStaffId: Map<number, OmicallStaffTeamGroup>;
}

async function resolvePeerCohortSnapshot(fastify: FastifyInstance): Promise<PeerCohortSnapshot> {
  const crm = (fastify.prisma as SafeAny)?.crm;
  if (typeof crm?.crmStaff?.findMany !== 'function') {
    return {
      staffRows: [],
      telesalesStaffIds: [],
      cskhStaffIds: [],
      peerPoolIds: [],
      teamGroupByStaffId: new Map(),
    };
  }

  const [staffRows, peerTeams] = await Promise.all([
    crm.crmStaff.findMany({
      select: { id: true, displayName: true, role: true, isActive: true, legacyStaffId: true },
    }) as Promise<StaffClassificationRow[]>,
    typeof crm?.crmTeam?.findMany === 'function'
      ? (crm.crmTeam.findMany({
          where: { isActive: true },
          select: { id: true, code: true },
        }) as Promise<Array<{ id: number; code?: string | null }>>)
      : Promise.resolve([]),
  ]);

  const relevantTeams = peerTeams.filter((t) =>
    PEER_LEARNING_TEAM_CODE_SET.has(
      String(t.code || '')
        .trim()
        .toUpperCase()
    )
  );
  const relevantTeamCodeById = new Map<number, string>(
    relevantTeams.map((t) => [
      t.id,
      String(t.code || '')
        .trim()
        .toUpperCase(),
    ])
  );

  const members: Array<{ teamId: number; crmStaffId?: number | null; legacyStaffId?: number | null }> =
    relevantTeams.length > 0 && typeof crm?.crmTeamMember?.findMany === 'function'
      ? await crm.crmTeamMember.findMany({
          where: { isActive: true, teamId: { in: relevantTeams.map((t) => t.id) } },
          select: { teamId: true, crmStaffId: true, legacyStaffId: true },
        })
      : [];

  const legacyToStaffId = new Map<number, number>();
  for (const s of staffRows) {
    if (s.legacyStaffId) legacyToStaffId.set(s.legacyStaffId, s.id);
  }

  const teamCodesByStaffId = new Map<number, Set<string>>();
  for (const m of members) {
    const sid = m.crmStaffId ?? (m.legacyStaffId ? legacyToStaffId.get(m.legacyStaffId) : undefined);
    const code = relevantTeamCodeById.get(m.teamId);
    if (!sid || !code) continue;
    const set = teamCodesByStaffId.get(sid) || new Set<string>();
    set.add(code);
    teamCodesByStaffId.set(sid, set);
  }

  const telesalesSet = new Set<number>();
  const cskhSet = new Set<number>();
  const peerPoolSet = new Set<number>();
  const teamGroupByStaffId = new Map<number, OmicallStaffTeamGroup>();

  for (const s of staffRows) {
    const codes = teamCodesByStaffId.get(s.id);
    const hasTelesalesTeam = codes ? Array.from(codes).some((c) => TELESALES_TEAM_CODE_SET.has(c)) : false;
    const hasCskhTeam = codes ? Array.from(codes).some((c) => CSKH_TEAM_CODE_SET.has(c)) : false;
    const inTelesales = isTelesalesRole(s.role) || hasTelesalesTeam;
    const inCskh = isCskhRole(s.role) || hasCskhTeam;

    if (inTelesales) telesalesSet.add(s.id);
    if (inCskh) cskhSet.add(s.id);
    if (inTelesales || inCskh) {
      peerPoolSet.add(s.id);
    }

    // Prioritize explicit team classification when a staff member has a non-Telesales/CSKH base role (e.g. manager in BK_CS)
    if (inCskh && !inTelesales) {
      teamGroupByStaffId.set(s.id, 'CSKH');
    } else if (inTelesales) {
      teamGroupByStaffId.set(s.id, 'TELESALES');
    } else {
      teamGroupByStaffId.set(s.id, 'OTHER');
    }
  }

  return {
    staffRows,
    telesalesStaffIds: Array.from(telesalesSet),
    cskhStaffIds: Array.from(cskhSet),
    peerPoolIds: Array.from(peerPoolSet),
    teamGroupByStaffId,
  };
}

/**
 * Resolves caller's OmiCall visibility scope including shared SIP extension peers
 * and Telesales + CSKH peer-learning cohort.
 */
export async function resolveViewerExtensionScope(
  fastify: FastifyInstance,
  user: JwtUserPayload
): Promise<OmicallViewerScope> {
  const isAdmin = isAdminOrSuperAdminRole(user.role as UserRole);
  const isQaReviewer = isOmicallQaReviewerRole(user.role);
  const isCv = isCvRole(user.role);

  const crm = (fastify.prisma as SafeAny)?.crm;
  const callerConfig =
    typeof crm?.crmOmicallConfig?.findFirst === 'function'
      ? await crm.crmOmicallConfig.findFirst({
          where: { staffId: user.id },
          select: { extension: true },
        })
      : null;

  let selfAssessmentStaffIds = [user.id];
  if (callerConfig?.extension && typeof crm?.crmOmicallConfig?.findMany === 'function') {
    const sharedConfigs: Array<{ staffId: number }> = await crm.crmOmicallConfig.findMany({
      where: { extension: callerConfig.extension },
      select: { staffId: true },
    });
    const ids = sharedConfigs.map((c) => c.staffId);
    if (ids.length > 0) {
      selfAssessmentStaffIds = Array.from(new Set([user.id, ...ids]));
    }
  }

  const cohort = await resolvePeerCohortSnapshot(fastify);
  const isPeerLearner =
    !isCv && (isTelesalesRole(user.role) || isCskhRole(user.role) || cohort.peerPoolIds.includes(user.id));
  const canViewPeerCalls = isQaReviewer || isPeerLearner;

  const allowedStaffIds =
    isPeerLearner && !isQaReviewer
      ? Array.from(new Set([...selfAssessmentStaffIds, ...cohort.peerPoolIds]))
      : selfAssessmentStaffIds;

  return {
    viewerStaffId: user.id,
    isAdmin,
    isQaReviewer,
    canViewPeerCalls,
    allowedStaffIds,
    telesalesStaffIds: cohort.telesalesStaffIds,
    cskhStaffIds: cohort.cskhStaffIds,
    selfAssessmentStaffIds,
    canViewUnassignedCalls: isQaReviewer || isPeerLearner || Boolean(callerConfig?.extension),
    hasExtension: Boolean(callerConfig?.extension),
  };
}

const GROUP_SORT_RANK: Record<OmicallStaffTeamGroup, number> = {
  TELESALES: 0,
  CSKH: 1,
  OTHER: 2,
};

/**
 * Returns the staff filter options allowed for the viewer's OmiCall scope,
 * grouped by Telesales / CSKH so peers can filter and listen to each other's calls.
 */
export async function listOmicallStaffOptionsForViewer(
  fastify: FastifyInstance,
  scope: OmicallViewerScope
): Promise<OmicallStaffOption[]> {
  const cohort = await resolvePeerCohortSnapshot(fastify);
  const allowedSet = new Set(scope.allowedStaffIds);

  const visibleStaff = cohort.staffRows.filter((s) => {
    if (s.isActive === false) return false;
    if (scope.isQaReviewer) return true;
    if (scope.canViewPeerCalls) return allowedSet.has(s.id);
    return s.id === scope.viewerStaffId;
  });

  const options: OmicallStaffOption[] = visibleStaff.map((s) => ({
    id: s.id,
    displayName: s.displayName,
    teamGroup: cohort.teamGroupByStaffId.get(s.id) || 'OTHER',
    isSelf: s.id === scope.viewerStaffId,
  }));

  options.sort((a, b) => {
    if (Boolean(a.isSelf) !== Boolean(b.isSelf)) return a.isSelf ? -1 : 1;
    const rankDiff = GROUP_SORT_RANK[a.teamGroup] - GROUP_SORT_RANK[b.teamGroup];
    if (rankDiff !== 0) return rankDiff;
    return a.displayName.localeCompare(b.displayName, 'vi');
  });

  return options;
}
