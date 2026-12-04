# MAAD Fashions: production launch plan

Status on 2026-12-04, branch `feature/maad-vue-backend-migration`. GitHub has `c9f6dab`; the local commits `c96efe9` and `fde6a3c` are **not pushed**, and the round in §2.3 is **not committed yet**. This is the overview. The details are in:

- [`RENDER_DEPLOYMENT.md`](RENDER_DEPLOYMENT.md): step-by-step hosting, environment variables, domains and DNS;
- [`PRODUCTION_DATABASE_SAFETY.md`](PRODUCTION_DATABASE_SAFETY.md): database identification, backup, restore, migration and credential rotation;
- [`sql/post-migration-checks.sql`](sql/post-migration-checks.sql): read-only checks before and after the migration.

**Nothing in production has been changed.** No deploy, DNS change, database connection, migration, backup or credential change has happened. Each of those needs the owner's separate approval.

## Words used in this plan

| Word | Meaning |
|---|---|
| Frontend | The website customers see (Vue). |
| Backend / API | The server that handles sign-in, products, orders and admin work (NestJS). |
| PostgreSQL / database | Stores customers, products and orders. |
| Migration | A controlled change to the database structure. This project has 16; production probably has the first 10. |
| Redis | A fast temporary store. Here it only keeps the "too many attempts" counters. |
| Railway, Netlify, Render | Companies that host applications. The old backend was on Railway; the old site is on Netlify; Render is the proposed new host. |
| DNS | Settings at GoDaddy that connect `maadfashions.com` to a host. |
| JWT secret | The server's private key for signing sign-in tokens. Whoever has it can create valid sign-ins. |
| Staging | A private test copy of the site, used before production. |

## 1. Status board

| Area | Status |
|---|---|
| Code: startup never migrates; production refuses missing e-mail, Cloudinary or unsafe database TLS settings; readiness cache | **COMPLETE**: local commit `c96efe9`, not pushed |
| Admin Orders loads page by page, with server-side filters and counts | **COMPLETE**: local commit `fde6a3c`, not pushed |
| Custom-order status rules, staff sessions of 12 hours with "log out everywhere", `effect` 3.22.6 security fix | **COMPLETE** and tested locally; **NEEDS MY APPROVAL** to commit (§2.3) |
| Pushing the local commits to GitHub | **NEEDS MY APPROVAL** |
| Customer, admin and security features | **COMPLETE** locally (Parts 2 and 3, re-tested in this round) |
| Live site and old Railway backend (public view only) | Checked from outside, §5.0. Account access **NOT VERIFIED** |
| Production database provider and owner access | **NEEDS MY ACTION**: dashboard checks, §5 |
| Old backend with the leaked `JWT_SECRET` | **NEEDS MY ACTION** (check), then **NEEDS MY APPROVAL** (rotate or stop), §6 |
| Backup and restore of production | **NEEDS MY APPROVAL**. Not verified. |
| Production migrations 11–16 | **BLOCKED** until backup and rehearsal |
| Render staging and production services | **NEEDS MY APPROVAL** |
| Real e-mail (Resend), real Cloudinary uploads, `TRUST_PROXY_HOPS` | **NOT VERIFIED**. Needs staging. |
| GoDaddy DNS | **NEEDS MY APPROVAL**. Last step. |

## 2. Code fixes

Production was not touched by any of these: no deploy, push, database connection, migration or DNS change. All tests ran on the local `maad-local` stack only.

### 2.1 Fail-safe startup and configuration (commit `c96efe9`, 19 files)

