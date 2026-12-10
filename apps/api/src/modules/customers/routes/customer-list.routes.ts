import { FastifyInstance } from 'fastify';
import { registerCustomerListMainRoutes } from './list/customer-list-main.routes.js';
import { registerCustomerOwnershipLookupRoutes } from './list/customer-ownership-lookup.routes.js';
import { registerCustomerRandomIdsRoutes } from './list/customer-random-ids.routes.js';

export async function registerCustomerListRoutes(fastify: FastifyInstance) {
  await registerCustomerOwnershipLookupRoutes(fastify);
  await registerCustomerListMainRoutes(fastify);
  await registerCustomerRandomIdsRoutes(fastify);
}
