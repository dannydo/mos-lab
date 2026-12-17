import type { FastifyInstance } from 'fastify';
import {
  type CreatePotentialBasketInput,
  type CustomerPotentialBasketSummary,
  type CustomerPotentialBasketTag,
  type PinPotentialCustomersInput,
  type PotentialBasketColor,
  type PotentialBasketsListResponse,
  type SetCustomerPotentialBasketsInput,
  type UnpinPotentialCustomersInput,
  type UpdatePotentialBasketInput,
  isCvRole,
} from '@mos-lab/shared';
import { CustomerAccessService, type CustomerAccessUser } from './customer-access.service.js';

export const POTENTIAL_BASKET_COLORS: readonly PotentialBasketColor[] = [
  'amber',
  'emerald',
  'sky',
  'rose',
  'purple',
  'cyan',
  'orange',
  'indigo',
] as const;

const ALLOWED_COLOR_SET = new Set<string>(POTENTIAL_BASKET_COLORS);
const DEFAULT_BASKET_NAME = 'Khách hàng tiềm năng';
const MAX_BASKET_NAME_LEN = 80;
const MAX_BASKET_DESC_LEN = 255;
const MAX_ITEM_NOTE_LEN = 500;
const MAX_BULK_CUSTOMER_IDS = 200;

export class CustomerPotentialBasketError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'POTENTIAL_BASKET_ERROR') {
    super(message);
    this.name = 'CustomerPotentialBasketError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function assertNonCvUser(user: CustomerAccessUser): void {
  if (isCvRole(user?.role)) {
    throw new CustomerPotentialBasketError(
      'Tài khoản Chuyên Viên không có quyền sử dụng giỏ khách hàng tiềm năng.',
      403,
      'POTENTIAL_BASKET_FORBIDDEN_CV'
    );
  }
}

function normalizeColor(color?: string | null): PotentialBasketColor {
  const normalized = String(color || '')
    .trim()
    .toLowerCase();
  return (ALLOWED_COLOR_SET.has(normalized) ? normalized : 'amber') as PotentialBasketColor;
}

function normalizeBasketName(name: unknown): string {
  const trimmed = String(name || '').trim();
  if (!trimmed) {
    throw new CustomerPotentialBasketError('Vui lòng nhập tên phân loại giỏ khách hàng.', 400, 'NAME_REQUIRED');
  }
  if (trimmed.length > MAX_BASKET_NAME_LEN) {
    throw new CustomerPotentialBasketError(
      `Tên phân loại không được vượt quá ${MAX_BASKET_NAME_LEN} ký tự.`,
      400,
      'NAME_TOO_LONG'
    );
  }
  return trimmed;
}

function normalizeDescription(description: unknown): string | null {
  if (description === undefined || description === null) return null;
  const trimmed = String(description).trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_BASKET_DESC_LEN) {
    throw new CustomerPotentialBasketError(
      `Mô tả phân loại không được vượt quá ${MAX_BASKET_DESC_LEN} ký tự.`,
      400,
      'DESCRIPTION_TOO_LONG'
    );
  }
  return trimmed;
}

function normalizeNote(note: unknown): string | null {
  if (note === undefined || note === null) return null;
  const trimmed = String(note).trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_ITEM_NOTE_LEN) {
    throw new CustomerPotentialBasketError(
      `Ghi chú chăm sóc không được vượt quá ${MAX_ITEM_NOTE_LEN} ký tự.`,
      400,
      'NOTE_TOO_LONG'
    );
  }
  return trimmed;
}

