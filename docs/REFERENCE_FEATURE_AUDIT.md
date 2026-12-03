# Reference Feature Audit

This audit compares the reference project with ours.

- **Reference:** `Sonyreddy-18/MAAD-Fashions` (the local `developer` remote). It was only read; nothing was changed, committed or pushed there.
- **Ours:** branch `feature/maad-vue-backend-migration`, worked on locally.
- **Date:** 2026-12-03

**Status values**

| Status | Meaning |
|---|---|
| IMPLEMENTED | Works end to end in our repo. |
| PARTIAL | Exists but incomplete, or limited on purpose. |
| MISSING | Not built. |
| BROKEN | Exists but does not work. |
| EXCLUDED | Intentionally not built. The reason is given. |

"Final" is the status after this round of work.

## 1. Storefront (customer)

| # | Feature | Reference | Ours | Before | Change made | Tests | Final |
|---|---|---|---|---|---|---|---|
| 1 | Home page: hero, carousel, collections | `src/pages/Home.vue`, `/carousel`, `/large-collections` | Same routes, DB-backed | IMPLEMENTED | none | existing | IMPLEMENTED |
| 2 | Category pages (Dresses, Sarees, Kids, Customised) | `src/pages/*.vue` | Same, using `/products` with filters and paging | IMPLEMENTED | none | existing | IMPLEMENTED |
| 3 | Product details page | `ProductDetails.vue` | `ProductDetails.vue` | IMPLEMENTED | Shows the Telugu name. Adds "You may also like" (same category, up to 5, excludes the current product). The wishlist button has an aria-label. | E2E | IMPLEMENTED |
| 4 | Product search | Navbar matches category names only; the `/search` route does not exist | Navbar used category shortcuts; no `/search` | BROKEN in both | New `/search` page that searches the database (name, description, category, Telugu name), with sort, paging, and loading, empty and error states. The navbar shows live product suggestions. | unit, DB, E2E | IMPLEMENTED |
| 5 | Sorting | not present | not present | MISSING | `sort` = `newest`, `price_asc`, `price_desc` or `name_asc`, with a stable tiebreak. Unknown values give 400. | unit, DB | IMPLEMENTED |
| 6 | Telugu product name | not present (only categories have one) | not present | MISSING | `Product.teluguName` (Telugu script only, at most 120 characters): admin input, shown on the storefront, searchable | unit, DB | IMPLEMENTED |
| 7 | Cart | localStorage | localStorage plus a server quote (`POST /orders/quote`) | IMPLEMENTED | none | existing | IMPLEMENTED |
| 8 | Wishlist | localStorage only | localStorage only; the Account page showed a hard-coded "empty" | PARTIAL | Signed-in customers get a database wishlist (`/wishlist`). The guest list is merged in at sign-in. Updates show at once and are rolled back if the server call fails. The Account page shows the real items. | unit, DB, E2E | IMPLEMENTED |
| 9 | Checkout | UPI/Card/COD. UPI and Card mark the order PAID without any payment, and the page collects card number and CVV. | COD only; server-side prices | IMPLEMENTED (COD) | Idempotency key (a double submit makes one order). Saved addresses pre-fill the form, with an option to save the address. | unit, DB, E2E | IMPLEMENTED (COD) |
| 10 | Online payments | fake (see 9) | not present | EXCLUDED | Not built: it needs a real payment gateway and its credentials. Copying the fake flow would charge nothing and still mark orders PAID. | — | EXCLUDED |
| 11 | Order confirmation sound | `public/sounds/order-success.mp3` | same file | IMPLEMENTED | none | — | IMPLEMENTED |
| 12 | My orders and cancel | `Orders.vue` is an empty file (0 lines) | `/orders` lists orders; cancel restores stock | IMPLEMENTED | none (checked with E2E) | DB, E2E | IMPLEMENTED |
| 13 | Order e-mails | not present | not present | MISSING | E-mail on order placed and on status change, through a mail provider layer (Resend in production, log in development) | unit, DB | IMPLEMENTED (needs a Resend key in production) |
| 14 | Account profile | `Account.vue` | `Account.vue` plus `PATCH /auth/me` | IMPLEMENTED | Added the Addresses and Password sections | E2E | IMPLEMENTED |
| 15 | Saved addresses | not present | not present | MISSING | `/account/addresses`: create, read, update, delete; at most 10; exactly one default; owner only | unit, DB, E2E | IMPLEMENTED |
| 16 | Change password | not present for customers | admin only | PARTIAL | Customer form. The server ends all other sessions and returns a new token. | unit, DB | IMPLEMENTED |
| 17 | Forgot / reset password | Returned the reset token **in the API response** | Endpoints returned 503 ("delivery not configured") | MISSING | A one-time token stored as a hash, valid 30 minutes, e-mailed. The link puts the token after `#`. A reset ends all sessions. If e-mail is not set up, the endpoint returns 503. | unit, DB, E2E | IMPLEMENTED |
| 18 | Contact form | `POST /contact`; `GET /contact` is **unguarded** | `POST` throttled; `GET` needs a permission | IMPLEMENTED | none | existing | IMPLEMENTED |
| 19 | Custom orders | `/custom-orders` | same, owner-scoped | IMPLEMENTED | none | existing | IMPLEMENTED |
| 20 | Style stories (customer upload, admin approval) | `/style-stories` | same, with permissions | IMPLEMENTED | none | existing | IMPLEMENTED |
| 21 | Stalls / events | `/stalls` | same | IMPLEMENTED | none | existing | IMPLEMENTED |
| 22 | Virtual try-on | `/tryon` calls Hugging Face with a server token and fetches user-supplied URLs | `TryOnDisabledGuard` returns 503 | PARTIAL (disabled) | Kept disabled. It needs `HUGGINGFACE_TOKEN` and a safe image fetcher (protection against server-side request forgery). | existing | EXCLUDED (until decided) |
| 23 | 404 page | not present (blank page) | not present (blank page) | MISSING | Catch-all `NotFound.vue` | E2E | IMPLEMENTED |
| 24 | Mobile bottom nav | present | present | IMPLEMENTED | none | E2E (responsive) | IMPLEMENTED |

