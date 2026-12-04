-- MAAD Fashions: read-only checks before and after the production migration.
-- Run against a RESTORED COPY first (docs/PRODUCTION_DATABASE_SAFETY.md §8).
-- Every statement only reads. Section 2 (row counts) is also the 'before' snapshot.
-- psql: SET default_transaction_read_only = on;  then  \i post-migration-checks.sql

-- 1. Migration history: expect 16 finished, and no unfinished or rolled-back rows.
SELECT count(*) AS finished_migrations
FROM "_prisma_migrations"
WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;

SELECT migration_name, started_at
FROM "_prisma_migrations"
WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL;

-- 2. Row counts: must equal the counts taken just before the migration.
SELECT
  (SELECT count(*) FROM "User")           AS users,
  (SELECT count(*) FROM "Product")        AS products,
  (SELECT count(*) FROM "Order")          AS orders,
  (SELECT count(*) FROM "OrderItem")      AS order_items,
  (SELECT count(*) FROM "Payment")        AS payments,
  (SELECT count(*) FROM "CustomOrder")    AS custom_orders,
  (SELECT count(*) FROM "ContactMessage") AS contact_messages,
  (SELECT count(*) FROM "ProductImage")   AS product_images;

-- 3. New tables and the Super Admin trigger exist (no NULLs expected).
SELECT
  to_regclass('public."Category"')         AS category,
  to_regclass('public."StoreSettings"')    AS store_settings,
  to_regclass('public."StockMovement"')    AS stock_movement,
  to_regclass('public."AdminActivityLog"') AS admin_activity_log,
  to_regclass('public."LoginEvent"')       AS login_event,
  to_regclass('public."WishlistItem"')     AS wishlist_item,
  to_regclass('public."CustomerAddress"')  AS customer_address;

SELECT count(*) AS super_admin_trigger
FROM pg_trigger
WHERE tgname = 'User_protect_super_admin' AND NOT tgisinternal;

-- 4. Expected data effects of migrations 12, 13 and 16.
SELECT count(*) AS products,
       count(*) FILTER (WHERE sizes = ARRAY['S','M','L','XL']::text[]) AS with_default_sizes,
       count(*) FILTER (WHERE "lowStockThreshold" = 5) AS with_default_threshold
FROM "Product";

SELECT name, "isActive" FROM "Category" ORDER BY "displayOrder", name;

SELECT count(*) AS store_settings_rows FROM "StoreSettings";

SELECT role, count(*) AS accounts,
       count(*) FILTER (WHERE "isActive") AS active
FROM "User" GROUP BY role ORDER BY role;

-- 5. Product categories that have no Category row (visible, but not manageable).
SELECT DISTINCT p.category
FROM "Product" p LEFT JOIN "Category" c ON c.name = p.category
WHERE c.id IS NULL;

-- 6. Relationships: every count must be 0.
SELECT
  (SELECT count(*) FROM "OrderItem" oi LEFT JOIN "Order" o ON o.id = oi."orderId" WHERE o.id IS NULL)       AS items_without_order,
  (SELECT count(*) FROM "OrderItem" oi LEFT JOIN "Product" p ON p.id = oi."productId" WHERE p.id IS NULL)   AS items_without_product,
  (SELECT count(*) FROM "Order" o LEFT JOIN "User" u ON u.id = o."userId" WHERE u.id IS NULL)               AS orders_without_user,
  (SELECT count(*) FROM "ProductImage" i LEFT JOIN "Product" p ON p.id = i."productId" WHERE p.id IS NULL)  AS images_without_product;
