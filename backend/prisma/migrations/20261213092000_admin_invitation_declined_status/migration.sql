-- Additive: a new status for invitations the invitee turned down.
-- Kept on its own: PostgreSQL cannot use a new enum value in the same
-- transaction that adds it (the next migration uses it).
ALTER TYPE "AdminInvitationStatus" ADD VALUE IF NOT EXISTS 'DECLINED';
