import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  BkGameCheerInput,
  BkGameCloneInput,
  BkGameCreateInput,
  BkGameFinalizeInput,
  BkGameStagePenaltyUpdateInput,
  BkGameUpdateInput,
  SafeAny,
  isAdminOrSuperAdminRole,
} from '@mos-lab/shared';
import { requireAuth } from '../../../../middlewares/auth.js';
import { BkGameService } from '../../services/bk-game.service.js';

function parseIntParam(raw: string): number | null {
  const num = parseInt(raw, 10);
  return isNaN(num) ? null : num;
}

function assertAdminRole(request: FastifyRequest, reply: FastifyReply): boolean {
  if (!isAdminOrSuperAdminRole(request.user?.role)) {
    void reply.status(403).send({
      error: 'Forbidden',
      message: 'Chỉ Admin mới có quyền tạo, chỉnh sửa hoặc chốt thưởng Game BK.',
    });
    return false;
  }
  return true;
}

async function resolveCallerLegacyStaffId(fastify: FastifyInstance, request: FastifyRequest): Promise<number | null> {
  const userId = request.user?.id;
  if (!userId) return null;
  const staff = await fastify.prisma.crm.crmStaff.findUnique({
    where: { id: userId },
    select: { legacyStaffId: true },
  });
  return staff?.legacyStaffId ? Number(staff.legacyStaffId) : userId;
}

