import type { FastifyInstance } from 'fastify';
import {
  canCreateCalendarEvents,
  isAdminOrSuperAdminRole,
  type MosCalendarDelegationDto,
  type MosCalendarDelegationsResponse,
  type MosCalendarEventDto,
  type MosCalendarExternalGuestDto,
  type SafeAny,
  type UpsertMosCalendarDelegationRequest,
} from '@mos-lab/shared';
import type { JwtUserPayload } from '../../middlewares/auth.js';

export function normalizeExternalGuests(raw: unknown): MosCalendarExternalGuestDto[] {
  if (!Array.isArray(raw)) return [];
  const results: MosCalendarExternalGuestDto[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name || '').trim();
    if (!name) continue;
    const email = obj.email ? String(obj.email).trim() : null;
    const phone = obj.phone ? String(obj.phone).trim() : null;
    const organization = obj.organization ? String(obj.organization).trim() : null;
    const dedupKey = `${name.toLowerCase()}|${(email || '').toLowerCase()}|${phone || ''}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    results.push({ name, email, phone, organization });
  }
  return results;
}

type StaffSummaryRow = {
  id: number;
  displayName: string;
  username: string;
  role: string;
  avatarUrl: string | null;
};

function mapDelegationRow(row: SafeAny, staffById: Map<number, StaffSummaryRow>): MosCalendarDelegationDto {
  const exec = staffById.get(Number(row.executiveStaffId));
  const sec = staffById.get(Number(row.secretaryStaffId));
  return {
    id: Number(row.id),
    executiveStaffId: Number(row.executiveStaffId),
    executiveName: exec?.displayName || exec?.username || `Nhân sự #${row.executiveStaffId}`,
    executiveAvatar: exec?.avatarUrl ?? null,
    secretaryStaffId: Number(row.secretaryStaffId),
    secretaryName: sec?.displayName || sec?.username || `Nhân sự #${row.secretaryStaffId}`,
    secretaryRole: sec?.role ?? null,
    secretaryAvatar: sec?.avatarUrl ?? null,
    canDirectBook: Boolean(row.canDirectBook),
    canPropose: Boolean(row.canPropose),
    canEditEvents: Boolean(row.canEditEvents),
    canRsvp: Boolean(row.canRsvp),
    canViewPrivateDetails: Boolean(row.canViewPrivateDetails),
    isActive: Boolean(row.isActive),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  };
}

async function loadStaffSummaryMapForIds(
  fastify: FastifyInstance,
  ids: number[]
): Promise<Map<number, StaffSummaryRow>> {
  const uniqueIds = Array.from(new Set(ids.filter((id) => Number.isFinite(id) && id > 0)));
  const findMany = fastify.prisma?.crm?.crmStaff?.findMany;
  if (uniqueIds.length === 0 || typeof findMany !== 'function') {
    return new Map();
  }
  const rows = await findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, displayName: true, username: true, role: true, avatarUrl: true },
  });
  return new Map<number, StaffSummaryRow>(rows.map((r: StaffSummaryRow) => [Number(r.id), r]));
}

export async function getActiveDelegation(
  fastify: FastifyInstance,
  secretaryStaffId: number,
  executiveStaffId: number
): Promise<SafeAny | null> {
  const findFirst = fastify.prisma?.crm?.crmCalendarDelegation?.findFirst;
  if (typeof findFirst !== 'function') return null;
  if (!secretaryStaffId || !executiveStaffId || secretaryStaffId === executiveStaffId) return null;
  return findFirst({
    where: {
      secretaryStaffId,
      executiveStaffId,
      isActive: true,
    },
  });
}

export async function getActiveDelegationsForSecretary(
  fastify: FastifyInstance,
  secretaryStaffId: number
): Promise<SafeAny[]> {
  const findMany = fastify.prisma?.crm?.crmCalendarDelegation?.findMany;
  if (typeof findMany !== 'function' || !secretaryStaffId) return [];
  return findMany({
    where: { secretaryStaffId, isActive: true },
  });
}