## 2. Admin

| # | Feature | Reference | Ours | Before | Change made | Final |
|---|---|---|---|---|---|---|
| 25 | Admin login | `admin-login` | `admin-login`, throttled, login history kept | IMPLEMENTED | none | IMPLEMENTED |
| 26 | Admin password reset | `POST /auth/reset-admin-password`, **with no sign-in required** | not present | EXCLUDED | Not copied: anyone could take over the admin account. Use admin-team re-invite or change-password instead. | EXCLUDED |
| 27 | Product create / edit / delete | **unguarded** in the reference | guarded by `products.manage` | IMPLEMENTED | Telugu name field added | IMPLEMENTED |
| 28 | Image and video upload | Cloudinary | Cloudinary, type and size checked | IMPLEMENTED | none | IMPLEMENTED |
| 29 | Product approval workflow | not present (approval exists only for style stories) | not present | MISSING in both | Needs a decision (see "Open decisions"). For now Draft and Active status control what is visible. | NEEDS DECISION |
| 30 | Orders management and status | `PATCH /orders/:id/status` | guarded, checks allowed status changes | IMPLEMENTED | Each status change is written to the audit log (who, from, to, IP) and the customer is e-mailed | IMPLEMENTED |
| 31 | Customers list | `/customers` | guarded | IMPLEMENTED | none | IMPLEMENTED |
| 32 | Dashboard / overview | `/admin/dashboard` | `/admin/dashboard` and `/admin/overview` | IMPLEMENTED | none | IMPLEMENTED |
| 33 | Carousel, large collections, stalls | present | guarded by `content.manage` | IMPLEMENTED | none | IMPLEMENTED |
| 34 | Contact messages | **unguarded** in the reference | guarded by `support.manage` | IMPLEMENTED | none | IMPLEMENTED |
| 35 | Roles, permissions, team, audit log, login history | not present | Steps A and B | IMPLEMENTED (ours only) | none | IMPLEMENTED |
| 36 | Inventory, categories, reports, settings | not present | present | IMPLEMENTED (ours only) | none | IMPLEMENTED |

## 3. Totals

- **Features audited:** 36
- **Already implemented, no change needed:** 20 (#1, 2, 7, 11, 12, 14, 18–21, 24, 25, 27, 28, 31–36). Of these, #14 and #27 still received small additions this round.
- **Implemented or fixed this round:** 11 (#3, 4, 5, 6, 8, 9, 13, 15, 16, 17, 23). #30 was also extended with the audit log and e-mails.
- **Excluded, with reasons:** 3 (#10 online payments, #22 try-on, #26 unauthenticated admin reset)
- **Needs a decision:** 1 (#29 product approval)

## 4. Reference code that was deliberately not copied

| Reference behaviour | Why it was not copied |
|---|---|
| `reset-admin-password` with no sign-in | Anyone could take over the admin account. |
| The reset token returned in the forgot-password response | Anyone could reset any account's password. |
| UPI and Card marked PAID without any payment | Fake payments, wrong revenue, and orders that look paid but are not. |
| Card number and CVV collected in our own page | Out of PCI scope; never handle these fields directly. |
| Product write routes and contact `GET` left unguarded | Anyone could change data or read customer messages. |
| Try-on fetching any URL the user supplies | Server-side request forgery risk. |

## 5. Open decisions

1. **Product approval workflow (#29).** Neither repo has one. Choose one:
   - (a) Keep Draft/Active as it is today. A staff member with `products.manage` publishes directly.
   - (b) Add a `PENDING_REVIEW` status and a `products.approve` permission.
2. **Try-on (#22).** To enable it you need:
   - a Hugging Face token;
   - a safe image fetcher that only allows Cloudinary images;
   - a rate limit;
   - a decision about privacy for uploaded photos.
3. **Online payments (#10).** Choose a gateway such as Razorpay and its keys. It needs a webhook check before an order is marked PAID.
