import type { FastifyInstance } from 'fastify';
import type {
  ConfirmAcademyStudentHandoverRequest,
  CreateAcademyStudentCourseRequest,
  CreateAcademyStudentLogRequest,
  DeleteAcademyStudentCourseRequest,
  HandoverAcademyLeadRequest,
  ListAcademyStudentsParams,
  SendAcademyStudentFeedbackRequest,
  UpdateAcademyStudentCourseRequest,
  UpdateAcademyStudentRequest,
  UpsertAcademyLeadTaxonomyRequest,
} from '@mos-lab/shared';
import { requireAuth } from '../../../middlewares/auth.js';
import {
  listAcademyLeadCategories,
  listAcademyLeadSources,
  upsertAcademyLeadCategory,
  upsertAcademyLeadSource,
} from '../sales/academy-taxonomy.service.js';
import {
  addAcademyStudentCourse,
  addAcademyStudentLog,
  confirmAcademyStudentHandover,
  deleteAcademyStudentCourse,
  getAcademyStudent,
  handoverAcademyLeadToStudent,
  listAcademyStudents,
  sendAcademyStudentFeedback,
  updateAcademyStudent,
  updateAcademyStudentCourse,
} from '../sales/academy-students.service.js';
import {
  assertSimMutationAllowed,
  isAcademySimRequest,
  resolveAcademySimContext,
} from '../simulation/aca-sim-context.service.js';
import {
  addSimStudentCourse,
  addSimStudentLog,
  confirmSimStudentHandover,
  deleteSimStudentCourse,
  getSimStudent,
  handoverSimLeadToStudent,
  listSimStudents,
  sendSimStudentFeedback,
  updateSimStudent,
  updateSimStudentCourse,
} from '../simulation/aca-sim-students.service.js';
import { actorFrom, parseId, sendError } from './academy-sales-route-helpers.js';

