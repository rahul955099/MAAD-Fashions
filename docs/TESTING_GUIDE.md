# Testing Guide

All commands are for Windows PowerShell.

## 1. Backend unit tests (no database)

```powershell
Set-Location .\backend
npm test                      # jest, all *.spec.ts under src/
npx tsc --noEmit -p tsconfig.json
npx eslint "src/**/*.ts" "test/**/*.ts"    # check only; do NOT use `npm run lint` (it runs --fix)
```

The unit tests mock the database. Coverage includes:

- auth: register, login, forgot, reset and change password;
- orders: pricing, idempotency wiring, status changes;
- products: sort, search, Telugu name, stock rejection;
- mail: provider selection, production refuses `log`;
- pagination on every list endpoint;
- RBAC guards.

## 2. Database integration tests (real PostgreSQL)

```powershell
Set-Location .\backend
npm run local:up        # if containers are stopped
npm run local:test:db   # runs test/db/*.db-spec.ts against maad_local_test only
```

The runner applies pending migrations to `maad_local_test` first. It refuses any host other than local and any database other than `maad_local_test`.

| Suite | What it covers |
|---|---|
| `commerce-flow.db-spec.ts` | Orders, stock reservation, cancellation |
| `rbac.db-spec.ts` | Roles, permissions, team management, audit log, login history |
| `store-ops.db-spec.ts` | Inventory, categories, settings, reports |
| `customer-features.db-spec.ts` (new, 30 tests) | See the list below. |
| `functional-verification.db-spec.ts` (34 tests) | Part 3 gaps: see the list below. |

What `customer-features.db-spec.ts` checks:

- **Search and sort:** search by name and by Telugu name, every sort order, 400 for an unknown sort.
- **Wishlist:** add, add the same product twice, merge, owner isolation, inactive products.
- **Addresses:** create, read, update, delete; exactly one default; promotion of a new default; the limit of 10; another user's address gives 404; invalid PIN or phone gives 400.
- **COD orders:** the same idempotency key sent again returns the same order; 3 parallel requests create 1 order; prices sent by the client are ignored.
- **Order status:** each admin change writes an audit entry and puts an e-mail in the outbox.
- **Cancel:** a customer cancel restores stock.
- **Passwords:**
  - Forgot-password stores a hash, never the token itself.
  - Reset works once, and the old session stops working.
  - Change-password returns a new token, and the old token stops working.
  - Changing the password cancels a pending reset link; an expired link is refused.
  - Reset links and staff invitations are kept apart: a reset request does not replace an invitation, and neither link works in the other flow.
- **Hidden categories:** while a category is hidden, its products are absent from listings, search, category filters and product details (404). Saved wishlist items are marked unavailable, and new adds are refused. Quote and checkout refuse them, and stock is untouched. Staff can still find and edit them, and everything returns once the category is shown again.

This suite turns off the login rate limit inside its own test module, as `rbac.db-spec.ts` does, because it sends many sign-ins and reset requests from one address. Rate limiting itself is unchanged and covered by unit tests.

What `functional-verification.db-spec.ts` checks (every record is tagged with the run id; deletable ones are removed afterwards):

- **Sign-in:** duplicate e-mail in any letter case (409); invalid registration input and a `role` field (400); wrong password and unknown e-mail give the same 401; missing, malformed, forged, expired and deleted-user tokens give 401; a token that claims an admin role for a customer gets 403; a suspended customer can neither sign in nor keep using a session.
- **Catalogue:** pagination and invalid paging (400); search text such as `' OR 1=1 --` is treated as text; 400/404 errors show no internals; each product shows its own sizes.
- **Checkout:** empty cart, invalid phone or PIN code, missing address and non-COD payment are refused without touching stock; an out-of-stock product is refused; one product in two sizes becomes two order lines with stock deducted once per unit; stock is never oversold across sizes; old orders keep the price paid.
- **Orders:** a customer cannot cancel after shipping; staff cannot move an order backwards; search and status filters; the stock ledger chain matches the product's stock.
- **Admin:** a product with orders cannot be deleted (409), one without orders can; sizes are edited and invalid sizes refused; images over 5 MB are refused (413).
- **Custom orders:** customers see only their own, cannot change status; staff list and update them; each status change is written to the audit log.
- **Contact and customers:** message validation; only support staff read and delete messages; customer listings contain no password hashes or tokens.
- **Platform:** health endpoints reveal no hosts or URLs; CORS answers only the configured storefront origin; unknown body fields are refused.
- **Database:** the product sizes migration is applied, no negative stock, no orphaned rows, order lines only hold offered sizes.

