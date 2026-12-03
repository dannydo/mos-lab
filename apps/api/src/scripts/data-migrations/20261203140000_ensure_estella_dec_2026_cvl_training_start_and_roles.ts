import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import {
  CVL_TRAINING_MENTORSHIP_CONFIG_KEY,
  validateStrictOneToOneMentorshipPairs,
  type CvlTrainingMentorshipConfig,
  type CvlTrainingMentorshipPair,
} from '@mos-lab/shared';
import type { DataMigration } from './types.js';

const ESTELLA_DEC_MENTEE_IDS = [47510, 45515] as const;
const ESTELLA_DEC_MENTEE_SET = new Set<number>(ESTELLA_DEC_MENTEE_IDS);
const DEC_START = '2026-12-01';
const DEC_MIN_END = '2026-12-31';

interface ConfigNormalizationPlan {
  changed: boolean;
  clampedPairIds: string[];
  graduatedMenteeIds: Set<number>;
  nextConfig: CvlTrainingMentorshipConfig | null;
}

function planMentorshipConfigUpdate(rawValue?: string | null): ConfigNormalizationPlan {
  if (!rawValue) {
    return { changed: false, clampedPairIds: [], graduatedMenteeIds: new Set(), nextConfig: null };
  }

  const parsed = JSON.parse(rawValue) as Partial<CvlTrainingMentorshipConfig>;
  const existingPairs = Array.isArray(parsed?.pairs) ? (parsed.pairs as CvlTrainingMentorshipPair[]) : [];

  const graduatedMenteeIds = new Set<number>();
  for (const pair of existingPairs) {
    if (ESTELLA_DEC_MENTEE_SET.has(Number(pair.menteeLegacyStaffId)) && pair.outcome === 'GRADUATED') {
      graduatedMenteeIds.add(Number(pair.menteeLegacyStaffId));
    }
  }

  let changed = false;
  const clampedPairIds: string[] = [];

  const nextPairs: CvlTrainingMentorshipPair[] = existingPairs.map((pair) => {
    const menteeId = Number(pair.menteeLegacyStaffId);
    if (!ESTELLA_DEC_MENTEE_SET.has(menteeId)) return pair;
    if (!pair.isActive || pair.outcome === 'GRADUATED' || pair.outcome === 'RETURNED_TO_CV') return pair;

    const start = String(pair.startDate || '').slice(0, 10);
    const end = String(pair.endDate || '').slice(0, 10);
    if (start < DEC_START && end >= '2026-11-01') {
      changed = true;
      clampedPairIds.push(pair.id);
      return {
        ...pair,
        startDate: DEC_START,
        endDate: end < DEC_MIN_END ? DEC_MIN_END : end,
      };
    }
    return pair;
  });

  if (!changed) {
    return { changed: false, clampedPairIds, graduatedMenteeIds, nextConfig: null };
  }

  const validation = validateStrictOneToOneMentorshipPairs(nextPairs);
  if (!validation.valid) {
    throw new Error(
      `Invalid CVL_TRAINING_MENTORSHIP_CONFIG after clamping Estella Dec start: ${validation.errors.join(' | ')}`
    );
  }

  return {
    changed: true,
    clampedPairIds,
    graduatedMenteeIds,
    nextConfig: {
      ...parsed,
      pairs: nextPairs,
      updatedAt: new Date().toISOString(),
      updatedBy: 'migration:20261203140000',
    },
  };
}

/**
 * Ensures HânEmBé (47510) and Tuyết Ngọc (45515) start CVL training in Dec 2026 (2026-12-01)
 * while preserving existing mentor assignments, and keeps non-graduated base roles on 'lt' / 'CV'.
 */
const migration: DataMigration = {
  id: '20261203140000_ensure_estella_dec_2026_cvl_training_start_and_roles',
  description:
    'Clamp Estella Dec 2026 CVL training pairs to start >= 2026-12-01 without overwriting mentors and reset ungraduated roles to CV.',
  async preflight(connection: PoolConnection) {
    const [cfgRows] = await connection.execute<RowDataPacket[]>(
      'SELECT `value` FROM crm_config WHERE `key` = ? LIMIT 1',
      [CVL_TRAINING_MENTORSHIP_CONFIG_KEY]
    );
    const plan = planMentorshipConfigUpdate(cfgRows[0]?.value ? String(cfgRows[0].value) : null);

    const nonGraduatedIds = ESTELLA_DEC_MENTEE_IDS.filter((id) => !plan.graduatedMenteeIds.has(id));
    let roleResetsCount = 0;
    if (nonGraduatedIds.length > 0) {
      const placeholders = nonGraduatedIds.map(() => '?').join(',');
      const [staffRows] = await connection.execute<RowDataPacket[]>(
        `SELECT s.id, s.legacy_staff_id, s.role, cp.current_role
         FROM crm_staff s
         LEFT JOIN crm_career_progressions cp ON cp.staff_id = s.id
         WHERE s.legacy_staff_id IN (${placeholders})
           AND (LOWER(s.role) IN ('cv_plus', 'cvl') OR cp.current_role = 'CV_PLUS')`,
        nonGraduatedIds
      );
      roleResetsCount = staffRows.length;
    }

    console.log(
      `[preflight] Estella Dec 2026 check: clampedPairs=${plan.clampedPairIds.join(',') || 'none'}, roleResets=${roleResetsCount}`
    );
  },
  async up(connection: PoolConnection) {
    const [cfgRows] = await connection.execute<RowDataPacket[]>(
      'SELECT `value` FROM crm_config WHERE `key` = ? LIMIT 1',
      [CVL_TRAINING_MENTORSHIP_CONFIG_KEY]
    );
    const plan = planMentorshipConfigUpdate(cfgRows[0]?.value ? String(cfgRows[0].value) : null);

    if (plan.changed && plan.nextConfig) {
      await connection.execute(
        'INSERT INTO crm_config (`key`, `value`, `updated_at`) VALUES (?, ?, CURRENT_TIMESTAMP) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `updated_at` = CURRENT_TIMESTAMP',
        [CVL_TRAINING_MENTORSHIP_CONFIG_KEY, JSON.stringify(plan.nextConfig)]
      );
    }

    const nonGraduatedIds = ESTELLA_DEC_MENTEE_IDS.filter((id) => !plan.graduatedMenteeIds.has(id));
    if (nonGraduatedIds.length > 0) {
      const placeholders = nonGraduatedIds.map(() => '?').join(',');
      await connection.execute(
        `UPDATE crm_staff
         SET role = 'lt'
         WHERE legacy_staff_id IN (${placeholders})
           AND LOWER(role) IN ('cv_plus', 'cvl')`,
        nonGraduatedIds
      );
      await connection.execute(
        `UPDATE crm_career_progressions cp
         JOIN crm_staff s ON s.id = cp.staff_id
         SET cp.current_role = 'CV', cp.target_role = 'CV_PLUS', cp.status = 'IN_PROGRESS'
         WHERE s.legacy_staff_id IN (${placeholders})
           AND cp.current_role = 'CV_PLUS'`,
        nonGraduatedIds
      );
    }
  },
};

export default migration;
