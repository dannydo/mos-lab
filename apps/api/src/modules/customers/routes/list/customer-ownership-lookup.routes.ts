import { FastifyInstance } from 'fastify';
import {
  CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS,
  CustomerOwnershipLookupItem,
  CustomerOwnershipLookupResponse,
  SafeAny,
  isCvRole,
  isEligiblePhoneLookupQuery,
  maskPhoneNumber,
  normalizeVietnamPhoneVariants,
  shouldMaskCustomerPhone,
} from '@mos-lab/shared';
import { requireAuth } from '../../../../middlewares/auth.js';
import { TeamService } from '../../../teams/team.service.js';
import { BookingReschedulePermissionService } from '../../services/booking-reschedule-permission.service.js';
import { CustomerAccessService } from '../../services/customer-access.service.js';
import { CustomerOwnershipService } from '../../services/customer-ownership.service.js';

interface OwnershipLookupQuery {
  phone?: string;
}

interface RawMatchedContactRow {
  userId: number | bigint;
  name: string;
  avatar: string | null;
  isDeleted: number | bigint | null;
  matchedPhone: string;
  isDisabled: number | bigint | null;
}

const NORMALIZED_PHONE_SQL =
  "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(uc.phone_number, ' ', ''), '-', ''), '.', ''), '(', ''), ')', ''), '+', '')";