| Fix | Files |
|---|---|
| `start` and `start:prod` no longer run migrations. Migrations only through `npm run db:migrate:deploy -- --confirm-database=<name> --backup-verified`, which refuses a mismatched name or a missing backup statement. | `backend/package.json`, `backend/scripts/migrate-deploy.cjs`, `backend/src/deployment-config.spec.ts` |
| Production refuses to start when `MAIL_PROVIDER` is unset (no more silent "no e-mail"). The Resend key format and the sender address are checked (no test domains, no header injection). The active provider is logged at startup. | `backend/src/mail/mail.service.ts` (+ spec) |
| Production refuses to start without well-formed Cloudinary settings, naming the variable but never its value. Elsewhere, uploads fail with a clear 503 instead of a provider error. Existing media and URLs are untouched; nothing deletes Cloudinary assets. | `backend/src/products/cloudinary.service.ts` (+ spec) |
| Production refuses `DATABASE_URL` options that switch certificate checks off (`sslmode=no-verify`, unverified libpq modes, `sslaccept=accept_invalid_certs`). | `backend/src/prisma/database-url.ts` (+ spec), `prisma.service.ts` |
| `/health/ready` reuses dependency results for 5 seconds and shares one check between simultaneous requests. `/health/live` still touches nothing. | `backend/src/health/health.service.ts` (+ spec) |
| A database test compared the dashboard's **active** product count with **all** products. It is fixed to match the dashboard's definition. Test only; there was no product bug. | `backend/test/db/rbac.db-spec.ts` |

### 2.2 Admin Orders page by page (commit `fde6a3c`, 6 files)

| Change | Files |
|---|---|
| The Orders page asks for 20 orders at a time instead of every order. Search (after a short pause in typing), the status filter and the new payment filter (paid, failed, pending) run on the server. | `src/pages/Admin/Orders.vue`, `src/services/adminPortal.js` |
| `GET /orders?page=…` also returns `statusCounts`, so the summary cards show store-wide totals even while a filter is on. | `backend/src/orders/orders.service.ts` |
| Tests | `backend/src/orders/orders.pagination.spec.ts`, `backend/src/common/list-endpoints.http.spec.ts`, `src/services/pagination.test.js` |

### 2.3 Approved on 2026-12-04, done, **not committed yet**

| Change (your decision) | Files |
|---|---|
| **Custom-order status rules (B).** Orders move only forward: New → Reviewing → Approved → In Progress → Completed. Cancelled is allowed from any step before Completed. **Completed and Cancelled are final; reopening is refused.** The server enforces it (400 with a clear message); if two admins change the same order at once, the second gets 409 "reload and try again". The admin page only offers the allowed next steps and locks the dropdown on final orders. "Reviewing" now has its own label, filter and colour. | `backend/src/custom-orders/custom-orders.service.ts` (+ spec), `src/pages/Admin/Custom Orders.vue`, `src/services/adminPortal.js` (+ test) |
| **`effect` 3.22.6 (C).** Dependency override that removes the 3 high advisories from the Prisma build tool. `npm audit --omit=dev`: 0 vulnerabilities. | `backend/package.json`, `backend/package-lock.json` |
| **Sessions (D).** Staff (admin, manager, Super Admin) sign-ins last **12 hours**; customer sign-ins still last **7 days**. New `POST /auth/logout`: for staff it ends the session **on every device** (token version +1); for customers it only signs out this browser. The admin Log out button calls it. | `backend/src/auth/auth.service.ts`, `auth.controller.ts` (+ spec), `src/services/auth.js` (+ test), `src/components/admin/AdminLayout.vue`, `AdminSidebar.vue` |
| End-to-end database tests for both rules with real tokens | `backend/test/db/functional-verification.db-spec.ts` |
| Documentation | `docs/API_DOCUMENTATION.md`, `docs/PRODUCTION_DATABASE_SAFETY.md`, this file |

Effect on existing users when this is deployed: staff who are signed in with an older 7-day token keep it until it expires or they log out; new staff sign-ins get 12 hours. Customers notice nothing. No database change is needed.

## 3. Tests and results (2026-12-04, local only)

Latest run, with all of §2.1–2.3 in place:

| Check | Result |
|---|---|
| Backend unit tests (Jest) | 561 passed, 0 failed. The first full run had 3 sign-in tests time out (password hashing while the computer was very busy); the rerun passed all 561 with no code change. |
| Backend database tests (`maad_local_test`) | 117 passed, 0 failed |
| Backend type check (including tests) | Passed |
| `npm audit --omit=dev` (backend) | 0 vulnerabilities |
| Frontend unit tests | 223 passed, 0 failed |
| Frontend lint and production build (`VITE_API_URL=https://api.maadfashions.com`) | Passed |
| Backend lint on changed files | 0 new errors (24 older errors in those files, unchanged) |
| Browser: Admin Orders pages, filters, search, cards, status change, 375 and 768 px | 18 of 18 checks passed |
| Browser: custom-order steps and locked final status, API refuses reopening, 12-hour staff token, log out on one device ends the other | 17 of 17 checks passed |

