import type { MosChatAccessConfig, MosChatStaffMember } from '@mos-lab/shared';
import { SPACE_DEPARTMENT_AND_TEAM_GROUPS, type SpaceDepartmentOrTeamGroup } from '../constants/chat-constants';
import { matchesStaffGroup } from './chat-helpers';

export function evaluateStaffMemberAllowedInChat(
  member: MosChatStaffMember,
  cfg: MosChatAccessConfig
): {
  allowed: boolean;
  reason: 'admin' | 'all' | 'individual' | 'group' | 'none';
  matchedGroups: SpaceDepartmentOrTeamGroup[];
} {
  const roleLower = String(member.role || '')
    .toLowerCase()
    .trim();
  const unameLower = String(member.username || '')
    .toLowerCase()
    .trim();
  if (unameLower === 'danny' || roleLower === 'super_admin' || roleLower === 'admin') {
    return { allowed: true, reason: 'admin', matchedGroups: [] };
  }
  if (cfg.allowAllStaff) {
    return { allowed: true, reason: 'all', matchedGroups: [] };
  }
  const isIndividual = member.id > 0 && (cfg.allowedStaffIds || []).includes(member.id);
  const matchedGroups = SPACE_DEPARTMENT_AND_TEAM_GROUPS.filter(
    (g) => (cfg.allowedGroupKeys || []).includes(g.key) && matchesStaffGroup(member, g.key)
  );
  if (isIndividual) {
    return { allowed: true, reason: 'individual', matchedGroups };
  }
  if (matchedGroups.length > 0) {
    return { allowed: true, reason: 'group', matchedGroups };
  }
  return { allowed: false, reason: 'none', matchedGroups: [] };
}

export function evaluateStaffMemberAllowedInAi(member: MosChatStaffMember): {
  allowed: boolean;
  reason: 'admin' | 'individual' | 'group' | 'none';
  matchedGroups: SpaceDepartmentOrTeamGroup[];
} {
  const roleLower = String(member.role || '')
    .toLowerCase()
    .trim();
  const unameLower = String(member.username || '')
    .toLowerCase()
    .trim();
  if (unameLower === 'danny' || roleLower === 'super_admin' || roleLower === 'admin') {
    return { allowed: true, reason: 'admin', matchedGroups: [] };
  }
  return { allowed: false, reason: 'none', matchedGroups: [] };
}

export function evaluateStaffMemberAllowedInGoogleDriveApp(
  member: MosChatStaffMember,
  cfg: MosChatAccessConfig
): {
  allowed: boolean;
  reason: 'admin' | 'individual' | 'group' | 'none';
  matchedGroups: SpaceDepartmentOrTeamGroup[];
} {
  const roleLower = String(member.role || '')
    .toLowerCase()
    .trim();
  const unameLower = String(member.username || '')
    .toLowerCase()
    .trim();
  if (unameLower === 'danny' || roleLower === 'super_admin' || roleLower === 'admin') {
    return { allowed: true, reason: 'admin', matchedGroups: [] };
  }
  const isIndividual = member.id > 0 && (cfg.googleDriveAppAllowedStaffIds || []).includes(member.id);
  const matchedGroups = SPACE_DEPARTMENT_AND_TEAM_GROUPS.filter(
    (g) => (cfg.googleDriveAppAllowedGroupKeys || []).includes(g.key) && matchesStaffGroup(member, g.key)
  );
  if (isIndividual) return { allowed: true, reason: 'individual', matchedGroups };
  if (matchedGroups.length > 0) return { allowed: true, reason: 'group', matchedGroups };
  return { allowed: false, reason: 'none', matchedGroups: [] };
}
