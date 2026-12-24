-- ============================================================
-- ScanServe – Seed Data (Demonstration & Testing)
-- NOTE: Passwords are created securely via backend seed_service.py
-- on first launch. This SQL file provides idempotent reference data
-- when importing manually into MySQL.
-- ============================================================

USE `scanserve`;

INSERT IGNORE INTO `roles` (`name`, `display_name`, `description`) VALUES
  ('super_admin', 'Super Admin', 'Multi-restaurant platform administrator'),
  ('admin', 'Restaurant Admin', 'Full access to restaurant settings, menu, tables, billing and reports'),
  ('kitchen', 'Kitchen Staff', 'Access to live kitchen display and order preparation workflow'),
  ('staff', 'Waitstaff / Cashier', 'Access to waiter requests, order tracking and manual billing');

INSERT IGNORE INTO `restaurants` (
  `id`, `name`, `slug`, `tagline`, `address`, `phone`, `email`,
  `gst_number`, `currency_symbol`, `currency_code`, `tax_name`, `tax_rate`,
  `upi_id`, `delayed_order_minutes`
) VALUES (
  1,
  'Green Leaf Kitchen',
  'green-leaf-kitchen',
  'Scan. Order. Enjoy.',
  '42 MG Road, Indiranagar, Bengaluru 560038',
  '+91 80 4123 5678',
  'hello@greenleafkitchen.local',
  '29AABCG1234F1Z5',
  '₹',
  'INR',
  'GST',
  5.00,
  'greenleaf@upi',
  15
);

INSERT IGNORE INTO `subscriptions` (
  `restaurant_id`, `plan_name`, `status`, `monthly_price`, `max_tables`, `max_menu_items`, `features_json`
) VALUES (
  1,
  'offline_pro',
  'active',
  999.00,
  30,
  500,
  JSON_OBJECT('qr_ordering', true, 'kitchen_display', true, 'analytics', true, 'billing', true, 'offline_mode', true)
);

-- 10 Restaurant Tables (QR tokens match deterministic demo seeds or regenerated via admin panel)
INSERT IGNORE INTO `restaurant_tables` (`restaurant_id`, `table_number`, `display_name`, `section`, `capacity`, `qr_token`, `qr_image_path`, `status`) VALUES
  (1, 1, 'Table 1', 'Main Hall', 2, 'ss-tbl-01-9f3a8c2d7e1b4a6f8c0d2e4a', '/qr_codes/table_1.png', 'available'),
  (1, 2, 'Table 2', 'Main Hall', 4, 'ss-tbl-02-4b7e1c9d3a5f2e8b6c1d9a4f', '/qr_codes/table_2.png', 'available'),
  (1, 3, 'Table 3', 'Main Hall', 4, 'ss-tbl-03-7d2a9f4c1e8b3a6d5f0c2e9b', '/qr_codes/table_3.png', 'available'),
  (1, 4, 'Table 4', 'Window Side', 2, 'ss-tbl-04-2c8f5a1d9e4b7c3a6f2d8e1c', '/qr_codes/table_4.png', 'available'),
  (1, 5, 'Table 5', 'Window Side', 4, 'ss-tbl-05-8a3d6f2c9e1b5a7d4f8c3e2a', '/qr_codes/table_5.png', 'available'),
  (1, 6, 'Table 6', 'Family Zone', 6, 'ss-tbl-06-5f1c8a4d2e9b6c3f7a1d5e8b', '/qr_codes/table_6.png', 'available'),
  (1, 7, 'Table 7', 'Family Zone', 6, 'ss-tbl-07-3e9b2d7a5f1c8e4b6d2a9f3c', '/qr_codes/table_7.png', 'available'),
  (1, 8, 'Table 8', 'Garden Patio', 4, 'ss-tbl-08-6d4a1f8c3e7b2d9a5f1c8e4d', '/qr_codes/table_8.png', 'available'),
  (1, 9, 'Table 9', 'Garden Patio', 4, 'ss-tbl-09-1b7e4c9a2f6d8b3e5a1c7f2d', '/qr_codes/table_9.png', 'available'),
  (1, 10, 'Table 10', 'Private Dining', 8, 'ss-tbl-10-9c5f2a8d4e1b7c3f6a9d2e5b', '/qr_codes/table_10.png', 'available');

-- Categories
INSERT IGNORE INTO `categories` (`id`, `restaurant_id`, `name`, `slug`, `description`, `icon`, `display_order`) VALUES
  (1, 1, 'Starters', 'starters', 'Crispy bites & freshly grilled appetizers', 'flame', 1),
  (2, 1, 'Main Course', 'main-course', 'Hearty curries, signatures & house classics', 'utensils', 2),
  (3, 1, 'Biryani & Rice', 'biryani-rice', 'Fragrant slow-cooked basmati delicacies', 'soup', 3),
  (4, 1, 'Breads & Sides', 'breads-sides', 'Tandoor-baked breads & fresh accompaniments', 'wheat', 4),
  (5, 1, 'Beverages', 'beverages', 'Coolers, lassis, coffees & artisan teas', 'cup-soda', 5),
  (6, 1, 'Desserts', 'desserts', 'Sweet finishes crafted in-house', 'cake-slice', 6);

