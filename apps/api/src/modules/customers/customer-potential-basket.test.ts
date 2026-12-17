import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { resolveMenuKeysForApiPath, type SafeAny } from '@mos-lab/shared';
import { registerCustomerPotentialBasketRoutes } from './routes/customer-potential-basket.routes.js';
import { CustomerPotentialBasketService } from './services/customer-potential-basket.service.js';

interface BasketRow {
  id: number;
  staffId: number;
  name: string;
  color: string;
  description: string | null;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

interface ItemRow {
  id: number;
  basketId: number;
  staffId: number;
  legacyUserId: number;
  note: string | null;
  pinnedAt: Date;
  updatedAt: Date;
}

function createInMemoryApp(user: { id: number; role: string; username?: string }, assignedCustomerIds: number[] = []) {
  const app = Fastify();
  let nextBasketId = 1;
  let nextItemId = 1;
  const baskets: BasketRow[] = [];
  const items: ItemRow[] = [];

  app.decorateRequest('user', null as SafeAny);
  app.addHook('onRequest', async (req) => {
    (req as SafeAny).user = { ...user };
    (req as SafeAny).jwtVerify = async () => {};
  });

  const buildCrmDelegate = () => ({
    crmStaff: {
      findUnique: async () => ({ id: user.id, role: user.role, isActive: true }),
    },
    crmCustomerAssignment: {
      findMany: async (args: SafeAny) => {
        if (args?.where?.staffId !== user.id) return [];
        return assignedCustomerIds.map((id) => ({ legacyUserId: id }));
      },
      findFirst: async (args: SafeAny) => {
        const uid = Number(args?.where?.legacyUserId);
        if (args?.where?.staffId === user.id && assignedCustomerIds.includes(uid)) {
          return { id: uid };
        }
        return null;
      },
    },
    crmCampaignCustomer: {
      findMany: async () => [],
    },
    crmCustomerPotentialBasket: {
      findMany: async (args: SafeAny) => {
        return baskets
          .filter((b) => {
            if (args?.where?.staffId !== undefined && b.staffId !== args.where.staffId) return false;
            if (args?.where?.id?.in && !args.where.id.in.includes(b.id)) return false;
            return true;
          })
          .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
      },
      findFirst: async (args: SafeAny) => {
        return (
          baskets.find(
            (b) =>
              (args?.where?.id === undefined || b.id === args.where.id) &&
              (args?.where?.staffId === undefined || b.staffId === args.where.staffId)
          ) || null
        );
      },
      create: async (args: SafeAny) => {
        const now = new Date();
        const row: BasketRow = {
          id: nextBasketId++,
          staffId: args.data.staffId,
          name: args.data.name,
          color: args.data.color || 'amber',
          description: args.data.description ?? null,
          sortOrder: args.data.sortOrder ?? 0,
          createdAt: now,
          updatedAt: now,
        };
        baskets.push(row);
        return row;
      },
      update: async (args: SafeAny) => {
        const row = baskets.find((b) => b.id === args.where.id);
        if (!row) throw new Error('Not found');
        Object.assign(row, args.data, { updatedAt: new Date() });
        return row;
      },
      delete: async (args: SafeAny) => {
        const idx = baskets.findIndex((b) => b.id === args.where.id);
        if (idx === -1) throw new Error('Not found');
        const [removed] = baskets.splice(idx, 1);
        for (let i = items.length - 1; i >= 0; i -= 1) {
          if (items[i].basketId === removed.id) items.splice(i, 1);
        }
        return removed;
      },
    },
    crmCustomerPotentialBasketItem: {
      findMany: async (args: SafeAny) => {
        const matched = items.filter((item) => {
          if (args?.where?.staffId !== undefined && item.staffId !== args.where.staffId) return false;
          if (args?.where?.basketId !== undefined && item.basketId !== args.where.basketId) return false;
          if (args?.where?.legacyUserId?.in && !args.where.legacyUserId.in.includes(item.legacyUserId)) return false;
          return true;
        });
        if (args?.include?.basket) {
          return matched.map((item) => ({
            ...item,
            basket: baskets.find((b) => b.id === item.basketId)!,
          }));
        }
        return matched;
      },
      upsert: async (args: SafeAny) => {
        const key = args.where.basketId_legacyUserId;
        const existing = items.find((i) => i.basketId === key.basketId && i.legacyUserId === key.legacyUserId);
        if (existing) {
          Object.assign(existing, args.update, { updatedAt: new Date() });
          return existing;
        }
        const created: ItemRow = {
          id: nextItemId++,
          basketId: args.create.basketId,
          staffId: args.create.staffId,
          legacyUserId: args.create.legacyUserId,
          note: args.create.note ?? null,
          pinnedAt: args.create.pinnedAt || new Date(),
          updatedAt: new Date(),
        };
        items.push(created);
        return created;
      },
      deleteMany: async (args: SafeAny) => {
        let count = 0;
        for (let i = items.length - 1; i >= 0; i -= 1) {
          const item = items[i];
          if (args?.where?.staffId !== undefined && item.staffId !== args.where.staffId) continue;
          if (args?.where?.legacyUserId !== undefined) {
            if (typeof args.where.legacyUserId === 'number' && item.legacyUserId !== args.where.legacyUserId) continue;
            if (args.where.legacyUserId?.in && !args.where.legacyUserId.in.includes(item.legacyUserId)) continue;
          }
          if (args?.where?.basketId !== undefined) {
            if (typeof args.where.basketId === 'number' && item.basketId !== args.where.basketId) continue;
            if (args.where.basketId?.notIn && args.where.basketId.notIn.includes(item.basketId)) continue;
          }
          items.splice(i, 1);
          count += 1;
        }
        return { count };
      },
    },
  });

  const crm = buildCrmDelegate() as SafeAny;
  crm.$transaction = async (fn: (tx: SafeAny) => Promise<unknown>) => fn(crm);

  app.decorate('prisma', { crm, legacy: { $queryRawUnsafe: async () => [] } } as SafeAny);
  return { app, baskets, items };
}

test('potential basket API paths map to my-customers/customers-all menu keys', () => {
  const keys = resolveMenuKeysForApiPath('/api/customers/potential-baskets');
  assert.equal(keys.includes('my-customers'), true);
  assert.equal(keys.includes('customers-all'), true);
  assert.equal(keys.includes('__ADMIN_ONLY_DEFAULT__'), false);
});

test('CV role is strictly blocked from potential baskets', async () => {
  const { app } = createInMemoryApp({ id: 90, role: 'cv' });
  await registerCustomerPotentialBasketRoutes(app);

  const res = await app.inject({
    method: 'GET',
    url: '/customers/potential-baskets',
    headers: { authorization: 'Bearer mock' },
  });
  assert.equal(res.statusCode, 403);
});

test('telesales can create personal baskets, prevent duplicates, pin assigned customers, and block unassigned ones', async () => {
  const { app, baskets } = createInMemoryApp({ id: 77, role: 'telesales', username: 'quockhanh' }, [101, 102]);
  await registerCustomerPotentialBasketRoutes(app);

  // 1. Create custom basket
  const createRes = await app.inject({
    method: 'POST',
    url: '/customers/potential-baskets',
    headers: { authorization: 'Bearer mock' },
    payload: { name: 'VIP Chăm Sóc Đầu Tháng', color: 'rose', description: 'Các chị hẹn đầu tháng' },
  });
  assert.equal(createRes.statusCode, 201);
  const createdJson = createRes.json();
  assert.equal(createdJson.basket.name, 'VIP Chăm Sóc Đầu Tháng');
  assert.equal(createdJson.basket.color, 'rose');

  // 2. Duplicate basket name (case-insensitive) -> 409
  const dupRes = await app.inject({
    method: 'POST',
    url: '/customers/potential-baskets',
    headers: { authorization: 'Bearer mock' },
    payload: { name: 'vip chăm sóc đầu tháng', color: 'amber' },
  });
  assert.equal(dupRes.statusCode, 409);

  // 3. Pin assigned customers (101, 102) with inline creation of a second basket
  const pinRes = await app.inject({
    method: 'POST',
    url: '/customers/potential-baskets/items',
    headers: { authorization: 'Bearer mock' },
    payload: {
      customerIds: [101, 102],
      basketIds: [createdJson.basket.id],
      newBasketName: 'Thích Nối Tự Nhiên',
      newBasketColor: 'emerald',
      note: 'Nhắn Zalo trước 2 ngày',
    },
  });
  assert.equal(pinRes.statusCode, 200);
  const pinJson = pinRes.json();
  assert.equal(pinJson.pinnedCount, 2);
  assert.equal(pinJson.response.totalUniqueCustomers, 2);
  assert.equal(pinJson.response.baskets.length, 2);

  // 4. Block pinning an unassigned customer (999) for telesales
  const forbiddenPinRes = await app.inject({
    method: 'POST',
    url: '/customers/potential-baskets/items',
    headers: { authorization: 'Bearer mock' },
    payload: { customerIds: [999], basketIds: [createdJson.basket.id] },
  });
  assert.equal(forbiddenPinRes.statusCode, 403);

  // 5. Re-classify single customer 101 to only second basket via PUT
  const secondBasket = baskets.find((b) => b.name === 'Thích Nối Tự Nhiên')!;
  const putRes = await app.inject({
    method: 'PUT',
    url: '/customers/potential-baskets/customers/101',
    headers: { authorization: 'Bearer mock' },
    payload: { basketIds: [secondBasket.id], note: 'Chốt lịch thứ 6' },
  });
  assert.equal(putRes.statusCode, 200);
  const putJson = putRes.json();
  assert.equal(putJson.potentialBaskets.length, 1);
  assert.equal(putJson.potentialBaskets[0].basketName, 'Thích Nối Tự Nhiên');
  assert.equal(putJson.potentialBaskets[0].note, 'Chốt lịch thứ 6');

  // 6. Filter resolution returns only matching basket IDs for this staff
  const filteredIds = await CustomerPotentialBasketService.resolveFilterCustomerIds(app, 77, createdJson.basket.id);
  assert.deepEqual(filteredIds, [102]);
  const otherStaffIds = await CustomerPotentialBasketService.resolveFilterCustomerIds(app, 88, createdJson.basket.id);
  assert.deepEqual(otherStaffIds, []);

  // 7. Unpin 102 from all baskets
  const unpinRes = await app.inject({
    method: 'POST',
    url: '/customers/potential-baskets/items/remove',
    headers: { authorization: 'Bearer mock' },
    payload: { customerIds: [102] },
  });
  assert.equal(unpinRes.statusCode, 200);
  assert.equal(unpinRes.json().response.totalUniqueCustomers, 1);
});
