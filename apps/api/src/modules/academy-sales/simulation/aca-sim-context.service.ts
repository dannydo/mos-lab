import type { FastifyInstance, FastifyRequest } from 'fastify';
import type {
  AcademySimulationContextResponse,
  AcademySimulationMenteeOption,
  AcademySimulationRolePlay,
} from '@mos-lab/shared';
import {
  ACADEMY_DEPARTMENT_CODE,
  ACADEMY_TEAM_CODE,
  ACADEMY_TEAM_FALLBACK_CONFIG_KEY,
  AcademySalesError,
  canManageAcademyRestricted,
  getAcademyWorkspaceAccess,
  isManager,
  isTeamLeader,
  visibleStaffIds,
  type AcademyActor,
} from '../sales/academy-sales-helpers.js';
import { TeamService } from '../../teams/team.service.js';
import { resolveSimStore, type AcaSimStoreAdapter } from './aca-sim-store.service.js';

export interface AcademySimContext {
  actor: AcademyActor;
  targetActor: AcademyActor;
  actorStaffId: number;
  actorStaffName: string;
  targetStaffId: number;
  targetStaffName: string;
  isReadOnlyMentorView: boolean;
  canInspectOthers: boolean;
  canSwitchRolePlay: boolean;
  lockedToInstructor: boolean;
  effectiveRolePlay: AcademySimulationRolePlay;
  effectiveInstructorId: number | null;
}

export function isAcademySimRequest(request: FastifyRequest): boolean {
  const header = String(request.headers['x-academy-sim'] || '').trim();
  const query = request.query as { sim?: string } | undefined;
  return header === '1' || query?.sim === '1';
}

function parseRolePlayHeader(raw: unknown): AcademySimulationRolePlay {
  const normalized = String(raw || '')
    .trim()
    .toUpperCase();
  if (normalized === 'SALES' || normalized === 'INSTRUCTOR') return normalized;
  return 'AUTO';
}

function parseOptionalPositiveInt(raw: unknown): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export function assertSimWritable(ctx: AcademySimContext): void {
  if (ctx.isReadOnlyMentorView) {
    throw new AcademySalesError(
      `Bạn đang ở chế độ xem bài tập mô phỏng của ${ctx.targetStaffName} (Chỉ đọc), không thể chỉnh sửa dữ liệu.`,
      403
    );
  }
}

export function assertSimMutationAllowed(): never {
  throw new AcademySalesError(
    'Không thể sửa danh mục khóa học, cấu hình bậc học bổng, giảng viên hoặc đồng bộ nguồn ngoài khi đang ở Chế độ Mô phỏng.',
    403
  );
}

async function resolveTargetActorProfile(fastify: FastifyInstance, targetStaffId: number): Promise<AcademyActor> {
  const staff = await fastify.prisma.crm.crmStaff.findUnique({
    where: { id: targetStaffId },
    select: { id: true, role: true, displayName: true, email: true, isActive: true },
  });
  if (!staff || !staff.isActive) {
    throw new AcademySalesError('Không tìm thấy nhân sự Academy để xem bài tập mô phỏng.', 404);
  }
  const baseActor: AcademyActor = {
    id: staff.id,
    role: staff.role,
    displayName: staff.displayName,
    email: staff.email ?? undefined,
  };
  const access = await getAcademyWorkspaceAccess(fastify, baseActor);
  return {
    ...baseActor,
    academyAccess: access.canAccess,
    academyCrudAccess: access.canManage,
    academyFullAccess: access.scope === 'ADMIN' || access.canManageAllCourses !== false,
    instructorId: access.instructorId ?? null,
  };
}

