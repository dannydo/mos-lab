import Fastify from 'fastify';
import type { CrmDarkShampooSession as Row } from '../../../../generated/crm-client/index.js';
import { registerDarkShampooRoutes } from '../detail/dark-shampoo.routes.js';

export async function shampooFixture(role = 'admin') {
  const app = Fastify();
  const rows: Row[] = [];
  const matches = (row: Row, where: Partial<Row>) =>
    Object.entries(where).every(([key, value]) => row[key as keyof Row] === value);

  app.decorateRequest('jwtVerify', async function (this: { user: unknown }) {
    this.user = { id: 99, role, displayName: 'QA', username: 'pilot-qa' };
  });
  const sessions = {
    async create({ data }: { data: Row }) {
      if (rows.some((row) => row.requestId === data.requestId)) throw { code: 'P2002' };
      const row = { ...data, status: 'BOOKED', version: 1, id: rows.length + 1, checkedInAt: null, completedAt: null };
      rows.push(row);
      return row;
    },
    async findUnique({ where }: { where: Partial<Row> }) {
      return rows.find((row) => matches(row, where)) ?? null;
    },
    async findMany({ where = {}, select }: { where?: Partial<Row>; select: Partial<Record<keyof Row, boolean>> }) {
      return rows
        .filter((row) => matches(row, where))
        .map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => select[key as keyof Row])));
    },
    async update({ where, data }: { where: Partial<Row>; data: Partial<Row> }) {
      const row = rows.find((item) => matches(item, where));
      if (!row) throw { code: 'P2025' };
      return Object.assign(row, data, { version: row.version + 1 });
    },
    async groupBy({ where }: { where: Partial<Row> }) {
      const selected = rows.filter((row) => matches(row, where));
      return [...new Set(selected.map((row) => row.minutes))].map((minutes) => {
        const group = selected.filter((row) => row.minutes === minutes);
        const rated = group.filter((row) => row.rating !== null);
        const total = (key: 'revenue' | 'materialCost' | 'technicianCost') =>
          group.reduce((sum, row) => sum + row[key], 0);
        return {
          minutes,
          _count: { _all: group.length },
          _sum: {
            revenue: total('revenue'),
            materialCost: total('materialCost'),
            technicianCost: total('technicianCost'),
          },
          _avg: {
            rating: rated.length ? rated.reduce((sum, row) => sum + Number(row.rating), 0) / rated.length : null,
          },
        };
      });
    },
  };
  app.decorate('prisma', {
    crm: { crmDarkShampooSession: sessions, crmMenuAccessAudit: { create: async () => ({}) } },
    legacy: {
      user: { findUnique: async ({ where }: { where: { id: number } }) => (where.id === 501 ? where : null) },
      user_profile: { findMany: async () => [{ user_id: 501, full_name: 'Khách QA' }] },
      user_contact: { groupBy: async () => [{ user_id: 501, _max: { phone_number: '0900000501' } }] },
    },
  } as unknown as typeof app.prisma);
  await app.register(registerDarkShampooRoutes, { prefix: '/api' });
  return app;
}
