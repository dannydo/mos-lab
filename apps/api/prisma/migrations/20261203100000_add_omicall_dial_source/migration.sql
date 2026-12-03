ALTER TABLE `crm_omicall_logs`
  ADD COLUMN IF NOT EXISTS `dial_source` VARCHAR(30) NULL AFTER `store_id`;

ALTER TABLE `crm_omicall_sip_lease_logs`
  ADD COLUMN IF NOT EXISTS `legacy_user_id` INT NULL AFTER `customer_phone`,
  ADD COLUMN IF NOT EXISTS `dial_source` VARCHAR(30) NULL AFTER `legacy_user_id`;