function normalizePositiveIds(rawIds: unknown, limit = MAX_BULK_CUSTOMER_IDS): number[] {
  if (!Array.isArray(rawIds)) return [];
  const unique = Array.from(
    new Set(rawIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
  );
  if (unique.length > limit) {
    throw new CustomerPotentialBasketError(
      `Chỉ có thể thao tác tối đa ${limit} khách hàng mỗi lần.`,
      400,
      'TOO_MANY_CUSTOMER_IDS'
    );
  }
  return unique;
}

async function getAssignedCustomerSetForTelesales(
  fastify: FastifyInstance,
  user: CustomerAccessUser
): Promise<Set<number> | null> {
  if (!CustomerAccessService.isTelesales(user)) {
    return null;
  }
  const rows = await fastify.prisma.crm.crmCustomerAssignment.findMany({
    where: { staffId: user.id },
    select: { legacyUserId: true },
  });
  return new Set(rows.map((r) => Number(r.legacyUserId)));
}

async function assertCustomersAccessible(
  fastify: FastifyInstance,
  user: CustomerAccessUser,
  customerIds: number[]
): Promise<void> {
  if (CustomerAccessService.hasGlobalCustomerAccess(user)) {
    return;
  }
  const assignedSet = await getAssignedCustomerSetForTelesales(fastify, user);
  const missingIds = customerIds.filter((id) => !assignedSet?.has(id));
  for (const cid of missingIds) {
    const allowed = await CustomerAccessService.canAccessCustomer(fastify, user, cid);
    if (!allowed) {
      throw new CustomerPotentialBasketError(
        `Bạn không có quyền ghim khách hàng #${cid} vì khách hàng này chưa thuộc data của bạn.`,
        403,
        'CUSTOMER_ACCESS_DENIED'
      );
    }
  }
}

export class CustomerPotentialBasketService {
  static async listBaskets(fastify: FastifyInstance, user: CustomerAccessUser): Promise<PotentialBasketsListResponse> {
    assertNonCvUser(user);

    const [baskets, items, assignedSet] = await Promise.all([
      fastify.prisma.crm.crmCustomerPotentialBasket.findMany({
        where: { staffId: user.id },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      }),
      fastify.prisma.crm.crmCustomerPotentialBasketItem.findMany({
        where: { staffId: user.id },
        select: { basketId: true, legacyUserId: true },
      }),
      getAssignedCustomerSetForTelesales(fastify, user),
    ]);

    const countByBasket = new Map<number, number>();
    const uniqueCustomers = new Set<number>();

    for (const item of items) {
      const uid = Number(item.legacyUserId);
      if (assignedSet && !assignedSet.has(uid)) continue;
      countByBasket.set(item.basketId, (countByBasket.get(item.basketId) || 0) + 1);
      uniqueCustomers.add(uid);
    }

    return {
      baskets: baskets.map((b) => ({
        id: b.id,
        name: b.name,
        color: b.color,
        description: b.description ?? null,
        sortOrder: b.sortOrder,
        itemCount: countByBasket.get(b.id) || 0,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
      })),
      totalUniqueCustomers: uniqueCustomers.size,
    };
  }

  static async createBasket(
    fastify: FastifyInstance,
    user: CustomerAccessUser,
    input: CreatePotentialBasketInput
  ): Promise<CustomerPotentialBasketSummary> {
    assertNonCvUser(user);
    const name = normalizeBasketName(input?.name);
    const color = normalizeColor(input?.color);
    const description = normalizeDescription(input?.description);

    const existing = await fastify.prisma.crm.crmCustomerPotentialBasket.findMany({
      where: { staffId: user.id },
      select: { id: true, name: true, sortOrder: true },
    });
    if (existing.some((b) => b.name.trim().toLowerCase() === name.toLowerCase())) {
      throw new CustomerPotentialBasketError(`Phân loại "${name}" đã tồn tại trong giỏ của bạn.`, 409, 'DUPLICATE_NAME');
    }

    const maxSortOrder = existing.reduce((max, b) => Math.max(max, b.sortOrder), -1);
    const created = await fastify.prisma.crm.crmCustomerPotentialBasket.create({
      data: {
        staffId: user.id,
        name,
        color,
        description,
        sortOrder: maxSortOrder + 1,
      },
    });

    return {
      id: created.id,
      name: created.name,
      color: created.color,
      description: created.description ?? null,
      sortOrder: created.sortOrder,
      itemCount: 0,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  static async updateBasket(
    fastify: FastifyInstance,
    user: CustomerAccessUser,
    basketId: number,
    input: UpdatePotentialBasketInput
  ): Promise<CustomerPotentialBasketSummary> {
    assertNonCvUser(user);
    if (!Number.isInteger(basketId) || basketId <= 0) {
      throw new CustomerPotentialBasketError('Mã giỏ không hợp lệ.', 400, 'INVALID_BASKET_ID');
    }

    const existingList = await fastify.prisma.crm.crmCustomerPotentialBasket.findMany({
      where: { staffId: user.id },
    });
    const target = existingList.find((b) => b.id === basketId);
    if (!target) {
      throw new CustomerPotentialBasketError('Không tìm thấy phân loại giỏ này.', 404, 'BASKET_NOT_FOUND');
    }

    const updateData: {
      name?: string;
      color?: string;
      description?: string | null;
      sortOrder?: number;
    } = {};

    if (input?.name !== undefined) {
      const nextName = normalizeBasketName(input.name);
      if (existingList.some((b) => b.id !== basketId && b.name.trim().toLowerCase() === nextName.toLowerCase())) {
        throw new CustomerPotentialBasketError(
          `Phân loại "${nextName}" đã tồn tại trong giỏ của bạn.`,
          409,
          'DUPLICATE_NAME'
        );
      }
      updateData.name = nextName;
    }
    if (input?.color !== undefined) {
      updateData.color = normalizeColor(input.color);
    }
    if (input?.description !== undefined) {
      updateData.description = normalizeDescription(input.description);
    }
    if (input?.sortOrder !== undefined && Number.isInteger(Number(input.sortOrder))) {
      updateData.sortOrder = Number(input.sortOrder);
    }

    const updated = await fastify.prisma.crm.crmCustomerPotentialBasket.update({
      where: { id: basketId },
      data: updateData,
    });

    const items = await fastify.prisma.crm.crmCustomerPotentialBasketItem.findMany({
      where: { basketId, staffId: user.id },
      select: { legacyUserId: true },
    });
    const assignedSet = await getAssignedCustomerSetForTelesales(fastify, user);
    const itemCount = assignedSet
      ? items.filter((item) => assignedSet.has(Number(item.legacyUserId))).length
      : items.length;

    return {
      id: updated.id,
      name: updated.name,
      color: updated.color,
      description: updated.description ?? null,
      sortOrder: updated.sortOrder,
      itemCount,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  static async deleteBasket(fastify: FastifyInstance, user: CustomerAccessUser, basketId: number): Promise<void> {
    assertNonCvUser(user);
    if (!Number.isInteger(basketId) || basketId <= 0) {
      throw new CustomerPotentialBasketError('Mã giỏ không hợp lệ.', 400, 'INVALID_BASKET_ID');
    }

    const target = await fastify.prisma.crm.crmCustomerPotentialBasket.findFirst({
      where: { id: basketId, staffId: user.id },
      select: { id: true },
    });
    if (!target) {
      throw new CustomerPotentialBasketError('Không tìm thấy phân loại giỏ này.', 404, 'BASKET_NOT_FOUND');
    }

    await fastify.prisma.crm.crmCustomerPotentialBasket.delete({
      where: { id: basketId },
    });
  }

  static async pinCustomers(
    fastify: FastifyInstance,
    user: CustomerAccessUser,
    input: PinPotentialCustomersInput
  ): Promise<{ pinnedCount: number; basketIds: number[]; response: PotentialBasketsListResponse }> {
    assertNonCvUser(user);
    const customerIds = normalizePositiveIds(input?.customerIds);
    if (customerIds.length === 0) {
      throw new CustomerPotentialBasketError('Vui lòng chọn ít nhất 1 khách hàng.', 400, 'CUSTOMER_IDS_REQUIRED');
    }

    await assertCustomersAccessible(fastify, user, customerIds);

    const requestedBasketIds = normalizePositiveIds(input?.basketIds || [], 50);
    const hasNewBasketName = typeof input?.newBasketName === 'string' && input.newBasketName.trim().length > 0;
    const hasNoteField = input?.note !== undefined;
    const normalizedNote = hasNoteField ? normalizeNote(input.note) : undefined;

    const targetBasketIds = new Set<number>();

    if (requestedBasketIds.length > 0) {
      const ownedBaskets = await fastify.prisma.crm.crmCustomerPotentialBasket.findMany({
        where: { id: { in: requestedBasketIds }, staffId: user.id },
        select: { id: true },
      });
      if (ownedBaskets.length !== requestedBasketIds.length) {
        throw new CustomerPotentialBasketError('Một hoặc nhiều phân loại giỏ không tồn tại.', 404, 'BASKET_NOT_FOUND');
      }
      ownedBaskets.forEach((b) => targetBasketIds.add(b.id));
    }

    if (hasNewBasketName) {
      const trimmedNewName = normalizeBasketName(input.newBasketName);
      const staffBaskets = await fastify.prisma.crm.crmCustomerPotentialBasket.findMany({
        where: { staffId: user.id },
        select: { id: true, name: true, sortOrder: true },
      });
      const existingMatch = staffBaskets.find((b) => b.name.trim().toLowerCase() === trimmedNewName.toLowerCase());
      if (existingMatch) {
        targetBasketIds.add(existingMatch.id);
      } else {
        const maxSort = staffBaskets.reduce((m, b) => Math.max(m, b.sortOrder), -1);
        const created = await fastify.prisma.crm.crmCustomerPotentialBasket.create({
          data: {
            staffId: user.id,
            name: trimmedNewName,
            color: normalizeColor(input?.newBasketColor),
            sortOrder: maxSort + 1,
          },
        });
        targetBasketIds.add(created.id);
      }
    }

    if (targetBasketIds.size === 0) {
      const staffBaskets = await fastify.prisma.crm.crmCustomerPotentialBasket.findMany({
        where: { staffId: user.id },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, sortOrder: true },
      });
      const defaultMatch = staffBaskets.find(
        (b) => b.name.trim().toLowerCase() === DEFAULT_BASKET_NAME.toLowerCase()
      );
      if (defaultMatch) {
        targetBasketIds.add(defaultMatch.id);
      } else {
        const maxSort = staffBaskets.reduce((m, b) => Math.max(m, b.sortOrder), -1);
        const createdDefault = await fastify.prisma.crm.crmCustomerPotentialBasket.create({
          data: {
            staffId: user.id,
            name: DEFAULT_BASKET_NAME,
            color: 'amber',
            sortOrder: maxSort + 1,
          },
        });
        targetBasketIds.add(createdDefault.id);
      }
    }

    const finalBasketIds = Array.from(targetBasketIds);
    const now = new Date();

    await fastify.prisma.crm.$transaction(async (tx) => {
      for (const basketId of finalBasketIds) {
        for (const legacyUserId of customerIds) {
          await tx.crmCustomerPotentialBasketItem.upsert({
            where: {
              basketId_legacyUserId: { basketId, legacyUserId },
            },
            update: {
              ...(hasNoteField ? { note: normalizedNote } : {}),
            },
            create: {
              basketId,
              staffId: user.id,
              legacyUserId,
              note: normalizedNote ?? null,
              pinnedAt: now,
            },
          });
        }
      }
    });

    const response = await this.listBaskets(fastify, user);
    return {
      pinnedCount: customerIds.length,
      basketIds: finalBasketIds,
      response,
    };
  }

  static async setCustomerBaskets(
    fastify: FastifyInstance,
    user: CustomerAccessUser,
    customerId: number,
    input: SetCustomerPotentialBasketsInput
  ): Promise<{ customerId: number; potentialBaskets: CustomerPotentialBasketTag[] }> {
    assertNonCvUser(user);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      throw new CustomerPotentialBasketError('Mã khách hàng không hợp lệ.', 400, 'INVALID_CUSTOMER_ID');
    }

    await assertCustomersAccessible(fastify, user, [customerId]);

    const basketIds = normalizePositiveIds(input?.basketIds || [], 50);
    if (basketIds.length > 0) {
      const ownedBaskets = await fastify.prisma.crm.crmCustomerPotentialBasket.findMany({
        where: { id: { in: basketIds }, staffId: user.id },
        select: { id: true },
      });
      if (ownedBaskets.length !== basketIds.length) {
        throw new CustomerPotentialBasketError('Một hoặc nhiều phân loại giỏ không tồn tại.', 404, 'BASKET_NOT_FOUND');
      }
    }

    const hasNoteField = input?.note !== undefined;
    const normalizedNote = hasNoteField ? normalizeNote(input.note) : undefined;
    const now = new Date();

    await fastify.prisma.crm.$transaction(async (tx) => {
      if (basketIds.length === 0) {
        await tx.crmCustomerPotentialBasketItem.deleteMany({
          where: { staffId: user.id, legacyUserId: customerId },
        });
      } else {
        await tx.crmCustomerPotentialBasketItem.deleteMany({
          where: {
            staffId: user.id,
            legacyUserId: customerId,
            basketId: { notIn: basketIds },
          },
        });
        for (const basketId of basketIds) {
          await tx.crmCustomerPotentialBasketItem.upsert({
            where: {
              basketId_legacyUserId: { basketId, legacyUserId: customerId },
            },
            update: {
              ...(hasNoteField ? { note: normalizedNote } : {}),
            },
            create: {
              basketId,
              staffId: user.id,
              legacyUserId: customerId,
              note: normalizedNote ?? null,
              pinnedAt: now,
            },
          });
        }
      }
    });

    const tagsMap = await this.getCustomerTagsMap(fastify, user.id, [customerId]);
    return {
      customerId,
      potentialBaskets: tagsMap.get(customerId) || [],
    };
  }

  static async unpinCustomers(
    fastify: FastifyInstance,
    user: CustomerAccessUser,
    input: UnpinPotentialCustomersInput
  ): Promise<{ removedCount: number; response: PotentialBasketsListResponse }> {
    assertNonCvUser(user);
    const customerIds = normalizePositiveIds(input?.customerIds);
    if (customerIds.length === 0) {
      throw new CustomerPotentialBasketError('Vui lòng chọn ít nhất 1 khách hàng.', 400, 'CUSTOMER_IDS_REQUIRED');
    }

    const basketId = input?.basketId !== undefined ? Number(input.basketId) : undefined;
    if (basketId !== undefined && (!Number.isInteger(basketId) || basketId <= 0)) {
      throw new CustomerPotentialBasketError('Mã giỏ không hợp lệ.', 400, 'INVALID_BASKET_ID');
    }

    const deleted = await fastify.prisma.crm.crmCustomerPotentialBasketItem.deleteMany({
      where: {
        staffId: user.id,
        legacyUserId: { in: customerIds },
        ...(basketId ? { basketId } : {}),
      },
    });

    const response = await this.listBaskets(fastify, user);
    return {
      removedCount: deleted.count,
      response,
    };
  }

  static async resolveFilterCustomerIds(
    fastify: FastifyInstance,
    staffId: number,
    potentialBasketId?: string | number | null
  ): Promise<number[]> {
    const parsedBasketId =
      potentialBasketId !== undefined && potentialBasketId !== null && String(potentialBasketId).trim() !== ''
        ? parseInt(String(potentialBasketId), 10)
        : undefined;

    if (parsedBasketId !== undefined && (Number.isNaN(parsedBasketId) || parsedBasketId <= 0)) {
      return [];
    }

    if (parsedBasketId !== undefined) {
      const owned = await fastify.prisma.crm.crmCustomerPotentialBasket.findFirst({
        where: { id: parsedBasketId, staffId },
        select: { id: true },
      });
      if (!owned) return [];
    }

    const items = await fastify.prisma.crm.crmCustomerPotentialBasketItem.findMany({
      where: {
        staffId,
        ...(parsedBasketId !== undefined ? { basketId: parsedBasketId } : {}),
      },
      select: { legacyUserId: true },
    });

    return Array.from(new Set(items.map((item) => Number(item.legacyUserId))));
  }

  static async getCustomerTagsMap(
    fastify: FastifyInstance,
    staffId: number,
    customerIds: number[]
  ): Promise<Map<number, CustomerPotentialBasketTag[]>> {
    const map = new Map<number, CustomerPotentialBasketTag[]>();
    if (!fastify.prisma?.crm?.crmCustomerPotentialBasketItem?.findMany || !staffId || customerIds.length === 0) {
      return map;
    }

    const items = await fastify.prisma.crm.crmCustomerPotentialBasketItem.findMany({
      where: {
        staffId,
        legacyUserId: { in: customerIds },
      },
      include: {
        basket: {
          select: { id: true, name: true, color: true, sortOrder: true },
        },
      },
      orderBy: [{ pinnedAt: 'desc' }, { id: 'desc' }],
    });

    items.sort((a, b) => {
      const sortDiff = (a.basket?.sortOrder ?? 0) - (b.basket?.sortOrder ?? 0);
      return sortDiff !== 0 ? sortDiff : a.basketId - b.basketId;
    });

    for (const item of items) {
      const list = map.get(item.legacyUserId) || [];
      list.push({
        basketId: item.basketId,
        basketName: item.basket.name,
        color: item.basket.color,
        note: item.note ?? null,
        pinnedAt: item.pinnedAt.toISOString(),
      });
      map.set(item.legacyUserId, list);
    }

    return map;
  }

  static async countUniqueCustomersForUser(fastify: FastifyInstance, user: CustomerAccessUser): Promise<number> {
    if (!fastify.prisma?.crm?.crmCustomerPotentialBasketItem?.findMany || isCvRole(user?.role)) return 0;
    const [items, assignedSet] = await Promise.all([
      fastify.prisma.crm.crmCustomerPotentialBasketItem.findMany({
        where: { staffId: user.id },
        select: { legacyUserId: true },
      }),
      getAssignedCustomerSetForTelesales(fastify, user),
    ]);
    const unique = new Set<number>();
    for (const item of items) {
      const uid = Number(item.legacyUserId);
      if (assignedSet && !assignedSet.has(uid)) continue;
      unique.add(uid);
    }
    return unique.size;
  }
}
