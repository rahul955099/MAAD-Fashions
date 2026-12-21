-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "UserRole" ADD VALUE 'SUPER_ADMIN';
ALTER TYPE "UserRole" ADD VALUE 'PRODUCT_MANAGER';
ALTER TYPE "UserRole" ADD VALUE 'ORDER_MANAGER';
ALTER TYPE "UserRole" ADD VALUE 'CUSTOMER_SUPPORT';
ALTER TYPE "UserRole" ADD VALUE 'MARKETING_MANAGER';
ALTER TYPE "UserRole" ADD VALUE 'REPORTS_MANAGER';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lastLoginAt" TIMESTAMP(3),
ADD COLUMN     "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "AdminActivityLog" (
    "id" SERIAL NOT NULL,
    "actorId" INTEGER,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "details" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginEvent" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER,
    "email" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "reason" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdminActivityLog_createdAt_idx" ON "AdminActivityLog"("createdAt");

-- CreateIndex
CREATE INDEX "AdminActivityLog_actorId_idx" ON "AdminActivityLog"("actorId");

-- CreateIndex
CREATE INDEX "LoginEvent_userId_idx" ON "LoginEvent"("userId");

-- CreateIndex
CREATE INDEX "LoginEvent_createdAt_idx" ON "LoginEvent"("createdAt");

-- AddForeignKey
ALTER TABLE "AdminActivityLog" ADD CONSTRAINT "AdminActivityLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoginEvent" ADD CONSTRAINT "LoginEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Super Admin protection (database-level; applies to every client).
--  * At most one SUPER_ADMIN row may exist (advisory lock prevents races).
--  * The SUPER_ADMIN cannot be demoted, deactivated or deleted. Transferring
--    ownership is a deliberate manual database operation.
-- Roles are compared as text so the new enum value is not used in the same
-- transaction that adds it.
-- ---------------------------------------------------------------------------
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

CREATE TRIGGER "User_protect_super_admin"
  BEFORE INSERT OR UPDATE OR DELETE ON "User"
  FOR EACH ROW EXECUTE FUNCTION maad_protect_super_admin();
