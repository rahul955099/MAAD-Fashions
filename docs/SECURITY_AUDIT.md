# Security Audit

- **Scope:** the backend (NestJS + Prisma) and the Vue frontend on branch `feature/maad-vue-backend-migration`.
- **Date:** 2026-12-03
- Nothing in this document was deployed.

## 1. Protections already in place (checked)

| Area | Control |
|---|---|
| Authentication | JWT with a per-user `tokenVersion`. Raising the version ends every session for that user. |
| Authorisation | `RolesGuard` plus `@RequirePermissions` on every admin route. A Super Admin bypasses permission checks through role only, never through client input. |
| Input | Global `ValidationPipe` with `whitelist` and `forbidNonWhitelisted`. Every write route has a DTO. |
| Rate limiting | `ThrottlerGuard` with Redis storage on register, login, admin-login, complete-setup, contact, forgot-password and reset-password. |
| Prices | `POST /orders/quote` and `POST /orders` read prices from the database. Client totals are ignored. |
| Stock | Reserved and restored inside transactions. Product `PATCH` rejects `stock`, so stock changes go through inventory adjustments, which keep a movement log. |
| Audit | The admin team, settings, inventory and (new) order status changes are written to `AdminActivityLog`. Login attempts are kept in login history. |
| Uploads | Cloudinary uploads with file type and size limits. Product images must be Cloudinary URLs. |
| Production build | The frontend build refuses to run without `VITE_API_URL`. No placeholder URL is used. |

## 2. Fixed or added this round

| # | Issue | Fix |
|---|---|---|
| S1 | **Double submit at checkout created duplicate orders.** | `idempotencyKey` with the database constraint `@@unique([userId, idempotencyKey])`. When two requests race (P2002), the existing order is returned. Tested with 3 requests in parallel: exactly 1 order and 1 stock decrement. |
| S2 | **Password reset did not exist.** The reference's version leaks the token in the API response. | A random 32-byte token. Only its SHA-256 hash is stored, it expires after 30 minutes, and a conditional `updateMany` makes it single-use. The response is the same whether or not the e-mail exists. The token travels in the URL fragment (`#token=`), so it is never sent to the server in request URLs or Referer headers, and the page removes it from history. A reset raises `tokenVersion`, which ends every session. |
| S3 | **Change password left other sessions signed in.** | Change password raises `tokenVersion` and returns a fresh token for the current device. |
| S4 | **Order status changes were not audited.** | An `ORDER_STATUS_UPDATED` entry (actor, from, to, IP) is written in the same transaction as the change. |
| S5 | **New customer data (wishlist, addresses) needed access checks.** | Every query is filtered by `req.user.sub`. Another user's address gives 404, not 403, so no IDs are revealed. Address writes lock the user row (`FOR UPDATE`) so "exactly one default" cannot be broken by races. The database checks the PIN code. Per-user limits: 10 addresses and 200 wishlist items. |
| S6 | **E-mail could fake delivery.** | Mail provider layer: `resend` needs an API key and a valid `MAIL_FROM`. The `log` provider is **refused in production** at start-up. Sending never throws and never blocks an order. |
| S7 | **Unknown routes showed a blank page.** | Catch-all 404 page. No information is exposed. |
| S8 | **Products in a hidden category were still public** (search, listings, suggestions, related products, product page, wishlist, checkout). | One rule in `categories/category-visibility.ts`: a product is public only when it is active **and** its category is not hidden. It applies to `GET /products`, `GET /products/:id` (404), wishlist add/merge (refused; saved items become `available: false`), `POST /orders/quote` (unavailable) and `POST /orders` (400, stock untouched). Admin routes are not filtered. Covered by 5 DB tests and the browser E2E. |
| S9 | **Password-reset and staff-invitation tokens shared one column** (`resetPasswordToken`). A reset request replaced a pending invitation and made staff look "invitation pending". The service also did not check which workflow a token came from. (The DTOs already refused cross-use by token format: setup = 43-character base64url, reset = 64-character hex.) | Additive migration `20261203110000_separate_password_reset_token`: reset links use their own `passwordResetTokenHash` (unique) and `passwordResetExpiresAt`. The setup columns now hold only invitations, and setup links are refused for customer accounts. Both stay hashed, time-limited and single-use. A password change, reset or completed setup cancels any pending reset link. Covered by unit and DB tests. |
| S10 | **Direct `PATCH /products/:id` with `stock`** (checked again). | Already refused with 400, in both the DTO and the service. Stock changes only through Inventory adjustments (reason, history, audit, row lock). Checked again over HTTP in DB tests and the browser E2E. No change needed. |

## 3. Reference behaviours rejected (not copied)

- `POST /auth/reset-admin-password` requires no sign-in, so anyone could take over the admin account.
- Forgot-password returns the reset token in the response.
- UPI and Card orders are marked PAID with no payment, and the card number and CVV are collected in our own page.
- Product create, update and delete, and contact `GET`, have no guard.
- Try-on fetches any URL the user supplies (server-side request forgery). Ours stays disabled with a 503.

## 4. Remaining risks and recommendations

| Risk | Severity | Notes |
|---|---|---|
| The setup/invitation columns keep their historical names (`resetPasswordToken`, `resetPasswordExpires`). | Info | They now hold invitation tokens only. Renaming them would need a non-additive migration, so it was not done. |
| The `log` mail provider writes the reset link to the server log in development. | Dev only | It is refused when `NODE_ENV=production`. |
| Leaked secrets in the old developer remote's history. | High (historical) | Already recorded. Never reuse those values. Rotate any that are still live. |
| There are no online payments. | — | Cash on delivery only. A real gateway needs a server-side webhook signature check before an order is marked PAID. |
| JWTs are kept in localStorage. | Medium (existing design) | XSS could read them. Keep CSP and input escaping strict (Vue escapes by default; there is no `v-html` on user data). |

## 5. Secrets handling

- No secret, password, hash or token was printed, committed or written into docs.
- `.env*` files and `backend/.local-dev-credentials.json` are gitignored.
- Production needs real values for:
  - `JWT_SECRET`
  - `DATABASE_URL`
  - `REDIS_URL`
  - the Cloudinary keys
  - `MAIL_PROVIDER=resend`, `RESEND_API_KEY` and `MAIL_FROM` on a verified domain
  - `FRONTEND_URL`
