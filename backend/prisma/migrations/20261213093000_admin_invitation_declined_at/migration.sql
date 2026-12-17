-- Additive: when the invitee declined. Existing rows keep NULL.
ALTER TABLE "AdminInvitation" ADD COLUMN "declinedAt" TIMESTAMP(3);

-- Same rule as before, extended to the new status. Every existing row
-- already satisfies it (none is DECLINED yet).
ALTER TABLE "AdminInvitation" DROP CONSTRAINT "AdminInvitation_status_timestamps";
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_status_timestamps"
  CHECK (("status" <> 'ACCEPTED' OR "acceptedAt" IS NOT NULL)
         AND ("status" <> 'REVOKED' OR "revokedAt" IS NOT NULL)
         AND ("status" <> 'DECLINED' OR "declinedAt" IS NOT NULL));
