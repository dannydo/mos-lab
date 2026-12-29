import { BucketType } from '@mos-lab/shared';

const SAFE_SQL_EXPR_RE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;

/** Validates a SQL table alias or qualified column expression before interpolating into raw SQL. */
export function assertSafeSqlExpr(expr: string): string {
  if (!SAFE_SQL_EXPR_RE.test(expr)) {
    throw new Error(`Invalid SQL expression for customer bucket query: ${expr}`);
  }
  return expr;
}

// A short legacy contact suffix can sort after the customer's full phone number.
export const LOCA_PHONE_SQL =
  "COALESCE(MAX(CASE WHEN TRIM(uc.phone_number) REGEXP '^[+]?[0-9]{7,15}$' THEN TRIM(uc.phone_number) END), MAX(uc.phone_number), '')";

/** Excludes LashesUnder (mi dưới) balances/combos per COMBO-001. */
export function buildNonLashesUnderSql(alias: string): string {
  const safeAlias = assertSafeSqlExpr(alias);
  return `(${safeAlias}.service_group IS NULL OR ${safeAlias}.service_group != 'LashesUnder')`;
}

/** Filters out legacy ghost 0/0 placeholder rows (`service_price_id IS NULL, date_expired IS NULL, counts = 0`). */
export function buildRealUsbRowCondition(alias: string): string {
  const safeAlias = assertSafeSqlExpr(alias);
  return `(${safeAlias}.service_price_id IS NOT NULL OR ${safeAlias}.date_expired IS NOT NULL OR ${safeAlias}.normal_count > 0 OR ${safeAlias}.retain_count > 0)`;
}

/** Filters `user_service_balance` rows that represent real non-LashesUnder combo ownership. */
export function buildRealBucketUsbRowCondition(alias: string): string {
  return `${buildRealUsbRowCondition(alias)} AND ${buildNonLashesUnderSql(alias)}`;
}

/** Matches an active, unexpired, non-LashesUnder combo balance row. */
export function buildLiveComboRowCondition(alias: string): string {
  const safeAlias = assertSafeSqlExpr(alias);
  return `(${safeAlias}.normal_count > 0 OR ${safeAlias}.retain_count > 0) AND ${buildNonLashesUnderSql(safeAlias)} AND (${safeAlias}.date_expired IS NULL OR ${safeAlias}.date_expired > NOW())`;
}

/** EXISTS predicate checking whether a customer currently has any live combo balance. */
export function buildLiveComboExistsSql(userIdExpr: string): string {
  const safeUserId = assertSafeSqlExpr(userIdExpr);
  return `EXISTS (
    SELECT 1 FROM user_service_balance usb_live
    WHERE usb_live.user_id = ${safeUserId}
      AND ${buildLiveComboRowCondition('usb_live')}
  )`;
}

/** NOT EXISTS predicate checking whether a customer lacks any live combo balance. */
export function buildLiveComboNotExistsSql(userIdExpr: string): string {
  return `NOT ${buildLiveComboExistsSql(userIdExpr)}`;
}

/**
 * Checks whether a customer has real combo history: either a non-ghost, non-LashesUnder
 * `user_service_balance` row or a completed/paid `order_service_combo` purchase.
 */
export function buildHasRealComboHistorySql(userIdExpr: string): string {
  const safeUserId = assertSafeSqlExpr(userIdExpr);
  return `(
    EXISTS (
      SELECT 1 FROM user_service_balance usb_hist
      WHERE usb_hist.user_id = ${safeUserId}
        AND ${buildRealBucketUsbRowCondition('usb_hist')}
    )
    OR EXISTS (
      SELECT 1 FROM order_service_combo osc_hist
      LEFT JOIN \`order\` o_hist ON o_hist.id = osc_hist.order_id
      WHERE osc_hist.user_id = ${safeUserId}
        AND osc_hist.total_price > 0
        AND ${buildNonLashesUnderSql('osc_hist')}
        AND (o_hist.id IS NULL OR o_hist.order_state = 'Completed')
    )
  )`;
}

