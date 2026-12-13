export interface CallLogFilterInput {
  callStatuses?: string;
  lastCallDaysMin?: string;
  lastCallDaysMax?: string;
}

export interface BookingStatusFilterInput {
  bookingStatus?: string;
  hasFutureBooking?: string;
}

const SIMPLE_CALL_RESULTS = new Set(['ANSWERED', 'NO_ANSWER', 'BUSY', 'WRONG_NUMBER']);

/**
 * Builds parameterized SQL predicates for latest call status and days-since-last-call filters.
 * Aligns 2-tier `crm_call_logs` (`call_result` + `outcome`) with legacy single-column tokens.
 */
export function buildCallLogWhereClauses(input: CallLogFilterInput): {
  clauses: string[];
  params: (string | number)[];
} {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  const { callStatuses, lastCallDaysMin, lastCallDaysMax } = input;

  if (callStatuses && callStatuses.trim() !== '') {
    const rawTokens = Array.from(
      new Set(
        callStatuses
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      )
    );
    const hasNotCalled = rawTokens.includes('NOT_CALLED');
    const activeTokens = rawTokens.filter((s) => s !== 'NOT_CALLED');

    const simpleResults: string[] = [];
    const simpleResultSet = new Set<string>();
    const addSimpleResult = (val: string) => {
      if (!simpleResultSet.has(val)) {
        simpleResultSet.add(val);
        simpleResults.push(val);
      }
    };

    const outcomeCondMap = new Map<string, { sql: string; params: string[] }>();
    const addOutcomeCond = (key: string, sql: string, ...condParams: string[]) => {
      if (!outcomeCondMap.has(key)) {
        outcomeCondMap.set(key, { sql, params: condParams });
      }
    };

    for (const token of activeTokens) {
      if (SIMPLE_CALL_RESULTS.has(token)) {
        addSimpleResult(token);
        continue;
      }

      switch (token) {
        case 'FAILED':
        case 'ERROR':
          addSimpleResult('FAILED');
          addSimpleResult('ERROR');
          break;
        case 'BOOKED':
          addOutcomeCond(
            'BOOKED',
            '((ccl_latest.call_result = ? AND ccl_latest.outcome = ?) OR ccl_latest.call_result = ?)',
            'ANSWERED',
            'BOOKED',
            'BOOKED'
          );
          break;
        case 'CALL_BACK':
        case 'CALLBACK':
          addOutcomeCond(
            'CALL_BACK',
            '((ccl_latest.call_result = ? AND ccl_latest.outcome = ?) OR ccl_latest.call_result = ?)',
            'ANSWERED',
            'CALL_BACK',
            'CALLBACK'
          );
          break;
        case 'PENDING':
        case 'CONSIDERING':
        case 'THINKING':
          addOutcomeCond(
            'PENDING',
            '((ccl_latest.call_result = ? AND ccl_latest.outcome = ?) OR ccl_latest.call_result = ?)',
            'ANSWERED',
            'PENDING',
            'THINKING'
          );
          break;
        case 'NO_NEED':
          addOutcomeCond(
            'NO_NEED',
            '((ccl_latest.call_result = ? AND ccl_latest.outcome = ?) OR ccl_latest.call_result = ?)',
            'ANSWERED',
            'NO_NEED',
            'NO_NEED'
          );
          break;
        case 'REFUSED':
        case 'REJECTED':
          addOutcomeCond(
            'REFUSED',
            '((ccl_latest.call_result = ? AND ccl_latest.outcome = ?) OR ccl_latest.call_result = ?)',
            'ANSWERED',
            'REFUSED',
            'REJECTED'
          );
          break;
        case 'RENEWED':
          addOutcomeCond('RENEWED', '(ccl_latest.call_result = ? AND ccl_latest.outcome = ?)', 'ANSWERED', 'RENEWED');
          break;
        default:
          // Preserve any unknown/custom legacy token as direct `call_result` match.
          addSimpleResult(token);
          break;
      }
    }

    const latestPredicates: string[] = [];
    const latestParams: (string | number)[] = [];

    if (simpleResults.length > 0) {
      const placeholders = simpleResults.map(() => '?').join(',');
      latestPredicates.push(`ccl_latest.call_result IN (${placeholders})`);
      latestParams.push(...simpleResults);
    }

    for (const cond of outcomeCondMap.values()) {
      latestPredicates.push(cond.sql);
      latestParams.push(...cond.params);
    }

    const callConds: string[] = [];
    if (latestPredicates.length > 0) {
      callConds.push(`EXISTS (
        SELECT 1 FROM mos_lab.crm_call_logs ccl_latest
        WHERE ccl_latest.legacy_user_id = u.id
          AND ccl_latest.id = (SELECT MAX(id) FROM mos_lab.crm_call_logs WHERE legacy_user_id = u.id)
          AND (${latestPredicates.join(' OR ')})
      )`);
      params.push(...latestParams);
    }

    if (hasNotCalled) {
      callConds.push(`NOT EXISTS (
        SELECT 1 FROM mos_lab.crm_call_logs ccl_all WHERE ccl_all.legacy_user_id = u.id
      )`);
    }

    if (callConds.length > 0) {
      clauses.push(`(${callConds.join(' OR ')})`);
    }
  }

  if (lastCallDaysMin !== undefined && lastCallDaysMin !== '') {
    const minDays = parseInt(String(lastCallDaysMin), 10);
    if (!isNaN(minDays)) {
      clauses.push(`EXISTS (
        SELECT 1 FROM mos_lab.crm_call_logs ccl_latest
        WHERE ccl_latest.legacy_user_id = u.id
          AND ccl_latest.id = (SELECT MAX(id) FROM mos_lab.crm_call_logs WHERE legacy_user_id = u.id)
          AND DATEDIFF(NOW(), ccl_latest.created_at) >= ?
      )`);
      params.push(minDays);
    }
  }

  if (lastCallDaysMax !== undefined && lastCallDaysMax !== '') {
    const maxDays = parseInt(String(lastCallDaysMax), 10);
    if (!isNaN(maxDays)) {
      clauses.push(`EXISTS (
        SELECT 1 FROM mos_lab.crm_call_logs ccl_latest
        WHERE ccl_latest.legacy_user_id = u.id
          AND ccl_latest.id = (SELECT MAX(id) FROM mos_lab.crm_call_logs WHERE legacy_user_id = u.id)
          AND DATEDIFF(NOW(), ccl_latest.created_at) <= ?
      )`);
      params.push(maxDays);
    }
  }

  return { clauses, params };
}

