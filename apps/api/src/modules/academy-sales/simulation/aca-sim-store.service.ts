import type { FastifyInstance } from 'fastify';
import {
  ACA_SIM_DRAFT_ID_START,
  type AcademyFollowUpTask,
  type AcademyLead,
  type AcademyLeadActivity,
  type AcademySimulationAttemptSummary,
  type AcademyStudentDetail,
  type AcademyTalentAssessment,
} from '@mos-lab/shared';
import { AcademySalesError } from '../sales/academy-sales-helpers.js';

export const ACA_SIM_WORKSPACE_PREFIX = 'ACA_SIM_WS:';

export interface AcademySimWorkspaceState {
  version: 1;
  staffId: number;
  updatedAt: string;
  nextSeq: number;
  customLeads: Record<number, AcademyLead>;
  leadOverrides: Record<number, Partial<AcademyLead>>;
  leadActivities: Record<number, AcademyLeadActivity[]>;
  followUps: Record<number, AcademyFollowUpTask>;
  assessments: Record<number, AcademyTalentAssessment>;
  hiddenLiveAssessmentIdsByLead: Record<number, number[]>;
  students: Record<number, AcademyStudentDetail>;
  hiddenLiveStudentIds: number[];
  attemptsByLead: Record<number, AcademySimulationAttemptSummary[]>;
}

export interface AcaSimStoreAdapter {
  getWorkspace(staffId: number): Promise<AcademySimWorkspaceState | null>;
  saveWorkspace(staffId: number, state: AcademySimWorkspaceState): Promise<void>;
  deleteWorkspace(staffId: number): Promise<void>;
  listWorkspaces(): Promise<AcademySimWorkspaceState[]>;
}

export function getAcaSimWorkspaceKey(staffId: number): string {
  const safeId = Math.max(1, Math.floor(Number(staffId) || 0));
  const key = `${ACA_SIM_WORKSPACE_PREFIX}${safeId}`;
  if (key.length > 48) {
    throw new AcademySalesError('Simulation workspace key exceeds CrmConfig limit.', 500);
  }
  return key;
}

export function createEmptySimWorkspace(staffId: number): AcademySimWorkspaceState {
  return {
    version: 1,
    staffId: Math.max(1, Math.floor(Number(staffId) || 0)),
    updatedAt: new Date().toISOString(),
    nextSeq: 1,
    customLeads: {},
    leadOverrides: {},
    leadActivities: {},
    followUps: {},
    assessments: {},
    hiddenLiveAssessmentIdsByLead: {},
    students: {},
    hiddenLiveStudentIds: [],
    attemptsByLead: {},
  };
}

function normalizeSimWorkspace(
  raw: string | null | undefined,
  fallbackStaffId: number
): AcademySimWorkspaceState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AcademySimWorkspaceState>;
    if (!parsed || typeof parsed !== 'object') return null;
    const base = createEmptySimWorkspace(parsed.staffId || fallbackStaffId);
    return {
      ...base,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : base.updatedAt,
      nextSeq: Math.max(1, Math.floor(Number(parsed.nextSeq) || 1)),
      customLeads: parsed.customLeads && typeof parsed.customLeads === 'object' ? parsed.customLeads : {},
      leadOverrides: parsed.leadOverrides && typeof parsed.leadOverrides === 'object' ? parsed.leadOverrides : {},
      leadActivities: parsed.leadActivities && typeof parsed.leadActivities === 'object' ? parsed.leadActivities : {},
      followUps: parsed.followUps && typeof parsed.followUps === 'object' ? parsed.followUps : {},
      assessments: parsed.assessments && typeof parsed.assessments === 'object' ? parsed.assessments : {},
      hiddenLiveAssessmentIdsByLead:
        parsed.hiddenLiveAssessmentIdsByLead && typeof parsed.hiddenLiveAssessmentIdsByLead === 'object'
          ? parsed.hiddenLiveAssessmentIdsByLead
          : {},
      students: parsed.students && typeof parsed.students === 'object' ? parsed.students : {},
      hiddenLiveStudentIds: Array.isArray(parsed.hiddenLiveStudentIds) ? parsed.hiddenLiveStudentIds : [],
      attemptsByLead: parsed.attemptsByLead && typeof parsed.attemptsByLead === 'object' ? parsed.attemptsByLead : {},
    };
  } catch {
    return null;
  }
}

