-- Records whether the current invitation link was delivered by e-mail.
-- Additive only: one NOT NULL column with a default (existing rows get
-- false, so they can no longer upgrade an existing customer account).

-- AlterTable
ALTER TABLE "AdminInvitation" ADD COLUMN     "deliveredByEmail" BOOLEAN NOT NULL DEFAULT false;
