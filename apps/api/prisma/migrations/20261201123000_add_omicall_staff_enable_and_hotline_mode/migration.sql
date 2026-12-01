-- Per-staff manual OmiCall enablement & 2-hotline rotation mode (Team Call 1 & 2)
ALTER TABLE `crm_omicall_config`
  ADD COLUMN IF NOT EXISTS `is_enabled` TINYINT(1) NOT NULL DEFAULT 0 AFTER `sip_password`,
  ADD COLUMN IF NOT EXISTS `outbound_hotline_mode` VARCHAR(20) NOT NULL DEFAULT 'ROTATE' AFTER `is_enabled`;

-- Keep existing Admin / Super Admin OmiCall configs enabled; non-admin BK Telesales stay OFF by default
UPDATE `crm_omicall_config` c
INNER JOIN `crm_staff` s ON s.`id` = c.`staff_id`
SET c.`is_enabled` = 1
WHERE LOWER(s.`role`) IN ('admin', 'super_admin');