export function allocateSimId(state: AcademySimWorkspaceState): number {
  const seq = Math.max(1, Math.floor(Number(state.nextSeq) || 1));
  state.nextSeq = seq + 1;
  const staffShard = Math.max(0, state.staffId % 80_000);
  return ACA_SIM_DRAFT_ID_START + staffShard * 1_000 + seq;
}

export function isSimDraftId(id: number | null | undefined): boolean {
  return Number(id) >= ACA_SIM_DRAFT_ID_START;
}

export function createPrismaSimStore(fastify: FastifyInstance): AcaSimStoreAdapter {
  return {
    async getWorkspace(staffId: number) {
      const key = getAcaSimWorkspaceKey(staffId);
      const row = await fastify.prisma.crm.crmConfig.findUnique({ where: { key } });
      return normalizeSimWorkspace(row?.value, staffId);
    },
    async saveWorkspace(staffId: number, state: AcademySimWorkspaceState) {
      const key = getAcaSimWorkspaceKey(staffId);
      const payload: AcademySimWorkspaceState = {
        ...state,
        staffId: Math.max(1, Math.floor(Number(staffId) || 0)),
        updatedAt: new Date().toISOString(),
      };
      const value = JSON.stringify(payload);
      await fastify.prisma.crm.crmConfig.upsert({
        where: { key },
        create: { key, value },
        update: { value },
      });
    },
    async deleteWorkspace(staffId: number) {
      const key = getAcaSimWorkspaceKey(staffId);
      await fastify.prisma.crm.crmConfig.deleteMany({ where: { key } });
    },
    async listWorkspaces() {
      const rows = await fastify.prisma.crm.crmConfig.findMany({
        where: { key: { startsWith: ACA_SIM_WORKSPACE_PREFIX } },
      });
      const result: AcademySimWorkspaceState[] = [];
      for (const row of rows) {
        const staffId = Number(row.key.slice(ACA_SIM_WORKSPACE_PREFIX.length)) || 0;
        const parsed = normalizeSimWorkspace(row.value, staffId);
        if (parsed) result.push(parsed);
      }
      return result;
    },
  };
}

export function createMemorySimStore(): AcaSimStoreAdapter {
  const data = new Map<string, string>();
  return {
    async getWorkspace(staffId: number) {
      return normalizeSimWorkspace(data.get(getAcaSimWorkspaceKey(staffId)), staffId);
    },
    async saveWorkspace(staffId: number, state: AcademySimWorkspaceState) {
      data.set(
        getAcaSimWorkspaceKey(staffId),
        JSON.stringify({ ...state, staffId, updatedAt: new Date().toISOString() })
      );
    },
    async deleteWorkspace(staffId: number) {
      data.delete(getAcaSimWorkspaceKey(staffId));
    },
    async listWorkspaces() {
      const result: AcademySimWorkspaceState[] = [];
      for (const [key, raw] of data.entries()) {
        if (!key.startsWith(ACA_SIM_WORKSPACE_PREFIX)) continue;
        const staffId = Number(key.slice(ACA_SIM_WORKSPACE_PREFIX.length)) || 0;
        const parsed = normalizeSimWorkspace(raw, staffId);
        if (parsed) result.push(parsed);
      }
      return result;
    },
  };
}

const staffLocks = new Map<number, Promise<void>>();

export async function withSimWorkspaceLock<T>(staffId: number, fn: () => Promise<T>): Promise<T> {
  const safeId = Math.max(1, Math.floor(Number(staffId) || 0));
  const previous = staffLocks.get(safeId) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current);
  staffLocks.set(safeId, chained);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (staffLocks.get(safeId) === chained) {
      staffLocks.delete(safeId);
    }
  }
}

export function resolveSimStore(fastify: FastifyInstance, overrideStore?: AcaSimStoreAdapter): AcaSimStoreAdapter {
  return overrideStore ?? createPrismaSimStore(fastify);
}

export async function loadOrCreateSimWorkspace(
  fastify: FastifyInstance,
  staffId: number,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademySimWorkspaceState> {
  const store = resolveSimStore(fastify, overrideStore);
  const existing = await store.getWorkspace(staffId);
  return existing ?? createEmptySimWorkspace(staffId);
}
