import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import {
  CVL_TRAINING_MENTORSHIP_CONFIG_KEY,
  validateStrictOneToOneMentorshipPairs,
  type CvlTrainingMentorshipConfig,
  type CvlTrainingMentorshipPair,
} from '@mos-lab/shared';
import type { DataMigration } from './types.js';

const GRADUATED_NOV_DT_PAIRS: readonly CvlTrainingMentorshipPair[] = [
  {
    id: 'dt-2026-11-thao-ly',
    menteeLegacyStaffId: 46272,
    menteeDisplayName: 'Thảo Ly',
    mentorLegacyStaffId: 37790,
    mentorDisplayName: 'Diễm Hương',
    mentorRoleGroup: 'CC',
    storeCode: 'DT',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    fixedAllowanceVnd: 1_000_000,
    menteeBonusShareRate: 0.5,
    minComboRateThreshold: 0.2,
    isActive: true,
    outcome: 'GRADUATED',
    resolvedAt: '2026-12-01T00:00:00.000Z',
    resolvedBy: 'admin',
    note: 'Kỳ Training CVL Tháng 11/2026 tại Đề Thám (Đã tốt nghiệp lên CVL Chính thức từ 01/12/2026)',
  },
  {
    id: 'dt-2026-11-khanh-cao',
    menteeLegacyStaffId: 13783,
    menteeDisplayName: 'Khanh Cao',
    mentorLegacyStaffId: 34295,
    mentorDisplayName: 'Thục Nghi',
    mentorRoleGroup: 'CC',
    storeCode: 'DT',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    fixedAllowanceVnd: 1_000_000,
    menteeBonusShareRate: 0.5,
    minComboRateThreshold: 0.2,
    isActive: true,
    outcome: 'GRADUATED',
    resolvedAt: '2026-12-01T00:00:00.000Z',
    resolvedBy: 'admin',
    note: 'Kỳ Training CVL Tháng 11/2026 tại Đề Thám (Đã tốt nghiệp lên CVL Chính thức từ 01/12/2026)',
  },
];

const ACTIVE_DEC_EP_PAIRS: readonly CvlTrainingMentorshipPair[] = [
  {
    id: 'ep-2026-12-hanembe',
    menteeLegacyStaffId: 47510,
    menteeDisplayName: 'HânEmBé',
    mentorLegacyStaffId: 46092,
    mentorDisplayName: 'Quang Khải CC',
    mentorRoleGroup: 'CC',
    storeCode: 'EP',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    fixedAllowanceVnd: 1_000_000,
    menteeBonusShareRate: 0.5,
    minComboRateThreshold: 0.2,
    isActive: true,
    outcome: 'ACTIVE',
    note: 'Kỳ Training CVL Tháng 12/2026 tại Estella Place',
  },
  {
    id: 'ep-2026-12-tuyet-ngoc',
    menteeLegacyStaffId: 45515,
    menteeDisplayName: 'Tuyết Ngọc ☘️',
    mentorLegacyStaffId: 48026,
    mentorDisplayName: 'Yến Vy',
    mentorRoleGroup: 'CC',
    storeCode: 'EP',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    fixedAllowanceVnd: 1_000_000,
    menteeBonusShareRate: 0.5,
    minComboRateThreshold: 0.2,
    isActive: true,
    outcome: 'ACTIVE',
    note: 'Kỳ Training CVL Tháng 12/2026 tại Estella Place',
  },
];

