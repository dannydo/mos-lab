-- Additive v1.1 columns for Staff Cash Float transparency & Cash Flow receipt links
ALTER TABLE `crm_staff_cash_ledgers`
  ADD COLUMN IF NOT EXISTS `customer_name` VARCHAR(120) NULL AFTER `order_id`,
  ADD COLUMN IF NOT EXISTS `service_cash_amount` INT NULL AFTER `customer_name`,
  ADD COLUMN IF NOT EXISTS `tip_cash_amount` INT NULL AFTER `service_cash_amount`;

ALTER TABLE `crm_cash_flow_entries`
  ADD COLUMN IF NOT EXISTS `attachment_url` VARCHAR(255) NULL AFTER `source_ref`;
