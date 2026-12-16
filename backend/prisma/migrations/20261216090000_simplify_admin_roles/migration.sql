-- Simplify staff roles to exactly two: SUPER_ADMIN (the owner) and ADMIN.
--
-- Every account is kept with the same id, password, orders and history.
-- No row is deleted. The owner's role is not changed.
--
--  1. Accounts and invitations with a retired team role (Product Manager,
--     Order Manager, Customer Support, Marketing Manager, Reports Manager)
--     become ADMIN.
--  2. Retired per-person permission lists are emptied. (The old values stay
--     in the pre-migration backup.) A check keeps them empty.
--  3. The role type loses the five retired values.
--  4. Only ADMIN can be invited.
--  5. Owner protection: there is still at most one SUPER_ADMIN and the owner
--     can never be deleted or deactivated. The owner may now become ADMIN,
--     but only inside an ownership transfer, and such a transaction must
--     commit with exactly one active SUPER_ADMIN.
--
-- Reversal: see docs/ADMIN_ROLES_MIGRATION.md (re-adding enum values and the
-- previous trigger is possible; restoring old permission lists needs the
-- backup).

-- 1. Retired roles become ADMIN.
UPDATE "User"
SET "role" = 'ADMIN'
WHERE "role"::text IN ('PRODUCT_MANAGER', 'ORDER_MANAGER', 'CUSTOMER_SUPPORT',
                       'MARKETING_MANAGER', 'REPORTS_MANAGER');

UPDATE "AdminInvitation"
SET "role" = 'ADMIN'
WHERE "role"::text IN ('PRODUCT_MANAGER', 'ORDER_MANAGER', 'CUSTOMER_SUPPORT',
                       'MARKETING_MANAGER', 'REPORTS_MANAGER');

-- 2. Retired per-person permission lists.
UPDATE "User"
SET "permissions" = ARRAY[]::TEXT[]
WHERE cardinality("permissions") > 0;

UPDATE "AdminInvitation"
SET "permissions" = ARRAY[]::TEXT[]
WHERE cardinality("permissions") > 0;

ALTER TABLE "User" ADD CONSTRAINT "User_permissions_retired"
  CHECK ("permissions" IS NULL OR cardinality("permissions") = 0);
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_permissions_retired"
  CHECK ("permissions" IS NULL OR cardinality("permissions") = 0);

-- 3. Role type without the retired values.
ALTER TABLE "AdminInvitation" DROP CONSTRAINT "AdminInvitation_role_staff_only";

ALTER TYPE "UserRole" RENAME TO "UserRole_retired";
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'ADMIN', 'SUPER_ADMIN');

ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User"
  ALTER COLUMN "role" TYPE "UserRole" USING ("role"::text::"UserRole");
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'CUSTOMER';

ALTER TABLE "AdminInvitation"
  ALTER COLUMN "role" TYPE "UserRole" USING ("role"::text::"UserRole");

DROP TYPE "UserRole_retired";

-- 4. Only administrators can be invited (never the owner, never customers).
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_role_admin_only"
  CHECK ("role"::text = 'ADMIN');

-- 5. Owner protection.
CREATE OR REPLACE FUNCTION maad_protect_super_admin() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role::text = 'SUPER_ADMIN' THEN
      RAISE EXCEPTION 'The owner account cannot be deleted'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.role::text = 'SUPER_ADMIN' THEN
    IF NEW.role::text <> 'SUPER_ADMIN' THEN
      -- Only an ownership transfer may demote the owner, and only to ADMIN.
      -- The transfer sets this transaction-local flag; a commit-time check
      -- (maad_require_single_owner) then requires a new active owner.
      IF NEW.role::text <> 'ADMIN'
         OR COALESCE(current_setting('maad.ownership_transfer', true), '') <> 'on' THEN
        RAISE EXCEPTION 'The owner account can only change through an ownership transfer'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    IF NEW."isActive" IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'The owner account cannot be deactivated'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.role::text = 'SUPER_ADMIN'
     AND (TG_OP = 'INSERT' OR OLD.role::text <> 'SUPER_ADMIN') THEN
    PERFORM pg_advisory_xact_lock(hashtext('maad_single_super_admin'));
    IF EXISTS (
      SELECT 1 FROM "User" WHERE role::text = 'SUPER_ADMIN' AND id <> NEW.id
    ) THEN
      RAISE EXCEPTION 'Only one owner (Super Admin) account is allowed'
        USING ERRCODE = 'unique_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION maad_require_single_owner() RETURNS trigger AS $$
DECLARE
  owners integer;
BEGIN
  SELECT count(*) INTO owners
  FROM "User"
  WHERE role::text = 'SUPER_ADMIN' AND "isActive" IS TRUE;
  IF owners <> 1 THEN
    RAISE EXCEPTION 'An ownership transfer must leave exactly one active owner'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Runs at COMMIT for any transaction that demoted the owner.
CREATE CONSTRAINT TRIGGER "User_owner_demotion_requires_new_owner"
  AFTER UPDATE ON "User"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (OLD.role::text = 'SUPER_ADMIN' AND NEW.role::text <> 'SUPER_ADMIN')
  EXECUTE FUNCTION maad_require_single_owner();