Earlier results for §2.1 only:

| Check | Result |
|---|---|
| Live servers (dev and production mode, with and without Redis) | 14 of 14 checks passed: rate limiting in memory and in Redis, Redis outage fails closed with 503, spoofed client IP ignored, security headers |
| Production-mode startup with a bad Cloudinary key, then without `MAIL_PROVIDER` | Refused to start both times, with a clear message and no secret value |
| Readiness cache with real Redis | 30 quick calls opened about one Redis connection (previously one per call) |
| Guarded migration command | Refused without flags; with flags it ran on `maad_local_test` only ("No pending migrations") |
| Post-migration SQL | All queries run, read-only, on `maad_local_test` |

## 4. Findings by severity

| Severity | Finding | Status |
|---|---|---|
| Critical | Production database provider and account owner unknown. Launch cannot proceed without access. | NEEDS MY ACTION |
| Critical | `JWT_SECRET` is public in the old developer repository. An old backend may still use it. | NEEDS MY ACTION, then NEEDS MY APPROVAL |
| High | Migrations 11–16 are not applied in production; the new backend needs them. | BLOCKED (backup first) |
| High | No verified production backup exists. | NEEDS MY APPROVAL |
| High | If the old Railway service deploys from `feature/maad-vue-backend-migration`, its old start command would migrate production on a deploy. Branches `main` have only migrations 1–10. | NEEDS MY ACTION (§5, check 1) |
| Medium | `TRUST_PROXY_HOPS` must be measured on staging. A wrong value breaks rate limiting. | NOT VERIFIED |
| Medium | Real e-mail delivery and Cloudinary uploads have never been tested with real accounts. | NOT VERIFIED |
| High | The live site `maad-fashions.netlify.app` uses an old Railway backend that runs old code (§5.0). Who owns that Railway account is unknown. | NEEDS MY ACTION (§5) |
| Medium | 3 high advisories in `effect` ≤ 3.22, pulled in by the Prisma CLI (`@prisma/config`). | COMPLETE (§2.3, override to 3.22.6; not committed yet) |
| Medium | Admin Orders page loaded every order at once. | COMPLETE (`fde6a3c`) |
| Low | Sign-in lasted 7 days for everyone and there was no server-side "log out". | COMPLETE (§2.3): staff 12 hours with log out on all devices; customers 7 days |
| Low | Custom-order status could move freely (for example from completed back to pending). | COMPLETE (§2.3): forward only; Completed and Cancelled final |
| Low | `razorpay` is installed but unused: checkout is cash on delivery only. | Informational; can be removed later |
| Low | Local test data contains broken image URLs (old localhost uploads). | Local only |
| Informational | `backend/netlify.toml` and the Netlify Function from the old setup remain. | See §5 |

## 5. Dashboard checks: one at a time

### 5.0 What the public addresses show (checked from outside on 2026-12-04, read-only)

| Address | What it shows |
|---|---|
| `maad-fashions.netlify.app` (the live site) | Calls the backend `maad-fashions-production.up.railway.app` (Railway, Singapore region). |
| That Railway backend | Runs the **old** code: its home page says "Hello World!", it sends an `X-Powered-By` header, and `/health/live` does not exist. It does **not** run this branch. |
| Public lists on it (products, carousel, collections, style stories) | All empty. This does **not** prove there are no customers or orders: those are private and were not checked. |
| `maadfashions.com` | Parked at GoDaddy. No `api` record. |

Not known from outside: who owns the Railway account, where the database is hosted, and whether it holds customer data. Only the dashboard checks below can answer that.

**Hosting recommendation:**