export async function registerCustomerOwnershipLookupRoutes(fastify: FastifyInstance) {
  fastify.get('/customers/ownership-lookup', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as { id: number; role: string };

    if (isCvRole(user?.role)) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Tài khoản Chuyên Viên không có quyền tra cứu thông tin khách hàng CRM.',
      });
    }

    const query = request.query as OwnershipLookupQuery;
    const rawPhone = String(query?.phone || '').trim();
    const { rawDigits, coreDigits, variants } = normalizeVietnamPhoneVariants(rawPhone);

    if (!isEligiblePhoneLookupQuery(rawPhone, CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS)) {
      const emptyPayload: CustomerOwnershipLookupResponse = {
        data: [],
        queryDigits: rawDigits,
        minDigitsRequired: CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS,
      };
      return emptyPayload;
    }

    try {
      const exactVariants = Array.from(new Set(variants.filter(Boolean)));
      const conditions: string[] = [];
      const params: SafeAny[] = [];

      if (exactVariants.length > 0) {
        const placeholders = exactVariants.map(() => '?').join(',');
        conditions.push(`${NORMALIZED_PHONE_SQL} IN (${placeholders})`);
        params.push(...exactVariants);
      }

      if (coreDigits.length >= CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS) {
        conditions.push(`${NORMALIZED_PHONE_SQL} LIKE ?`);
        params.push(`%${coreDigits}`);
      } else if (rawDigits.length >= CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS) {
        conditions.push(`${NORMALIZED_PHONE_SQL} LIKE ?`);
        params.push(`%${rawDigits}`);
      }

      if (conditions.length === 0) {
        return {
          data: [],
          queryDigits: rawDigits,
          minDigitsRequired: CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS,
        } satisfies CustomerOwnershipLookupResponse;
      }

      const contactRows = await fastify.prisma.legacy.$queryRawUnsafe<RawMatchedContactRow[]>(
        `SELECT
           u.id as userId,
           COALESCE(up.full_name, 'No Name') as name,
           up.avatar as avatar,
           COALESCE(up.is_deleted, 0) as isDeleted,
           uc.phone_number as matchedPhone,
           COALESCE(uc.is_disabled, 0) as isDisabled
         FROM user_contact uc
         INNER JOIN \`user\` u ON u.id = uc.user_id
         LEFT JOIN user_profile up ON up.user_id = u.id
         WHERE (${conditions.join(' OR ')})
         ORDER BY COALESCE(up.is_deleted, 0) ASC, COALESCE(uc.is_disabled, 0) ASC, u.id DESC
         LIMIT 20`,
        ...params
      );

      // Deduplicate by customer ID, keeping up to 5 customers (active contact first)
      const dedupedRows: Array<{
        id: number;
        name: string;
        avatar: string | null;
        isDeleted: boolean;
        matchedPhone: string;
        isMatchedPhoneDisabled: boolean;
      }> = [];
      const seenIds = new Set<number>();

      for (const row of contactRows) {
        const id = Number(row.userId);
        if (!Number.isInteger(id) || id <= 0 || seenIds.has(id)) continue;
        seenIds.add(id);
        dedupedRows.push({
          id,
          name: String(row.name || 'No Name'),
          avatar: row.avatar || null,
          isDeleted: Number(row.isDeleted || 0) === 1,
          matchedPhone: String(row.matchedPhone || ''),
          isMatchedPhoneDisabled: Number(row.isDisabled || 0) === 1,
        });
        if (dedupedRows.length >= 5) break;
      }

      if (dedupedRows.length === 0) {
        return {
          data: [],
          queryDigits: rawDigits,
          minDigitsRequired: CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS,
        } satisfies CustomerOwnershipLookupResponse;
      }

      const matchedIds = dedupedRows.map((item) => item.id);
      const normalizedRole = String(user?.role || '')
        .trim()
        .toLowerCase();

      const [ownershipMap, activePrimaryPhones, canRescheduleAnyCustomer, isBkCsMember] = await Promise.all([
        CustomerOwnershipService.resolveOwnershipMap(fastify, matchedIds),
        fastify.prisma.legacy.$queryRawUnsafe<Array<{ userId: number | bigint; phone: string }>>(
          `SELECT uc.user_id as userId, MAX(uc.phone_number) as phone
           FROM user_contact uc
           WHERE uc.user_id IN (${matchedIds.join(',')}) AND uc.is_disabled = 0
           GROUP BY uc.user_id`
        ),
        BookingReschedulePermissionService.hasGlobalRescheduleAccess(fastify, user),
        TeamService.isActiveCrmStaffMember(fastify, 'BK_CS', user.id, 'ACTIVE_BK_CS_STAFF_CONFIG'),
      ]);

      const primaryPhoneMap = new Map<number, string>();
      for (const row of activePrimaryPhones) {
        primaryPhoneMap.set(Number(row.userId), String(row.phone || ''));
      }

      const isManagementViewer = ['fm', 'cho'].includes(normalizedRole);
      const hasGlobalReadAccess = canRescheduleAnyCustomer || isManagementViewer || isBkCsMember;
      const isMasked = shouldMaskCustomerPhone(user?.role);

      const items: CustomerOwnershipLookupItem[] = await Promise.all(
        dedupedRows.map(async (row) => {
          const ownership = ownershipMap.get(row.id) || { status: 'UNASSIGNED' as const };
          const rawPrimaryPhone = primaryPhoneMap.get(row.id) || row.matchedPhone;

          const canOpenProfile = hasGlobalReadAccess
            ? true
            : CustomerAccessService.isTelesales(user)
              ? (ownership.status === 'ASSIGNED' && Number(ownership.staffId) === Number(user.id)) ||
                (ownership.status === 'SHARED_POOL_CLAIMED' && Number(ownership.staffId) === Number(user.id))
              : ownership.status === 'ASSIGNED' && Number(ownership.staffId) === Number(user.id);

          let canOpenCampaign = false;
          let campaignUrl: string | null = null;
          if (
            (ownership.status === 'SHARED_POOL_AVAILABLE' ||
              (ownership.status === 'SHARED_POOL_CLAIMED' && Number(ownership.staffId) === Number(user.id))) &&
            ownership.campaignSlug
          ) {
            const activePool = await CustomerAccessService.findActiveSharedPoolCustomer(fastify, user.id, row.id);
            if (activePool && activePool.batchNumber <= activePool.currentBatchNumber) {
              canOpenCampaign = true;
              campaignUrl = `/dashboard/nyc/campaigns/${ownership.campaignSlug}`;
            }
          }

          return {
            id: row.id,
            name: row.name,
            phone: isMasked ? maskPhoneNumber(rawPrimaryPhone) : rawPrimaryPhone,
            matchedPhone: isMasked ? maskPhoneNumber(row.matchedPhone) : row.matchedPhone,
            isMatchedPhoneDisabled: row.isMatchedPhoneDisabled,
            avatar: row.avatar,
            isDeleted: row.isDeleted,
            ownership,
            canOpenProfile,
            canOpenCampaign,
            campaignUrl,
          };
        })
      );

      return {
        data: items,
        queryDigits: rawDigits,
        minDigitsRequired: CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS,
      } satisfies CustomerOwnershipLookupResponse;
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Customer ownership lookup error:');
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Không thể tra cứu thông tin chủ sở hữu số điện thoại.',
      });
    }
  });
}