export function registerBkGameRoutes(fastify: FastifyInstance) {
  // ═══════════════════════════════════════════
  // Game BK Module Endpoints
  // ═══════════════════════════════════════════

  // GET /kpi/bk/games
  fastify.get('/kpi/bk/games', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { status, includeTemplates } = request.query as { status?: string; includeTemplates?: string };
      const result = await BkGameService.getGames(fastify, status, {
        includeTemplates: includeTemplates === 'true',
      });
      return reply.send(result);
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching BK games');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Lỗi tải danh sách Game BK.' });
    }
  });

  // GET /kpi/bk/games/:id
  fastify.get('/kpi/bk/games/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const gameId = parseIntParam(id);
      if (gameId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game không hợp lệ.' });
      }

      const result = await BkGameService.getGameDetail(fastify, gameId);
      if (!result) {
        return reply.status(404).send({ error: 'Not Found', message: 'Không tìm thấy Game BK.' });
      }

      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      return reply.send(result);
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching BK game detail');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Lỗi tải chi tiết Game BK.' });
    }
  });

  // GET /kpi/bk/games/:id/done-bonuses
  fastify.get('/kpi/bk/games/:id/done-bonuses', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const gameId = parseIntParam(id);
      if (gameId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game không hợp lệ.' });
      }

      await BkGameService.syncGameDoneBonuses(fastify, gameId);

      const bonuses = await fastify.prisma.crm.crmBkGameDoneBonus.findMany({
        where: { gameId },
        orderBy: [{ orderCompletedAt: 'desc' }, { id: 'desc' }],
      });

      return reply.send({ data: bonuses, total: bonuses.length });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching BK game done bonuses');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Lỗi tải danh sách Bonus Done.' });
    }
  });

  // GET /kpi/bk/games/:id/team-booking-done-bonuses
  fastify.get('/kpi/bk/games/:id/team-booking-done-bonuses', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const gameId = parseIntParam(id);
      if (gameId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game không hợp lệ.' });
      }

      const detail = await BkGameService.getGameDetail(fastify, gameId);
      if (!detail) {
        return reply.status(404).send({ error: 'Not Found', message: 'Không tìm thấy Game BK.' });
      }

      const summary = detail.teamBookingDoneBonusSummary || null;
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      return reply.send({
        summary,
        data: summary?.records || [],
        total: summary?.records?.length || 0,
      });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error fetching BK game team booking done bonuses');
      return reply
        .status(500)
        .send({ error: 'Internal Server Error', message: 'Lỗi tải danh sách thưởng Done theo mốc Booking Team.' });
    }
  });

  // POST /kpi/bk/games (Admin only)
  fastify.post('/kpi/bk/games', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!assertAdminRole(request, reply)) return;
    try {
      const body = request.body as BkGameCreateInput;
      const creatorStaffId = request.user?.id || 1;

      const createdGame = await BkGameService.createGame(fastify, body, creatorStaffId);
      return reply.status(201).send({ success: true, game: createdGame });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error creating BK game');
      return reply.status(400).send({
        error: 'Bad Request',
        message: err instanceof Error ? err.message : 'Lỗi tạo Game BK mới.',
      });
    }
  });

  // PATCH /kpi/bk/games/:id (Admin only)
  fastify.patch('/kpi/bk/games/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!assertAdminRole(request, reply)) return;
    try {
      const { id } = request.params as { id: string };
      const gameId = parseIntParam(id);
      if (gameId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game không hợp lệ.' });
      }

      const body = request.body as BkGameUpdateInput;
      const updatedGame = await BkGameService.updateGame(fastify, gameId, body);
      return reply.send({ success: true, game: updatedGame });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error updating BK game');
      return reply.status(400).send({
        error: 'Bad Request',
        message: err instanceof Error ? err.message : 'Lỗi cập nhật Game BK.',
      });
    }
  });

  // POST /kpi/bk/games/:id/clone (Admin only)
  fastify.post('/kpi/bk/games/:id/clone', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!assertAdminRole(request, reply)) return;
    try {
      const { id } = request.params as { id: string };
      const gameId = parseIntParam(id);
      if (gameId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game không hợp lệ.' });
      }

      const body = (request.body || {}) as BkGameCloneInput;
      const creatorStaffId = request.user?.id || 1;
      const clonedGame = await BkGameService.cloneGame(fastify, gameId, body, creatorStaffId);
      return reply.status(201).send({ success: true, game: clonedGame });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error cloning BK game');
      return reply.status(400).send({
        error: 'Bad Request',
        message: err instanceof Error ? err.message : 'Lỗi nhân bản Game BK.',
      });
    }
  });

  // PATCH /kpi/bk/games/:id/stages/:stageId/penalty (Admin only)
  fastify.patch('/kpi/bk/games/:id/stages/:stageId/penalty', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!assertAdminRole(request, reply)) return;
    try {
      const { id, stageId: stageIdRaw } = request.params as { id: string; stageId: string };
      const gameId = parseIntParam(id);
      const stageId = parseIntParam(stageIdRaw);
      if (gameId === null || stageId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game hoặc chặng không hợp lệ.' });
      }

      const body = request.body as BkGameStagePenaltyUpdateInput;
      const stage = await BkGameService.updateStagePenalty(fastify, gameId, stageId, body);
      return reply.send({ success: true, stage });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error updating BK game stage penalty');
      return reply.status(400).send({
        error: 'Bad Request',
        message: err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái hình phạt.',
      });
    }
  });

  // PATCH /kpi/bk/games/:id/participants/:participantId/fee (Admin only)
  fastify.patch(
    '/kpi/bk/games/:id/participants/:participantId/fee',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      if (!assertAdminRole(request, reply)) return;
      try {
        const { id, participantId: pidRaw } = request.params as { id: string; participantId: string };
        const gameId = parseIntParam(id);
        const participantId = parseIntParam(pidRaw);
        if (gameId === null || participantId === null) {
          return reply.status(400).send({ error: 'Bad Request', message: 'ID Game hoặc người chơi không hợp lệ.' });
        }

        const { feePaid } = request.body as { feePaid: boolean };
        const result = await BkGameService.updateParticipantFee(fastify, gameId, participantId, Boolean(feePaid));
        return reply.send({ success: true, ...result });
      } catch (err: SafeAny) {
        fastify.log.error(err as SafeAny, 'Error updating participant fee status');
        return reply.status(400).send({
          error: 'Bad Request',
          message: err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái đóng phí.',
        });
      }
    }
  );

  // POST /kpi/bk/games/:id/opt-in (Authenticated participant self opt-in)
  fastify.post('/kpi/bk/games/:id/opt-in', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const gameId = parseIntParam(id);
      if (gameId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game không hợp lệ.' });
      }

      const staffId = await resolveCallerLegacyStaffId(fastify, request);
      if (!staffId) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Không xác định được mã nhân viên.' });
      }

      const result = await BkGameService.optInSelf(fastify, gameId, staffId);
      return reply.send({ success: true, ...result });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error opting in BK game');
      return reply.status(400).send({
        error: 'Bad Request',
        message: err instanceof Error ? err.message : 'Lỗi xác nhận tham gia Game BK.',
      });
    }
  });

  // POST /kpi/bk/games/:id/cheer (Authenticated BK cheer interaction)
  fastify.post('/kpi/bk/games/:id/cheer', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const gameId = parseIntParam(id);
      if (gameId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game không hợp lệ.' });
      }

      const body = request.body as BkGameCheerInput;
      const targetStaffId = Number(body?.staffId);
      if (!targetStaffId || isNaN(targetStaffId)) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Thiếu mã chiến binh cần cổ vũ.' });
      }

      const result = await BkGameService.cheerParticipant(fastify, gameId, targetStaffId);
      return reply.send({ success: true, ...result });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error cheering BK game participant');
      return reply.status(400).send({
        error: 'Bad Request',
        message: err instanceof Error ? err.message : 'Lỗi gửi cổ vũ.',
      });
    }
  });

  // POST /kpi/bk/games/:id/finalize (Admin only)
  fastify.post('/kpi/bk/games/:id/finalize', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!assertAdminRole(request, reply)) return;
    try {
      const { id } = request.params as { id: string };
      const gameId = parseIntParam(id);
      if (gameId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game không hợp lệ.' });
      }

      const body = request.body as BkGameFinalizeInput | undefined;
      const finalizedGame = await BkGameService.finalizeGame(fastify, gameId, body);
      return reply.send({ success: true, game: finalizedGame });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error finalizing BK game');
      return reply.status(400).send({
        error: 'Bad Request',
        message: err instanceof Error ? err.message : 'Lỗi chốt kết quả Game BK.',
      });
    }
  });

  // DELETE /kpi/bk/games/:id (Admin only)
  fastify.delete('/kpi/bk/games/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!assertAdminRole(request, reply)) return;
    try {
      const { id } = request.params as { id: string };
      const gameId = parseIntParam(id);
      if (gameId === null) {
        return reply.status(400).send({ error: 'Bad Request', message: 'ID Game không hợp lệ.' });
      }

      await BkGameService.cancelGame(fastify, gameId);
      return reply.send({ success: true, message: 'Đã hủy Game BK thành công.' });
    } catch (err: SafeAny) {
      fastify.log.error(err as SafeAny, 'Error cancelling BK game');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Lỗi hủy Game BK.' });
    }
  });
}
