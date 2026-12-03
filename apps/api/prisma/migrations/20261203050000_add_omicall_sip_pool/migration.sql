-- OmiCall 5-SIP Shared Pool & On-Demand Lease Attribution
ALTER TABLE `crm_omicall_config`
  MODIFY COLUMN `extension` VARCHAR(20) NULL,
  ADD COLUMN IF NOT EXISTS `access_mode` VARCHAR(20) NOT NULL DEFAULT 'DEDICATED' AFTER `is_enabled`,
  ADD COLUMN IF NOT EXISTS `pool_group` VARCHAR(30) NULL AFTER `access_mode`;

CREATE TABLE IF NOT EXISTS `crm_omicall_sip_pool` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `extension` VARCHAR(20) NOT NULL,
  `sip_password` VARCHAR(255) NOT NULL,
  `phone_number` VARCHAR(20) NULL,
  `pool_group` VARCHAR(30) NOT NULL DEFAULT 'TELESALES_POOL',
  `allocation_mode` VARCHAR(20) NOT NULL DEFAULT 'SHARED_POOL',
  `dedicated_staff_id` INT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `leased_by_staff_id` INT NULL,
  `lease_token` VARCHAR(64) NULL,
  `leased_at` DATETIME(0) NULL,
  `lease_expires_at` DATETIME(0) NULL,
  `last_call_uuid` VARCHAR(120) NULL,
  `last_used_at` DATETIME(0) NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `crm_omicall_sip_pool_extension_key` (`extension`),
  INDEX `idx_omicall_pool_group_active_exp` (`pool_group`, `is_active`, `lease_expires_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_omicall_sip_lease_logs` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `pool_slot_id` INT NOT NULL,
  `extension` VARCHAR(20) NOT NULL,
  `pool_group` VARCHAR(30) NOT NULL,
  `staff_id` INT NOT NULL,
  `lease_token` VARCHAR(64) NOT NULL,
  `customer_phone` VARCHAR(30) NULL,
  `call_uuid` VARCHAR(120) NULL,
  `leased_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `released_at` DATETIME(0) NULL,
  `release_reason` VARCHAR(50) NULL,
  PRIMARY KEY (`id`),
  INDEX `idx_omicall_lease_ext_at` (`extension`, `leased_at`),
  INDEX `idx_omicall_lease_call_uuid` (`call_uuid`),
  INDEX `idx_omicall_lease_token` (`lease_token`),
  INDEX `idx_omicall_lease_staff_at` (`staff_id`, `leased_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
