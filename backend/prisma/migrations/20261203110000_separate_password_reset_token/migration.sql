-- Separate storage for customer password-reset links.
-- Additive only: two nullable columns and a unique index. Existing rows and
-- the account setup / invitation columns ("resetPasswordToken",
-- "resetPasswordExpires") are left unchanged.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "passwordResetExpiresAt" TIMESTAMP(3),
ADD COLUMN     "passwordResetTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_passwordResetTokenHash_key" ON "User"("passwordResetTokenHash");
