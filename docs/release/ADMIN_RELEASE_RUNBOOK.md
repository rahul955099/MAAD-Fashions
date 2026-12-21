# Admin release runbook: migrations, deploy, Super Admin setup

For: the store owner and whoever runs the release.
Applies to: the admin release on `feature/maad-vue-backend-migration` (granular
permissions, SKU and sale price, invitation decline, e-mail-verified Super
Admin setup, publish toggle, security headers).

Every step marked **OWNER APPROVAL** changes production and must not start
without the owner's written approval for that step.

## 0. Where production stands (13 Dec 2026)

| Item | State |
|---|---|
| API | Render `maad-api-prod`, live commit `0b7c367`, Auto-Deploy **Off**, no pre-deploy command, start `node dist/main` |
| Frontend | Netlify `maad-fashions-prod`, published `0b7c367`, Auto Publishing **Locked** |
| Database | Neon `maad_prod`, 16 migrations applied; 1 customer account, no Super Admin |
| E-mail | Render has no `RESEND_API_KEY` / `MAIL_FROM`: production cannot send e-mail |

Because Render does not migrate on deploy and Netlify does not auto-publish,
pushing the branch changes nothing live.

## 1. Pending migrations (7, in this order)

| Migration | What it does | Reversible |
|---|---|---|
| `20261210120000_add_admin_invitations` | new `AdminInvitation` table and enum | yes (drop) |
| `20261211090000_admin_invitation_email_delivery` | `deliveredByEmail` column | yes |
| `20261213090000_add_product_sku_and_sale_price` | `Product.sku`, `Product.salePrice` + checks | yes (drop columns) |
| `20261213091000_rename_legacy_permissions` | rewrites stored `products.manage` / `orders.manage` grants to the new names | production has no staff grants, so nothing changes there |
| `20261213092000_admin_invitation_declined_status` | enum value `DECLINED` | only by dropping the whole enum (rollback below) |
| `20261213093000_admin_invitation_declined_at` | `declinedAt` column, status check updated | yes |
| `20261213094000_add_super_admin_setup` | new `SuperAdminSetup` table | yes (drop) |

**Rehearsed 13 Dec 2026** on a restored copy of the 11 Dec production backup
(sha256 `c7b2acfb…`): all 7 applied in about 12 s; every existing table kept
the same row count; `prisma migrate diff` against `schema.prisma` showed no
difference. The rollback (`admin-release-rollback.sql`) was then run: row
counts and schema matched the backup and commit `0b7c367` exactly, and
re-applying the 7 migrations worked again.

## 2. Release order

The new API reads the new columns, so the database must be migrated
**before** the new API goes live. The old API keeps working on the migrated
database (it never reads the new columns, and no staff grants exist to rename).

1. **Fresh backup** (OWNER APPROVAL): Neon snapshot of `maad_prod`, plus a
   `pg_dump -Fc` with a sha256 checksum, restore-tested.
2. **Migrate** (OWNER APPROVAL), from a trusted machine, with the direct
   (non-pooled) Neon URL:

   ```
   cd backend
   DATABASE_URL='<direct Neon URL>?sslmode=require&sslaccept=strict' \
     npm run db:migrate:deploy -- --confirm-database=maad_prod --backup-verified
   npx prisma migrate status   # expect: Database schema is up to date
   ```

   The URL must carry `sslaccept=strict`: Prisma's migrate engine verifies the
   certificate only with it.
3. **Check** `https://api.maadfashions.com/health/ready` (database up) and that
   the live shop still lists products.
4. **Deploy the API** (OWNER APPROVAL): Render, Manual Deploy of the reviewed
   commit. Check `/health/ready`, `GET /products`, and that
   `POST /auth/super-admin-setup/preview` with a dummy token answers 400 (not 404).
5. **Publish the frontend** (OWNER APPROVAL): Netlify, publish the deploy of
   the same commit. Check `/`, `/admin`, `/admin/super-admin-setup` (shows
   "link is missing or invalid"), and the response headers (§5).

## 3. E-mail (needed before any invitation or Super Admin setup)

Production sends links **only by e-mail**. A link that was printed or copied
works only on a server whose `NODE_ENV` is exactly `development` or `test`.
Any other value, or no value at all, requires e-mail delivery.

OWNER APPROVAL: environment changes on Render.

1. In Resend, add and verify the sending domain `maadfashions.com` (adds DNS
   records at GoDaddy, which is a separate approval).
2. On Render `maad-api-prod` set `MAIL_PROVIDER=resend`, `RESEND_API_KEY`
   (a key limited to sending), and `MAIL_FROM="MAAD Fashions <no-reply@maadfashions.com>"`.
   Confirm `NODE_ENV=production`. Then redeploy.

## 4. Super Admin setup for the owner

OWNER APPROVAL: this writes to production and sends a real e-mail.

Production has one customer account with the owner's e-mail. The setup turns
that account into the Super Admin only after the owner opens the e-mailed
link, ticks the confirmation box and chooses a password.

1. On a trusted machine, in a terminal whose history is not saved, run:

   ```
   cd backend
   DATABASE_URL='<Neon URL>?sslmode=verify-full' \
   FRONTEND_URL=https://maadfashions.com \
   MAIL_PROVIDER=resend RESEND_API_KEY='<key>' \
   MAIL_FROM='MAAD Fashions <no-reply@maadfashions.com>' \
     node scripts/bootstrap-super-admin.cjs --email <owner e-mail> \
       --allow-remote-database --confirm-database=maad_prod
   ```

   It changes no account. It stores only a hash of a one-time token (valid
   30 minutes) and e-mails the link. If the e-mail fails, the request is
   cancelled.
2. The owner opens the e-mail, checks that the page shows their e-mail, ticks
   the box, and chooses a password (10+ characters, upper, lower, number).
3. The owner signs in at `https://maadfashions.com/admin`.
4. Check the audit log: `SUPER_ADMIN_SETUP_REQUESTED` and
   `SUPER_ADMIN_BOOTSTRAPPED` (`deliveredByEmail: true`, `convertedCustomerAccount: true`).

Rehearsed 13 Dec 2026 on the production copy (link printed, local only): the
page refused without the box ticked, the setup completed with it, the account
became the Super Admin with earlier sessions ended, the link refused reuse
(400), and the owner signed in to the dashboard.

## 5. Security headers to verify after publishing

`curl -sI https://maadfashions.com/` must show `Content-Security-Policy`
(frame-ancestors 'none'), `X-Frame-Options: DENY`,
`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`,
`Strict-Transport-Security` and `Content-Security-Policy-Report-Only`.

Then open the shop and the admin panel with the browser console open. If no
`[Report Only]` violations appear, the full policy can be enforced (rename
the header in `public/_headers`), as a separate reviewed change.

## 6. Rollback

- Frontend: publish the previous Netlify deploy (`0b7c367`).
- API: Render, deploy commit `0b7c367`.
- Database: only if needed, and only while the new tables are empty, run
  `docs/release/admin-release-rollback.sql` (read its header first) with
  `psql -v ON_ERROR_STOP=1 --single-transaction`. Otherwise restore the
  fresh backup from step 1 into a new Neon branch and switch to it.
