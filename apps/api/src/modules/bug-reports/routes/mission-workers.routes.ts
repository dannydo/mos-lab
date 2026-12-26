import {
  classifyAgNodeFromProvisionerId,
  MISSION_WORKER_IDS,
  type MissionWorkerId,
  type MissionWorkerState,
} from '@mos-lab/shared';
import type { FastifyInstance } from 'fastify';
import { InboxImplementationService } from '../inbox-implementation.service.js';
import { InboxWorkerStatusService } from '../inbox-worker-status.service.js';
import { requireAuth } from '../../../middlewares/auth.js';
import { requireBugInboxRead, requireDanny, requireIdeTaskBridge } from './bug-report-route-guards.js';

const keyFor = (id: MissionWorkerId) => 'MISSION_SWITCH_' + id;
const pulseFor = (id: MissionWorkerId) => 'MISSION_READY_' + id;
const isId = (value: unknown): value is MissionWorkerId => MISSION_WORKER_IDS.some((id) => id === value);

async function readState(app: FastifyInstance): Promise<MissionWorkerState[]> {
  const settings = await app.prisma.crm.crmConfig.findMany({
    where: { key: { in: MISSION_WORKER_IDS.flatMap((id) => [keyFor(id), pulseFor(id)]) } },
  });
  const values = new Map(settings.map((row) => [row.key, row.value]));
  return MISSION_WORKER_IDS.map((id) => {
    const setting = values.get(keyFor(id));
    const pulse = values.get(pulseFor(id));
    const enabled = setting === undefined ? id.startsWith('CODEX_') : setting === 'on';
    const lastSeenAt = pulse?.slice(1) || null;
    const ready = Boolean(
      lastSeenAt && pulse?.startsWith('1') && Math.abs(Date.now() - Date.parse(lastSeenAt)) < 45000
    );
    return { id, enabled, ready, lastSeenAt };
  });
}

export async function claimMission(app: FastifyInstance, provisioner: string) {
  const machine = classifyAgNodeFromProvisionerId(provisioner) === 'AG_WIN' ? 'ZORIN' : 'MAC';
  const engine = /codex/i.test(provisioner) ? 'CODEX' : 'AG';
  const id: MissionWorkerId = `${engine}_${machine}`;
  const states = await readState(app);
  const state = states.find((worker) => worker.id === id);
  if (!state?.enabled || !state.ready) return null;
  const zorinAvailable = states.some((row) => row.id === `${engine}_ZORIN` && row.enabled && row.ready);
  InboxWorkerStatusService.recordHeartbeat('AG', provisioner, app);
  return InboxImplementationService.claimAgTaskProvisioning(app, provisioner, zorinAvailable);
}

export function registerMissionWorkers(app: FastifyInstance) {
  app.get(
    '/bug-reports/mission-workers',
    { preHandler: [requireAuth, requireBugInboxRead] },
    async (_request, reply) => {
      const data = await readState(app);
      return reply.header('Cache-Control', 'no-store').send({ data });
    }
  );
  app.patch('/bug-reports/mission-workers/:id', { preHandler: [requireAuth, requireDanny] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const enabled = (request.body as { enabled?: unknown } | undefined)?.enabled;
    if (!isId(id) || typeof enabled !== 'boolean')
      return reply.code(400).send({ message: 'Cấu hình worker không hợp lệ.' });
    const key = keyFor(id);
    const value = enabled ? 'on' : 'off';
    await app.prisma.crm.crmConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
    const data = await readState(app);
    request.log.info({ worker: id, enabled, actorStaffId: request.user.id }, 'Mission worker setting changed');
    return reply.send({ data });
  });
  // The service reports capability separately from the operator's persistent switch.
  app.post('/ide-task-bridge/mission-workers/sync', { preHandler: [requireIdeTaskBridge] }, async (request, reply) => {
    const { machine, workers } = (request.body ?? {}) as { machine?: string; workers?: MissionWorkerState[] };
    if (machine !== 'ZORIN' && machine !== 'MAC') return reply.code(400).send({ message: 'Máy không hợp lệ.' });
    const expected = MISSION_WORKER_IDS.filter((id) => id.endsWith('_' + machine));
    if (
      !Array.isArray(workers) ||
      workers.length !== 2 ||
      expected.length !== 2 ||
      !expected.every((id) =>
        workers.some((w) => w?.id === id && typeof w.ready === 'boolean' && typeof w.enabled === 'boolean')
      )
    ) {
      return reply.code(400).send({ message: 'Trạng thái máy không hợp lệ.' });
    }
    for (const { id, enabled, ready } of workers) {
      const key = keyFor(id);
      const pulse = pulseFor(id);
      const value = (ready ? '1' : '0') + new Date().toISOString();
      await app.prisma.crm.crmConfig.upsert({
        where: { key },
        create: { key, value: enabled ? 'on' : 'off' },
        update: {},
      });
      await app.prisma.crm.crmConfig.upsert({
        where: { key: pulse },
        create: { key: pulse, value },
        update: { value },
      });
    }
    return reply.send({ data: (await readState(app)).filter((w) => expected.includes(w.id)) });
  });
}