function buildNextMentorshipConfig(rawValue?: string | null): CvlTrainingMentorshipConfig {
  let existingPairs: CvlTrainingMentorshipPair[] = [];
  if (rawValue) {
    const parsed = JSON.parse(rawValue) as Partial<CvlTrainingMentorshipConfig>;
    if (Array.isArray(parsed?.pairs)) {
      existingPairs = parsed.pairs;
    }
  }

  const nextPairs: CvlTrainingMentorshipPair[] = existingPairs.map((pair) => {
    const dtTarget = GRADUATED_NOV_DT_PAIRS.find(
      (g) => g.id === pair.id || (g.menteeLegacyStaffId === pair.menteeLegacyStaffId && pair.startDate === '2026-11-01')
    );
    if (!dtTarget) return pair;
    return {
      ...pair,
      mentorRoleGroup: pair.mentorRoleGroup || dtTarget.mentorRoleGroup,
      isActive: true,
      outcome: 'GRADUATED',
      resolvedAt: pair.resolvedAt || dtTarget.resolvedAt,
      resolvedBy: pair.resolvedBy || dtTarget.resolvedBy,
      note: pair.note || dtTarget.note,
    };
  });

  for (const dtPair of GRADUATED_NOV_DT_PAIRS) {
    const exists = nextPairs.some(
      (p) =>
        p.id === dtPair.id || (p.menteeLegacyStaffId === dtPair.menteeLegacyStaffId && p.startDate === '2026-11-01')
    );
    if (!exists) {
      nextPairs.push({ ...dtPair });
    }
  }

  for (const epPair of ACTIVE_DEC_EP_PAIRS) {
    const exists = nextPairs.some(
      (p) =>
        p.id === epPair.id ||
        (p.menteeLegacyStaffId === epPair.menteeLegacyStaffId &&
          p.startDate === epPair.startDate &&
          p.endDate === epPair.endDate)
    );
    if (!exists) {
      nextPairs.push({ ...epPair });
    }
  }

  const validation = validateStrictOneToOneMentorshipPairs(nextPairs);
  if (!validation.valid) {
    throw new Error(`Invalid CVL_TRAINING_MENTORSHIP_CONFIG after Dec 2026 rollover: ${validation.errors.join(' | ')}`);
  }

  return {
    pairs: nextPairs,
    updatedAt: new Date().toISOString(),
    updatedBy: 'migration:20261201090000',
  };
}

/**
 * Graduates Nov 2026 DT CVL mentees (Thảo Ly, Khanh Cao — ending Diễm Hương & Thục Nghi mentorship)
 * and registers Dec 2026 Estella Place training pairs (Quang Khải CC -> HânEmBé, Yến Vy -> Tuyết Ngọc).
 */
const migration: DataMigration = {
  id: '20261201090000_rollover_cvl_mentorship_dec_2026_estella',
  description: 'Graduate Nov 2026 DT mentorship pairs and activate Dec 2026 Estella Place CVL mentorship pairs.',
  async preflight(connection: PoolConnection) {
    const [cfgRows] = await connection.execute<RowDataPacket[]>(
      'SELECT `value` FROM crm_config WHERE `key` = ? LIMIT 1',
      [CVL_TRAINING_MENTORSHIP_CONFIG_KEY]
    );
    const nextConfig = buildNextMentorshipConfig(cfgRows[0]?.value ? String(cfgRows[0].value) : null);

    const [staffRows] = await connection.execute<RowDataPacket[]>(
      `SELECT s.id, s.legacy_staff_id, s.role, s.display_name, cp.current_role
       FROM crm_staff s
       LEFT JOIN crm_career_progressions cp ON cp.staff_id = s.id
       WHERE s.legacy_staff_id IN (46272, 13783, 47510, 45515, 46092, 48026, 37790, 34295)`
    );
    console.log(
      `[preflight] Verified ${staffRows.length} CRM staff rows; next mentorship pairs=${nextConfig.pairs.length}`
    );
  },
  async up(connection: PoolConnection) {
    const [cfgRows] = await connection.execute<RowDataPacket[]>(
      'SELECT `value` FROM crm_config WHERE `key` = ? LIMIT 1',
      [CVL_TRAINING_MENTORSHIP_CONFIG_KEY]
    );
    const nextConfig = buildNextMentorshipConfig(cfgRows[0]?.value ? String(cfgRows[0].value) : null);
    const serialized = JSON.stringify(nextConfig);

    await connection.execute(
      'INSERT INTO crm_config (`key`, `value`, `updated_at`) VALUES (?, ?, CURRENT_TIMESTAMP) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `updated_at` = CURRENT_TIMESTAMP',
      [CVL_TRAINING_MENTORSHIP_CONFIG_KEY, serialized]
    );

    // Ensure graduated DT mentees (Thảo Ly #46272, Khanh Cao #13783) are official cv_plus / CV_PLUS
    // while keeping Estella training mentees (HânEmBé #47510, Tuyết Ngọc #45515) on base role 'lt' / 'CV'.
    await connection.execute(
      `UPDATE crm_staff
       SET role = 'cv_plus'
       WHERE legacy_staff_id IN (46272, 13783) AND role <> 'cv_plus_plus'`
    );
    await connection.execute(
      `UPDATE crm_career_progressions cp
       JOIN crm_staff s ON s.id = cp.staff_id
       SET cp.current_role = 'CV_PLUS', cp.target_role = 'CV_PLUS_PLUS', cp.status = 'PROMOTED'
       WHERE s.legacy_staff_id IN (46272, 13783) AND cp.current_role <> 'CV_PLUS_PLUS'`
    );
  },
};

export default migration;
