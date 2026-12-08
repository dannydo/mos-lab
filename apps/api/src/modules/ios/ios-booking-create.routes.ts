import { FastifyInstance } from 'fastify';
import { canAccessIosConsultationApp, getVietnamDateYmd, SafeAny } from '@mos-lab/shared';
import { resolveIosAuth } from './services/ios-auth.service.js';
import {
  checkIosStaffScheduleConflicts,
  createIosDualModeBooking,
  fetchIosBookingServiceCatalog,
  listIosAssignableSpecialists,
  lookupIosCustomersForBooking,
} from './services/ios-booking-create.service.js';

export function registerIosBookingCreateRoutes(fastify: FastifyInstance) {
  // GET /api/ios/customers/lookup
  fastify.get('/ios/customers/lookup', async (request, reply) => {
    try {
      const authUser = await resolveIosAuth(fastify, request);
      if (!authUser) return reply.status(401).send({ success: false, customers: [], error: 'Unauthorized' });
      if (!canAccessIosConsultationApp(authUser.careerTier || authUser.role)) {
        return reply.status(403).send({ success: false, customers: [], error: 'Forbidden' });
      }
      const query = request.query as Record<string, string | undefined>;
      const customers = await lookupIosCustomersForBooking(fastify, authUser, String(query.q || ''));
      return reply.send({ success: true, customers });
    } catch (error: SafeAny) {
      return reply.status(500).send({ success: false, customers: [], error: error?.message || 'Lookup failed' });
    }
  });

  // GET /api/ios/services/catalog
  fastify.get('/ios/services/catalog', async (request, reply) => {
    try {
      const authUser = await resolveIosAuth(fastify, request);
      if (!authUser) return reply.status(401).send({ success: false, services: [], error: 'Unauthorized' });
      if (!canAccessIosConsultationApp(authUser.careerTier || authUser.role)) {
        return reply.status(403).send({ success: false, services: [], error: 'Forbidden' });
      }
      const services = await fetchIosBookingServiceCatalog(fastify);
      return reply.send({ success: true, services });
    } catch (error: SafeAny) {
      return reply.status(500).send({ success: false, services: [], error: error?.message || 'Catalog failed' });
    }
  });

  // GET /api/ios/staff/assignable?storeId=<id>
  fastify.get('/ios/staff/assignable', async (request, reply) => {
    try {
      const authUser = await resolveIosAuth(fastify, request);
      if (!authUser) return reply.status(401).send({ success: false, staff: [], error: 'Unauthorized' });
      if (!canAccessIosConsultationApp(authUser.careerTier || authUser.role)) {
        return reply.status(403).send({ success: false, staff: [], error: 'Forbidden' });
      }
      const query = request.query as Record<string, string | undefined>;
      const storeId = query.storeId ? Number(query.storeId) : undefined;
      const staff = await listIosAssignableSpecialists(fastify, storeId);
      return reply.send({ success: true, staff });
    } catch (error: SafeAny) {
      return reply.status(500).send({ success: false, staff: [], error: error?.message || 'Assignable staff failed' });
    }
  });

  // GET /api/ios/staff/conflicts?storeId=<id>&staffId=<id>&date=<YMD>&timeSlot=<HH:mm>&duration=<min>
  fastify.get('/ios/staff/conflicts', async (request, reply) => {
    try {
      const authUser = await resolveIosAuth(fastify, request);
      if (!authUser) return reply.status(401).send({ success: false, conflicts: [], error: 'Unauthorized' });
      if (!canAccessIosConsultationApp(authUser.careerTier || authUser.role)) {
        return reply.status(403).send({ success: false, conflicts: [], error: 'Forbidden' });
      }
      const query = request.query as Record<string, string | undefined>;
      const conflicts = await checkIosStaffScheduleConflicts(fastify, {
        storeId: Number(query.storeId || 0),
        staffId: Number(query.staffId || 0),
        date: String(query.date || getVietnamDateYmd()).slice(0, 10),
        timeSlot: String(query.timeSlot || '15:00'),
        durationMinute: Number(query.duration || 60),
      });
      return reply.send({ success: true, conflicts });
    } catch (error: SafeAny) {
      return reply
        .status(500)
        .send({ success: false, conflicts: [], error: error?.message || 'Conflict check failed' });
    }
  });

  // POST /api/ios/bookings/create
  fastify.post('/ios/bookings/create', async (request, reply) => {
    try {
      const authUser = await resolveIosAuth(fastify, request);
      if (!authUser) return reply.status(401).send({ success: false, simulationMode: false, error: 'Unauthorized' });
      if (!canAccessIosConsultationApp(authUser.careerTier || authUser.role)) {
        return reply.status(403).send({ success: false, simulationMode: false, error: 'Forbidden' });
      }
      const result = await createIosDualModeBooking(fastify, authUser, request.body as SafeAny);
      return reply.status(result.statusCode).send(result.payload);
    } catch (error: SafeAny) {
      return reply.status(500).send({
        success: false,
        simulationMode: Boolean((request.body as SafeAny)?.simulationMode),
        error: error?.message || 'Create booking failed',
      });
    }
  });
}