- **A. Keep Railway (backend and database) + Netlify (site)**, if the Railway account is yours or is transferred to you. The data stays where it is and needs no move.
- **C. Start fresh in your own accounts** (Render, as in [`RENDER_DEPLOYMENT.md`](RENDER_DEPLOYMENT.md)), if the Railway account is not yours and cannot be transferred. Any real data must first come out as a backup from whoever owns it.

The choice waits for your Railway check.

### 5.1 The checks

Do these yourself, in this order. Only read and report; do not click Save, Redeploy, Delete or Disconnect. **Never** send a value of any password, key, token or URL. Report only "yes / no / unsure" and names.

1. **Railway → your project → the backend service → Settings → Source.** Report the **repository** name and the **branch**. If the branch is `feature/maad-vue-backend-migration`, tell me immediately (finding "High" above).
2. **Railway → the same service → top of the page.** Is it Active / Online, Crashed or Removed? Is there a public domain under **Settings → Networking**? Report yes or no.
3. **Railway → the project canvas.** Is there a separate tile with the PostgreSQL elephant icon? Report yes or no.
4. **Railway → backend service → Variables.** Are the names `DATABASE_URL` and `JWT_SECRET` listed? Names only. Do not click the eye icon.
5. **Railway → backend service → Deployments.** Report the date of the top (latest) deployment.
6. **Netlify → Sites.** How many sites are there? For `maad-fashions`: open **Site configuration → Build & deploy** and report the **Base directory**, the **Production branch**, and whether builds are active or stopped.
7. **Netlify → that site → Logs & metrics → Functions**. Is a function named `api` listed? Yes or no.
8. **Netlify → Site configuration → Environment variables.** Are `JWT_SECRET` and `DATABASE_URL` listed? Names only.
9. **GitHub → `rahul955099/MAAD-Fashions` → Settings → GitHub Apps** (under Integrations). Are Netlify and Railway listed?

What the answers decide:

- **Railway PostgreSQL tile, plus `DATABASE_URL` on the backend:** the database is probably on Railway. I then confirm it with you, without seeing the URL.
- **Old backend Active with `JWT_SECRET`:** §6 step R1 becomes urgent.
- **No access to Railway:** ask the previous developer to transfer ownership, or to provide a backup.

**Preventing unintended deploys** (each needs your approval): set Railway's watched branch away from this branch, or pause the service. For Netlify, build only `main` and keep "branch deploys" off. Render services are created with **Auto-Deploy off** ([`RENDER_DEPLOYMENT.md`](RENDER_DEPLOYMENT.md) §4).

## 6. JWT secret rotation (prepared, not done)

**Why:** anyone with the leaked value can create sign-ins that a backend using the same value accepts, including admin sign-ins on the old backend, which has no role re-checks.

**How to tell whether the old backend still uses it.** Use the dashboard only (§5 checks 2, 4, 7, 8). If an old backend is running and has a `JWT_SECRET` variable that has not been changed since September 2026, assume it is the leaked value. Do **not** test it by creating a token with the leaked value: that would mean using a leaked credential against a live system.

**Steps, each after approval:**

1. **Generate a new value on your own computer.** It goes straight to the clipboard and never appears on screen:
   ```powershell
   node -e "process.stdout.write(require('crypto').randomBytes(48).toString('base64url'))" | Set-Clipboard
   ```
   That gives 64 characters (the app requires at least 32).
2. **Old backend (R1):** paste the new value into Railway → Variables → `JWT_SECRET`, or stop the service if nothing needs it. Railway redeploys once you apply the variable change. That redeploy runs the old start command, which re-applies migrations 1–10: no change if production already has them. Do check 1 of §5 first.
3. Copy something harmless to clear the clipboard. Never save the value in a file, chat, ticket or screenshot.
4. **New backend:** generate a **different** value and set it on Render `maad-api` before its first production start.
5. Verify by behaviour, not by looking at the value: sign-in works, and old sign-ins on that backend are rejected.

**Effect on sessions:** every customer and admin signed in to that backend is signed out once and signs in again. Accounts, orders, wishlists and saved addresses are not affected. Do it at a quiet time.

## 7. Launch sequence (each stage has an approval gate)

