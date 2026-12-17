-- Additive only: a Super Admin setup request can now also be an "account
-- claim" for an EXISTING customer account. Existing rows keep working as
-- e-mailed links (method defaults to EMAIL_LINK). No row is changed and no
-- column is removed.
--
-- An account claim carries no token at all: it names the customer account by
-- id, and only that account, signed in and re-entering its current password,
-- can complete it (see SuperAdminSetupService.claim).

CREATE TYPE "SuperAdminSetupMethod" AS ENUM ('EMAIL_LINK', 'ACCOUNT_CLAIM');

ALTER TABLE "SuperAdminSetup"
  ADD COLUMN "method" "SuperAdminSetupMethod" NOT NULL DEFAULT 'EMAIL_LINK',
  ADD COLUMN "targetUserId" INTEGER;

-- An account claim stores no token hash. The existing format check still
-- applies to every stored hash (a CHECK passes on NULL).
ALTER TABLE "SuperAdminSetup" ALTER COLUMN "tokenHash" DROP NOT NULL;

-- Each kind carries exactly its own fields: an e-mailed link has a token hash
-- and no target account; an account claim has a target account, no token
-- hash, and is never marked as delivered by e-mail.
ALTER TABLE "SuperAdminSetup" ADD CONSTRAINT "SuperAdminSetup_method_fields"
  CHECK (
    ("method" = 'EMAIL_LINK' AND "tokenHash" IS NOT NULL AND "targetUserId" IS NULL)
    OR ("method" = 'ACCOUNT_CLAIM' AND "tokenHash" IS NULL AND "targetUserId" IS NOT NULL
        AND "deliveredByEmail" = false)
  );
