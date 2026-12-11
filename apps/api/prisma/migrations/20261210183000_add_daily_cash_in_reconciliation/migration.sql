-- Additive migration for Daily Shop Cash-In Checksum & Reconciliation

CREATE TABLE IF NOT EXISTS `crm_daily_cash_in_reconciliations` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `reconcile_date` VARCHAR(10) NOT NULL,
  `bank_actual_vnd` INT NULL,
  `pos_dt_actual_vnd` INT NULL,
  `pos_ep_actual_vnd` INT NULL,
  `cash_dt_actual_vnd` INT NULL,
  `cash_ep_actual_vnd` INT NULL,
  `tip_cash_actual_vnd` INT NULL,
  `bank_statement_raw` LONGTEXT NULL,
  `pos_dt_statement_raw` LONGTEXT NULL,
  `pos_ep_statement_raw` LONGTEXT NULL,
  `excluded_bank_lines_json` JSON NULL,
  `checked_order_ids_json` JSON NULL,
  `system_snapshot_json` JSON NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  `note` TEXT NULL,
  `reconciled_by_staff_id` INT NULL,
  `reconciled_by_name` VARCHAR(120) NULL,
  `reconciled_at` DATETIME(0) NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `crm_daily_cash_in_reconciliations_reconcile_date_key` (`reconcile_date`),
  INDEX `daily_cash_in_recon_status_date_idx` (`status`, `reconcile_date`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
