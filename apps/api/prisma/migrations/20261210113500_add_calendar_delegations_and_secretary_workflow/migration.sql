-- AlterTable
ALTER TABLE `crm_calendar_events`
    ADD COLUMN `on_behalf_of_staff_id` INTEGER NULL,
    ADD COLUMN `on_behalf_of_name` VARCHAR(150) NULL,
    ADD COLUMN `approval_status` VARCHAR(20) NOT NULL DEFAULT 'NONE',
    ADD COLUMN `approval_note` VARCHAR(500) NULL,
    ADD COLUMN `approved_at` DATETIME(0) NULL,
    ADD COLUMN `secretary_dm_conv_id` VARCHAR(120) NULL,
    ADD COLUMN `secretary_dm_msg_id` VARCHAR(120) NULL,
    ADD COLUMN `external_guests_json` JSON NULL;

-- CreateIndex
CREATE INDEX `cal_event_behalf_approval_idx` ON `crm_calendar_events`(`on_behalf_of_staff_id`, `approval_status`);

-- CreateTable
CREATE TABLE `crm_calendar_delegations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `executive_staff_id` INTEGER NOT NULL,
    `secretary_staff_id` INTEGER NOT NULL,
    `can_direct_book` BOOLEAN NOT NULL DEFAULT true,
    `can_propose` BOOLEAN NOT NULL DEFAULT true,
    `can_edit_events` BOOLEAN NOT NULL DEFAULT true,
    `can_rsvp` BOOLEAN NOT NULL DEFAULT true,
    `can_view_private_details` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_by_staff_id` INTEGER NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `cal_delegation_sec_active_idx`(`secretary_staff_id`, `is_active`),
    UNIQUE INDEX `cal_delegation_exec_sec_uniq`(`executive_staff_id`, `secretary_staff_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
