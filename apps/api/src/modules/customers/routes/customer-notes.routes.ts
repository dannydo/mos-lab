import { FastifyInstance } from 'fastify';
import { requireAuth } from '../../../middlewares/auth.js';
import { SafeAny, isAdminOrSuperAdminRole } from '@mos-lab/shared';
import {
  fetchCampaignTouchpointNotes,
  fetchCustomerBookingNotes,
  fetchCustomerCallNotes,
  fetchLegacyUserNotes,
  fetchLocaTouchpointNotes,
} from './customer-notes.helper.js';
import { createRouteHelpers } from './helpers.js';

export async function repairCustomerNotesIntegrity(tx: SafeAny, customerId: number): Promise<void> {
  try {
    const unhealedNotes = await tx.$queryRawUnsafe(
      `SELECT id, note_field_key, date_created, attribute_group_key FROM user_note WHERE user_id = ? AND (attribute_group_key IS NULL OR date_updated IS NULL OR NOT EXISTS (SELECT 1 FROM item_attribute_value v WHERE v.item_id = user_note.id AND v.type = 'user-note-attribute'))`,
      customerId
    );
    for (const n of unhealedNotes) {
      const noteId = Number(n.id);
      let groupKey = n.attribute_group_key;
      if (!groupKey) {
        groupKey = String(Math.floor(new Date(n.date_created || Date.now()).getTime() / 1000));
        await tx.$executeRawUnsafe(
          `UPDATE user_note SET attribute_group_key = ?, date_updated = COALESCE(date_updated, date_created, NOW()) WHERE id = ?`,
          groupKey,
          noteId
        );
      } else {
        await tx.$executeRawUnsafe(
          `UPDATE user_note SET date_updated = COALESCE(date_updated, date_created, NOW()) WHERE id = ?`,
          noteId
        );
      }

      const existingAttrs = await tx.$queryRawUnsafe(
        `SELECT id FROM item_attribute_value WHERE item_id = ? AND type = 'user-note-attribute' LIMIT 1`,
        noteId
      );
      if (existingAttrs.length === 0) {
        const deptOptionId = n.note_field_key === 'order_note' ? 120 : 119;
        const deptValue = n.note_field_key === 'order_note' ? 'Booking' : 'Note';
        await tx.$executeRawUnsafe(
          `INSERT INTO item_attribute_value (client_id, client_business_id, type, item_id, attribute_id, attribute_option_id, attribute_option_value, group_key, date_created)
           VALUES 
           (11, 1, 'user-note-attribute', ?, 23, 116, 'Normal', ?, ?),
           (11, 1, 'user-note-attribute', ?, 24, ?, ?, ?, ?)`,
          noteId,
          groupKey,
          n.date_created || new Date(),
          noteId,
          deptOptionId,
          deptValue,
          groupKey,
          n.date_created || new Date()
        );
      }
    }
  } catch {
    // Non-blocking self-healing
  }
}

