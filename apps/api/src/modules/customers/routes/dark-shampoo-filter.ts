import type { FastifyReply, FastifyRequest } from 'fastify';
import { SHAMPOO_MINUTES, isAdminOrSuperAdminRole } from '@mos-lab/shared';

export async function guardShampooFilter(request: FastifyRequest, reply: FastifyReply) {
  const { shampooMinutes } = request.query as { shampooMinutes?: string };
  if (shampooMinutes === undefined) return;
  if (!isAdminOrSuperAdminRole(request.user?.role)) {
    return reply.code(403).send({ message: 'Chỉ quản trị viên được lọc lịch Pilot.' });
  }
  if (
    typeof shampooMinutes !== 'string' ||
    shampooMinutes.split(',').some((value) => !SHAMPOO_MINUTES.some((minutes) => String(minutes) === value))
  ) {
    return reply.code(400).send({ message: 'Gói gội đầu không hợp lệ.' });
  }
}

export function addShampooFilter(value: string | undefined, clauses: string[], params: unknown[]) {
  if (!value) return;
  const selected = value.split(',');
  const minutes = SHAMPOO_MINUTES.filter((item) => selected.includes(String(item)));
  clauses.push(`EXISTS (SELECT 1 FROM mos_lab.crm_dark_shampoo_sessions shampoo
    WHERE shampoo.customer_id = u.id AND shampoo.status <> 'CANCELLED'
    AND shampoo.minutes IN (${minutes.map(() => '?').join(',')}))`);
  params.push(...minutes);
}
