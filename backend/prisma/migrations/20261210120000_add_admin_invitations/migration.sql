-- Staff invitations (Super Admin -> team member).
-- Additive only: one new enum, one new table, its indexes, foreign keys and
-- CHECK constraints. No existing table, column or row is changed or removed.
-- An invitation grants nothing by itself: the "User" row is created or
-- upgraded only when the invitee accepts the one-time link.

-- CreateEnum
CREATE TYPE "AdminInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- CreateTable
CREATE TABLE "AdminInvitation" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "activeEmail" TEXT,
    "name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "AdminInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "invitedById" INTEGER,
    "acceptedUserId" INTEGER,
    "sendCount" INTEGER NOT NULL DEFAULT 1,
    "lastSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminInvitation_activeEmail_key" ON "AdminInvitation"("activeEmail");

-- CreateIndex
CREATE UNIQUE INDEX "AdminInvitation_tokenHash_key" ON "AdminInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "AdminInvitation_email_idx" ON "AdminInvitation"("email");

-- CreateIndex
CREATE INDEX "AdminInvitation_status_createdAt_idx" ON "AdminInvitation"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_acceptedUserId_fkey" FOREIGN KEY ("acceptedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Integrity rules enforced by the database (not only by the application).

-- The Super Admin is created only by the bootstrap script; customers are not
-- staff. Neither role can ever be invited.
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_role_staff_only"
  CHECK ("role"::text NOT IN ('SUPER_ADMIN', 'CUSTOMER'));

ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_email_normalized"
  CHECK ("email" = lower(btrim("email")) AND char_length("email") BETWEEN 3 AND 254);

-- At most one PENDING invitation per email: "activeEmail" (unique) is set
-- exactly while the invitation is PENDING, and always equals "email".
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_active_email_pending"
  CHECK ((("status" = 'PENDING') = ("activeEmail" IS NOT NULL))
         AND ("activeEmail" IS NULL OR "activeEmail" = "email"));

-- Only a SHA-256 hex digest is ever stored, never the token itself.
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_token_hash_format"
  CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_send_count_positive"
  CHECK ("sendCount" >= 1);

ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_status_timestamps"
  -- ("acceptedUserId" is not required: it becomes NULL if that user row is
  -- ever deleted, ON DELETE SET NULL.)
  CHECK (("status" <> 'ACCEPTED' OR "acceptedAt" IS NOT NULL)
         AND ("status" <> 'REVOKED' OR "revokedAt" IS NOT NULL));
