# Production database safety and recovery plan

Status on 2026-12-04, at commit `9656901` on `feature/maad-vue-backend-migration`.

This document was written from a **read-only** investigation of the repository, its Git history (all branches, including the previous developer's remote), and the local development machine. **Nobody connected to a production database, exported data, ran a backup, restore or migration, or changed any credential** while preparing it.

Each finding is marked:

- **CONFIRMED**: direct evidence in the repository or on this machine.
- **STRONG LEAD**: credible, but not proof.
- **UNKNOWN**: there is not enough evidence. Do not assume an answer.

---

## 1. Summary

| Question | Answer | Confidence |
|---|---|---|
| Which provider hosts the production PostgreSQL database? | Not known. No hosted database address appears anywhere in the repository or its history. | **UNKNOWN** |
| Where did the previous backend run? | Railway, at least from 2026-10-30 to 2026-11-13. Earlier (October 2026) it was built as a Netlify Function. | **STRONG LEAD** (commit messages only) |
| Is the database on Railway too? | Possible, because the Railway backend ran `prisma migrate deploy` on start. Nothing shows where the database itself lives. | **UNKNOWN** |
| Database name, region, owner | Not discoverable from the repository. | **UNKNOWN** |
| Does this machine have a production `DATABASE_URL`? | No. Every database URL on this machine points to `127.0.0.1`. | **CONFIRMED** |
| Was a production database password published in Git? | No. The only real-looking database URL in history points to `localhost` (a developer's local database). | **CONFIRMED** (for Git) |
| Was a `JWT_SECRET` published in Git? | Yes, on the previous developer's public remote. Whether production ever used that value is unknown. | **CONFIRMED** (leak) / **UNKNOWN** (use) |
| How many migrations does production have? | Not known. The first 10 migrations here are byte-identical to the previous developer's `main`; the 6 newer ones exist only in this repository. | **UNKNOWN** |
| Is a production backup verified? | No backup has been taken or restored. The plan below has **not** been tested on production. | Not verified |

---

## 2. Evidence for the provider

### 2.1 What was checked

- All tracked files at `HEAD`.
- Every commit on every branch: `origin/*` (rahul955099) and `developer/main` (Sonyreddy-18).
- Commit messages, deployment configuration (`backend/netlify.toml`, `public/_redirects`, `vite.config.js`), Prisma configuration, scripts and documentation.
- Local, git-ignored environment files. Only key names were read, and each database host was classified (local or remote); no value was printed or copied.

### 2.2 Findings

| # | Evidence | Meaning | Confidence |
|---|---|---|---|
| E1 | Commit `b6a71ab` (Sonyreddy-18, 2026-10-30): "Fix Railway production migration command". It changed `start` and `start:prod` to `prisma migrate deploy && …`. | The previous developer ran the backend on Railway and migrated a database from it on every start. | STRONG LEAD (backend on Railway) |
| E2 | Commit `bfdfe61` (Sonyreddy-18, 2026-11-13): "Connect frontend to Railway backend". The change only reads `VITE_API_URL`; no Railway URL was committed. | Same lead. The Railway address is not in the repository. | STRONG LEAD |
| E3 | Commits `4db3629` … `5fe2ff6` (2026-10-08/09): "Prepare backend for Netlify deployment", Netlify function bundling. `backend/netlify.toml` and `backend/netlify/functions/api.ts` exist. | The backend was once deployed as a Netlify Function. Its `DATABASE_URL` would then be in that Netlify site's environment variables. | STRONG LEAD (earlier host) |
| E4 | `https://maad-fashions.netlify.app` appears 165 times in history (CORS lists, docs). No other hosted domain (`*.railway.app`, `*.rlwy.net`, `*.onrender.com`, `*.neon.tech`, `*.supabase.co`, `*.herokuapp.com`, `*.vercel.app`) appears anywhere. | The storefront was on Netlify. Nothing names the database host. | CONFIRMED (frontend) |
| E5 | No reference to `NETLIFY_DATABASE_URL`, `@netlify/neon`, Neon, Supabase, `POSTGRES_URL` or `PGHOST` in any commit. | No sign of Netlify DB (Neon) or Supabase in the code. It does not rule them out: a URL can be set only in a dashboard. | CONFIRMED (absence in code) |
| E6 | `netlify[bot]` commits `8a1d175` / `2bd4799` (2026-12-02) on **this** repository say the Netlify build had no `VITE_API_URL`. | A Netlify site is connected to `rahul955099/MAAD-Fashions`, but had no backend address configured. Not database evidence. | CONFIRMED (Netlify site exists) |

### 2.3 Where the answer can be found (needs the owner, not code)

In this order, by the person who owns the accounts:

1. **Railway dashboard** of whoever deployed the backend in October–November 2026. Look for a PostgreSQL service, or a `DATABASE_URL` variable on the backend service.
2. **Netlify site settings** for `maad-fashions.netlify.app` → Site configuration → Environment variables (`DATABASE_URL`) and Extensions (Netlify DB).
3. **Ask the previous developer** (Sonyreddy-18) which provider and account hold the database, and who can sign in to it.

Record the answer in §4 of this document. Do not paste the URL anywhere.

---

## 3. Production, staging and local databases

| Environment | Where | Database | Status |
|---|---|---|---|
| **Production** | Unknown provider (§2) | Unknown name | Per the owner, it holds real customer and order data. Not seen or verified by this investigation. |
| **Staging** | None | — | No staging database exists. The rehearsal in §8 creates a temporary one. |
| Local: isolated stack | Docker `maad-local-postgres`, `127.0.0.1:5437` | `maad_local` (development), `maad_local_test` (automated tests) | CONFIRMED. PostgreSQL 17.11. All 16 migrations applied. Configured in git-ignored `backend/.env.local`. |
| Local: older development database | Docker, `127.0.0.1:5435` | `maad_fashions_dev` | CONFIRMED. Referenced by git-ignored `backend/.env`. Not used by the current scripts. |
| Previous developer's local database | `localhost:5432` on their machine | `maad_fashions` | The leaked `backend/.env` (§5) points here. It is **not** a hosted database. |

The `local:*` scripts (`backend/scripts/local-env.cjs`) refuse to run against any database other than `127.0.0.1:5437` / `maad_local(_test)`.

---

## 4. Ownership and access

| Item | Status |
|---|---|
| Who owns the account that hosts the production database | **UNKNOWN**. To be filled in by the owner. |
| Can the owner (Rahul) sign in to that provider's dashboard? | **UNKNOWN**. Not checkable from this environment. |
| Does a read-only database user exist? | **UNKNOWN**. |
| Does the provider take automatic backups or offer point-in-time recovery? | **UNKNOWN**. Depends on provider and plan. |
| PostgreSQL server version in production | **UNKNOWN**. Needed for the backup tools (§7.2) and the enum change in migration 12 (§6.3). |

**If the database is in someone else's account:** ask for an ownership transfer, or for a backup that you restore into a database in your own account. Do not build the new launch on a database you cannot sign in to.

---

## 5. Credential exposure assessment

No secret value is reproduced here.

### 5.1 Git history

| Finding | Where | Assessment |
|---|---|---|
| `backend/.env` committed with `DATABASE_URL` and `JWT_SECRET` | Commit `81ffbe2` (Sonyreddy-18, 2026-09-01), later deleted in `0a1e3f8`. Still in the history of the **public** `developer/main` branch (also visible through `775da2c`). | `DATABASE_URL` points to `localhost:5432/maad_fashions`, a developer laptop, so **no hosted database password was published**. `JWT_SECRET` (30 characters) **is published** and must be treated as compromised. |
| Same file on `origin` (this repository) | Not present on any `origin` branch. | Clean. |
| Other secrets (Cloudinary, Resend, Redis, AWS-style keys, `cloudinary://` URLs, `re_…` keys) | Searched in every commit of every branch. | None found. |
| `backend/.env.example`, test files | Placeholders only (`HOST`, `PASSWORD`, `internal.example`). | Not secrets. |

The current local secrets are **different** from the leaked ones (compared by SHA-256 hash only; no value was displayed).

### 5.2 Current files

- `.env`, `backend/.env` and `backend/.env.local` are git-ignored and untracked.
- `backend/.local-dev-credentials.json` and `backend/super-admin-setup.local` are local-only and untracked.
- No script logs `DATABASE_URL`, `JWT_SECRET`, `REDIS_URL`, `RESEND_API_KEY` or `CLOUDINARY_API_SECRET`. `scripts/local-env.cjs` never prints secrets. `scripts/bootstrap-super-admin.cjs` prints a one-time setup link by design (valid 30 minutes, single use).
- The deployment documents contain placeholders only.

### 5.3 What the leaked `JWT_SECRET` means

Anyone holding it can sign tokens that a backend using the **same** secret accepts, including staff tokens. The new backend re-checks every token against the database (`isActive`, `tokenVersion`, current role), but it still trusts any token signed with its own secret. So:

- **The new deployment must use a newly generated `JWT_SECRET`.** Never the leaked value.
- **If an old backend (Railway or Netlify Function) is still running with the leaked value, it is exposed now.** Find out whether it is running, and stop it or change its secret as soon as the owner can (§9, step R1). That backend has no role re-checks.

---

## 6. Migration inventory

### 6.1 All 16 migrations, in order

| # | Migration | On previous developer's `main` | Kind |
|---|---|---|---|
| 1 | `20260826172520_init` | identical | creates the original schema |
| 2 | `20260827163457_add_user_phone` | identical | add column |
| 3 | `20260902065637_add_password_reset_fields` | identical | add columns |
| 4 | `20260911085147_add_product_subcategory` | identical | add column |
| 5 | `20260914133643_add_cloudinary_public_id` | identical | add columns |
| 6 | `20260917130936_add_carousel_images` | identical | add table |
| 7 | `20260918062719_make_product_video_optional` | identical | relax constraint |
| 8 | `20260924083508_add_style_stories` | identical | add table |
| 9 | `20261001110152_add_large_collection_images` | identical | add table |
| 10 | `20261005090521_add_contact_messages` | identical | add table |
| 11 | `20261202085241_add_order_item_size` | **new** | add nullable column |
| 12 | `20261202100014_add_rbac_audit_and_login_history` | **new** | enum values, columns, 2 tables, trigger |
| 13 | `20261203003000_add_inventory_categories_settings` | **new** | enum, column, 3 tables, checks, seed rows |
| 14 | `20261203100000_add_wishlist_addresses_telugu_name_order_idempotency` | **new** | columns, 2 tables, unique index, checks |
| 15 | `20261203110000_separate_password_reset_token` | **new** | 2 nullable columns, unique index |
| 16 | `20261203120000_add_product_sizes` | **new** | column + update of every product |

Also confirmed from history:

- Every migration that ever existed on any branch is still present. None was renamed or removed.
- No `migration.sql` was edited after it was committed. Applied checksums should still match.
- Migrations 11–16 are all dated after migration 10. There is no out-of-order risk.
- Local status: `maad_local` and `maad_local_test` report "Database schema is up to date" (16 of 16).

### 6.2 What is known and unknown about production

| Statement | Status |
|---|---|
| Production was built from the previous developer's code, which has exactly migrations 1–10 | STRONG LEAD |
| Production has migrations 1–10 applied, and nothing else | **UNKNOWN**. It must be checked read-only in `_prisma_migrations` (§8.2). |
| Production has a `_prisma_migrations` table at all | **UNKNOWN**. If the schema was created with `prisma db push`, there is no history and `migrate deploy` will refuse (error P3005). It would then need a baseline. |
| Production has a failed or half-applied migration | **UNKNOWN**. A row with `finished_at` empty blocks `migrate deploy`. |
| The new backend needs all 16 | **CONFIRMED**. It reads `User.isActive`, `User.tokenVersion`, `Product.sizes` and more. Against a 10-migration database, sign-in and checkout fail. |

### 6.3 Is each new migration destructive?

None of migrations 11–16 contains `DROP`, `DELETE` or `TRUNCATE`, or changes a column type. Points to check before running them on real data:

| Migration | Changes to existing rows or constraints | Can it fail on real data? |
|---|---|---|
| 11 `add_order_item_size` | Existing order items get `size = NULL`. | No. |
| 12 `add_rbac_…` | Adds 6 values to enum `UserRole`. Existing users get `isActive = true` and `tokenVersion = 0`. Adds a trigger that allows at most one `SUPER_ADMIN`. | `ALTER TYPE … ADD VALUE` needs **PostgreSQL 12 or newer** inside a migration. Check the server version first. Existing `ADMIN` accounts stay `ADMIN`. A Super Admin must be bootstrapped afterwards (`RENDER_DEPLOYMENT.md` §14). |
| 13 `add_inventory_categories_settings` | Every product gets `lowStockThreshold = 5`. Inserts the 4 categories (Dresses, Sarees, Kids Wear, Customised) and one settings row, skipping any that already exist. | No; new checks apply only to new tables or columns. **Check:** products whose `category` is not one of those 4 names stay visible, but have no category row to manage. |
| 14 `add_wishlist_…` | New nullable `Order.idempotencyKey` and `Product.teluguName`. The unique index on `(userId, idempotencyKey)` covers only new values. | No. |
| 15 `separate_password_reset_token` | Two nullable columns. Old setup or reset columns are untouched. | No. |
| 16 `add_product_sizes` | **Sets `sizes = S, M, L, XL` on every existing product.** This matches what every product page showed before. The owner then edits products that have no sizes. | No. It is a data change, so it must be in the backup taken just before. |

Compatibility while switching: these migrations only add things, so the **old** backend code keeps working on a migrated database. This is useful if the switch must be rolled back without restoring.

---

## 7. Backup plan (not executed; each run needs approval)

### 7.1 Provider-native backups

When the provider is known, find out from its dashboard and documentation:

- whether automatic daily backups are on, and for how many days they are kept;
- whether point-in-time recovery (PITR) is available on the current plan;
- how a backup is restored: into a **new** database (preferred) or over the existing one (avoid);
- whether a backup can be downloaded.

A provider snapshot alone is not enough before a migration. **Also take the manual backup below.** It is portable, and you control it.

### 7.2 Manual backup with `pg_dump`

**Permissions:** a role that can `SELECT` every table in the `public` schema, plus `_prisma_migrations` and the sequences. Prefer a dedicated **read-only** role created in the provider console. Use the provider's **direct** (non-pooled) connection.

**Tools:** `pg_dump` / `pg_restore` with a **major version equal to or newer than the server's** (a PostgreSQL 17 client works for servers 12–17).

**Format:** custom format (`.dump`). It is compressed, needs `pg_restore`, and can restore individual tables.

The URL is never typed into a command line that lands in shell history, and never pasted into chat. Store it in a password manager, then load it into the current terminal only:

```bash
# Bash (macOS/Linux/Git Bash). Paste when prompted; nothing is echoed.
read -rs PROD_DATABASE_URL && export PROD_DATABASE_URL

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
pg_dump --format=custom --no-owner --no-privileges \
  --file "maad-prod-$STAMP.dump" "$PROD_DATABASE_URL"

pg_restore --list "maad-prod-$STAMP.dump" > "maad-prod-$STAMP.toc.txt"   # proves the file is readable
sha256sum "maad-prod-$STAMP.dump" > "maad-prod-$STAMP.dump.sha256"

unset PROD_DATABASE_URL
```

```powershell
# PowerShell
$secure = Read-Host "Production DATABASE_URL" -AsSecureString
$env:PROD_DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
$stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
pg_dump --format=custom --no-owner --no-privileges --file "maad-prod-$stamp.dump" $env:PROD_DATABASE_URL
pg_restore --list "maad-prod-$stamp.dump" | Out-File "maad-prod-$stamp.toc.txt"
Get-FileHash "maad-prod-$stamp.dump" -Algorithm SHA256 | Format-List
Remove-Item Env:PROD_DATABASE_URL
```

If the provider requires TLS, the URL ends in `?sslmode=require`.

### 7.3 Encryption, storage and retention

- The dump contains customer names, e-mails, phone numbers, addresses and orders. **Encrypt it before it leaves the machine**, for example `gpg --symmetric --cipher-algo AES256 maad-prod-<stamp>.dump`, or `age`. Keep the passphrase in the password manager, never next to the file.
- **Never** store backups in Git, in the project folder, in chat or in e-mail.
- Store two encrypted copies: one in private cloud storage owned by the business (with versioning), and one offline (an encrypted external drive).
- Keep the `.sha256` and `.toc.txt` files with the backup. The table list contains no customer data.
- Retention, to be confirmed by the owner: the backup taken right before each migration until the release has run stably for 30 days, plus monthly backups for 12 months. Delete expired copies securely.
- File names carry the UTC timestamp (`maad-prod-20261210T183000Z.dump`).

### 7.4 Checking the backup's integrity

1. `sha256sum -c maad-prod-<stamp>.dump.sha256` (or `Get-FileHash`) matches.
2. `pg_restore --list` reads the whole file without errors. The table of contents lists every table, `_prisma_migrations` and the sequences.
3. A real restore (§8) succeeds. **A backup is only "verified" after a successful test restore.**

---

## 8. Restore and rehearsal plan (not executed)

### 8.1 Restore into an isolated database

Use a **new, temporary** PostgreSQL. It must not be production, and must not be any existing container on this machine. `maad-local-postgres`, `maad-dev-postgres`, `maad-restore-test-pg`, `maad-test-pg` and `payroll-postgres` must not be used. Use the same major version as production.

```bash
docker run -d --name maad-restore-check -p 127.0.0.1:5440:5432 \
  -e POSTGRES_PASSWORD=<a-new-local-only-password> postgres:<production-major-version>
createdb -h 127.0.0.1 -p 5440 -U postgres maad_restore
pg_restore --no-owner --no-privileges --exit-on-error \
  -h 127.0.0.1 -p 5440 -U postgres -d maad_restore maad-prod-<stamp>.dump
```

### 8.2 Verify the restored copy

Run these against the **restored copy only**:

1. **Tables, rows:** `SELECT relname, n_live_tup FROM pg_stat_user_tables ORDER BY 1;` and exact `count(*)` for `User`, `Product`, `Order`, `OrderItem`, `Payment`, `CustomOrder`, `ContactMessage`, `ProductImage`, `StyleStory`. Compare with counts taken at backup time with the read-only role (that read needs approval, §11).
2. **Indexes and constraints:** compare `SELECT count(*) FROM pg_indexes WHERE schemaname='public';` and the list from `pg_constraint` with the source.
3. **Migration history:** `SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at;` Expect exactly migrations 1–10, all finished, with checksums matching the files in this repository.
4. **Relationships:** no `OrderItem` without its `Order` or `Product`, no `Order` without its `User`, no `ProductImage` without its `Product`. Use the orphan queries from `backend/test/db/functional-verification.db-spec.ts` (section "database consistency").
5. **Prisma's view:** with `DATABASE_URL` pointing at the restored copy, run `npx prisma migrate status`. Expect "6 migrations have not yet been applied".
6. **Pre-migration data checks:**
   - product `category` values outside the 4 known names;
   - negative `stock`;
   - case-insensitive duplicate e-mails;
   - any existing `ADMIN` accounts (who they are).

### 8.3 Rehearse the migration on the restored copy

```bash
# DATABASE_URL points at the restored copy only (127.0.0.1:5440/maad_restore)
npm run db:migrate:deploy -- --confirm-database=maad_restore --backup-verified
npm run db:migrate:status   # expect: up to date, 16 migrations
```

`db:migrate:deploy` (`backend/scripts/migrate-deploy.cjs`) is the only command that applies migrations. The app's `start` and `start:prod` never migrate, and a unit test (`src/deployment-config.spec.ts`) enforces that. It refuses to run unless the typed name matches the database in `DATABASE_URL` and `--backup-verified` is given.

Then confirm the new application can read the data:

- start the backend against the restored copy (local, `NODE_ENV=development`, `MAIL_PROVIDER=log`, no real e-mail);
- `/health/ready` returns 200;
- `GET /products` lists the real products;
- an existing customer can sign in, and sees their order history;
- the admin order list opens;
- every product now shows S, M, L, XL.

Record how long `migrate deploy` took; that is the expected maintenance window. Delete the temporary container and the decrypted dump afterwards.

### 8.4 Post-migration verification

Run [`docs/sql/post-migration-checks.sql`](sql/post-migration-checks.sql) with `psql` in a read-only session (`SET default_transaction_read_only = on;`). Every statement only reads. These queries were checked against the local test database on 2026-12-04.

1. **Before** the migration, run section 2 (row counts) and keep the numbers.
2. **After** it, run the whole file and expect:
   - 16 finished migrations, and no unfinished or rolled-back rows;
   - the same row counts as before;
   - the seven new tables, and the `User_protect_super_admin` trigger;
   - every product with sizes `S, M, L, XL` and `lowStockThreshold` 5;
   - the 4 categories, and exactly 1 `StoreSettings` row;
   - zero orphans.
3. Section 5 lists product categories with no `Category` row. They stay visible to customers but can't be managed. Decide with the owner whether to add them as categories.

Do this first on the restored copy (§8.3), then on production right after the real migration.

### 8.5 Recovery and rollback strategy

- **Before production migration:** a fresh encrypted backup from §7, taken minutes before, with its checksum and table of contents verified. Storefront ordering paused (Store Settings → accepting orders off) during the window.
- **If `migrate deploy` fails part-way:** stop. Do not re-run commands or "fix" by hand. Prisma records the failed migration, and further deploys refuse until it is resolved.
- **Preferred rollback:** restore the pre-migration backup into a **new** database (or a provider PITR branch from just before the window), verify it as in §8.2, and point the old backend at it. Do not overwrite the original database until the restored copy is verified.
- **Hand rollback SQL** exists only for some migrations (`docs/DATABASE_SETUP.md`). Use it only for a migration that finished but must be undone, and only after a backup.
- **Application rollback without a database rollback** is possible because migrations 11–16 only add things (§6.3): the previous backend still runs on the migrated schema.

---

## 9. Data that must be preserved

Tables that already exist in production (created by migrations 1–10):

| Data | Table(s) | Depends on | Delete behaviour to know about |
|---|---|---|---|
| Customers and staff accounts | `User` (role `CUSTOMER` / `ADMIN`) | — | Deleting a user is blocked while they have orders or custom orders. It removes their style stories. |
| Products | `Product`, `ProductImage`, `ProductVideo` | — | Deleting a product removes its images and videos. It is blocked while order items reference it. |
| Product media files | Cloudinary (URLs and `publicId` columns in the database) | Cloudinary account | **Not inside the database backup.** The Cloudinary account must be kept, or its media exported separately. |
| Orders | `Order`, `OrderItem`, `Payment` | `User`, `Product` | Deleting an order removes its items and payment. Shipping name, phone and address are stored on `Order`. |
| Custom orders | `CustomOrder`, `CustomOrderImage` | `User` | Images are removed with the request. |
| Style stories | `StyleStory` | `User`, `Product` | Removed with their user or product. |
| Contact messages | `ContactMessage` | — | Standalone. |
| Storefront content | `Stall`, `CarouselImage`, `LargeCollectionImage` | — | Standalone (media on Cloudinary). |
| Migration history | `_prisma_migrations` | — | Must never be edited by hand without a backup. |

Tables and columns created by migrations 11–16. They **do not exist in production yet**; after migration they hold new data that later backups must include:

| Data | Table(s) / column(s) | Depends on |
|---|---|---|
| Product sizes | `Product.sizes` | — |
| Order line size | `OrderItem.size` | — |
| Categories | `Category` | — (products refer to it by name) |
| Inventory ledger | `StockMovement` | `Product` (cascade), `User` (actor, set null) |
| Saved addresses | `CustomerAddress` | `User` (cascade) |
| Wishlists | `WishlistItem` | `User`, `Product` (cascade) |
| Roles and permissions | `User.role` (new values), `User.permissions`, `User.isActive`, `User.tokenVersion` | — |
| Audit log | `AdminActivityLog` | `User` (actor, set null) |
| Login history | `LoginEvent` | `User` (set null) |
| Store settings | `StoreSettings` (single row) | — |

These relationships were read from `backend/prisma/schema.prisma` and checked on the local test database only. No production data was queried.

---

## 10. Credential rotation plan (not executed; needs approval)

### 10.1 What to rotate

| Credential | Why | Where it is used |
|---|---|---|
| `JWT_SECRET` | Leaked in public Git history (§5). | Every backend instance. |
| PostgreSQL production password (or the whole role) | Not found in Git. The previous developer's deployments (Railway / Netlify) had it, and access must move to the owner. | Old backend hosts; the new Render `maad-api`; migration and backup sessions. |
| Cloudinary API key and secret | Not found in Git. The previous developer's deployments had them. | Backend only (`CLOUDINARY_*`). |
| Netlify / Railway environment variables of the old deployment | They hold the old values above. | Old hosts. |
| New credentials only (`RESEND_API_KEY`, Render Redis URL) | Never existed before. Create them fresh; nothing to rotate. | New `maad-api`. |

### 10.2 Safe order

- **R1. Contain the leaked `JWT_SECRET` (urgent, independent of the launch).** Find out whether an old backend is still running. If it is, set a new random `JWT_SECRET` on it (everyone there is signed out), or stop it. Never reuse the leaked value anywhere.
- **R2. Back up** (§7), so a credential mistake cannot lose data.
- **R3. Create the new database credential without removing the old one.** In the provider console, add a new role (or a new password on a new role) with the same privileges. Both work during the switch, so there is no downtime.
- **R4. Set the new credential on the new backend only.** Set Render `maad-api` → `DATABASE_URL` (new role) together with a newly generated `JWT_SECRET` (at least 48 random bytes, `openssl rand -base64 48`). Deploy, then verify:
  - `/health/ready` returns 200;
  - a staff sign-in works;
  - a test order works;
  - `/admin/login-history` records the sign-in.
- **R5. Revoke the old credential.** Drop or disable the old database role, or change its password. This also cuts off any forgotten old deployment. Check that the new backend still reports ready.
- **R6. Rotate Cloudinary.** Create a new API key, set it on `maad-api`, verify an image upload from the admin, then delete the old key.
- **R7. Clean up old hosts.** Delete the old environment variables from Railway and Netlify, or delete those services, once nothing depends on them.

### 10.3 Effects and safeguards

- **Sessions:** a new `JWT_SECRET` signs everyone out of that backend (otherwise staff tokens are valid for 12 hours and customer tokens for 7 days; old backends may use other lengths). Customers simply sign in again. Do it at launch, when there are no sessions on the new backend anyway.
- **Downtime:** R3–R5 keep the old and new credentials valid at the same time, so the app never loses its database.
- **Verification:** each step has a check (R4, R5). If a check fails, put back the previous value on Render and redeploy; the old credential still works until R5.
- **Keeping secrets out of Git and logs:**
  - set values only in the provider and Render dashboards;
  - keep `.env*` files git-ignored (they are);
  - never paste values into chat, issues or documents;
  - the backend never logs secrets, and refuses `MAIL_PROVIDER=log` in production;
  - generate new values; do not copy them between environments.

---

## 11. Production migration prerequisites

All of these must be true before `prisma migrate deploy` runs against production:

1. [ ] Provider identified and recorded (§2, §4).
2. [ ] The owner can sign in to the provider dashboard, and the database is in an account the business controls.
3. [ ] PostgreSQL server version known (12 or newer for migration 12).
4. [ ] A read-only role exists, used for every check.
5. [ ] Read-only check of `_prisma_migrations`: exactly migrations 1–10, all finished, checksums match. If not, **stop** and plan separately (baseline, failed migration, or unknown migrations).
6. [ ] Encrypted backup taken and checksum recorded (§7).
7. [ ] Backup restored into an isolated database and verified (§8.2).
8. [ ] Migration rehearsed on the restored copy, and the new backend reads it correctly (§8.3).
9. [ ] Leaked `JWT_SECRET` contained (§10, R1).
10. [ ] Maintenance window agreed, ordering paused, fresh backup taken just before.
11. [ ] Migration run **once** with `npm run db:migrate:deploy -- --confirm-database=<name> --backup-verified`, using the direct (non-pooled) URL. (`start` / `start:prod` no longer migrate.)
12. [ ] `docs/sql/post-migration-checks.sql` gives the expected results (§8.4).
13. [ ] After migration: `migrate status` up to date; Super Admin bootstrapped; owner reviews product sizes.

---

## 12. Approval required

Each of these needs a **separate, explicit approval** from the owner. None has been done:

- Connecting to the production database for any query, even read-only.
- Creating a read-only (or any) database role.
- Taking, downloading, restoring or deleting a production backup.
- Running any migration against production, or the rehearsal on a restored copy of production data.
- Rotating or revoking any credential (database, `JWT_SECRET`, Cloudinary), on any host.
- Stopping, restarting or changing the old Railway / Netlify deployments.
- Changing Render environment variables, deploying, or changing DNS.
- Bootstrapping the production Super Admin.

---

## 13. Connection security (TLS) and the `pg` driver

- The app connects through `@prisma/adapter-pg`, which uses `pg` 8.23. In this version, `sslmode=require`, `prefer` and `verify-ca` all mean **full verification**: the certificate and the host name are checked. `pg` 9 will change this to the libpq meaning.
- Prisma's **migration command** uses libpq meanings: `require` encrypts but does **not** check the certificate. So with the same URL, a migration can succeed while the app refuses to connect (certificate error). That happens when the provider uses a private certificate authority.
- **Correct setting:** `sslmode=verify-full`. For a private certificate authority, also add `sslrootcert=<path to the provider's CA file>`. On Render, upload the CA as a Secret File.
- **Never** fix a certificate error with `sslmode=no-verify`, `uselibpqcompat=true&sslmode=require` (without a CA), or `sslaccept=accept_invalid_certs`. In production the API refuses to start with these (`src/prisma/database-url.ts`). Error messages never include the URL.
- A provider's private-network URL without TLS (for example a database in the same Render region) is allowed.
- **Staging test**, once the provider is known: deploy with the real URL format and check that `/health/ready` shows `database: up` and the log has no certificate warning. Also run `npm run db:migrate:status` from the same environment. Both must succeed before the production window.

Related documents: `RENDER_DEPLOYMENT.md` (§7 database, §15 backups), `DATABASE_SETUP.md` (migrations and rollback SQL), `SECURITY_AUDIT.md`.