/** Checks whether a customer has neither real combo balance rows nor completed/paid combo purchases. */
export function buildNoRealComboHistorySql(userIdExpr: string): string {
  const safeUserId = assertSafeSqlExpr(userIdExpr);
  return `(
    NOT EXISTS (
      SELECT 1 FROM user_service_balance usb_hist
      WHERE usb_hist.user_id = ${safeUserId}
        AND ${buildRealBucketUsbRowCondition('usb_hist')}
    )
    AND NOT EXISTS (
      SELECT 1 FROM order_service_combo osc_hist
      LEFT JOIN \`order\` o_hist ON o_hist.id = osc_hist.order_id
      WHERE osc_hist.user_id = ${safeUserId}
        AND osc_hist.total_price > 0
        AND ${buildNonLashesUnderSql('osc_hist')}
        AND (o_hist.id IS NULL OR o_hist.order_state = 'Completed')
    )
  )`;
}

/** Builds the canonical SQL CASE expression for `bucket` (`COMBO_ELSA` > `COMBO_LIVE` > `COMBO_DEAD` > `SINGLE`). */
export function buildCustomerBucketCaseSql(userIdExpr: string, options?: { elsaAlias?: string }): string {
  const safeUserId = assertSafeSqlExpr(userIdExpr);
  const elsaWhen = options?.elsaAlias
    ? `WHEN ${assertSafeSqlExpr(options.elsaAlias)}.id IS NOT NULL THEN 'COMBO_ELSA'\n            `
    : '';
  return `CASE
            ${elsaWhen}WHEN ${buildLiveComboExistsSql(safeUserId)} THEN 'COMBO_LIVE'
            WHEN ${buildHasRealComboHistorySql(safeUserId)} THEN 'COMBO_DEAD'
            ELSE 'SINGLE'
          END`;
}

/** Builds an aggregated `LEFT JOIN` on `user_service_balance` so multi-balance customers never duplicate rows. */
export function buildCustomerBalanceAggJoinSql(alias: string, userFilterSql = ''): string {
  const safeAlias = assertSafeSqlExpr(alias);
  const trimmedFilter = userFilterSql.trim();
  const liveCondition = buildLiveComboRowCondition('user_service_balance');
  return `LEFT JOIN (
          SELECT
            user_id,
            COALESCE(SUM(CASE WHEN ${liveCondition} THEN normal_count ELSE 0 END), 0) as normalCount,
            COALESCE(SUM(CASE WHEN ${liveCondition} THEN retain_count ELSE 0 END), 0) as retainCount,
            MAX(CASE WHEN ${liveCondition} THEN date_expired ELSE NULL END) as expiryDate
          FROM user_service_balance
          ${trimmedFilter}
          GROUP BY user_id
        ) ${safeAlias} ON u.id = ${safeAlias}.user_id`;
}

/** Builds a UNION of distinct `user_id`s who have real combo ownership or completed/paid combo purchases. */
export function buildRealComboUsersUnionSql(options?: {
  deletedFilter?: string;
  scopedUserIds?: number[] | null;
}): string {
  const deletedFilter = options?.deletedFilter?.trim() || '';
  const validScopedIds = (options?.scopedUserIds || []).filter((id) => Number.isSafeInteger(id) && id > 0);
  const usbJoin = deletedFilter ? `JOIN user_profile up ON up.user_id = usb.user_id AND ${deletedFilter}` : '';
  const oscJoin = deletedFilter ? `JOIN user_profile up ON up.user_id = osc.user_id AND ${deletedFilter}` : '';
  const usbScope = validScopedIds.length > 0 ? `AND usb.user_id IN (${validScopedIds.join(',')})` : '';
  const oscScope = validScopedIds.length > 0 ? `AND osc.user_id IN (${validScopedIds.join(',')})` : '';

  return `
    SELECT DISTINCT usb.user_id
    FROM user_service_balance usb
    ${usbJoin}
    WHERE ${buildRealBucketUsbRowCondition('usb')}
      ${usbScope}
    UNION
    SELECT DISTINCT osc.user_id
    FROM order_service_combo osc
    ${oscJoin}
    LEFT JOIN \`order\` o ON o.id = osc.order_id
    WHERE osc.total_price > 0
      AND ${buildNonLashesUnderSql('osc')}
      AND (o.id IS NULL OR o.order_state = 'Completed')
      ${oscScope}
  `;
}

/** Resolves the canonical customer bucket from precomputed ELSA, live-combo, and combo-history flags. */
export function resolveCustomerBucket(params: {
  isElsa: boolean;
  hasLiveCombo: boolean;
  hasComboHistory: boolean;
}): BucketType {
  if (params.isElsa) return 'COMBO_ELSA';
  if (params.hasLiveCombo) return 'COMBO_LIVE';
  if (params.hasComboHistory) return 'COMBO_DEAD';
  return 'SINGLE';
}
