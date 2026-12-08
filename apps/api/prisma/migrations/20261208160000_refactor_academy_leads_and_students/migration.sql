-- Refactor Academy Lead Manager (sources & categories) & Students handover lifecycle

CREATE TABLE IF NOT EXISTS `crm_academy_lead_sources` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(60) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `tone` VARCHAR(24) NOT NULL DEFAULT 'default',
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `crm_academy_lead_sources_code_key` (`code`),
  INDEX `crm_academy_lead_sources_is_active_sort_order_idx` (`is_active`, `sort_order`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_academy_lead_categories` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(60) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `tone` VARCHAR(24) NOT NULL DEFAULT 'default',
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `crm_academy_lead_categories_code_key` (`code`),
  INDEX `crm_academy_lead_categories_is_active_sort_order_idx` (`is_active`, `sort_order`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `crm_academy_leads`
  ADD COLUMN `source_id` INT NULL AFTER `source`,
  ADD COLUMN `source_detail` VARCHAR(255) NULL AFTER `source_id`,
  ADD COLUMN `category_id` INT NULL AFTER `source_detail`,
  ADD INDEX `crm_academy_leads_source_id_idx` (`source_id`),
  ADD INDEX `crm_academy_leads_category_id_idx` (`category_id`),
  ADD CONSTRAINT `crm_academy_leads_source_id_fkey` FOREIGN KEY (`source_id`) REFERENCES `crm_academy_lead_sources`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `crm_academy_leads_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `crm_academy_lead_categories`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS `crm_academy_students` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `lead_id` INT NOT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'PENDING_TEACHER',
  `expected_start_date` DATE NULL,
  `handed_over_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `handed_over_by_staff_id` INT NULL,
  `confirmed_at` DATETIME(0) NULL,
  `confirmed_by_staff_id` INT NULL,
  `handover_note` TEXT NULL,
  `kit_package_note` VARCHAR(255) NULL,
  `talent_score_summary` VARCHAR(255) NULL,
  `teacher_feedback` TEXT NULL,
  `tuition_total_vnd` INT NOT NULL DEFAULT 0,
  `tuition_paid_vnd` INT NOT NULL DEFAULT 0,
  `source_assessment_id` INT NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `crm_academy_students_lead_id_key` (`lead_id`),
  INDEX `crm_academy_students_status_handed_over_at_idx` (`status`, `handed_over_at`),
  INDEX `crm_academy_students_expected_start_date_idx` (`expected_start_date`),
  CONSTRAINT `crm_academy_students_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `crm_academy_leads`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `crm_academy_students_handed_over_by_staff_id_fkey` FOREIGN KEY (`handed_over_by_staff_id`) REFERENCES `crm_staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `crm_academy_students_confirmed_by_staff_id_fkey` FOREIGN KEY (`confirmed_by_staff_id`) REFERENCES `crm_staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_academy_student_courses` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `student_id` INT NOT NULL,
  `course_id` INT NULL,
  `course_name` VARCHAR(255) NOT NULL,
  `instructor_id` INT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'PENDING_TEACHER',
  `lessons_done` INT NOT NULL DEFAULT 0,
  `lessons_total` INT NOT NULL DEFAULT 0,
  `models_done` INT NOT NULL DEFAULT 0,
  `models_total` INT NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  INDEX `crm_academy_student_courses_student_id_sort_order_idx` (`student_id`, `sort_order`),
  INDEX `crm_academy_student_courses_instructor_id_status_idx` (`instructor_id`, `status`),
  CONSTRAINT `crm_academy_student_courses_student_id_fkey` FOREIGN KEY (`student_id`) REFERENCES `crm_academy_students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `crm_academy_student_courses_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `crm_academy_courses`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `crm_academy_student_courses_instructor_id_fkey` FOREIGN KEY (`instructor_id`) REFERENCES `crm_academy_instructors`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_academy_student_logs` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `student_id` INT NOT NULL,
  `student_course_id` INT NULL,
  `log_type` VARCHAR(30) NOT NULL DEFAULT 'LESSON_NOTE',
  `content` TEXT NOT NULL,
  `author_staff_id` INT NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  INDEX `crm_academy_student_logs_student_id_created_at_idx` (`student_id`, `created_at`),
  CONSTRAINT `crm_academy_student_logs_student_id_fkey` FOREIGN KEY (`student_id`) REFERENCES `crm_academy_students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `crm_academy_student_logs_student_course_id_fkey` FOREIGN KEY (`student_course_id`) REFERENCES `crm_academy_student_courses`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `crm_academy_student_logs_author_staff_id_fkey` FOREIGN KEY (`author_staff_id`) REFERENCES `crm_staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
