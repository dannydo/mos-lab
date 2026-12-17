-- CreateTable: crm_customer_potential_baskets
CREATE TABLE IF NOT EXISTS `crm_customer_potential_baskets` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `staff_id` INT NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `color` VARCHAR(24) NOT NULL DEFAULT 'amber',
  `description` VARCHAR(255) NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `cust_pot_basket_staff_name_uniq` (`staff_id`, `name`),
  INDEX `cust_pot_basket_staff_sort_idx` (`staff_id`, `sort_order`, `id`),
  CONSTRAINT `cust_pot_basket_staff_fk` FOREIGN KEY (`staff_id`) REFERENCES `crm_staff` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: crm_customer_potential_basket_items
CREATE TABLE IF NOT EXISTS `crm_customer_potential_basket_items` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `basket_id` INT NOT NULL,
  `staff_id` INT NOT NULL,
  `legacy_user_id` INT NOT NULL,
  `note` VARCHAR(500) NULL,
  `pinned_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `cust_pot_item_basket_user_uniq` (`basket_id`, `legacy_user_id`),
  INDEX `cust_pot_item_staff_user_idx` (`staff_id`, `legacy_user_id`),
  INDEX `cust_pot_item_staff_pinned_idx` (`staff_id`, `pinned_at`),
  CONSTRAINT `cust_pot_item_basket_fk` FOREIGN KEY (`basket_id`) REFERENCES `crm_customer_potential_baskets` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `cust_pot_item_staff_fk` FOREIGN KEY (`staff_id`) REFERENCES `crm_staff` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