export async function registerCustomerNotesRoutes(fastify: FastifyInstance) {
  const { ensureTelesalesCustomerAccess, ensureTelesalesCustomerMutateAccess } = createRouteHelpers(fastify);

  // POST /api/customers/:id/notes
  // Create a new note for a customer in user_note table
  fastify.post('/customers/:id/notes', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { note, noteFieldKey, isSticky } = request.body as {
      note: string;
      noteFieldKey: 'note' | 'order_note';
      isSticky?: boolean;
    };

    const customerId = parseInt(id, 10);
    if (isNaN(customerId)) {
      return reply.status(400).send({ error: 'Bad Request', message: 'ID khách hàng không hợp lệ' });
    }

    if (!(await ensureTelesalesCustomerMutateAccess(request, reply, customerId))) return;

    if (!note || !note.trim()) {
      return reply.status(400).send({ error: 'Bad Request', message: 'Nội dung ghi chú là bắt buộc' });
    }

    try {
      const user = request.user as { id: number };

      // Get the legacyStaffId of the logged-in CRM staff
      const crmStaff = await fastify.prisma.crm.crmStaff.findUnique({
        where: { id: user.id },
        select: { legacyStaffId: true },
      });

      const staffId = crmStaff?.legacyStaffId || 0;
      const groupKey = Math.floor(Date.now() / 1000).toString();
      const isDisabled = noteFieldKey === 'order_note' ? 1 : 0;
      const deptOptionId = noteFieldKey === 'order_note' ? 120 : 119;
      const deptValue = noteFieldKey === 'order_note' ? 'Booking' : 'Note';

      await fastify.prisma.legacy.$transaction(async (tx) => {
        // Insert into user_note raw table with attribute_group_key, date_created and date_updated
        await tx.$executeRawUnsafe(
          `INSERT INTO user_note (client_id, client_business_id, user_id, note, note_field_key, attribute_group_key, is_sticky, is_issue, created_staff_id, is_disabled, date_created, date_updated)
           VALUES (11, 1, ?, ?, ?, ?, ?, 0, ?, ?, NOW(), NOW())`,
          customerId,
          note.trim(),
          noteFieldKey || 'note',
          groupKey,
          isSticky ? 1 : 0,
          staffId,
          isDisabled
        );

        const lastIdResult = await tx.$queryRawUnsafe<Array<{ id: number | bigint }>>('SELECT LAST_INSERT_ID() as id');
        const newNoteId = Number(lastIdResult[0]?.id);

        if (newNoteId) {
          // Insert matching legacy attribute values for Warning Type (Normal) and Department (Note/Booking)
          await tx.$executeRawUnsafe(
            `INSERT INTO item_attribute_value (client_id, client_business_id, type, item_id, attribute_id, attribute_option_id, attribute_option_value, group_key, date_created)
             VALUES 
             (11, 1, 'user-note-attribute', ?, 23, 116, 'Normal', ?, NOW()),
             (11, 1, 'user-note-attribute', ?, 24, ?, ?, ?, NOW())`,
            newNoteId,
            groupKey,
            newNoteId,
            deptOptionId,
            deptValue,
            groupKey
          );
        }
      });

      return reply.send({ success: true, message: 'Thêm ghi chú thành công' });
    } catch (err: SafeAny) {
      fastify.log.error(err, `Create customer note error for customer ${customerId}:`);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: (err as SafeAny).message || 'Không thể tạo ghi chú cho khách hàng.',
      });
    }
  });

  // POST /api/customers/:id/notes/:noteId/unpin
  // Unpin a customer note (admin/super_admin/manager)
  fastify.post('/customers/:id/notes/:noteId/unpin', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id, noteId } = request.params as { id: string; noteId: string };
    const user = request.user as { id: number; role: string };

    if (!isAdminOrSuperAdminRole(user.role) && user.role !== 'manager') {
      return reply
        .status(403)
        .send({ error: 'Forbidden', message: 'Chỉ có quản trị viên hoặc quản lý mới được phép bỏ ghim ghi chú.' });
    }

    const customerId = parseInt(id, 10);
    const parsedNoteId = parseInt(noteId, 10);
    if (isNaN(customerId) || isNaN(parsedNoteId)) {
      return reply.status(400).send({ error: 'Bad Request', message: 'Tham số không hợp lệ.' });
    }

    try {
      await fastify.prisma.legacy.$executeRawUnsafe(
        `UPDATE user_note SET is_sticky = 0, date_updated = NOW() WHERE id = ? AND user_id = ?`,
        parsedNoteId,
        customerId
      );

      return reply.send({ success: true, message: 'Bỏ ghim ghi chú thành công' });
    } catch (err: SafeAny) {
      fastify.log.error(err, `Unpin customer note error for customer ${customerId}, note ${parsedNoteId}:`);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: (err as SafeAny).message || 'Không thể bỏ ghim ghi chú.',
      });
    }
  });

  // POST /api/customers/:id/notes/:noteId/pin
  // Pin a customer note (admin/super_admin/manager)
  fastify.post('/customers/:id/notes/:noteId/pin', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id, noteId } = request.params as { id: string; noteId: string };
    const user = request.user as { id: number; role: string };

    if (!isAdminOrSuperAdminRole(user.role) && user.role !== 'manager') {
      return reply
        .status(403)
        .send({ error: 'Forbidden', message: 'Chỉ có quản trị viên hoặc quản lý mới được phép ghim ghi chú.' });
    }

    const customerId = parseInt(id, 10);
    const parsedNoteId = parseInt(noteId, 10);
    if (isNaN(customerId) || isNaN(parsedNoteId)) {
      return reply.status(400).send({ error: 'Bad Request', message: 'Tham số không hợp lệ.' });
    }

    try {
      await fastify.prisma.legacy.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          `UPDATE user_note SET is_sticky = 1, date_updated = NOW() WHERE id = ? AND user_id = ?`,
          parsedNoteId,
          customerId
        );

        // Self-heal attribute_group_key and item_attribute_value if missing
        const noteRecords = await tx.$queryRawUnsafe<
          Array<{ attribute_group_key: string | null; note_field_key: string; date_created: Date | null }>
        >(`SELECT attribute_group_key, note_field_key, date_created FROM user_note WHERE id = ? LIMIT 1`, parsedNoteId);

        if (noteRecords.length > 0) {
          let currentGroupKey = noteRecords[0]?.attribute_group_key;
          if (!currentGroupKey) {
            currentGroupKey = Math.floor(Date.now() / 1000).toString();
            await tx.$executeRawUnsafe(
              `UPDATE user_note SET attribute_group_key = ?, date_updated = COALESCE(date_updated, date_created, NOW()) WHERE id = ?`,
              currentGroupKey,
              parsedNoteId
            );
          }

          const existingAttrs = await tx.$queryRawUnsafe<Array<{ id: number }>>(
            `SELECT id FROM item_attribute_value WHERE item_id = ? AND type = 'user-note-attribute' LIMIT 1`,
            parsedNoteId
          );

          if (existingAttrs.length === 0) {
            const deptOptionId = noteRecords[0]?.note_field_key === 'order_note' ? 120 : 119;
            const deptValue = noteRecords[0]?.note_field_key === 'order_note' ? 'Booking' : 'Note';
            await tx.$executeRawUnsafe(
              `INSERT INTO item_attribute_value (client_id, client_business_id, type, item_id, attribute_id, attribute_option_id, attribute_option_value, group_key, date_created)
               VALUES 
               (11, 1, 'user-note-attribute', ?, 23, 116, 'Normal', ?, ?),
               (11, 1, 'user-note-attribute', ?, 24, ?, ?, ?, ?)`,
              parsedNoteId,
              currentGroupKey,
              noteRecords[0]?.date_created || new Date(),
              parsedNoteId,
              deptOptionId,
              deptValue,
              currentGroupKey,
              noteRecords[0]?.date_created || new Date()
            );
          }
        }
      });

      return reply.send({ success: true, message: 'Ghim ghi chú thành công' });
    } catch (err: SafeAny) {
      fastify.log.error(err, `Pin customer note error for customer ${customerId}, note ${parsedNoteId}:`);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: (err as SafeAny).message || 'Không thể ghim ghi chú.',
      });
    }
  });

  // GET /api/customers/:id/notes
  // Paginated customer notes endpoint (unified across user_note, LoCa/Campaign touchpoints, call logs, and booking notes)
  fastify.get('/customers/:id/notes', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const customerId = parseInt(id, 10);
    const {
      page = '1',
      limit = '15',
      excludeSources = '',
    } = request.query as { page?: string; limit?: string; excludeSources?: string };

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 15));
    const offset = (pageNum - 1) * limitNum;
    const excluded = new Set(
      String(excludeSources || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );

    if (isNaN(customerId)) {
      return reply.status(400).send({ error: 'Bad Request', message: 'Invalid customer ID' });
    }

    if (!(await ensureTelesalesCustomerAccess(request, reply, customerId))) return;

    try {
      // Attribute repair changes neither note content nor the ordering fields read below.
      const [legacyItems, locaItems, campaignItems, callItems, bookingItems] = await Promise.all([
        excluded.has('user_note') ? Promise.resolve([]) : fetchLegacyUserNotes(fastify, customerId),
        excluded.has('loca_touchpoint') ? Promise.resolve([]) : fetchLocaTouchpointNotes(fastify, customerId),
        excluded.has('campaign_touchpoint') ? Promise.resolve([]) : fetchCampaignTouchpointNotes(fastify, customerId),
        excluded.has('call_log') ? Promise.resolve([]) : fetchCustomerCallNotes(fastify, customerId),
        excluded.has('booking_note') ? Promise.resolve([]) : fetchCustomerBookingNotes(fastify, customerId),
        repairCustomerNotesIntegrity(fastify.prisma.legacy, customerId),
      ]);

      const allItems = [...legacyItems, ...locaItems, ...campaignItems, ...callItems, ...bookingItems].sort((a, b) => {
        const timeA = a.dateCreated ? new Date(a.dateCreated).getTime() : 0;
        const timeB = b.dateCreated ? new Date(b.dateCreated).getTime() : 0;
        return timeB - timeA;
      });

      const totalCount = allItems.length;
      const items = allItems.slice(offset, offset + limitNum);

      return {
        items,
        totalCount,
        hasMore: offset + items.length < totalCount,
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Get customer notes error:');
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to retrieve customer notes',
      });
    }
  });
}
