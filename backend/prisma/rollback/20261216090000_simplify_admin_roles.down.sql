-- Reverses the SCHEMA part of 20261216090000_simplify_admin_roles.
-- Run only after redeploying the previous backend commit, in one
-- transaction (psql --single-transaction -v ON_ERROR_STOP=1).
--
-- Data is NOT changed back: accounts converted to ADMIN stay ADMIN, and the
-- cleared per-person permission lists stay empty. (The previous backend gives
-- an ADMIN without permissions the dashboard only; restoring the old lists
-- needs the pre-migration backup.)

DROP TRIGGER "User_owner_demotion_requires_new_owner" ON "User";
DROP FUNCTION maad_require_single_owner();

-- Previous owner protection: the owner can never be demoted.
CREATE OR REPLACE FUNCTION maad_protect_super_admin() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role::text = 'SUPER_ADMIN' THEN
      RAISE EXCEPTION 'The Super Admin account cannot be deleted'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.role::text = 'SUPER_ADMIN' THEN
    IF NEW.role::text <> 'SUPER_ADMIN' THEN
      RAISE EXCEPTION 'The Super Admin account cannot be demoted'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."isActive" IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'The Super Admin account cannot be deactivated'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.role::text = 'SUPER_ADMIN'
     AND (TG_OP = 'INSERT' OR OLD.role::text <> 'SUPER_ADMIN') THEN
    PERFORM pg_advisory_xact_lock(hashtext('maad_single_super_admin'));
    IF EXISTS (
      SELECT 1 FROM "User" WHERE role::text = 'SUPER_ADMIN' AND id <> NEW.id
    ) THEN
      RAISE EXCEPTION 'Only one Super Admin account is allowed'
        USING ERRCODE = 'unique_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE "AdminInvitation" DROP CONSTRAINT "AdminInvitation_role_admin_only";
ALTER TABLE "User" DROP CONSTRAINT "User_permissions_retired";
ALTER TABLE "AdminInvitation" DROP CONSTRAINT "AdminInvitation_permissions_retired";

ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'PRODUCT_MANAGER';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'ORDER_MANAGER';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'CUSTOMER_SUPPORT';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'MARKETING_MANAGER';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'REPORTS_MANAGER';

ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_role_staff_only"
  CHECK ("role"::text NOT IN ('SUPER_ADMIN', 'CUSTOMER'));

-- Lets `prisma migrate deploy` apply the migration again later.
DELETE FROM "_prisma_migrations"
WHERE migration_name = '20261216090000_simplify_admin_roles';
