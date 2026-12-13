import type { FastifyInstance } from 'fastify';
import type { SafeAny } from '@mos-lab/shared';

let driveAppTablesEnsured = false;

/**
 * Ensures the 2 relational tables for Google Drive App exist in MySQL CRM database.
 * Safe no-op if running against a mocked Prisma client in unit tests.
 */
export async function ensureGoogleDriveAppTables(fastify: FastifyInstance): Promise<boolean> {
  const crm = (fastify as SafeAny)?.prisma?.crm;
  if (!crm || typeof crm.$executeRawUnsafe !== 'function') {
    return false;
  }
  if (driveAppTablesEnsured) {
    return true;
  }

  try {
    await crm.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS \`crm_chat_google_drive_accounts\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`staff_id\` INT NOT NULL,
        \`google_email\` VARCHAR(191) NOT NULL,
        \`google_sub\` VARCHAR(120) NULL,
        \`display_name\` VARCHAR(150) NULL,
        \`avatar_url\` VARCHAR(512) NULL,
        \`access_token_enc\` TEXT NOT NULL,
        \`refresh_token_enc\` TEXT NULL,
        \`token_expires_at\` DATETIME(0) NULL,
        \`scopes\` TEXT NOT NULL,
        \`oauth_client_mode\` VARCHAR(20) NULL,
        \`status\` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
        \`last_error\` TEXT NULL,
        \`gmail_history_id\` VARCHAR(64) NULL,
        \`gmail_watch_expiration\` DATETIME(0) NULL,
        \`drive_start_page_token\` VARCHAR(128) NULL,
        \`drive_channel_id\` VARCHAR(120) NULL,
        \`drive_channel_resource_id\` VARCHAR(120) NULL,
        \`drive_channel_token\` VARCHAR(120) NULL,
        \`drive_watch_expiration\` DATETIME(0) NULL,
        \`connected_at\` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`last_synced_at\` DATETIME(0) NULL,
        \`created_at\` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`chat_gdrive_staff_email_uniq\` (\`staff_id\`, \`google_email\`),
        INDEX \`chat_gdrive_email_idx\` (\`google_email\`),
        INDEX \`chat_gdrive_channel_idx\` (\`drive_channel_id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    await crm.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS \`crm_chat_google_drive_event_index\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`staff_id\` INT NOT NULL,
        \`account_id\` INT NOT NULL,
        \`dedupe_key\` VARCHAR(191) NOT NULL,
        \`event_type\` VARCHAR(40) NOT NULL,
        \`conversation_id\` VARCHAR(120) NOT NULL,
        \`message_id\` VARCHAR(120) NOT NULL,
        \`file_id\` VARCHAR(191) NOT NULL,
        \`file_name\` VARCHAR(500) NOT NULL,
        \`mime_type\` VARCHAR(191) NULL,
        \`requester_email\` VARCHAR(191) NULL,
        \`requested_role\` VARCHAR(30) NULL,
        \`comment_id\` VARCHAR(120) NULL,
        \`action_status\` VARCHAR(30) NOT NULL DEFAULT 'INFO',
        \`acted_at\` DATETIME(0) NULL,
        \`acted_role\` VARCHAR(30) NULL,
        \`acted_note\` TEXT NULL,
        \`event_occurred_at\` DATETIME(0) NOT NULL,
        \`created_at\` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`crm_chat_google_drive_event_index_dedupe_key_key\` (\`dedupe_key\`),
        INDEX \`chat_gdrive_ev_staff_time_idx\` (\`staff_id\`, \`event_occurred_at\`),
        INDEX \`chat_gdrive_ev_acc_idx\` (\`account_id\`),
        INDEX \`chat_gdrive_ev_conv_msg_idx\` (\`conversation_id\`, \`message_id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    if (typeof crm.$queryRawUnsafe === 'function') {
      try {
        const cols = (await crm.$queryRawUnsafe(`
          SELECT COLUMN_NAME FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'crm_chat_google_drive_accounts'
            AND COLUMN_NAME = 'oauth_client_mode'
        `)) as Array<{ COLUMN_NAME?: string }>;
        if (!Array.isArray(cols) || cols.length === 0) {
          await crm.$executeRawUnsafe(
            `ALTER TABLE \`crm_chat_google_drive_accounts\` ADD COLUMN \`oauth_client_mode\` VARCHAR(20) NULL AFTER \`scopes\``
          );
        }
      } catch {
        // Ignore if column already exists or DB does not expose information_schema
      }
    }

    driveAppTablesEnsured = true;
    return true;
  } catch (err) {
    fastify.log?.warn?.({ err }, 'ensureGoogleDriveAppTables warning');
    return false;
  }
}

export function resetGoogleDriveSchemaFlagForTests(): void {
  driveAppTablesEnsured = false;
}
