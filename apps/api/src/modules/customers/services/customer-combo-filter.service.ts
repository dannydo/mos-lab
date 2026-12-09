import type { FastifyInstance } from 'fastify';
import type { CustomerComboFilterStatus } from '@mos-lab/shared';
import { buildRealUsbRowCondition } from './customer-bucket-sql.helper.js';

export interface ComboFilterQueryInput {
  comboServiceIds?: string;
  comboPriceIds?: string;
  comboStatus?: string;
  comboRemainingMin?: string | number;
  comboRemainingMax?: string | number;
  comboExpiringDaysMax?: string | number;
}

export interface ComboFilterResolution {
  allowedUserIds: number[] | null;
  excludedUserIds: number[] | null;
  isEmpty: boolean;
}

const VALID_COMBO_STATUSES = new Set<CustomerComboFilterStatus>(['ALL_OWNED', 'LIVE', 'EXPIRED', 'NOT_OWNED']);

export const parseComboFilterIdCsv = (value: unknown): number[] => {
  if (typeof value !== 'string' || value.trim() === '') return [];
  return Array.from(
    new Set(
      value
        .split(',')
        .map((item) => Number(item.trim()))
        .filter((id) => Number.isSafeInteger(id) && id > 0)
    )
  );
};

const parseOptionalNonNegativeInt = (value: string | number | undefined): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
};

export const normalizeComboFilterStatus = (value: unknown): CustomerComboFilterStatus => {
  const upper = String(value || 'ALL_OWNED')
    .trim()
    .toUpperCase() as CustomerComboFilterStatus;
  return VALID_COMBO_STATUSES.has(upper) ? upper : 'ALL_OWNED';
};

export const hasActiveComboFilter = (query: ComboFilterQueryInput): boolean => {
  const serviceIds = parseComboFilterIdCsv(query.comboServiceIds);
  const priceIds = parseComboFilterIdCsv(query.comboPriceIds);
  const remainingMin = parseOptionalNonNegativeInt(query.comboRemainingMin);
  const remainingMax = parseOptionalNonNegativeInt(query.comboRemainingMax);
  const expiringDaysMax = parseOptionalNonNegativeInt(query.comboExpiringDaysMax);
  const status = String(query.comboStatus || '')
    .trim()
    .toUpperCase();

  return (
    serviceIds.length > 0 ||
    priceIds.length > 0 ||
    remainingMin !== undefined ||
    remainingMax !== undefined ||
    expiringDaysMax !== undefined ||
    (status !== '' && status !== 'ALL_OWNED' && VALID_COMBO_STATUSES.has(status as CustomerComboFilterStatus))
  );
};

/**
 * Evaluates Combo ownership & balance filters against `user_service_balance`
 * upfront before the main customer query runs, avoiding heavy multi-table joins
 * on MariaDB 10.3. When explicit Combo service/package IDs are provided,
 * `LashesUnder` (`Under Mink`) balances are intentionally included.
 */
