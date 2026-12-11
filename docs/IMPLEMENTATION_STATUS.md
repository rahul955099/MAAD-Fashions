# Implementation Status — Reference Feature Parity

- **Date:** 2026-12-03
- **Branch:** `feature/maad-vue-backend-migration`
- **HEAD:** `38e1f50`
- **State:** all changes are uncommitted local work. Nothing has been pushed or deployed.

For the feature-by-feature comparison, see `REFERENCE_FEATURE_AUDIT.md`.

## What this round delivered

| Feature | Backend | Frontend | Tests |
|---|---|---|---|
| Database search, `/search` page and navbar suggestions | `products.service.ts`: search and sort | `Search.vue`, `Navbar.vue`, `catalog.js` | unit, DB, E2E |
| Sorting: newest, price up or down, name | `PRODUCT_SORTS`, `parseProductSort` | Sort menu on `Search.vue` | unit, DB |
| Telugu product name | `Product.teluguName`, `product-input.dto.ts` | `Admin/Products.vue`, `adminProducts.js`, product cards and details | unit, DB |
| Account wishlist | `src/wishlist/*` | `WishlistContext.js` (guest list merged at sign-in), `Wishlist.vue`, `Account.vue` | unit, DB, E2E |
| Saved addresses | `src/addresses/*` | `AccountAddresses.vue`, `Checkout.vue` (choose a saved address or save a new one) | unit, DB, E2E |
| Customer change password | `auth.service.ts` (ends other sessions, returns a new token) | `AccountSecurity.vue`, `account.js`, `auth.js` (`replaceToken`) | unit, DB |
| Forgot and reset password | `auth.service.ts`, `auth.controller.ts` (throttled) | `ResetPassword.vue` | unit, DB, E2E |
| E-mail provider layer | `src/mail/*`: Resend, log (development only) or disabled | — | unit |
| Order e-mails: placed and status changed | `order-emails.ts`, `orders.service.ts` | — | DB |
| One order per checkout, even on double submit | `Order.idempotencyKey` plus a unique index; `createOrder` wrapper | `orders.js`, `checkout.js`, `Checkout.vue` | unit, DB (parallel ×3), E2E |
| Audit entry for each order status change | `orders.service.ts`, `orders.controller.ts` | — | DB |
| "You may also like" | Existing `/products?category=` | `ProductDetails.vue` | E2E |
| 404 page | — | `NotFound.vue`, router catch-all | E2E |

## Excluded or waiting on a decision

| Item | Reason | What is needed |
|---|---|---|
| Online payments (UPI/Card) | The reference fakes payment; we never fake it | A gateway choice and keys, plus a webhook signature check |
| Virtual try-on | Disabled (503) for safety | `HUGGINGFACE_TOKEN`, an image fetcher limited to allowed hosts, a privacy decision |
| Unauthenticated admin password reset | Account takeover | — (use admin-team re-invite) |
| Product approval workflow | Exists in neither repo | Decide: keep Draft/Active, or add PENDING_REVIEW plus a `products.approve` permission |

## External setup still needed for production

- **E-mail:**
  - `MAIL_PROVIDER=resend`
  - `RESEND_API_KEY`
  - `MAIL_FROM` on a domain verified in Resend
  - `FRONTEND_URL`, which is used in e-mail links
- **Database:** run `npx prisma migrate deploy` on the production database. Take a backup first.
- **Cloudinary:** credentials, as before.
- **Frontend:** `VITE_API_URL` at build time. The build refuses to run without it.

## Pre-commit hardening (2026-12-03)

| Task | Finding | Change |
|---|---|---|
| 1. Direct stock API | `PATCH /products/:id` with `stock` was already refused with 400 (DTO and service). The stock movement, audit and row-lock paths were untouched. | None needed. Checked again over HTTP (DB tests) and in the browser. |
| 2. Hidden-category products | Public listings, search, suggestions, related products and the product page still showed them. | `categories/category-visibility.ts`, applied to the public product list and detail, the wishlist, quote and checkout. Admin routes are unchanged. The product page now shows "Product not found" for a 404 instead of a connection error. |
| 3. Reset vs invitation tokens | They shared `User.resetPasswordToken`: a reset request replaced a pending invitation and made staff look "invitation pending". | Additive migration `20261203110000_separate_password_reset_token` with separate hashed, single-use, time-limited columns. Setup links are refused for customer accounts. A password change, reset or completed setup cancels any pending reset link. |
| 4. Local test data | Inventory in `DATABASE_SETUP.md`. | Nothing deleted. |
| 5. Admin browser E2E | Step B 100/100, Step C 44/44, hardening 26/26. | One Step C check updated to the new hidden-category behaviour. |

**Behaviour change to note:** a Step C test (`store-ops.db-spec.ts`) used to assert that the product page of a hidden category **still opens**. Following the hardening brief, the public page now answers 404. The assertion was changed in that one place, and the original file is kept as a backup outside the repository.

## Verification (2026-12-03, local, after hardening)

| Check | Result |
|---|---|
| Backend unit tests (`jest`) | 58 suites, **316/316 passed** |
| Backend DB integration (`npm run local:test:db`, `maad_local_test`) | 4 suites, **80 tests**. All passed in 3 of 5 runs. The Step C "exports CSV safely" test failed in 2 runs; it is intermittent because of accumulated fixtures (see `DATABASE_SETUP.md`), not product code. |
| Backend `tsc --noEmit` | Clean |
| Backend ESLint (check only) | Clean on every new and changed file. Remaining errors are in unchanged spec files and generated Prisma code. `orders.service.spec.ts` has 12 errors (13 before this work), and `products.service.spec.ts` has 4 (4 before). |
| Frontend tests (`node --test`) | **180/180 passed** |
| Frontend ESLint | Clean |
| `vite build` with `VITE_API_URL` | Succeeds |
| `vite build` without `VITE_API_URL` | Fails as designed |
| Customer browser E2E | Search, sort, wishlist merge, addresses, checkout, idempotency, e-mail, cancel, reset, 404: all passed. |
| Admin browser E2E | Step B **100/100**, Step C **44/44**, hardening **26/26**. Admin pages show no horizontal scrolling at 9 widths. The only console message is "Unable to load product image", from old test fixtures whose local upload files no longer exist. |

## Known limitations

- Setup/invitation token columns keep their historical names (`resetPasswordToken`, `resetPasswordExpires`).
- Test fixtures stay in `maad_local_test`, and one disposable E2E customer stays in `maad_local`. Neither is production data.
- The Step C report-export DB test is intermittent; see `TESTING_GUIDE.md`.
