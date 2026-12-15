import type { FastifyInstance } from 'fastify';
import {
  maskPhoneNumber,
  type CustomerCare24hStaffOption,
  type CustomerCare24hStoreOption,
  type CustomerCare24hTaskSummary,
  type CustomerCareChannel,
  type CustomerCareOutcome,
  type CustomerCareSentiment,
  type CustomerCareTaskStatus,
  type SafeAny,
} from '@mos-lab/shared';

export interface EnrichedCustomerIdentity {
  name: string;
  phone: string;
  avatar: string | null;
}

export function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function fetchCustomerIdentityMap(
  fastify: FastifyInstance,
  customerIds: number[],
  maskPhone = false
): Promise<Map<number, EnrichedCustomerIdentity>> {
  const uniqueIds = [...new Set(customerIds.filter((id) => Number.isInteger(id) && id > 0))];
  const map = new Map<number, EnrichedCustomerIdentity>();
  if (uniqueIds.length === 0) return map;

  const placeholders = uniqueIds.map(() => '?').join(',');
  const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
    `
    SELECT
      u.id,
      COALESCE(NULLIF(TRIM(up.full_name), ''), NULLIF(TRIM(up.first_name), ''), up.username, CONCAT('KH #', u.id)) AS name,
      COALESCE(NULLIF(TRIM(uc.phone_number), ''), up.username, '') AS phone,
      up.avatar AS avatar
    FROM \`user\` u
    LEFT JOIN user_profile up ON up.user_id = u.id
    LEFT JOIN user_contact uc ON uc.user_id = u.id AND uc.is_disabled = 0
    WHERE u.id IN (${placeholders})
    GROUP BY u.id, name, up.username, up.avatar
    `,
    ...uniqueIds
  );

  for (const row of rows) {
    const id = Number(row.id);
    const rawPhone = String(row.phone || '');
    map.set(id, {
      name: String(row.name || `KH #${id}`),
      phone: maskPhone ? maskPhoneNumber(rawPhone) : rawPhone,
      avatar: row.avatar ? String(row.avatar) : null,
    });
  }

  return map;
}

export async function fetchStaffNameMap(
  fastify: FastifyInstance,
  staffIds: Array<number | null | undefined>
): Promise<Map<number, string>> {
  const uniqueIds = [...new Set(staffIds.filter((id): id is number => typeof id === 'number' && id > 0))];
  const map = new Map<number, string>();
  if (uniqueIds.length === 0) return map;

  const crmRows = await fastify.prisma.crm.crmStaff.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, displayName: true, username: true },
  });
  for (const s of crmRows) {
    map.set(s.id, s.displayName || s.username || `NV #${s.id}`);
  }

  const missing = uniqueIds.filter((id) => !map.has(id));
  if (missing.length > 0) {
    const placeholders = missing.map(() => '?').join(',');
    const legacyRows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `SELECT up.user_id AS id, COALESCE(NULLIF(TRIM(up.full_name), ''), up.username) AS name
       FROM user_profile up WHERE up.user_id IN (${placeholders})`,
      ...missing
    );
    for (const s of legacyRows) {
      map.set(Number(s.id), String(s.name || `NV #${s.id}`));
    }
  }

  return map;
}

export async function fetchActiveCareStores(fastify: FastifyInstance): Promise<CustomerCare24hStoreOption[]> {
  const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
    `
    SELECT cs.id, COALESCE(csl.client_store_name, CONCAT('CN #', cs.id)) AS name, cs.is_disabled AS isDisabled
    FROM client_store cs
    LEFT JOIN client_store_language csl ON csl.client_store_id = cs.id AND csl.language_id = 1
    WHERE cs.is_academy = 0
    ORDER BY cs.is_disabled ASC, cs.position ASC, cs.id ASC
    `
  );
  return rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name || `CN #${r.id}`),
    isDisabled: Boolean(r.isDisabled),
  }));
}

export async function fetchActiveStaffOptions(fastify: FastifyInstance): Promise<CustomerCare24hStaffOption[]> {
  const rows = await fastify.prisma.crm.crmStaff.findMany({
    where: { isActive: true },
    select: { id: true, displayName: true, username: true, role: true },
    orderBy: [{ displayName: 'asc' }],
  });
  return rows.map((r) => ({
    id: r.id,
    displayName: r.displayName || r.username,
    username: r.username,
    role: r.role,
  }));
}

export function mapTaskToSummary(row: SafeAny, staffMap: Map<number, string>): CustomerCare24hTaskSummary {
  return {
    id: row.id,
    orderId: row.orderId,
    customerId: row.customerId,
    storeId: row.storeId,
    storeName: row.storeName,
    serviceNames: row.serviceNames,
    serviceCategory: row.serviceCategory,
    technicianId: row.technicianId,
    technicianName: row.technicianName,
    ccStaffId: row.ccStaffId,
    bookerStaffId: row.bookerStaffId,
    doneAt: row.doneAt.toISOString(),
    dueAt: row.dueAt.toISOString(),
    status: row.status as CustomerCareTaskStatus,
    lockedByStaffId: row.lockedByStaffId,
    lockedByStaffName: row.lockedByStaffId ? staffMap.get(row.lockedByStaffId) || `NV #${row.lockedByStaffId}` : null,
    lockedAt: row.lockedAt ? row.lockedAt.toISOString() : null,
    lockExpiresAt: row.lockExpiresAt ? row.lockExpiresAt.toISOString() : null,
    lockVersion: row.lockVersion,
    handledByStaffId: row.handledByStaffId,
    handledByStaffName: row.handledByStaffId
      ? staffMap.get(row.handledByStaffId) || `NV #${row.handledByStaffId}`
      : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    careChannel: (row.careChannel as CustomerCareChannel) || null,
    careOutcome: (row.careOutcome as CustomerCareOutcome) || null,
    feedbackSentiment: (row.feedbackSentiment as CustomerCareSentiment) || null,
    satisfactionScore: row.satisfactionScore ?? null,
    feedbackTags: parseTagsJson(row.feedbackTagsJson),
    feedbackSummary: row.feedbackSummary ?? null,
    careNote: row.careNote ?? null,
    attemptCount: row.attemptCount,
    source: row.source,
    createdAt: row.createdAt.toISOString(),
  };
}