export function registerAcademyStudentAndTaxonomyRoutes(fastify: FastifyInstance) {
  // Lead Sources
  fastify.get('/academy-sales/lead-sources', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      return reply.send({ data: await listAcademyLeadSources(fastify, actorFrom(request)) });
    } catch (error) {
      return sendError(fastify, reply, error, 'List Academy lead sources error');
    }
  });

  fastify.post('/academy-sales/lead-sources', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      if (isAcademySimRequest(request)) assertSimMutationAllowed();
      const source = await upsertAcademyLeadSource(
        fastify,
        actorFrom(request),
        request.body as UpsertAcademyLeadTaxonomyRequest
      );
      return reply.status(201).send({ success: true, data: source, message: 'Đã thêm nguồn lead Academy.' });
    } catch (error) {
      return sendError(fastify, reply, error, 'Create Academy lead source error');
    }
  });

  fastify.put('/academy-sales/lead-sources/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      if (isAcademySimRequest(request)) assertSimMutationAllowed();
      const { id } = request.params as { id: string };
      const source = await upsertAcademyLeadSource(
        fastify,
        actorFrom(request),
        request.body as UpsertAcademyLeadTaxonomyRequest,
        parseId(id, 'Nguồn lead ID')
      );
      return reply.send({ success: true, data: source, message: 'Đã cập nhật nguồn lead Academy.' });
    } catch (error) {
      return sendError(fastify, reply, error, 'Update Academy lead source error');
    }
  });

  // Lead Categories
  fastify.get('/academy-sales/lead-categories', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      return reply.send({ data: await listAcademyLeadCategories(fastify, actorFrom(request)) });
    } catch (error) {
      return sendError(fastify, reply, error, 'List Academy lead categories error');
    }
  });

  fastify.post('/academy-sales/lead-categories', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      if (isAcademySimRequest(request)) assertSimMutationAllowed();
      const category = await upsertAcademyLeadCategory(
        fastify,
        actorFrom(request),
        request.body as UpsertAcademyLeadTaxonomyRequest
      );
      return reply.status(201).send({ success: true, data: category, message: 'Đã thêm thể loại lead Academy.' });
    } catch (error) {
      return sendError(fastify, reply, error, 'Create Academy lead category error');
    }
  });

  fastify.put('/academy-sales/lead-categories/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      if (isAcademySimRequest(request)) assertSimMutationAllowed();
      const { id } = request.params as { id: string };
      const category = await upsertAcademyLeadCategory(
        fastify,
        actorFrom(request),
        request.body as UpsertAcademyLeadTaxonomyRequest,
        parseId(id, 'Thể loại lead ID')
      );
      return reply.send({ success: true, data: category, message: 'Đã cập nhật thể loại lead Academy.' });
    } catch (error) {
      return sendError(fastify, reply, error, 'Update Academy lead category error');
    }
  });

  // Lead -> Student Handover
  fastify.post('/academy-sales/leads/:id/handover', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      if (isAcademySimRequest(request)) {
        const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
        const student = await handoverSimLeadToStudent(
          fastify,
          ctx,
          parseId(id, 'Lead ID'),
          request.body as HandoverAcademyLeadRequest
        );
        return reply.status(201).send({
          success: true,
          data: student,
          message: 'Đã bàn giao học viên mô phỏng cho Giáo viên.',
        });
      }
      const student = await handoverAcademyLeadToStudent(
        fastify,
        actorFrom(request),
        parseId(id, 'Lead ID'),
        request.body as HandoverAcademyLeadRequest
      );
      return reply.status(201).send({
        success: true,
        data: student,
        message: 'Đã bàn giao học viên cho Giáo viên (Chờ xác nhận nhận lớp).',
      });
    } catch (error) {
      return sendError(fastify, reply, error, 'Handover Academy lead error');
    }
  });

  // Students
  fastify.get('/academy-sales/students', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      if (isAcademySimRequest(request)) {
        const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
        return reply.send(await listSimStudents(fastify, ctx, request.query as ListAcademyStudentsParams));
      }
      return reply.send(
        await listAcademyStudents(fastify, actorFrom(request), request.query as ListAcademyStudentsParams)
      );
    } catch (error) {
      return sendError(fastify, reply, error, 'List Academy students error');
    }
  });

  fastify.get('/academy-sales/students/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      if (isAcademySimRequest(request)) {
        const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
        return reply.send({ data: await getSimStudent(fastify, ctx, parseId(id, 'Học viên ID')) });
      }
      return reply.send({
        data: await getAcademyStudent(fastify, actorFrom(request), parseId(id, 'Học viên ID')),
      });
    } catch (error) {
      return sendError(fastify, reply, error, 'Get Academy student error');
    }
  });

  fastify.post(
    '/academy-sales/students/:id/confirm-handover',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const { id } = request.params as { id: string };
        if (isAcademySimRequest(request)) {
          const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
          const student = await confirmSimStudentHandover(
            fastify,
            ctx,
            parseId(id, 'Học viên ID'),
            (request.body || {}) as ConfirmAcademyStudentHandoverRequest
          );
          return reply.send({ success: true, data: student, message: 'Đã xác nhận nhận lớp mô phỏng.' });
        }
        const student = await confirmAcademyStudentHandover(
          fastify,
          actorFrom(request),
          parseId(id, 'Học viên ID'),
          (request.body || {}) as ConfirmAcademyStudentHandoverRequest
        );
        return reply.send({ success: true, data: student, message: 'Đã xác nhận nhận lớp cho học viên.' });
      } catch (error) {
        return sendError(fastify, reply, error, 'Confirm Academy student handover error');
      }
    }
  );

  fastify.post('/academy-sales/students/:id/feedback', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      if (isAcademySimRequest(request)) {
        const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
        const student = await sendSimStudentFeedback(
          fastify,
          ctx,
          parseId(id, 'Học viên ID'),
          request.body as SendAcademyStudentFeedbackRequest
        );
        return reply.send({ success: true, data: student, message: 'Đã gửi phản hồi mô phỏng cho Sales.' });
      }
      const student = await sendAcademyStudentFeedback(
        fastify,
        actorFrom(request),
        parseId(id, 'Học viên ID'),
        request.body as SendAcademyStudentFeedbackRequest
      );
      return reply.send({ success: true, data: student, message: 'Đã gửi phản hồi bàn giao cho Sales.' });
    } catch (error) {
      return sendError(fastify, reply, error, 'Send Academy student feedback error');
    }
  });

  fastify.put('/academy-sales/students/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      if (isAcademySimRequest(request)) {
        const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
        const student = await updateSimStudent(
          fastify,
          ctx,
          parseId(id, 'Học viên ID'),
          request.body as UpdateAcademyStudentRequest
        );
        return reply.send({ success: true, data: student, message: 'Đã cập nhật hồ sơ học viên mô phỏng.' });
      }
      const student = await updateAcademyStudent(
        fastify,
        actorFrom(request),
        parseId(id, 'Học viên ID'),
        request.body as UpdateAcademyStudentRequest
      );
      return reply.send({ success: true, data: student, message: 'Đã cập nhật hồ sơ học viên.' });
    } catch (error) {
      return sendError(fastify, reply, error, 'Update Academy student error');
    }
  });

  fastify.post('/academy-sales/students/:id/courses', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      if (isAcademySimRequest(request)) {
        const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
        const student = await addSimStudentCourse(
          fastify,
          ctx,
          parseId(id, 'Học viên ID'),
          (request.body || {}) as CreateAcademyStudentCourseRequest
        );
        return reply.status(201).send({ success: true, data: student, message: 'Đã thêm khóa học mô phỏng.' });
      }
      const student = await addAcademyStudentCourse(
        fastify,
        actorFrom(request),
        parseId(id, 'Học viên ID'),
        (request.body || {}) as CreateAcademyStudentCourseRequest
      );
      return reply.status(201).send({ success: true, data: student, message: 'Đã thêm khóa học cho học viên.' });
    } catch (error) {
      return sendError(fastify, reply, error, 'Add Academy student course error');
    }
  });

  fastify.put(
    '/academy-sales/students/:id/courses/:courseRowId',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const { id, courseRowId } = request.params as { id: string; courseRowId: string };
        if (isAcademySimRequest(request)) {
          const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
          const student = await updateSimStudentCourse(
            fastify,
            ctx,
            parseId(id, 'Học viên ID'),
            parseId(courseRowId, 'Khóa học viên ID'),
            request.body as UpdateAcademyStudentCourseRequest
          );
          return reply.send({ success: true, data: student, message: 'Đã cập nhật tiến độ khóa học mô phỏng.' });
        }
        const student = await updateAcademyStudentCourse(
          fastify,
          actorFrom(request),
          parseId(id, 'Học viên ID'),
          parseId(courseRowId, 'Khóa học viên ID'),
          request.body as UpdateAcademyStudentCourseRequest
        );
        return reply.send({ success: true, data: student, message: 'Đã cập nhật tiến độ khóa học.' });
      } catch (error) {
        return sendError(fastify, reply, error, 'Update Academy student course error');
      }
    }
  );

  fastify.delete(
    '/academy-sales/students/:id/courses/:courseRowId',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const { id, courseRowId } = request.params as { id: string; courseRowId: string };
        const body = (request.body || {}) as DeleteAcademyStudentCourseRequest;
        if (isAcademySimRequest(request)) {
          const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
          const student = await deleteSimStudentCourse(
            fastify,
            ctx,
            parseId(id, 'Học viên ID'),
            parseId(courseRowId, 'Khóa học viên ID'),
            body
          );
          return reply.send({ success: true, data: student, message: 'Đã xóa khóa học mô phỏng.' });
        }
        const student = await deleteAcademyStudentCourse(
          fastify,
          actorFrom(request),
          parseId(id, 'Học viên ID'),
          parseId(courseRowId, 'Khóa học viên ID'),
          body
        );
        return reply.send({ success: true, data: student, message: 'Đã xóa khóa học khỏi hồ sơ học viên.' });
      } catch (error) {
        return sendError(fastify, reply, error, 'Delete Academy student course error');
      }
    }
  );

  fastify.post('/academy-sales/students/:id/logs', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      if (isAcademySimRequest(request)) {
        const ctx = await resolveAcademySimContext(fastify, request, actorFrom(request));
        const student = await addSimStudentLog(
          fastify,
          ctx,
          parseId(id, 'Học viên ID'),
          request.body as CreateAcademyStudentLogRequest
        );
        return reply.status(201).send({ success: true, data: student, message: 'Đã ghi nhật ký học viên mô phỏng.' });
      }
      const student = await addAcademyStudentLog(
        fastify,
        actorFrom(request),
        parseId(id, 'Học viên ID'),
        request.body as CreateAcademyStudentLogRequest
      );
      return reply.status(201).send({ success: true, data: student, message: 'Đã ghi nhật ký học viên.' });
    } catch (error) {
      return sendError(fastify, reply, error, 'Create Academy student log error');
    }
  });
}
