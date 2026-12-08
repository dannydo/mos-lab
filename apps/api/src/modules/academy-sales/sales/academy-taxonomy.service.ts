import type { FastifyInstance } from 'fastify';
import {
  type AcademyLeadTaxonomyOption,
  type AcademyTaxonomyTone,
  type UpsertAcademyLeadTaxonomyRequest,
  removeVietnameseTones,
} from '@mos-lab/shared';
import {
  AcademySalesError,
  assertAcademyAccess,
  canManageAcademySales,
  type AcademyActor,
} from './academy-sales-helpers.js';

const VALID_TONES = new Set<AcademyTaxonomyTone>(['default', 'blue', 'purple', 'emerald', 'amber', 'rose', 'cyan']);

export const DEFAULT_ACADEMY_SOURCES: Array<{
  code: string;
  name: string;
  tone: AcademyTaxonomyTone;
  sortOrder: number;
}> = [
  { code: 'fb_ads', name: 'Facebook Ads (Pancake)', tone: 'blue', sortOrder: 1 },
  { code: 'tiktok_ads', name: 'TikTok Ads (Pancake)', tone: 'purple', sortOrder: 2 },
  { code: 'zalo_hotline', name: 'Zalo / Hotline', tone: 'cyan', sortOrder: 3 },
  { code: 'workshop', name: 'Workshop', tone: 'amber', sortOrder: 4 },
  { code: 'referral', name: 'Học viên cũ giới thiệu', tone: 'emerald', sortOrder: 5 },
  { code: 'walkin', name: 'Salon Wings / Walk-in', tone: 'default', sortOrder: 6 },
];

export const DEFAULT_ACADEMY_CATEGORIES: Array<{
  code: string;
  name: string;
  tone: AcademyTaxonomyTone;
  sortOrder: number;
}> = [
  { code: 'domestic_new', name: 'Trong nước - Nghề mới', tone: 'blue', sortOrder: 1 },
  { code: 'overseas', name: 'Việt Kiều / Đi nước ngoài', tone: 'purple', sortOrder: 2 },
  { code: 'salon_owner', name: 'Chủ tiệm nâng cao', tone: 'amber', sortOrder: 3 },
  { code: 'workshop_1d', name: 'Workshop 1 ngày', tone: 'cyan', sortOrder: 4 },
];

function normalizeCode(name: string, provided?: string) {
  const raw = removeVietnameseTones(provided || name)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 52);
  return raw || `item_${Date.now()}`;
}

function normalizeTone(tone?: string): AcademyTaxonomyTone {
  return VALID_TONES.has(tone as AcademyTaxonomyTone) ? (tone as AcademyTaxonomyTone) : 'default';
}

export function toTaxonomyOption(row: {
  id: number;
  code: string;
  name: string;
  tone: string;
  sortOrder: number;
  isActive: boolean;
}): AcademyLeadTaxonomyOption {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    tone: normalizeTone(row.tone),
    sortOrder: row.sortOrder,
    isActive: Boolean(row.isActive),
  };
}

export async function ensureDefaultAcademySources(fastify: FastifyInstance) {
  const model = fastify.prisma?.crm?.crmAcademyLeadSource;
  if (!model) return;
  const count = await model.count();
  if (count === 0) {
    await model.createMany({ data: DEFAULT_ACADEMY_SOURCES, skipDuplicates: true });
  }
}

export async function ensureDefaultAcademyCategories(fastify: FastifyInstance) {
  const model = fastify.prisma?.crm?.crmAcademyLeadCategory;
  if (!model) return;
  const count = await model.count();
  if (count === 0) {
    await model.createMany({ data: DEFAULT_ACADEMY_CATEGORIES, skipDuplicates: true });
  }
}

export async function listAcademyLeadSources(
  fastify: FastifyInstance,
  actor: AcademyActor
): Promise<AcademyLeadTaxonomyOption[]> {
  assertAcademyAccess(actor);
  await ensureDefaultAcademySources(fastify);
  const rows = await fastify.prisma.crm.crmAcademyLeadSource.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  return rows.map(toTaxonomyOption);
}

export async function upsertAcademyLeadSource(
  fastify: FastifyInstance,
  actor: AcademyActor,
  input: UpsertAcademyLeadTaxonomyRequest,
  id?: number
): Promise<AcademyLeadTaxonomyOption> {
  assertAcademyAccess(actor);
  if (!canManageAcademySales(actor)) {
    throw new AcademySalesError('Bạn không có quyền cấu hình nguồn lead Academy.', 403);
  }
  const name = String(input.name || '').trim();
  if (!name) throw new AcademySalesError('Tên nguồn lead là bắt buộc.');

  const tone = normalizeTone(input.tone);
  const sortOrder = Math.max(0, Math.round(Number(input.sortOrder) || 0));
  const isActive = input.isActive !== false;

  if (id) {
    const updated = await fastify.prisma.crm.crmAcademyLeadSource.update({
      where: { id },
      data: { name, tone, sortOrder, isActive },
    });
    return toTaxonomyOption(updated);
  }

  let code = normalizeCode(name, input.code);
  const conflict = await fastify.prisma.crm.crmAcademyLeadSource.findUnique({ where: { code } });
  if (conflict) code = `${code.slice(0, 44)}_${Date.now().toString().slice(-6)}`;

  const created = await fastify.prisma.crm.crmAcademyLeadSource.create({
    data: { code, name, tone, sortOrder, isActive },
  });
  return toTaxonomyOption(created);
}

export async function listAcademyLeadCategories(
  fastify: FastifyInstance,
  actor: AcademyActor
): Promise<AcademyLeadTaxonomyOption[]> {
  assertAcademyAccess(actor);
  await ensureDefaultAcademyCategories(fastify);
  const rows = await fastify.prisma.crm.crmAcademyLeadCategory.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  return rows.map(toTaxonomyOption);
}

export async function upsertAcademyLeadCategory(
  fastify: FastifyInstance,
  actor: AcademyActor,
  input: UpsertAcademyLeadTaxonomyRequest,
  id?: number
): Promise<AcademyLeadTaxonomyOption> {
  assertAcademyAccess(actor);
  if (!canManageAcademySales(actor)) {
    throw new AcademySalesError('Bạn không có quyền cấu hình thể loại lead Academy.', 403);
  }
  const name = String(input.name || '').trim();
  if (!name) throw new AcademySalesError('Tên thể loại lead là bắt buộc.');

  const tone = normalizeTone(input.tone);
  const sortOrder = Math.max(0, Math.round(Number(input.sortOrder) || 0));
  const isActive = input.isActive !== false;

  if (id) {
    const updated = await fastify.prisma.crm.crmAcademyLeadCategory.update({
      where: { id },
      data: { name, tone, sortOrder, isActive },
    });
    return toTaxonomyOption(updated);
  }

  let code = normalizeCode(name, input.code);
  const conflict = await fastify.prisma.crm.crmAcademyLeadCategory.findUnique({ where: { code } });
  if (conflict) code = `${code.slice(0, 44)}_${Date.now().toString().slice(-6)}`;

  const created = await fastify.prisma.crm.crmAcademyLeadCategory.create({
    data: { code, name, tone, sortOrder, isActive },
  });
  return toTaxonomyOption(created);
}
