import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AssetLoginAccountDto, FleetDesiredStaffEntry, FleetDesiredStaffResponse } from '@mos-lab/shared';

interface StaffRow {
  id: number;
  username: string;
  email: string | null;
  displayName: string;
  phone: string | null;
  isActive: boolean;
  employmentStatus: string;
  legacyStaffId: number | null;
}

export function normalizeVietnamPhone(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/[^0-9]/g, '');
  if (digits.startsWith('84') && digits.length === 11) {
    digits = `0${digits.slice(2)}`;
  }
  return digits.length >= 8 ? digits : null;
}

export function deriveLoginEmail(staff: Pick<StaffRow, 'username' | 'email' | 'legacyStaffId'>): string | null {
  const usernameCandidate = (staff.username || '').trim().toLowerCase();
  const emailCandidate = (staff.email || '').trim().toLowerCase();
  if (usernameCandidate.includes('@') && !usernameCandidate.endsWith('@masteros.app')) {
    return usernameCandidate;
  }
  if (emailCandidate.includes('@') && !emailCandidate.endsWith('@masteros.app')) {
    return emailCandidate;
  }
  if (usernameCandidate.includes('@')) return usernameCandidate;
  if (emailCandidate.includes('@')) return emailCandidate;
  return null;
}

export function derivePosixUsername(emailOrUsername: string): string {
  const base = (emailOrUsername.split('@')[0] || emailOrUsername).trim().toLowerCase();
  return base.replace(/[^a-z0-9._-]/g, '_');
}

function mergeHosts(existing: Set<string>, additions: string[]): void {
  if (existing.has('all')) return;
  for (const h of additions) {
    const clean = h.trim();
    if (!clean) continue;
    if (clean === 'all') {
      existing.clear();
      existing.add('all');
      return;
    }
    existing.add(clean);
  }
}

export async function buildDesiredFleetStaff(fastify: FastifyInstance): Promise<FleetDesiredStaffResponse> {
  const [rules, teams, allStaff] = await Promise.all([
    fastify.prisma.crm.crmFleetAccessRule.findMany({
      where: { isEnabled: true },
      include: {
        asset: { select: { fleetHostname: true } },
      },
      orderBy: { id: 'asc' },
    }),
    fastify.prisma.crm.crmTeam.findMany({
      where: { isActive: true },
      select: {
        id: true,
        code: true,
        members: {
          where: { isActive: true, leftAt: null },
          select: { crmStaffId: true, legacyStaffId: true },
        },
      },
    }),
    fastify.prisma.crm.crmStaff.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        displayName: true,
        phone: true,
        isActive: true,
        employmentStatus: true,
        legacyStaffId: true,
      },
      orderBy: { id: 'asc' },
    }),
  ]);

  const staffById = new Map<number, StaffRow>();
  const staffByLegacyId = new Map<number, StaffRow>();
  for (const s of allStaff) {
    staffById.set(s.id, s);
    if (s.legacyStaffId) staffByLegacyId.set(s.legacyStaffId, s);
  }

  const teamMembersByCode = new Map<string, Set<number>>();
  for (const t of teams) {
    const code = String(t.code || '')
      .trim()
      .toUpperCase();
    if (!code) continue;
    const set = teamMembersByCode.get(code) || new Set<number>();
    for (const m of t.members) {
      if (m.crmStaffId && staffById.has(m.crmStaffId)) {
        set.add(m.crmStaffId);
      } else if (m.legacyStaffId && staffByLegacyId.has(m.legacyStaffId)) {
        const matched = staffByLegacyId.get(m.legacyStaffId);
        if (matched) set.add(matched.id);
      }
    }
    teamMembersByCode.set(code, set);
  }

  const activeHostsByStaffId = new Map<number, Set<string>>();
  const ensureHostSet = (staffId: number): Set<string> => {
    let set = activeHostsByStaffId.get(staffId);
    if (!set) {
      set = new Set<string>();
      activeHostsByStaffId.set(staffId, set);
    }
    return set;
  };

  for (const rule of rules) {
    const targetHosts = rule.asset?.fleetHostname ? [rule.asset.fleetHostname] : ['all'];
    const tType = String(rule.targetType || '').toUpperCase();

    if (tType === 'ALL_ACTIVE') {
      for (const s of allStaff) {
        if (s.isActive && s.employmentStatus === 'ACTIVE' && deriveLoginEmail(s)) {
          mergeHosts(ensureHostSet(s.id), targetHosts);
        }
      }
      continue;
    }

    if (tType === 'TEAM' && rule.teamCode) {
      const code = rule.teamCode.trim().toUpperCase();
      const memberIds = teamMembersByCode.get(code);
      if (memberIds) {
        for (const sid of memberIds) {
          mergeHosts(ensureHostSet(sid), targetHosts);
        }
      }
      continue;
    }

    if (tType === 'STAFF' && rule.staffId) {
      mergeHosts(ensureHostSet(rule.staffId), targetHosts);
    }
  }

  const entries: FleetDesiredStaffEntry[] = [
    // Shared fallback kiosk account; local password stays inside Zorin AG secrets.env
    {
      staffId: null,
      email: '',
      username: 'nhanvien',
      fullName: 'Nhan Vien Chung',
      initialPassword: null,
      state: 'present',
      hosts: ['all'],
      reason: 'SHARED_FALLBACK',
    },
  ];

  const handledStaffIds = new Set<number>();

  // Granted rules (active vs resigned/missing-phone auto-lock)
  for (const [staffId, hostSet] of activeHostsByStaffId.entries()) {
    const s = staffById.get(staffId);
    if (!s) continue;
    const loginEmail = deriveLoginEmail(s);
    if (!loginEmail) continue;
    handledStaffIds.add(s.id);

    const isEmployed = Boolean(s.isActive) && s.employmentStatus === 'ACTIVE';
    if (!isEmployed) {
      entries.push({
        staffId: s.id,
        email: loginEmail,
        username: derivePosixUsername(loginEmail),
        fullName: s.displayName,
        initialPassword: null,
        state: 'locked',
        hosts: ['all'],
        reason: 'OFFBOARDED',
      });
      continue;
    }

    const phone = normalizeVietnamPhone(s.phone);
    if (!phone) {
      entries.push({
        staffId: s.id,
        email: loginEmail,
        username: derivePosixUsername(loginEmail),
        fullName: s.displayName,
        initialPassword: null,
        state: 'locked',
        hosts: Array.from(hostSet).sort(),
        reason: 'MISSING_PHONE',
      });
      continue;
    }

    entries.push({
      staffId: s.id,
      email: loginEmail,
      username: derivePosixUsername(loginEmail),
      fullName: s.displayName,
      initialPassword: phone,
      state: 'present',
      hosts: Array.from(hostSet).sort(),
      reason: null,
    });
  }

  // Automatic offboarding protection: any inactive / resigned staff in CrmStaff is locked across all PCs
  for (const s of allStaff) {
    if (handledStaffIds.has(s.id)) continue;
    const isEmployed = Boolean(s.isActive) && s.employmentStatus === 'ACTIVE';
    if (isEmployed) continue;
    const loginEmail = deriveLoginEmail(s);
    if (!loginEmail) continue;

    entries.push({
      staffId: s.id,
      email: loginEmail,
      username: derivePosixUsername(loginEmail),
      fullName: s.displayName,
      initialPassword: null,
      state: 'locked',
      hosts: ['all'],
      reason: 'OFFBOARDED',
    });
  }

  const revision = crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex').slice(0, 16);

  return {
    revision,
    generatedAt: new Date().toISOString(),
    staff: entries,
  };
}

