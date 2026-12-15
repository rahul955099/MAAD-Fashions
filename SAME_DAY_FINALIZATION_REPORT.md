# MAAD Fashions: same-day finalization report

Date: 15 December 2026. Branch `feature/maad-vue-backend-migration`.

## Summary

The code is complete and tested; no code change was needed today. The live
site runs the current code. The shop is **not yet ready for customers**
because three owner actions remain: turn e-mail on, create the Super Admin,
and add products (production has none). See `REMAINING_MANUAL_ACTIONS.md`.

## Current state (checked today, not taken from earlier reports)

| Item | Evidence |
|---|---|
| Git | Working tree clean at 6422083, equal to origin before today's docs commit |
| Render | Events page: "Deploy live for 6422083" (14 Dec, 2:52 PM). Free plan: sleeps when idle |
| Netlify | Live page has the same 55 build files as a local build of 6422083; main script byte-identical in size (352,620 bytes) |
| API health | `/health/ready`: database up, redis up |
| Public API | `/products`, `/categories`, `/style-stories`, `/settings/public`: 200 |
| Protected API | `/admin/dashboard`, `/orders` without login: 401 |
| Domain/SSL | maadfashions.com 200; www redirects 301 to apex; certificates valid to 10 Mar 2027; HSTS, CSP frame-ancestors, X-Frame-Options DENY present |
| Resend | Domain maadfashions.com Verified (DKIM, rsend, send all Verified), Tokyo region |
| Render variables (names only) | CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME, DATABASE_URL, FRONTEND_URL, JWT_SECRET, MAIL_PROVIDER, NODE_ENV, NODE_VERSION, REDIS_URL, TRUST_PROXY_HOPS. **Missing: MAIL_FROM, RESEND_API_KEY.** MAIL_PROVIDER exists (value hidden; must currently be "disabled", because the server refuses to start with "resend" and no key) |
| Production data | Category 4, Product 0, Order 0, User 1. Same counts before and after the 14 Dec migrations: nothing lost |

## Automated tests (today)

| Suite | Result |
|---|---|
| Backend unit tests (Jest) | 752 tests: 751 passed in the full run; the one failure was a 5 s timeout while the machine also ran the DB suite and a build. Re-run alone: 30/30 in that file |
| Backend database integration tests (isolated `maad_local_test`) | 140/140, 7 suites |
| Backend TypeScript check | pass |
| Backend production build | pass |
| Frontend tests | 330: 329 pass, 0 fail, 1 todo (empty unused `pages/Orders.vue`) |
| Frontend lint | clean |
| Frontend production build (`VITE_API_URL=https://api.maadfashions.com`) | pass |
| Dependency audit (production deps, both apps) | 0 vulnerabilities |
| Backend lint | 87 errors, 5 warnings: style and strict-typing rules in test files and generated Prisma code, plus two intentional patterns (control-character check in input validation, disabled try-on stub). No functional defect; left unchanged |

The database integration tests exercise the real API and database for:
registration and login, database-priced cart quotes, COD order placement
(including duplicate and parallel submissions and last-unit races), stock
deduction and restore, admin order search, progress and cancellation,
customer order history, password reset (single use, expiry, sessions ended),
addresses, wishlist, admin invitations (expiry, revocation, permissions),
role-based access, the one-Super-Admin rule, and Super Admin setup.

## Browser checks

Live site, read only (no accounts or orders created): home, sarees (empty
"coming soon" state), login, admin login and cart pages render with no
console errors. The site refuses to load inside a frame (clickjacking
protection works).

**Not tested in a browser today:** the write workflows (register, checkout,
admin order update) on a local copy. The local API port 3000 is held by an
API process started on 13 December outside this session; it was not stopped
because it was not started in this session. Those workflows are covered by the
140 database integration tests above.

## Security review

- Passwords: bcrypt, cost 12.
- Login tokens: sent as a Bearer header, kept in browser storage (no cookies,
  so CSRF does not apply). Staff tokens 12 h, customers 7 d; logout ends all
  sessions.
- No `v-html`, no unsafe raw SQL, request validation on every endpoint.
- Rate limits on login, reset, contact and team endpoints (Redis in
  production).
- E-mail: the Resend key is read only on the server, never logged, never in
  the frontend; production startup refuses missing or malformed mail settings.
- No `.env` file is tracked in Git (only the two `.env.example` files).
- Known history issue (unchanged): old secrets exist in the developer
  remote's history. They were rotated; never reuse them.

## Production blockers

1. E-mail is off: MAIL_FROM and RESEND_API_KEY missing, MAIL_PROVIDER not
   "resend". Password reset, order e-mails and invitations do not send.
2. No Super Admin: nobody can log in to the admin panel yet.
3. No products: customers cannot buy anything.
4. Free Render plan: first request after idle waits about 50 s.

## Changes made today

- Applied the 7 already-released migrations to the **local** development
  database `maad_local` (to match production). No production change.
- Added this report, `PRODUCTION_DEPLOYMENT_CHECKLIST.md` and
  `REMAINING_MANUAL_ACTIONS.md`.
