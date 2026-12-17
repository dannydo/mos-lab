import type { FastifyInstance, FastifyReply } from 'fastify';
import type {
  CreatePotentialBasketInput,
  PinPotentialCustomersInput,
  SetCustomerPotentialBasketsInput,
  UnpinPotentialCustomersInput,
  UpdatePotentialBasketInput,
} from '@mos-lab/shared';
import { requireAuth } from '../../../middlewares/auth.js';
import {
  CustomerPotentialBasketError,
  CustomerPotentialBasketService,
} from '../services/customer-potential-basket.service.js';

function handleBasketError(fastify: FastifyInstance, reply: FastifyReply, error: unknown, fallbackMsg: string) {
  if (error instanceof CustomerPotentialBasketError) {
    return reply.status(error.statusCode).send({
      error: error.code,
      message: error.message,
    });
  }
  fastify.log.error({ err: error }, fallbackMsg);
  return reply.status(500).send({
    error: 'Internal Server Error',
    message: fallbackMsg,
  });
}

export async function registerCustomerPotentialBasketRoutes(fastify: FastifyInstance) {
  fastify.get('/customers/potential-baskets', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const user = request.user as { id: number; role: string };
      return await CustomerPotentialBasketService.listBaskets(fastify, user);
    } catch (error) {
      return handleBasketError(fastify, reply, error, 'Không thể tải danh sách giỏ khách hàng tiềm năng.');
    }
  });

  fastify.post('/customers/potential-baskets', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const user = request.user as { id: number; role: string };
      const basket = await CustomerPotentialBasketService.createBasket(
        fastify,
        user,
        request.body as CreatePotentialBasketInput
      );
      return reply.status(201).send({ success: true, basket });
    } catch (error) {
      return handleBasketError(fastify, reply, error, 'Không thể tạo giỏ khách hàng tiềm năng.');
    }
  });

  fastify.patch('/customers/potential-baskets/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const user = request.user as { id: number; role: string };
      const basketId = Number((request.params as { id: string }).id);
      const basket = await CustomerPotentialBasketService.updateBasket(
        fastify,
        user,
        basketId,
        request.body as UpdatePotentialBasketInput
      );
      return { success: true, basket };
    } catch (error) {
      return handleBasketError(fastify, reply, error, 'Không thể cập nhật phân loại giỏ.');
    }
  });

  fastify.delete('/customers/potential-baskets/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const user = request.user as { id: number; role: string };
      const basketId = Number((request.params as { id: string }).id);
      await CustomerPotentialBasketService.deleteBasket(fastify, user, basketId);
      return { success: true };
    } catch (error) {
      return handleBasketError(fastify, reply, error, 'Không thể xóa phân loại giỏ.');
    }
  });

  fastify.post('/customers/potential-baskets/items', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const user = request.user as { id: number; role: string };
      const result = await CustomerPotentialBasketService.pinCustomers(
        fastify,
        user,
        request.body as PinPotentialCustomersInput
      );
      return {
        success: true,
        message: `Đã ghim ${result.pinnedCount} khách hàng vào giỏ tiềm năng.`,
        ...result,
      };
    } catch (error) {
      return handleBasketError(fastify, reply, error, 'Không thể ghim khách hàng vào giỏ tiềm năng.');
    }
  });

  fastify.put(
    '/customers/potential-baskets/customers/:customerId',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const user = request.user as { id: number; role: string };
        const customerId = Number((request.params as { customerId: string }).customerId);
        const result = await CustomerPotentialBasketService.setCustomerBaskets(
          fastify,
          user,
          customerId,
          request.body as SetCustomerPotentialBasketsInput
        );
        return {
          success: true,
          message:
            result.potentialBaskets.length > 0
              ? 'Đã cập nhật phân loại giỏ khách hàng tiềm năng.'
              : 'Đã gỡ khách hàng khỏi giỏ tiềm năng.',
          ...result,
        };
      } catch (error) {
        return handleBasketError(fastify, reply, error, 'Không thể cập nhật phân loại giỏ cho khách hàng.');
      }
    }
  );

  fastify.post('/customers/potential-baskets/items/remove', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const user = request.user as { id: number; role: string };
      const result = await CustomerPotentialBasketService.unpinCustomers(
        fastify,
        user,
        request.body as UnpinPotentialCustomersInput
      );
      return {
        success: true,
        message: 'Đã gỡ khách hàng khỏi giỏ tiềm năng.',
        ...result,
      };
    } catch (error) {
      return handleBasketError(fastify, reply, error, 'Không thể gỡ khách hàng khỏi giỏ tiềm năng.');
    }
  });
}