export async function getActiveSecretariesByExecutiveIds(
  fastify: FastifyInstance,
  executiveIds: number[]
): Promise<Map<number, number[]>> {
  const findMany = fastify.prisma?.crm?.crmCalendarDelegation?.findMany;
  const cleanIds = Array.from(new Set(executiveIds.filter((id) => Number.isFinite(id) && id > 0)));
  if (typeof findMany !== 'function' || cleanIds.length === 0) return new Map();

  const rows = await findMany({
    where: { executiveStaffId: { in: cleanIds }, isActive: true },
    select: { executiveStaffId: true, secretaryStaffId: true },
  });

  const map = new Map<number, number[]>();
  for (const row of rows) {
    const execId = Number(row.executiveStaffId);
    const secId = Number(row.secretaryStaffId);
    const list = map.get(execId) || [];
    if (!list.includes(secId)) list.push(secId);
    map.set(execId, list);
  }
  return map;
}

export async function listDelegationsForUser(
  fastify: FastifyInstance,
  user: JwtUserPayload
): Promise<MosCalendarDelegationsResponse> {
  const staffId = Number(user.id);
  const isAdmin = isAdminOrSuperAdminRole(user.role);
  const findMany = fastify.prisma?.crm?.crmCalendarDelegation?.findMany;
  if (typeof findMany !== 'function') {
    return { success: true, myExecutives: [], mySecretaries: [], ...(isAdmin ? { allDelegations: [] } : {}) };
  }

  const rows = await findMany({
    where: isAdmin
      ? {}
      : {
          isActive: true,
          OR: [{ secretaryStaffId: staffId }, { executiveStaffId: staffId }],
        },
    orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
  });

  const allIds = rows.flatMap((r: SafeAny) => [Number(r.executiveStaffId), Number(r.secretaryStaffId)]);
  const staffMap = await loadStaffSummaryMapForIds(fastify, allIds);
  const mapped = rows.map((r: SafeAny) => mapDelegationRow(r, staffMap));

  return {
    success: true,
    myExecutives: mapped.filter((d: MosCalendarDelegationDto) => d.isActive && d.secretaryStaffId === staffId),
    mySecretaries: mapped.filter((d: MosCalendarDelegationDto) => d.isActive && d.executiveStaffId === staffId),
    ...(isAdmin ? { allDelegations: mapped } : {}),
  };
}