| Stage | What happens | Gate |
|---|---|---|
| 0 | Dashboard checks (§5) | Your action |
| 1 | Contain the leaked JWT secret on any old backend (§6) | Approval |
| 2 | **Render staging:** `maad-api-staging` and `maad-web-staging` on Render's own `onrender.com` addresses, with a **separate empty staging database** (never production data) and the staging Redis. Use `MAIL_PROVIDER=resend` with mail sent only to your own address, and a separate Cloudinary folder or account. Measure `TRUST_PROXY_HOPS` ([`RENDER_DEPLOYMENT.md`](RENDER_DEPLOYMENT.md) §11.2), and test e-mail, upload, sign-in, checkout and admin. | Approval (creates paid services) |
| 3 | Production backup, encrypted; restore and migration rehearsal on a local copy; post-migration checks ([`PRODUCTION_DATABASE_SAFETY.md`](PRODUCTION_DATABASE_SAFETY.md) §7–8) | Approval + secure access set up by you |
| 4 | Migration window: pause ordering, fresh backup, guarded migration once, post-migration checks | Approval |
| 5 | Production `maad-api` and `maad-web` on Render, tested on `onrender.com` addresses | Approval |
| 6 | DNS cutover at GoDaddy (§8) | Approval |
| 7 | After launch: health monitors, a real test order with cash on delivery (then cancel it), check e-mails, check the login history IP | Your action |

## 8. GoDaddy DNS cutover (summary)

The full steps are in [`RENDER_DEPLOYMENT.md`](RENDER_DEPLOYMENT.md) §8–10.

1. Take a screenshot of the current GoDaddy DNS records. This is the rollback.
2. Add the domains in Render first. Render shows the **exact** records; copy them, never guess.
3. In GoDaddy, turn off parking or forwarding. Replace the apex `A` records, and set `www` and `api` as Render shows.
4. Add Resend's SPF and DKIM records for e-mail.
5. Wait for Render's "Certificate Issued", then check the padlock on all three addresses.
6. Do not change the nameservers.

**Rollback:** put back the records from the screenshot. DNS changes spread over minutes to a few hours.

## 9. Rollback and recovery

| What failed | Recovery |
|---|---|
| A new deploy | Render → Events → previous successful deploy → Rollback. |
| A migration, part-way | Stop. Restore the pre-migration backup into a **new** database, verify it, then point the app at it. Never overwrite the original. See [`PRODUCTION_DATABASE_SAFETY.md`](PRODUCTION_DATABASE_SAFETY.md) §8.5. |
| The new app, after migration | Migrations 11–16 only add things, so the old backend still runs on the migrated database. Point DNS back. |
| DNS | Restore the screenshot records. |
| A secret leaked | Generate a new value and replace it in the dashboard; for `JWT_SECRET`, everyone signs in again. |

## 10. Production launch checklist

- [ ] §5 dashboard checks answered; database provider confirmed; you can sign in to it
- [ ] Leaked `JWT_SECRET` contained on every old backend
- [ ] Staging passed: sign-up, sign-in, products and sizes, cart, wishlist, addresses, cash-on-delivery checkout, order e-mails, admin orders and stock, image upload, Super Admin limits
- [ ] `TRUST_PROXY_HOPS` measured; login history shows the real client IP
- [ ] Encrypted backup taken, restored and verified; migration rehearsed; post-migration checks as expected
- [ ] Production migration done; checks as expected; Super Admin bootstrapped; product sizes reviewed
- [ ] Render production: all variables set (§5 of the Render guide); `/health/ready` 200; Auto-Deploy off
- [ ] DNS switched; HTTPS padlock on all three addresses; old Netlify and Railway handled
- [ ] Monitors on `/health/ready` and the home page; Render failure alerts on
- [ ] Policy pages: the "Being finalised" sections completed with real business details

## 11. Next action

1. You: the Railway check (§5.1, starting with check 1: Railway → backend service → Settings → Source). Report the repository and branch, and whether the account is yours.
2. Your approval: commit the §2.3 work locally.
3. Your approval, separately: push the local commits to GitHub.

No production work starts before step 1 is reported and the matching approval is given.