export async function buildAssetLoginAccounts(
  fastify: FastifyInstance,
  params: { fleetHostname?: string | null; custodianStaffId?: number | null }
): Promise<AssetLoginAccountDto[]> {
  const desired = await buildDesiredFleetStaff(fastify);
  const hostname = (params.fleetHostname || '').trim();
  const custodianId = params.custodianStaffId ?? null;
  const accounts: AssetLoginAccountDto[] = [];
  let hasCustodian = false;

  for (const entry of desired.staff) {
    if (!entry.email) continue;
    const applies = entry.hosts.includes('all') || (hostname && entry.hosts.includes(hostname));
    const isCustodian = Boolean(custodianId && entry.staffId === custodianId);
    if (!applies && !isCustodian) continue;
    if (entry.reason === 'OFFBOARDED' && !isCustodian) continue;
    if (isCustodian) hasCustodian = true;

    accounts.push({
      staffId: entry.staffId ?? null,
      displayName: entry.fullName,
      loginEmail: entry.email,
      osUsername: entry.username || derivePosixUsername(entry.email),
      initialPassword: entry.initialPassword ?? null,
      state: entry.state,
      reason: entry.reason ?? null,
      isCustodian,
    });
  }

  if (custodianId && !hasCustodian && fastify.prisma.crm.crmStaff?.findUnique) {
    const custodian = await fastify.prisma.crm.crmStaff.findUnique({
      where: { id: custodianId },
      select: { id: true, username: true, email: true, displayName: true, phone: true, legacyStaffId: true },
    });
    if (custodian) {
      const loginEmail = deriveLoginEmail(custodian) || custodian.username;
      accounts.unshift({
        staffId: custodian.id,
        displayName: custodian.displayName,
        loginEmail,
        osUsername: derivePosixUsername(loginEmail),
        initialPassword: normalizeVietnamPhone(custodian.phone),
        state: 'locked',
        reason: 'NO_ACCESS_RULE',
        isCustodian: true,
      });
    }
  }

  accounts.sort(
    (a, b) => Number(b.isCustodian) - Number(a.isCustodian) || a.displayName.localeCompare(b.displayName, 'vi')
  );
  return accounts;
}