-- Menu Items (18 realistic items with local SVG/PNG images)
INSERT IGNORE INTO `menu_items` (
  `id`, `restaurant_id`, `category_id`, `name`, `description`, `price`,
  `discount_percent`, `special_offer_label`, `image_url`, `is_veg`,
  `is_available`, `is_featured`, `spice_level`, `prep_time_minutes`, `display_order`
) VALUES
  (1, 1, 1, 'Paneer Tikka Classic', 'Char-grilled cottage cheese cubes marinated in smoked hung curd and house spices, served with mint chutney.', 280.00, 10.00, 'Chef Special', '/uploads/menu/paneer-tikka.svg', 1, 1, 1, 'medium', 12, 1),
  (2, 1, 1, 'Crispy Corn Chilli Pepper', 'Golden sweet corn kernels tossed with cracked black pepper, spring onions and bell peppers.', 220.00, 0.00, NULL, '/uploads/menu/crispy-corn.svg', 1, 1, 0, 'mild', 10, 2),
  (3, 1, 1, 'Tandoori Chicken Wings', 'Juicy spice-rubbed wings roasted in our clay oven with tangy lemon-garlic glaze.', 340.00, 0.00, 'Bestseller', '/uploads/menu/tandoori-wings.svg', 0, 1, 1, 'hot', 15, 3),
  (4, 1, 1, 'Mushroom Bruschetta', 'Toasted sourdough topped with garlic butter wild mushrooms, herbs and aged parmesan.', 250.00, 0.00, NULL, '/uploads/menu/mushroom-bruschetta.svg', 1, 1, 0, 'none', 10, 4),
  (5, 1, 2, 'Paneer Butter Masala', 'Velvety tomato-cashew gravy simmered with cultured butter, kasuri methi and soft paneer.', 340.00, 0.00, 'Bestseller', '/uploads/menu/paneer-butter-masala.svg', 1, 1, 1, 'mild', 15, 1),
  (6, 1, 2, 'Dal Makhani Heritage', 'Slow-simmered whole black lentils cooked overnight with cream, ginger and mild spices.', 290.00, 15.00, '15% Off', '/uploads/menu/dal-makhani.svg', 1, 1, 1, 'mild', 14, 2),
  (7, 1, 2, 'Butter Chicken Supreme', 'Tender tandoori chicken folded into a rich spiced tomato makhani sauce.', 420.00, 0.00, 'Bestseller', '/uploads/menu/butter-chicken.svg', 0, 1, 1, 'medium', 18, 3),
  (8, 1, 2, 'Malabar Prawn Curry', 'Coastal coconut curry infused with curry leaves, kokum and fresh tiger prawns.', 520.00, 0.00, 'Weekend Special', '/uploads/menu/prawn-curry.svg', 0, 0, 0, 'medium', 20, 4),
  (9, 1, 3, 'Hyderabadi Veg Dum Biryani', 'Aged basmati layered with seasonal vegetables, saffron, caramelized onions and mint.', 310.00, 0.00, NULL, '/uploads/menu/veg-biryani.svg', 1, 1, 0, 'medium', 16, 1),
  (10, 1, 3, 'Signature Chicken Dum Biryani', 'Aromatic saffron rice slow-sealed with marinated chicken, served with raita and salan.', 390.00, 10.00, '10% Off', '/uploads/menu/chicken-biryani.svg', 0, 1, 1, 'medium', 18, 2),
  (11, 1, 3, 'Jeera Pulao', 'Fluffy basmati rice tempered with toasted cumin seeds and ghee.', 190.00, 0.00, NULL, '/uploads/menu/jeera-pulao.svg', 1, 1, 0, 'none', 10, 3),
  (12, 1, 4, 'Butter Garlic Naan', 'Soft hand-stretched tandoori flatbread brushed with roasted garlic butter and coriander.', 85.00, 0.00, NULL, '/uploads/menu/garlic-naan.svg', 1, 1, 0, 'none', 6, 1),
  (13, 1, 4, 'Tandoori Roti', 'Whole wheat rustic flatbread crisped on the walls of our clay oven.', 45.00, 0.00, NULL, '/uploads/menu/tandoori-roti.svg', 1, 1, 0, 'none', 5, 2),
  (14, 1, 4, 'Cucumber Mint Raita', 'Chilled whisked yogurt folded with grated cucumber, roasted cumin and fresh mint.', 95.00, 0.00, NULL, '/uploads/menu/raita.svg', 1, 1, 0, 'none', 4, 3),
  (15, 1, 5, 'Mango Lassi', 'Thick creamy yogurt smoothie blended with sweet Alphonso mango pulp.', 140.00, 0.00, 'Refreshing', '/uploads/menu/mango-lassi.svg', 1, 1, 1, 'none', 5, 1),
  (16, 1, 5, 'Fresh Lime Soda', 'Sparkling citrus refresher prepared sweet, salted or mixed with mint.', 90.00, 0.00, NULL, '/uploads/menu/lime-soda.svg', 1, 1, 0, 'none', 4, 2),
  (17, 1, 5, 'Filter Coffee', 'South Indian slow-dripped dark roast coffee frothed with creamy milk.', 95.00, 0.00, NULL, '/uploads/menu/filter-coffee.svg', 1, 1, 0, 'none', 5, 3),
  (18, 1, 6, 'Warm Gulab Jamun', 'Golden milk-solid dumplings steeped in cardamom-rose syrup, served warm.', 150.00, 0.00, 'House Favorite', '/uploads/menu/gulab-jamun.svg', 1, 1, 1, 'none', 6, 1);