export async function upsertCalendarDelegation(
  fastify: FastifyInstance,
  actor: JwtUserPayload,
  body: UpsertMosCalendarDelegationRequest
): Promise<MosCalendarDelegationDto> {
  if (!isAdminOrSuperAdminRole(actor.role)) {
    throw Object.assign(new Error('Chỉ Admin / Super Admin mới có quyền cấu hình ủy quyền Thư ký.'), {
      statusCode: 403,
    });
  }
  const executiveStaffId = Number(body.executiveStaffId);
  const secretaryStaffId = Number(body.secretaryStaffId);
  if (
    !Number.isFinite(executiveStaffId) ||
    !Number.isFinite(secretaryStaffId) ||
    executiveStaffId <= 0 ||
    secretaryStaffId <= 0
  ) {
    throw Object.assign(new Error('Vui lòng chọn Sếp và Thư ký hợp lệ.'), { statusCode: 400 });
  }
  if (executiveStaffId === secretaryStaffId) {
    throw Object.assign(new Error('Người ủy quyền và Thư ký không thể là cùng một người.'), { statusCode: 400 });
  }

  const staffMap = await loadStaffSummaryMapForIds(fastify, [executiveStaffId, secretaryStaffId]);
  if (!staffMap.has(executiveStaffId) || !staffMap.has(secretaryStaffId)) {
    throw Object.assign(new Error('Không tìm thấy tài khoản nhân sự được chọn.'), { statusCode: 404 });
  }

  const saved = await fastify.prisma.crm.crmCalendarDelegation.upsert({
    where: {
      executiveStaffId_secretaryStaffId: { executiveStaffId, secretaryStaffId },
    },
    create: {
      executiveStaffId,
      secretaryStaffId,
      canDirectBook: body.canDirectBook ?? true,
      canPropose: body.canPropose ?? true,
      canEditEvents: body.canEditEvents ?? true,
      canRsvp: body.canRsvp ?? true,
      canViewPrivateDetails: body.canViewPrivateDetails ?? false,
      isActive: body.isActive ?? true,
      createdByStaffId: Number(actor.id) || null,
    },
    update: {
      ...(body.canDirectBook !== undefined ? { canDirectBook: body.canDirectBook } : {}),
      ...(body.canPropose !== undefined ? { canPropose: body.canPropose } : {}),
      ...(body.canEditEvents !== undefined ? { canEditEvents: body.canEditEvents } : {}),
      ...(body.canRsvp !== undefined ? { canRsvp: body.canRsvp } : {}),
      ...(body.canViewPrivateDetails !== undefined ? { canViewPrivateDetails: body.canViewPrivateDetails } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
    },
  });

  return mapDelegationRow(saved, staffMap);
}

export async function deleteCalendarDelegation(
  fastify: FastifyInstance,
  actor: JwtUserPayload,
  delegationId: number
): Promise<void> {
  if (!isAdminOrSuperAdminRole(actor.role)) {
    throw Object.assign(new Error('Chỉ Admin / Super Admin mới có quyền xóa ủy quyền Thư ký.'), { statusCode: 403 });
  }
  const existing = await fastify.prisma.crm.crmCalendarDelegation.findUnique({ where: { id: delegationId } });
  if (!existing) {
    throw Object.assign(new Error('Không tìm thấy cấu hình ủy quyền.'), { statusCode: 404 });
  }
  await fastify.prisma.crm.crmCalendarDelegation.delete({ where: { id: delegationId } });
}

export async function canUserCreateCalendarEvent(
  fastify: FastifyInstance,
  user: JwtUserPayload,
  onBehalfOfStaffId?: number | null
): Promise<boolean> {
  const staffId = Number(user.id);
  const targetId = onBehalfOfStaffId ? Number(onBehalfOfStaffId) : null;

  if (targetId && targetId !== staffId) {
    if (isAdminOrSuperAdminRole(user.role)) return true;
    const delegation = await getActiveDelegation(fastify, staffId, targetId);
    return Boolean(delegation && (delegation.canDirectBook || delegation.canPropose));
  }

  if (canCreateCalendarEvents(user.role)) return true;
  const delegations = await getActiveDelegationsForSecretary(fastify, staffId);
  return delegations.some((d) => Boolean(d.canDirectBook || d.canPropose));
}

export async function canUserMutateCalendarEvent(
  fastify: FastifyInstance,
  event: MosCalendarEventDto,
  user: JwtUserPayload
): Promise<boolean> {
  if (isAdminOrSuperAdminRole(user.role)) return true;
  if (event.isPrivateMaskedForDelegate) return false;

  const staffId = Number(user.id);
  const isCreatorOrHost =
    event.creatorStaffId === staffId ||
    event.attendees.some((a) => a.staffId === staffId && (a.isOrganizer || a.attendeeRole === 'HOST'));

  if (isCreatorOrHost) {
    if (canCreateCalendarEvents(user.role)) return true;
    if (event.onBehalfOfStaffId) {
      const del = await getActiveDelegation(fastify, staffId, event.onBehalfOfStaffId);
      if (del) return true;
    }
  }

  const secretaryDelegations = await getActiveDelegationsForSecretary(fastify, staffId);
  if (secretaryDelegations.length === 0) return false;

  for (const del of secretaryDelegations) {
    if (!del.canEditEvents) continue;
    const execId = Number(del.executiveStaffId);
    const touchesExecutive =
      event.onBehalfOfStaffId === execId ||
      event.creatorStaffId === execId ||
      event.attendees.some((a) => a.staffId === execId);
    if (!touchesExecutive) continue;
    if (event.isPrivate && !del.canViewPrivateDetails) continue;
    return true;
  }

  return false;
}

export function maskPrivateEventForDelegateIfNeeded(
  event: MosCalendarEventDto,
  viewerStaffId: number,
  delegation?: SafeAny | null
): MosCalendarEventDto {
  if (!event.isPrivate) return event;
  if (event.creatorStaffId === viewerStaffId) return event;
  if (event.attendees.some((att) => att.staffId === viewerStaffId)) return event;
  if (delegation?.canViewPrivateDetails) return event;

  return {
    ...event,
    title: '🔒 Bận (Lịch riêng tư)',
    description: null,
    locationType: 'NONE',
    locationLabel: null,
    meetingUrl: null,
    conversationId: null,
    conversationName: null,
    sourceMessageId: null,
    chatMessageId: null,
    attendees: [],
    externalGuests: [],
    rsvpSummary: { total: 0, accepted: 0, maybe: 0, declined: 0, pending: 0 },
    isPrivateMaskedForDelegate: true,
    canEdit: false,
  };
}
