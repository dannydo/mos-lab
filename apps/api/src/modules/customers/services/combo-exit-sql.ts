import { buildLiveComboRowCondition, buildRealBucketUsbRowCondition } from './customer-bucket-sql.helper.js';

/** Pick the last wallet to stop being live before filtering by the reason it ended. */
export function buildComboExitJoin(allowedUserIds: number[] | null): string {
  const scope = allowedUserIds?.length ? `AND b.user_id IN (${allowedUserIds.join(',')})` : '';
  return ` JOIN (
    SELECT wallet_ends.user_id,
      CASE WHEN expired_at IS NULL OR exhausted_at >= expired_at
        THEN exhausted_at ELSE expired_at END AS exit_at,
      CASE WHEN expired_at IS NULL OR exhausted_at >= expired_at
        THEN 'EXHAUSTED' ELSE 'EXPIRED' END AS reason,
      latest_credit
    FROM (
      SELECT b.user_id,
        MAX(CASE WHEN (b.normal_count > 0 OR b.retain_count > 0)
                  AND b.date_expired <= NOW() THEN b.date_expired END) AS expired_at,
        MAX(CASE WHEN t.date_used <= NOW()
                  AND t.date_cancelled IS NULL AND t.cancelled_staff_id IS NULL
                  AND t.date_changed IS NULL AND t.changed_staff_id IS NULL
                  AND (t.normal_count > 0 OR t.retain_count > 0)
                  AND t.total_normal_count_left = 0 AND t.total_retain_count_left = 0
                 THEN t.date_used END) AS exhausted_at,
        MAX(GREATEST(b.date_created, COALESCE(t.date_created, b.date_created))) AS latest_credit
      FROM user_service_balance b
      LEFT JOIN user_service_balance_transaction t
        ON b.normal_count = 0 AND b.retain_count = 0
        AND t.user_service_balance_id = b.id AND t.user_id = b.user_id
      WHERE ${buildRealBucketUsbRowCondition('b')} ${scope}
      GROUP BY b.user_id
      HAVING MAX(CASE WHEN ${buildLiveComboRowCondition('b')} THEN 1 ELSE 0 END) = 0
    ) wallet_ends
  ) combo_exit ON combo_exit.user_id = u.id AND combo_exit.exit_at >= combo_exit.latest_credit`;
}