export async function resolveAcademySimContext(
  fastify: FastifyInstance,
  request: FastifyRequest,
  actor: AcademyActor
): Promise<AcademySimContext> {
  const canInspectOthers = canManageAcademyRestricted(actor) || isManager(actor) || isTeamLeader(actor);
  const requestedTargetId = parseOptionalPositiveInt(request.headers['x-academy-sim-target-staff']);
  const requestedRolePlay = parseRolePlayHeader(request.headers['x-academy-sim-role']);
  const requestedInstructorId = parseOptionalPositiveInt(request.headers['x-academy-sim-instructor-id']);

  let targetActor = actor;
  let isReadOnlyMentorView = false;

  if (requestedTargetId && requestedTargetId !== actor.id) {
    if (!canInspectOthers) {
      throw new AcademySalesError(
        'Chỉ Admin, Quản lý hoặc Team Leader Academy mới có quyền xem bài tập mô phỏng của nhân sự khác.',
        403
      );
    }
    if (!canManageAcademyRestricted(actor) && !isManager(actor)) {
      const allowedIds = await visibleStaffIds(fastify, actor);
      if (allowedIds && !allowedIds.includes(requestedTargetId)) {
        throw new AcademySalesError(
          'Bạn chỉ có thể xem bài tập mô phỏng của thành viên thuộc nhóm mình phụ trách.',
          403
        );
      }
    }
    targetActor = await resolveTargetActorProfile(fastify, requestedTargetId);
    isReadOnlyMentorView = true;
  }

  const isPureInstructor =
    targetActor.instructorId !== null &&
    targetActor.instructorId !== undefined &&
    targetActor.academyFullAccess === false;

  const canSwitchRolePlay = !isPureInstructor;
  const effectiveRolePlay: AcademySimulationRolePlay = isPureInstructor ? 'INSTRUCTOR' : requestedRolePlay;
  let effectiveInstructorId: number | null = isPureInstructor ? (targetActor.instructorId ?? null) : null;

  if (!isPureInstructor && effectiveRolePlay === 'INSTRUCTOR') {
    if (requestedInstructorId) {
      effectiveInstructorId = requestedInstructorId;
    } else if (targetActor.instructorId) {
      effectiveInstructorId = targetActor.instructorId;
    } else {
      const firstInstructor = await fastify.prisma?.crm?.crmAcademyInstructor?.findFirst?.({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      effectiveInstructorId = firstInstructor?.id ?? null;
    }
  } else if (effectiveRolePlay === 'AUTO' && targetActor.instructorId) {
    effectiveInstructorId = targetActor.instructorId;
  }

  return {
    actor,
    targetActor,
    actorStaffId: actor.id,
    actorStaffName: actor.displayName || actor.email || `Nhân sự #${actor.id}`,
    targetStaffId: targetActor.id,
    targetStaffName: targetActor.displayName || targetActor.email || `Nhân sự #${targetActor.id}`,
    isReadOnlyMentorView,
    canInspectOthers,
    canSwitchRolePlay,
    lockedToInstructor: isPureInstructor,
    effectiveRolePlay,
    effectiveInstructorId,
  };
}

export async function listAccessibleSimMentees(
  fastify: FastifyInstance,
  actor: AcademyActor,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademySimulationMenteeOption[]> {
  const canInspect = canManageAcademyRestricted(actor) || isManager(actor) || isTeamLeader(actor);
  if (!canInspect) return [];

  const visibleIds =
    !canManageAcademyRestricted(actor) && !isManager(actor) ? await visibleStaffIds(fastify, actor) : null;

  const [staffRows, instructors, deptMembers, teamMembers, workspaces] = await Promise.all([
    fastify.prisma.crm.crmStaff.findMany({
      where: { isActive: true, ...(visibleIds ? { id: { in: visibleIds } } : {}) },
      select: { id: true, displayName: true, email: true, role: true },
      orderBy: { displayName: 'asc' },
    }),
    fastify.prisma.crm.crmAcademyInstructor.findMany({
      where: { isActive: true, staffId: { not: null } },
      select: { id: true, staffId: true, displayName: true },
    }),
    fastify.prisma.crm.crmTeamMember.findMany({
      where: {
        isActive: true,
        team: { isActive: true, department: { code: ACADEMY_DEPARTMENT_CODE } },
      },
      select: { crmStaffId: true },
    }),
    TeamService.getActiveStaffIdsWithFallback
      ? TeamService.getActiveStaffIdsWithFallback(fastify, ACADEMY_TEAM_CODE, ACADEMY_TEAM_FALLBACK_CONFIG_KEY).catch(
          () => []
        )
      : Promise.resolve([] as number[]),
    resolveSimStore(fastify, overrideStore).listWorkspaces(),
  ]);

  const instructorByStaff = new Map<number, { id: number; displayName: string }>();
  for (const inst of instructors) {
    if (inst.staffId) instructorByStaff.set(inst.staffId, { id: inst.id, displayName: inst.displayName });
  }
  const academyIds = new Set<number>();
  for (const m of deptMembers) {
    if (m.crmStaffId) academyIds.add(m.crmStaffId);
  }
  for (const id of teamMembers as number[]) {
    academyIds.add(id);
  }
  for (const inst of instructors) {
    if (inst.staffId) academyIds.add(inst.staffId);
  }
  const wsByStaff = new Map(workspaces.map((ws) => [ws.staffId, ws]));

  return staffRows
    .filter((staff) => academyIds.has(staff.id) || wsByStaff.has(staff.id))
    .map((staff) => {
      const ws = wsByStaff.get(staff.id);
      const inst = instructorByStaff.get(staff.id);
      const attemptsCount = ws
        ? Object.values(ws.attemptsByLead).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0)
        : 0;
      const draftLeadsCount = ws ? Object.keys(ws.customLeads).length : 0;
      return {
        staffId: staff.id,
        displayName: staff.displayName,
        email: staff.email ?? null,
        instructorId: inst?.id ?? null,
        roleLabel: inst ? 'Giáo viên / Academy' : staff.role.toUpperCase(),
        activeAttemptsCount: attemptsCount,
        draftLeadsCount,
      };
    });
}

export async function buildAcademySimContextResponse(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademySimulationContextResponse> {
  const [mentees, ws] = await Promise.all([
    listAccessibleSimMentees(fastify, ctx.actor, overrideStore),
    resolveSimStore(fastify, overrideStore).getWorkspace(ctx.targetStaffId),
  ]);
  return {
    actorStaffId: ctx.actorStaffId,
    actorStaffName: ctx.actorStaffName,
    targetStaffId: ctx.targetStaffId,
    targetStaffName: ctx.targetStaffName,
    isReadOnlyMentorView: ctx.isReadOnlyMentorView,
    canInspectOthers: ctx.canInspectOthers,
    canSwitchRolePlay: ctx.canSwitchRolePlay,
    lockedToInstructor: ctx.lockedToInstructor,
    effectiveRolePlay: ctx.effectiveRolePlay,
    effectiveInstructorId: ctx.effectiveInstructorId,
    mentees,
    draftLeadCount: ws ? Object.keys(ws.customLeads).length : 0,
    overrideCount: ws ? Object.keys(ws.leadOverrides).length + Object.keys(ws.students).length : 0,
  };
}
