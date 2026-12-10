import type { FastifyInstance } from 'fastify';
import type { ExecuteAcademySimulationActionRequest, SeedAcademySimulationPresetRequest } from '@mos-lab/shared';
import { requireAuth } from '../../../middlewares/auth.js';
import { buildAcademySimContextResponse, resolveAcademySimContext } from '../simulation/aca-sim-context.service.js';
import {
  executeAcademySimAction,
  listSimLeadAttempts,
  seedSimPresetPersona,
} from '../simulation/aca-sim-actions.service.js';
import { actorFrom, parseId, sendError } from './academy-sales-route-helpers.js';

export function registerAcademySimulationRoutes(fastify: FastifyInstance) {
  fastify.get('/academy-sales/simulation/context', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
      return reply.send({ data: await buildAcademySimContextResponse(fastify, ctx) });
    } catch (error) {
      return sendError(fastify, reply, error, 'Get Academy simulation context error');
    }
  });

  fastify.get('/academy-sales/simulation/leads/:id/attempts', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
      return reply.send(await listSimLeadAttempts(fastify, ctx, parseId(id, 'Lead ID')));
    } catch (error) {
      return sendError(fastify, reply, error, 'List Academy simulation attempts error');
    }
  });

  fastify.post('/academy-sales/simulation/seed-preset', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
      const body = (request.body || {}) as SeedAcademySimulationPresetRequest;
      return reply.status(201).send(await seedSimPresetPersona(fastify, ctx, body.personaId));
    } catch (error) {
      return sendError(fastify, reply, error, 'Seed Academy simulation preset error');
    }
  });

  fastify.post('/academy-sales/simulation/action', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
      const body = (request.body || {}) as ExecuteAcademySimulationActionRequest;
      return reply.send(await executeAcademySimAction(fastify, ctx, body));
    } catch (error) {
      return sendError(fastify, reply, error, 'Execute Academy simulation action error');
    }
  });
}
