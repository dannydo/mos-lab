-- CreateTable
CREATE TABLE `crm_social_crawl_sources` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `platform` VARCHAR(20) NOT NULL,
    `source_type` VARCHAR(30) NOT NULL,
    `target_url_or_query` TEXT NOT NULL,
    `keywords_json` TEXT NULL,
    `interval_minutes` INTEGER NOT NULL DEFAULT 30,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `priority` INTEGER NOT NULL DEFAULT 50,
    `browser_profile_name` VARCHAR(80) NULL,
    `last_crawled_at` DATETIME(0) NULL,
    `last_error` TEXT NULL,
    `created_by_staff_id` INTEGER NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    INDEX `social_source_platform_active_idx`(`platform`, `is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `crm_social_questions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `source_id` INTEGER NULL,
    `platform` VARCHAR(20) NOT NULL,
    `external_post_id` VARCHAR(191) NOT NULL,
    `post_url` TEXT NOT NULL,
    `thread_title` VARCHAR(300) NULL,
    `content` TEXT NOT NULL,
    `author_name` VARCHAR(150) NULL,
    `author_handle` VARCHAR(150) NULL,
    `author_profile_url` TEXT NULL,
    `published_at` DATETIME(0) NULL,
    `language` VARCHAR(20) NOT NULL DEFAULT 'vi',
    `market_segment` VARCHAR(30) NOT NULL DEFAULT 'DOMESTIC',
    `intent_tier` VARCHAR(20) NOT NULL DEFAULT 'WARM',
    `intent_score` INTEGER NOT NULL DEFAULT 50,
    `intent_reason` TEXT NULL,
    `ai_summary` TEXT NULL,
    `ai_drafts_json` LONGTEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'NEW',
    `assigned_staff_id` INTEGER NULL,
    `claimed_by_staff_id` INTEGER NULL,
    `claimed_at` DATETIME(0) NULL,
    `claim_expires_at` DATETIME(0) NULL,
    `sla_due_at` DATETIME(0) NULL,
    `sla_breached_count` INTEGER NOT NULL DEFAULT 0,
    `replied_at` DATETIME(0) NULL,
    `replied_by_staff_id` INTEGER NULL,
    `engaged_at` DATETIME(0) NULL,
    `promoted_lead_id` INTEGER NULL,
    `search_text` VARCHAR(1000) NOT NULL DEFAULT '',
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    UNIQUE INDEX `crm_social_questions_promoted_lead_id_key`(`promoted_lead_id`),
    INDEX `social_q_status_tier_score_idx`(`status`, `intent_tier`, `intent_score`),
    INDEX `social_q_assigned_status_idx`(`assigned_staff_id`, `status`),
    INDEX `social_q_claimed_exp_idx`(`claimed_by_staff_id`, `claim_expires_at`),
    INDEX `social_q_sla_due_idx`(`sla_due_at`),
    INDEX `social_q_published_idx`(`published_at`),
    UNIQUE INDEX `social_q_platform_ext_key`(`platform`, `external_post_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `crm_social_reply_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `question_id` INTEGER NOT NULL,
    `staff_id` INTEGER NOT NULL,
    `selected_angle` VARCHAR(20) NOT NULL,
    `reply_content` TEXT NOT NULL,
    `reply_url` TEXT NULL,
    `account_label` VARCHAR(120) NULL,
    `engagement_status` VARCHAR(30) NOT NULL DEFAULT 'POSTED',
    `note` TEXT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    INDEX `social_reply_q_created_idx`(`question_id`, `created_at`),
    INDEX `social_reply_staff_created_idx`(`staff_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `crm_social_knowledge_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(200) NOT NULL,
    `category` VARCHAR(40) NOT NULL,
    `keywords` VARCHAR(500) NOT NULL DEFAULT '',
    `expert_answer` TEXT NOT NULL,
    `soft_cta_hint` TEXT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `updated_by_staff_id` INTEGER NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    INDEX `social_kb_cat_active_idx`(`category`, `is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `crm_social_worker_nodes` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `worker_key` VARCHAR(80) NOT NULL,
    `display_name` VARCHAR(120) NOT NULL,
    `host_name` VARCHAR(120) NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'ONLINE',
    `profiles_json` LONGTEXT NULL,
    `last_heartbeat_at` DATETIME(0) NULL,
    `last_ingest_at` DATETIME(0) NULL,
    `total_ingested_count` INTEGER NOT NULL DEFAULT 0,
    `last_alert_message` TEXT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    UNIQUE INDEX `crm_social_worker_nodes_worker_key_key`(`worker_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `crm_social_sales_presence` (
    `staff_id` INTEGER NOT NULL,
    `is_online` BOOLEAN NOT NULL DEFAULT false,
    `accepts_hot_auto_assign` BOOLEAN NOT NULL DEFAULT true,
    `last_seen_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `last_assigned_at` DATETIME(0) NULL,
    `updated_at` DATETIME(0) NOT NULL,

    INDEX `social_presence_online_idx`(`is_online`, `accepts_hot_auto_assign`, `last_seen_at`),
    PRIMARY KEY (`staff_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `crm_social_questions` ADD CONSTRAINT `crm_social_questions_source_id_fkey` FOREIGN KEY (`source_id`) REFERENCES `crm_social_crawl_sources`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `crm_social_questions` ADD CONSTRAINT `crm_social_questions_assigned_staff_id_fkey` FOREIGN KEY (`assigned_staff_id`) REFERENCES `crm_staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `crm_social_questions` ADD CONSTRAINT `crm_social_questions_claimed_by_staff_id_fkey` FOREIGN KEY (`claimed_by_staff_id`) REFERENCES `crm_staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `crm_social_questions` ADD CONSTRAINT `crm_social_questions_replied_by_staff_id_fkey` FOREIGN KEY (`replied_by_staff_id`) REFERENCES `crm_staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `crm_social_questions` ADD CONSTRAINT `crm_social_questions_promoted_lead_id_fkey` FOREIGN KEY (`promoted_lead_id`) REFERENCES `crm_academy_leads`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `crm_social_reply_logs` ADD CONSTRAINT `crm_social_reply_logs_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `crm_social_questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `crm_social_reply_logs` ADD CONSTRAINT `crm_social_reply_logs_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `crm_staff`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `crm_social_sales_presence` ADD CONSTRAINT `crm_social_sales_presence_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `crm_staff`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