**Known intermittent failure (not caused by product code):** `store-ops.db-spec.ts` › reports › "exports CSV safely…" can fail when earlier runs' fixtures fill the report's top 10. See `DATABASE_SETUP.md` → "Test data in local databases".

## 3. Frontend

Run these from the repository root:

```powershell
npm test        # node --test src/**/*.test.js
npm run lint    # eslint . (check only)
$env:VITE_API_URL = "https://api.example.invalid"; npm run build; Remove-Item Env:VITE_API_URL
npm run build   # without VITE_API_URL: must FAIL with "VITE_API_URL is required for production builds."
```

The `.invalid` URL is only for checking that the build works; never deploy that build. The new test files are:

- `src/services/account.test.js`: address payloads, password rules, reading the reset token, idempotency key, catalog sort.
- `src/context/WishlistContext.test.js`: the guest list, merge at sign-in, rollback when the server fails, sign-out.
- `src/services/adminProductTeluguName.test.js`: Telugu name validation, and that stock is never sent on edit.

## 4. Manual browser E2E (local)

1. Start the API:

   ```powershell
   Set-Location .\backend; npm run local:start
   ```

   E-mails are written to the API console because `MAIL_PROVIDER=log`.

2. Start the frontend:

   ```powershell
   $env:VITE_API_URL = "http://localhost:3000"; npx vite --port 5173
   ```

3. Check each flow:

| Flow | What to do | Expected |
|---|---|---|
| Search | Search from the navbar or `/search?q=saree` | Results appear; sorting works; paging works |
| Wishlist | Add hearts while signed out, then sign in | The items are now in the account wishlist; they stay after a page reload |
| Addresses | Account → Addresses: add an address and set a default | The default is pre-filled at checkout |
| Checkout | Double-click "Place order" | Exactly one order, stock goes down by 1, the cart is cleared, an "order placed" e-mail appears in the API log |
| Cancel | `/orders` → Cancel | Status is CANCELLED and stock is restored |
| Reset password | Sign-in → "Forgot password?" → open the link from the API log | The token disappears from the address bar; the new password works; the old one is refused |
| 404 | Open any unknown path | The "Page not found" page appears |

**Responsive check:** test at widths 375, 390, 430, 768, 820, 1024, 1366, 1440 and 1920. There must be no horizontal scrolling. You can check this in the console:

```js
document.documentElement.scrollWidth <= innerWidth
```

## 5. Admin browser E2E (Playwright, scratchpad harness)

The admin flows are checked with three Playwright scripts kept outside the repository. They run against a second API on port 3001 and Vite on port 5174, both using `maad_local_test`:

| Script | Covers |
|---|---|
| Step B | Super Admin setup and login, dashboard, team invite/suspend, roles, activity logs, login history, staff permissions, mobile menu |
| Step C | Inventory, categories (hide/show, including hidden-category product and search), reports and CSV export, store settings (pause orders) |
| Hardening | Product create/edit from the admin form (stock read-only), direct stock `PATCH` refused, order status change from the Orders page (audit + e-mails), granting and removing a permission from the Team page, unauthorized access for staff, customers and visitors, 5 admin pages at 9 widths |

### Part 3 checks (2026-12-04, scratchpad harness)

| Script | Covers |
|---|---|
| Live API | Rate limit in development (in memory) and production mode (Redis); production mode with Redis down: `/health/ready` 503, catalogue still served, sign-in fails fast with 503; spoofed `X-Forwarded-For` not recorded; security headers (HSTS in production, nosniff, no `X-Powered-By`) |
| Customer + admin browser | Registration, duplicate e-mail, wrong password, session after reload, category, search, out-of-stock, sizes, wishlist, cart lines per size, saved addresses (invalid PIN refused), checkout (invalid phone refused, double click = one order, sizes and prices stored, stock deducted, cart cleared), My Orders and cancel (stock restored), logout; Super Admin setup link, sign-in, all 17 admin pages, order status change from the Orders page with audit entry; 13 customer pages and 6 admin pages at 320 to 1440 px |

The production-mode servers use the local test database, `https://*.invalid` placeholder URLs, placeholder media settings and no e-mail provider; they never upload or send anything.

## 6. Results on 2026-12-03

See `IMPLEMENTATION_STATUS.md` → "Verification".