export type ResolvedBookingStatusMode = 'BOOKED' | 'NO_BOOKING' | 'MISSED' | null;

export function resolveBookingStatusMode(input: BookingStatusFilterInput): ResolvedBookingStatusMode {
  const normalized = input.bookingStatus?.trim().toUpperCase();
  if (normalized === 'BOOKED' || normalized === 'NO_BOOKING' || normalized === 'MISSED') {
    return normalized;
  }
  if (input.hasFutureBooking === 'true') return 'BOOKED';
  if (input.hasFutureBooking === 'false') return 'NO_BOOKING';
  return null;
}

/**
 * Builds SQL predicates for the current operational appointment status from `order`.
 * Matches `getOperationalStatus` on the customer table (`BOOKED`, `NO_BOOKING`, `MISSED`).
 */
export function buildBookingStatusWhereClauses(input: BookingStatusFilterInput): {
  clauses: string[];
  params: (string | number)[];
} {
  const mode = resolveBookingStatusMode(input);
  if (!mode) return { clauses: [], params: [] };

  if (mode === 'BOOKED') {
    return {
      clauses: [
        `EXISTS (
          SELECT 1 FROM \`order\` o_bk
          WHERE o_bk.user_id = u.id AND o_bk.booking_date_start > NOW() AND o_bk.order_state IN ('New', 'Confirmed')
        )`,
      ],
      params: [],
    };
  }

  if (mode === 'NO_BOOKING') {
    return {
      clauses: [
        `NOT EXISTS (
          SELECT 1 FROM \`order\` o_bk
          WHERE o_bk.user_id = u.id AND o_bk.booking_date_start > NOW() AND o_bk.order_state IN ('New', 'Confirmed')
        )`,
      ],
      params: [],
    };
  }

  // MISSED: latest order in the past whose state never completed/checked-in
  return {
    clauses: [
      `EXISTS (
        SELECT 1 FROM \`order\` o_miss
        WHERE o_miss.user_id = u.id
          AND o_miss.id = (SELECT MAX(id) FROM \`order\` WHERE user_id = u.id)
          AND o_miss.booking_date_start < NOW()
          AND o_miss.order_state IS NOT NULL
          AND o_miss.order_state NOT IN ('Completed', 'ServiceCompleted', 'CheckIn', 'CheckOut', 'ServiceStart')
      )`,
    ],
    params: [],
  };
}
