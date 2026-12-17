-- Rollback for the admin release (7 migrations, 20261210120000 .. 20261213094000).
--
-- ONLY for use right after the release, while the new tables are still
-- empty and no product has a SKU or discount price. It DROPS the
-- AdminInvitation and SuperAdminSetup tables and the Product sku/salePrice
-- columns. Check first (all must be 0):
--   SELECT count(*) FROM "AdminInvitation";
--   SELECT count(*) FROM "SuperAdminSetup";
--   SELECT count(*) FROM "Product" WHERE sku IS NOT NULL OR "salePrice" IS NOT NULL;
--
-- Not covered: migration 20261213091000 rewrote stored legacy permission
-- names (products.manage / orders.manage) to the new names. Production had
-- no staff accounts with permissions when this release was prepared, so
-- there is nothing to rewrite back. If that has changed, stop and review.
--
-- Run with: psql -v ON_ERROR_STOP=1 --single-transaction -f admin-release-rollback.sql
-- Then redeploy the previous API commit (0b7c367).

DROP TABLE "SuperAdminSetup";
DROP TYPE "SuperAdminSetupStatus";

DROP TABLE "AdminInvitation";
DROP TYPE "AdminInvitationStatus";

ALTER TABLE "Product" DROP CONSTRAINT "Product_salePrice_check";
ALTER TABLE "Product" DROP CONSTRAINT "Product_sku_format_check";
DROP INDEX "Product_sku_key";
ALTER TABLE "Product" DROP COLUMN "salePrice";
ALTER TABLE "Product" DROP COLUMN "sku";

DELETE FROM "_prisma_migrations"
 WHERE migration_name IN (
   '20261210120000_add_admin_invitations',
   '20261211090000_admin_invitation_email_delivery',
   '20261213090000_add_product_sku_and_sale_price',
   '20261213091000_rename_legacy_permissions',
   '20261213092000_admin_invitation_declined_status',
   '20261213093000_admin_invitation_declined_at',
   '20261213094000_add_super_admin_setup'
 );
