import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { DataMigration } from './types.js';

const TEAM_CODES = ['BK', 'BK_TELESALES', 'BK_CS', 'BK_CONTROL'] as const;

const migration: DataMigration = {
  id: '20261206090000_grant_omicall_menu_telesales_cskh',
  description:
    "Mở quyền menu OmiCall ('omicall') cho nhóm Telesales (ROLE 3, team BK/BK_TELESALES) và CSKH (ROLE 4, team BK_CS/BK_CONTROL) để nghe và lọc cuộc gọi chéo",
  async preflight(connection: PoolConnection) {
    await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_menu_access_policies'");
    await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_menu_access_rules'");
    await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_teams'");
  },
  async up(connection: PoolConnection) {
    const [tables] = await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_menu_access_policies'");
    if (!Array.isArray(tables) || tables.length === 0) {
      return;
    }

    const now = new Date();
    const [existingPolicies] = await connection.execute<RowDataPacket[]>(
      "SELECT id FROM crm_menu_access_policies WHERE menu_key = 'omicall' LIMIT 1"
    );

    let policyId = existingPolicies[0]?.id ? Number(existingPolicies[0].id) : 0;
    if (!policyId) {
      await connection.execute(
        "INSERT INTO crm_menu_access_policies (menu_key, is_restricted, created_at, updated_at) VALUES ('omicall', 1, ?, ?)",
        [now, now]
      );
      const [inserted] = await connection.execute<RowDataPacket[]>(
        "SELECT id FROM crm_menu_access_policies WHERE menu_key = 'omicall' LIMIT 1"
      );
      policyId = inserted[0]?.id ? Number(inserted[0].id) : 0;
    }

    if (!policyId) {
      return;
    }

    const subjects: Array<{ type: 'ROLE' | 'TEAM'; id: number }> = [
      { type: 'ROLE', id: 3 },
      { type: 'ROLE', id: 4 },
    ];

    const placeholders = TEAM_CODES.map(() => '?').join(', ');
    const [teams] = await connection.execute<RowDataPacket[]>(
      `SELECT id FROM crm_teams WHERE is_active = 1 AND UPPER(code) IN (${placeholders})`,
      [...TEAM_CODES]
    );
    for (const team of teams) {
      const teamId = Number(team.id);
      if (Number.isInteger(teamId) && teamId > 0) {
        subjects.push({ type: 'TEAM', id: teamId });
      }
    }

    for (const subject of subjects) {
      await connection.execute(
        'INSERT IGNORE INTO crm_menu_access_rules (policy_id, subject_type, subject_id, created_at) VALUES (?, ?, ?, ?)',
        [policyId, subject.type, subject.id, now]
      );
    }
  },
};

export default migration;
