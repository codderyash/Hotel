-- ============================================================
-- ScanServe – Offline-First Smart Restaurant Ordering System
-- MySQL 8.0+ Normalized Database Schema
-- Database: scanserve
-- Tagline: Scan. Order. Enjoy.
-- ============================================================

CREATE DATABASE IF NOT EXISTS `scanserve`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `scanserve`;

-- ------------------------------------------------------------
-- 1. roles
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `roles` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(50) NOT NULL,
  `display_name` VARCHAR(100) NOT NULL,
  `description` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_roles_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 2. restaurants
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `restaurants` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `slug` VARCHAR(100) NOT NULL,
  `tagline` VARCHAR(200) NOT NULL DEFAULT 'Scan. Order. Enjoy.',
  `logo_url` VARCHAR(255) NULL,
  `address` TEXT NULL,
  `phone` VARCHAR(40) NULL,
  `email` VARCHAR(150) NULL,
  `gst_number` VARCHAR(50) NULL,
  `currency_symbol` VARCHAR(10) NOT NULL DEFAULT '₹',
  `currency_code` VARCHAR(10) NOT NULL DEFAULT 'INR',
  `tax_name` VARCHAR(50) NOT NULL DEFAULT 'GST',
  `tax_rate` DECIMAL(5,2) NOT NULL DEFAULT 5.00,
  `service_charge_rate` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `invoice_footer` VARCHAR(255) NOT NULL DEFAULT 'Thank you for dining with us! Visit again.',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `accept_orders` TINYINT(1) NOT NULL DEFAULT 1,
  `allow_legacy_table_url` TINYINT(1) NOT NULL DEFAULT 1,
  `delayed_order_minutes` INT UNSIGNED NOT NULL DEFAULT 15,
  `upi_id` VARCHAR(120) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_restaurants_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 3. subscriptions (Future SaaS multi-restaurant support)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `subscriptions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `plan_name` VARCHAR(50) NOT NULL DEFAULT 'offline_starter',
  `status` ENUM('trial','active','past_due','suspended','cancelled') NOT NULL DEFAULT 'active',
  `monthly_price` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `max_tables` INT UNSIGNED NOT NULL DEFAULT 25,
  `max_menu_items` INT UNSIGNED NOT NULL DEFAULT 250,
  `features_json` JSON NULL,
  `starts_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` DATETIME NULL,
  `last_synced_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_subscriptions_restaurant` (`restaurant_id`),
  KEY `idx_subscriptions_status` (`status`),
  CONSTRAINT `fk_subscriptions_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 4. users
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NULL,
  `role_id` INT UNSIGNED NOT NULL,
  `full_name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(150) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `phone` VARCHAR(40) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_restaurant` (`restaurant_id`),
  KEY `idx_users_role` (`role_id`),
  CONSTRAINT `fk_users_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_users_role`
    FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 5. restaurant_tables
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `restaurant_tables` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `table_number` INT UNSIGNED NOT NULL,
  `display_name` VARCHAR(60) NOT NULL,
  `section` VARCHAR(60) NOT NULL DEFAULT 'Main Hall',
  `capacity` INT UNSIGNED NOT NULL DEFAULT 4,
  `qr_token` VARCHAR(64) NOT NULL,
  `qr_image_path` VARCHAR(255) NULL,
  `status` ENUM('available','occupied','reserved','inactive') NOT NULL DEFAULT 'available',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tables_restaurant_number` (`restaurant_id`, `table_number`),
  UNIQUE KEY `uq_tables_qr_token` (`qr_token`),
  KEY `idx_tables_status` (`restaurant_id`, `status`),
  CONSTRAINT `fk_tables_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 6. table_sessions
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `table_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `table_id` INT UNSIGNED NOT NULL,
  `session_token` VARCHAR(80) NOT NULL,
  `guest_count` INT UNSIGNED NOT NULL DEFAULT 1,
  `status` ENUM('active','billing','closed') NOT NULL DEFAULT 'active',
  `started_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `closed_at` DATETIME NULL,
  `closed_by_user_id` INT UNSIGNED NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_table_sessions_token` (`session_token`),
  KEY `idx_table_sessions_table_status` (`table_id`, `status`),
  KEY `idx_table_sessions_restaurant` (`restaurant_id`),
  CONSTRAINT `fk_sessions_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_sessions_table`
    FOREIGN KEY (`table_id`) REFERENCES `restaurant_tables` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_sessions_closed_by`
    FOREIGN KEY (`closed_by_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 7. categories
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `categories` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `slug` VARCHAR(120) NOT NULL,
  `description` VARCHAR(255) NULL,
  `icon` VARCHAR(40) NULL,
  `display_order` INT NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categories_restaurant_slug` (`restaurant_id`, `slug`),
  KEY `idx_categories_order` (`restaurant_id`, `display_order`),
  CONSTRAINT `fk_categories_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 8. menu_items
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `menu_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `category_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `description` TEXT NULL,
  `price` DECIMAL(10,2) NOT NULL,
  `discount_percent` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `special_offer_label` VARCHAR(80) NULL,
  `image_url` VARCHAR(255) NULL,
  `is_veg` TINYINT(1) NOT NULL DEFAULT 1,
  `is_available` TINYINT(1) NOT NULL DEFAULT 1,
  `is_featured` TINYINT(1) NOT NULL DEFAULT 0,
  `spice_level` ENUM('none','mild','medium','hot') NOT NULL DEFAULT 'none',
  `prep_time_minutes` INT UNSIGNED NOT NULL DEFAULT 12,
  `display_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_menu_items_restaurant_cat` (`restaurant_id`, `category_id`),
  KEY `idx_menu_items_available` (`restaurant_id`, `is_available`),
  KEY `idx_menu_items_veg` (`restaurant_id`, `is_veg`),
  CONSTRAINT `fk_menu_items_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_menu_items_category`
    FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`)
    ON DELETE RESTRICT,
  CONSTRAINT `chk_menu_price_non_neg` CHECK (`price` >= 0),
  CONSTRAINT `chk_menu_discount_range` CHECK (`discount_percent` >= 0 AND `discount_percent` <= 90)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 9. orders
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `orders` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_code` VARCHAR(32) NOT NULL,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `table_id` INT UNSIGNED NULL,
  `table_session_id` INT UNSIGNED NULL,
  `idempotency_key` VARCHAR(100) NULL,
  `source` ENUM('qr','manual') NOT NULL DEFAULT 'qr',
  `customer_name` VARCHAR(120) NULL,
  `notes` TEXT NULL,
  `status` ENUM('placed','accepted','preparing','ready','served','completed','cancelled') NOT NULL DEFAULT 'placed',
  `subtotal` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `discount_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `tax_rate` DECIMAL(5,2) NOT NULL DEFAULT 5.00,
  `tax_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `cancel_reason` VARCHAR(255) NULL,
  `created_by_user_id` INT UNSIGNED NULL,
  `placed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `accepted_at` DATETIME NULL,
  `preparing_at` DATETIME NULL,
  `ready_at` DATETIME NULL,
  `served_at` DATETIME NULL,
  `completed_at` DATETIME NULL,
  `cancelled_at` DATETIME NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_orders_order_code` (`order_code`),
  UNIQUE KEY `uq_orders_idempotency_key` (`idempotency_key`),
  KEY `idx_orders_restaurant_status` (`restaurant_id`, `status`),
  KEY `idx_orders_restaurant_placed` (`restaurant_id`, `placed_at`),
  KEY `idx_orders_table_session` (`table_session_id`),
  KEY `idx_orders_table_id` (`table_id`),
  CONSTRAINT `fk_orders_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_orders_table`
    FOREIGN KEY (`table_id`) REFERENCES `restaurant_tables` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_orders_session`
    FOREIGN KEY (`table_session_id`) REFERENCES `table_sessions` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_orders_created_by`
    FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 10. order_items (stores price snapshots for immutable history)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `order_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` INT UNSIGNED NOT NULL,
  `menu_item_id` INT UNSIGNED NULL,
  `item_name_snapshot` VARCHAR(150) NOT NULL,
  `is_veg_snapshot` TINYINT(1) NOT NULL DEFAULT 1,
  `unit_price_snapshot` DECIMAL(10,2) NOT NULL,
  `discount_percent_snapshot` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `effective_unit_price` DECIMAL(10,2) NOT NULL,
  `quantity` INT UNSIGNED NOT NULL DEFAULT 1,
  `line_total` DECIMAL(10,2) NOT NULL,
  `special_instructions` VARCHAR(300) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_order_items_order` (`order_id`),
  KEY `idx_order_items_menu_item` (`menu_item_id`),
  CONSTRAINT `fk_order_items_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_order_items_menu_item`
    FOREIGN KEY (`menu_item_id`) REFERENCES `menu_items` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `chk_order_items_qty` CHECK (`quantity` >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 11. order_status_history
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `order_status_history` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` INT UNSIGNED NOT NULL,
  `from_status` VARCHAR(30) NULL,
  `to_status` VARCHAR(30) NOT NULL,
  `changed_by_user_id` INT UNSIGNED NULL,
  `changed_by_role` VARCHAR(40) NOT NULL DEFAULT 'customer',
  `note` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status_history_order` (`order_id`),
  CONSTRAINT `fk_status_history_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_status_history_user`
    FOREIGN KEY (`changed_by_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 12. invoices
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `invoices` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `invoice_number` VARCHAR(40) NOT NULL,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `table_id` INT UNSIGNED NULL,
  `table_session_id` INT UNSIGNED NULL,
  `order_id` INT UNSIGNED NULL,
  `customer_name` VARCHAR(120) NULL,
  `subtotal` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `item_discount_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `bill_discount_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `tax_name` VARCHAR(50) NOT NULL DEFAULT 'GST',
  `tax_rate` DECIMAL(5,2) NOT NULL DEFAULT 5.00,
  `tax_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `amount_paid` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `payment_status` ENUM('unpaid','partially_paid','paid','void') NOT NULL DEFAULT 'unpaid',
  `notes` VARCHAR(255) NULL,
  `generated_by_user_id` INT UNSIGNED NULL,
  `issued_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `paid_at` DATETIME NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_invoices_number` (`invoice_number`),
  KEY `idx_invoices_restaurant_status` (`restaurant_id`, `payment_status`),
  KEY `idx_invoices_session` (`table_session_id`),
  KEY `idx_invoices_order` (`order_id`),
  KEY `idx_invoices_issued` (`restaurant_id`, `issued_at`),
  CONSTRAINT `fk_invoices_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_invoices_table`
    FOREIGN KEY (`table_id`) REFERENCES `restaurant_tables` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_invoices_session`
    FOREIGN KEY (`table_session_id`) REFERENCES `table_sessions` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_invoices_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_invoices_generated_by`
    FOREIGN KEY (`generated_by_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 13. payments
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `payments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `invoice_id` INT UNSIGNED NOT NULL,
  `order_id` INT UNSIGNED NULL,
  `payment_method` ENUM('cash','upi_manual','card_manual') NOT NULL,
  `amount` DECIMAL(10,2) NOT NULL,
  `reference_number` VARCHAR(100) NULL,
  `verification_note` VARCHAR(255) NULL,
  `status` ENUM('completed','refunded') NOT NULL DEFAULT 'completed',
  `recorded_by_user_id` INT UNSIGNED NULL,
  `paid_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_payments_invoice` (`invoice_id`),
  KEY `idx_payments_restaurant_paid` (`restaurant_id`, `paid_at`),
  CONSTRAINT `fk_payments_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_payments_invoice`
    FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_payments_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_payments_recorded_by`
    FOREIGN KEY (`recorded_by_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `chk_payments_amount_pos` CHECK (`amount` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 14. waiter_requests
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `waiter_requests` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `table_id` INT UNSIGNED NOT NULL,
  `table_session_id` INT UNSIGNED NULL,
  `request_type` ENUM('call_waiter','request_bill','water','assistance') NOT NULL,
  `note` VARCHAR(255) NULL,
  `status` ENUM('pending','acknowledged','resolved') NOT NULL DEFAULT 'pending',
  `handled_by_user_id` INT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `resolved_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  KEY `idx_waiter_requests_status` (`restaurant_id`, `status`),
  KEY `idx_waiter_requests_table` (`table_id`),
  CONSTRAINT `fk_waiter_requests_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_waiter_requests_table`
    FOREIGN KEY (`table_id`) REFERENCES `restaurant_tables` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_waiter_requests_session`
    FOREIGN KEY (`table_session_id`) REFERENCES `table_sessions` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_waiter_requests_handled_by`
    FOREIGN KEY (`handled_by_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 15. feedback
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `feedback` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NOT NULL,
  `table_id` INT UNSIGNED NULL,
  `order_id` INT UNSIGNED NULL,
  `rating` TINYINT UNSIGNED NOT NULL,
  `food_rating` TINYINT UNSIGNED NULL,
  `service_rating` TINYINT UNSIGNED NULL,
  `comment` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_feedback_restaurant` (`restaurant_id`),
  CONSTRAINT `fk_feedback_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_feedback_table`
    FOREIGN KEY (`table_id`) REFERENCES `restaurant_tables` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_feedback_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `chk_feedback_rating` CHECK (`rating` BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 16. audit_logs
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `restaurant_id` INT UNSIGNED NULL,
  `user_id` INT UNSIGNED NULL,
  `actor_role` VARCHAR(40) NOT NULL DEFAULT 'system',
  `action` VARCHAR(100) NOT NULL,
  `entity_type` VARCHAR(60) NOT NULL,
  `entity_id` VARCHAR(60) NULL,
  `details_json` JSON NULL,
  `ip_address` VARCHAR(64) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_restaurant_created` (`restaurant_id`, `created_at`),
  KEY `idx_audit_entity` (`entity_type`, `entity_id`),
  CONSTRAINT `fk_audit_restaurant`
    FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_audit_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
