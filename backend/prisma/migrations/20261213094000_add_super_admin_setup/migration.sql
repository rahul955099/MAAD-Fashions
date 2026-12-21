-- Additive only: a new table for e-mail-verified Super Admin setup requests.
-- No existing table, column or row is changed.

CREATE TYPE "SuperAdminSetupStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED');

CREATE TABLE "SuperAdminSetup" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "SuperAdminSetupStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "deliveredByEmail" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "completedUserId" INTEGER,
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "SuperAdminSetup_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SuperAdminSetup_tokenHash_key" ON "SuperAdminSetup"("tokenHash");
CREATE INDEX "SuperAdminSetup_status_createdAt_idx" ON "SuperAdminSetup"("status", "createdAt");

-- At most one request waits at any time; a new one cancels the old first.
CREATE UNIQUE INDEX "SuperAdminSetup_one_pending"
  ON "SuperAdminSetup" ((true)) WHERE "status" = 'PENDING';

-- Only a SHA-256 hex digest is ever stored, never the token itself.
ALTER TABLE "SuperAdminSetup" ADD CONSTRAINT "SuperAdminSetup_token_hash_format"
  CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "SuperAdminSetup" ADD CONSTRAINT "SuperAdminSetup_email_normalized"
  CHECK ("email" = lower(btrim("email")) AND char_length("email") BETWEEN 3 AND 254);

ALTER TABLE "SuperAdminSetup" ADD CONSTRAINT "SuperAdminSetup_status_timestamps"
  CHECK (("status" <> 'COMPLETED' OR ("completedAt" IS NOT NULL AND "completedUserId" IS NOT NULL))
         AND ("status" <> 'CANCELLED' OR "cancelledAt" IS NOT NULL));
