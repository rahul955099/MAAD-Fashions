# Admin roles migration: Owner + Admin

Migration: `backend/prisma/migrations/20261216090000_simplify_admin_roles`
Rollback script: `backend/prisma/rollback/20261216090000_simplify_admin_roles.down.sql`

## What changes

| Before | After |
| --- | --- |
| SUPER_ADMIN, ADMIN with optional extra permissions, PRODUCT_MANAGER, ORDER_MANAGER, CUSTOMER_SUPPORT, MARKETING_MANAGER, REPORTS_MANAGER | SUPER_ADMIN (the owner, exactly one) and ADMIN |
| Per-person permission checkboxes and the Roles & Permissions page | None. Every ADMIN has the same full operational access |
| The owner could never change role | The owner can become ADMIN only inside an ownership transfer |

Data handling:

- Every account keeps its id, email, password, orders, addresses and history. No row is deleted.
- Accounts and invitations with a retired role become `ADMIN`.
- The per-person `permissions` lists are emptied, and a CHECK keeps them empty. The old values stay only in the pre-migration backup.
- The owner row is not changed by the migration.

Database rules added:

- `UserRole` has three values: CUSTOMER, ADMIN, SUPER_ADMIN.
- Invitations can only be for ADMIN.
- Trigger `maad_protect_super_admin`:
  - the owner can never be deleted or deactivated;
  - there can be at most one SUPER_ADMIN;
  - the owner can be demoted only to ADMIN, and only when the transaction has set `maad.ownership_transfer = on`.
- Deferred constraint trigger `User_owner_demotion_requires_new_owner`: a transaction that demotes the owner must commit with exactly one active SUPER_ADMIN.

## Ownership transfer

`POST /admin/team/transfer-ownership` (owner only). The body is `newOwnerId`, `currentPassword` and `confirmation: "TRANSFER OWNERSHIP"`.

The steps:

1. The owner's password is checked. A wrong password is refused with 400 and audit-logged.
2. In one transaction:
   1. both rows are locked;
   2. the owner becomes ADMIN;
   3. the chosen active ADMIN becomes SUPER_ADMIN;
   4. both session versions are increased, which signs both people out everywhere;
   5. `OWNERSHIP_TRANSFERRED` is audit-logged.
3. If anything fails, nothing changes.

## Production procedure

1. Make a fresh `pg_dump` backup of production and verify it (restore listing and SHA-256).
2. Run a read-only listing of the affected rows:
   - staff accounts and their roles;
   - non-empty permission lists;
   - invitations with retired roles;
   - the owner's id.
3. Get the owner's approval for those exact changes.
4. Apply the migration with `prisma migrate deploy`.
5. Deploy the backend commit on Render (Manual Deploy, specific commit).
6. Publish the matching Netlify deploy.
7. Verify the live site and APIs.

Between steps 4 and 5, the old backend is still running. It does not know about the removed roles, so deploy the backend promptly after the migration.

## Reversal

`rollback/20261216090000_simplify_admin_roles.down.sql` does the following:

- restores the previous trigger;
- drops the new trigger, function and checks;
- re-adds the five enum values;
- re-adds the old invitation role check;
- removes the migration's `_prisma_migrations` row.

It does **not** restore the old roles or the permission lists of individual people. If they are needed, take them from the pre-migration backup.

After a reversal, deploy the previous backend commit (5883e65) and frontend deploy again.

The migration and the rollback were rehearsed on a throwaway database. Re-applying the migration after the rollback gave identical data.