export async function resolveComboBalanceFilter(
  fastify: FastifyInstance,
  query: ComboFilterQueryInput,
  allowedUserIds: number[] | null,
  excludedUserIds: number[] | null
): Promise<ComboFilterResolution> {
  if (!hasActiveComboFilter(query)) {
    return { allowedUserIds, excludedUserIds, isEmpty: false };
  }

  if (allowedUserIds !== null && allowedUserIds.length === 0) {
    return { allowedUserIds: [], excludedUserIds, isEmpty: true };
  }

  const serviceIds = parseComboFilterIdCsv(query.comboServiceIds);
  const priceIds = parseComboFilterIdCsv(query.comboPriceIds);
  const remainingMin = parseOptionalNonNegativeInt(query.comboRemainingMin);
  const remainingMax = parseOptionalNonNegativeInt(query.comboRemainingMax);
  const expiringDaysMax = parseOptionalNonNegativeInt(query.comboExpiringDaysMax);

  let effectiveStatus = normalizeComboFilterStatus(query.comboStatus);
  const hasLiveBounds = remainingMin !== undefined || remainingMax !== undefined || expiringDaysMax !== undefined;
  if (hasLiveBounds && effectiveStatus === 'ALL_OWNED') {
    effectiveStatus = 'LIVE';
  }

  const whereClauses: string[] = [];
  const params: number[] = [];

  if (serviceIds.length > 0 && priceIds.length > 0) {
    whereClauses.push(
      `(usb.service_id IN (${serviceIds.join(',')}) OR usb.service_price_id IN (${priceIds.join(',')}))`
    );
  } else if (serviceIds.length > 0) {
    whereClauses.push(`usb.service_id IN (${serviceIds.join(',')})`);
  } else if (priceIds.length > 0) {
    whereClauses.push(`usb.service_price_id IN (${priceIds.join(',')})`);
  } else {
    // General combo balance filter without explicit Under Mink selection honors COMBO-001
    whereClauses.push("(usb.service_group IS NULL OR usb.service_group != 'LashesUnder')");
  }

  if (allowedUserIds !== null && allowedUserIds.length > 0 && allowedUserIds.length <= 5000) {
    whereClauses.push(`usb.user_id IN (${allowedUserIds.join(',')})`);
  }

  let sql: string;
  if (effectiveStatus === 'LIVE') {
    whereClauses.push('(usb.normal_count + usb.retain_count) > 0');
    whereClauses.push('(usb.date_expired IS NULL OR usb.date_expired > NOW())');
    if (expiringDaysMax !== undefined) {
      whereClauses.push('usb.date_expired IS NOT NULL AND usb.date_expired <= DATE_ADD(NOW(), INTERVAL ? DAY)');
      params.push(expiringDaysMax);
    }

    const havingClauses: string[] = [];
    if (remainingMin !== undefined) {
      havingClauses.push('SUM(usb.normal_count + usb.retain_count) >= ?');
      params.push(remainingMin);
    }
    if (remainingMax !== undefined) {
      havingClauses.push('SUM(usb.normal_count + usb.retain_count) <= ?');
      params.push(remainingMax);
    }
    const havingSql = havingClauses.length > 0 ? `HAVING ${havingClauses.join(' AND ')}` : '';
    sql = `
      SELECT usb.user_id
      FROM user_service_balance usb
      WHERE ${whereClauses.join(' AND ')}
      GROUP BY usb.user_id
      ${havingSql}
    `;
  } else if (effectiveStatus === 'EXPIRED') {
    whereClauses.push(buildRealUsbRowCondition('usb'));
    sql = `
      SELECT usb.user_id
      FROM user_service_balance usb
      WHERE ${whereClauses.join(' AND ')}
      GROUP BY usb.user_id
      HAVING SUM(
        CASE
          WHEN (usb.normal_count + usb.retain_count) > 0
            AND (usb.date_expired IS NULL OR usb.date_expired > NOW())
          THEN 1 ELSE 0
        END
      ) = 0
    `;
  } else {
    // ALL_OWNED and NOT_OWNED both resolve the set of users who ever owned this combo scope
    whereClauses.push(buildRealUsbRowCondition('usb'));
    sql = `
      SELECT DISTINCT usb.user_id
      FROM user_service_balance usb
      WHERE ${whereClauses.join(' AND ')}
    `;
  }

  const rows = await fastify.prisma.legacy.$queryRawUnsafe<Array<{ user_id: number | bigint }>>(sql, ...params);
  const matchedIds = Array.from(
    new Set((rows || []).map((row) => Number(row.user_id)).filter((id) => Number.isSafeInteger(id) && id > 0))
  );

  if (effectiveStatus === 'NOT_OWNED') {
    if (matchedIds.length === 0) {
      return { allowedUserIds, excludedUserIds, isEmpty: false };
    }
    const excludedSet = new Set(matchedIds);
    const nextAllowed = allowedUserIds !== null ? allowedUserIds.filter((id) => !excludedSet.has(id)) : null;
    if (nextAllowed !== null && nextAllowed.length === 0) {
      return { allowedUserIds: [], excludedUserIds, isEmpty: true };
    }
    const nextExcluded =
      excludedUserIds !== null && excludedUserIds.length > 0
        ? Array.from(new Set([...excludedUserIds, ...matchedIds]))
        : matchedIds;
    return {
      allowedUserIds: nextAllowed,
      excludedUserIds: nextExcluded,
      isEmpty: false,
    };
  }

  if (matchedIds.length === 0) {
    return { allowedUserIds: [], excludedUserIds, isEmpty: true };
  }

  if (allowedUserIds !== null) {
    const matchedSet = new Set(matchedIds);
    const nextAllowed = allowedUserIds.filter((id) => matchedSet.has(id));
    return {
      allowedUserIds: nextAllowed,
      excludedUserIds,
      isEmpty: nextAllowed.length === 0,
    };
  }

  return {
    allowedUserIds: matchedIds,
    excludedUserIds,
    isEmpty: false,
  };
}
