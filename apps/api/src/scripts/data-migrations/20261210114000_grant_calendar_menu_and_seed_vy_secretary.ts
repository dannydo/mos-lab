import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { DataMigration } from './types.js';

const migration: DataMigration = {
  id: '20261210114000_grant_calendar_menu_and_seed_vy_secretary',
  description:
    "Mở quyền menu Lịch hẹn nội bộ ('calendar') cho nhóm Quản lý (ROLE:8) & Giảng viên (ROLE:9), đồng thời gắn mặc định Đào Trần Vũ Vy (vy.dao@wingslashes.com) làm Thư ký quản lý lịch hẹn cho Danny Do",
  async preflight(connection: PoolConnection) {
    await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_menu_access_policies'");
    await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_menu_access_rules'");
    await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_calendar_delegations'");
    await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_staff'");
  },
  async up(connection: PoolConnection) {
    const now = new Date();

    // 1. Grant 'calendar' menu visibility to MANAGER (ROLE:8) & TEACHER (ROLE:9)
    const [policyTables] = await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_menu_access_policies'");
    if (Array.isArray(policyTables) && policyTables.length > 0) {
      const [existingPolicies] = await connection.execute<RowDataPacket[]>(
        "SELECT id FROM crm_menu_access_policies WHERE menu_key = 'calendar' LIMIT 1"
      );
      let policyId = existingPolicies[0]?.id ? Number(existingPolicies[0].id) : 0;
      if (!policyId) {
        await connection.execute(
          "INSERT INTO crm_menu_access_policies (menu_key, is_restricted, created_at, updated_at) VALUES ('calendar', 1, ?, ?)",
          [now, now]
        );
        const [inserted] = await connection.execute<RowDataPacket[]>(
          "SELECT id FROM crm_menu_access_policies WHERE menu_key = 'calendar' LIMIT 1"
        );
        policyId = inserted[0]?.id ? Number(inserted[0].id) : 0;
      }

      if (policyId > 0) {
        for (const roleGroupId of [8, 9]) {
          await connection.execute(
            "INSERT IGNORE INTO crm_menu_access_rules (policy_id, subject_type, subject_id, created_at) VALUES (?, 'ROLE', ?, ?)",
            [policyId, roleGroupId, now]
          );
        }
      }
    }

    // 2. Seed Secretary Delegation: Đào Trần Vũ Vy -> Danny Do
    const [delegationTables] = await connection.execute<RowDataPacket[]>("SHOW TABLES LIKE 'crm_calendar_delegations'");
    if (!Array.isArray(delegationTables) || delegationTables.length === 0) {
      return;
    }

    const [execRows] = await connection.execute<RowDataPacket[]>(
      "SELECT id FROM crm_staff WHERE is_active = 1 AND (username = 'danhdo@gmail.com' OR email = 'danhdo@gmail.com') ORDER BY id ASC LIMIT 1"
    );
    const [execFallbackRows] =
      execRows.length > 0
        ? [execRows]
        : await connection.execute<RowDataPacket[]>(
            "SELECT id FROM crm_staff WHERE is_active = 1 AND role = 'super_admin' ORDER BY id ASC LIMIT 1"
          );
    const executiveId = execFallbackRows[0]?.id ? Number(execFallbackRows[0].id) : 0;

    const [secRows] = await connection.execute<RowDataPacket[]>(
      "SELECT id FROM crm_staff WHERE is_active = 1 AND (username = 'vy.dao@wingslashes.com' OR email = 'vy.dao@wingslashes.com' OR display_name = 'Đào Trần Vũ Vy') ORDER BY id ASC LIMIT 1"
    );
    const secretaryId = secRows[0]?.id ? Number(secRows[0].id) : 0;

    if (executiveId > 0 && secretaryId > 0 && executiveId !== secretaryId) {
      await connection.execute(
        `INSERT IGNORE INTO crm_calendar_delegations
          (executive_staff_id, secretary_staff_id, can_direct_book, can_propose, can_edit_events, can_rsvp, can_view_private_details, is_active, created_by_staff_id, created_at, updated_at)
         VALUES (?, ?, 1, 1, 1, 1, 0, 1, ?, ?, ?)`,
        [executiveId, secretaryId, executiveId, now, now]
      );
    }
  },
};

export default migration;
