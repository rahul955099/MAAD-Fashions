# API Documentation

## Basics

- **Base URL:** the backend origin. Locally that is `http://localhost:3000`. In production it comes from `VITE_API_URL`.
- **Format:** every body is JSON unless the route is an upload (multipart).
- **Validation:** a global `ValidationPipe` uses `whitelist` and `forbidNonWhitelisted`.
  - An unknown field gives 400.
  - Strings are trimmed when the DTO says so.

## Sign-in levels

| Label | Meaning |
|---|---|
| Public | No sign-in needed. |
| Customer | Needs `Authorization: Bearer <JWT>` (JwtAuthGuard). The data is always limited to the signed-in user. A record that belongs to someone else returns 404. |
| Admin (perm) | Needs a JWT with role `ADMIN` and the permission named (RolesGuard + `@RequirePermissions`). The Super Admin has every permission. |
| Throttled | Rate-limited per IP (ThrottlerGuard, backed by Redis). |

## Rules for every endpoint

- **Errors** use Nest's shape: `{ statusCode, message, error }`.
- **No secrets in responses.** Passwords, password hashes, reset or setup tokens and token versions are never returned.
- **Prices come from the database.** Prices or totals sent by the client are ignored.
- **List endpoints** take `page` and `limit`, and return `{ items, total, page, limit, totalPages }`. Without them, the older array form is returned.
- **Hidden categories.** A product is public only when it is Active **and** its category is shown (Admin → Categories). Products in a hidden category are left out of every public path:
  - `GET /products` and `GET /products/:id` (404)
  - wishlist adding and merging
  - `POST /orders/quote` and `POST /orders`

  Admin routes (`/products/admin`, edit, Inventory) still show them.

---

## Auth — `/auth`

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/auth/register` | Public, throttled | Creates a customer account. |
| POST | `/auth/login` | Public, throttled | Customer sign-in. Returns `{ accessToken, user }`. |
| POST | `/auth/admin-login` | Public, throttled | Admin sign-in. Each attempt is recorded in login history. |
| POST | `/auth/complete-setup` | Public, throttled | A staff member sets a password using their one-time invite token. |
| GET | `/auth/me` | Customer | The signed-in user's profile. |
| PATCH | `/auth/me` | Customer | Update name and phone. |
| POST | `/auth/change-password` | Customer/Admin | Body `{ currentPassword, newPassword }`. Increments `tokenVersion`, which ends all other sessions. Returns `{ message, accessToken }` with a **new** token. |
| POST | `/auth/forgot-password` | Public, throttled | Body `{ email }`. See "Forgot password" below. |
| POST | `/auth/reset-password` | Public, throttled | Body `{ token, newPassword }`. See "Reset password" below. |
| POST | `/auth/logout` | Customer/Admin | Staff accounts: increments `tokenVersion`, so every sign-in on every device ends. Returns `{ message, allDevices: true }`. Customers: nothing is revoked on the server (`allDevices: false`); the app forgets the token locally. |

**Session length:** tokens for staff roles (Super Admin and every team role) expire after **12 hours**; customer tokens after **7 days**. The account's role decides this, not the login page used.

### Forgot password

- Always returns the same generic message, so the response never reveals whether an account exists.
- For an active account, it e-mails a link `<FRONTEND_URL>/reset-password#token=…`.
  - The link is valid for 30 minutes.
  - Only the SHA-256 hash of the token is stored.
- Returns **503** if no mail provider is configured.
- Reset links are stored apart from staff invitation links, so a reset request never replaces a pending invitation. Changing the password cancels any pending reset link.

### Reset password

- The token works once; using it again gives 400.
- A successful reset ends every session for that account.
- An invalid or expired token gives 400.

### Password rules

- 8 to 72 characters.
- At least one uppercase letter, one lowercase letter and one number.

---

## Products — `/products`

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/products` | Public | Active products only. Query parameters: `page`, `limit`, `category`, `search`, `sort`. |
| GET | `/products/:id` | Public | One product. |
| GET | `/products/standalone-videos` | Public | |
| GET | `/products/admin` | Admin (`products.manage`) | Includes Draft products. Same query parameters as `GET /products`. |
| POST | `/products` | Admin (`products.manage`) | Create. Includes `teluguName` and an opening `stock`. |
| PATCH | `/products/:id` | Admin (`products.manage`) | Update. Sending `stock` gives **400**; change stock through Inventory adjustments. |
| DELETE | `/products/:id` | Admin (`products.manage`) | |
| POST | `/products/upload-image` | Admin (`products.manage`) | Multipart upload to Cloudinary. File type and size are checked. |
| POST | `/products/upload-video` | Admin (`products.manage`) | Multipart upload to Cloudinary. File type and size are checked. |
| POST | `/products/standalone-video` | Admin (`products.manage`) | |
| DELETE | `/products/standalone-videos/:id` | Admin (`products.manage`) | |

**Query parameters for the product lists**

- **`search`** matches the name, Telugu name, description and sub-category (the `category` parameter filters by category). Case is ignored.
- **`sort`** takes one of these values; any other value gives 400.

  | Value | Order |
  |---|---|
  | `newest` (default) | Newest first |
  | `price_asc` | Price, low to high |
  | `price_desc` | Price, high to low |
  | `name_asc` | Name, A to Z |

  Ties are broken by `id` (descending), so paging is stable.

**`teluguName`** is optional, at most 120 characters, and must be in Telugu script. An empty value is stored as `null`.

---

## Orders — `/orders`

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/orders/quote` | Public | Body `{ items: [{ id, quantity 1–99, size? }] }`, 1–100 items. Returns database prices, line totals and stock. Creates nothing. |
| POST | `/orders` | Customer | Places a cash-on-delivery order. See below. |
| GET | `/orders/my-orders` | Customer | Your own orders only. |
| PATCH | `/orders/my-orders/:id/cancel` | Customer | Allowed only while the status is PENDING or CONFIRMED. Puts the stock back. |
| GET | `/orders` | Admin (`orders.view`) | Without `page`/`limit`: the full array (kept for compatibility). With them: `{ items, page, limit, total, totalPages, statusCounts }`. Filters: `status`, `payment` (`paid`, `failed` or `pending` = everything else), `search` (order number, shipping name, e-mail or phone). `statusCounts` holds store-wide totals per status and ignores the filters. The admin Orders page uses pages of 20. |
| PATCH | `/orders/:id/status` | Admin (`orders.manage`) | See below. |

### Placing an order (`POST /orders`)

- **Body:** `{ customer, items, idempotencyKey? }`
  - `customer` has the fields name, email, phone, address, city, state and pincode.
  - `idempotencyKey` must match `^[A-Za-z0-9_-]{16,64}$`.
- Prices and the total are calculated on the server.
- Stock is reserved inside the same transaction.
- **Repeats are safe.** Sending the same key again, or several requests at once, returns the **same** order instead of a second one.
- After the order is saved, the customer receives an "order placed" e-mail.

### Changing an order's status (`PATCH /orders/:id/status`)

- Only valid status changes are accepted.
- Each change writes an `ORDER_STATUS_UPDATED` audit entry with the admin, the old and new status, and the IP address.
- The customer receives an e-mail.

---

## Wishlist — `/wishlist` (new)

Customer only. Every call works on the signed-in user's own list.

| Method | Path | Notes |
|---|---|---|
| GET | `/wishlist` | Returns `{ items: [{ productId, addedAt, available, product }] }`. |
| POST | `/wishlist` | Body `{ productId }`. Returns 200. Adding a product that is already there changes nothing. A missing or inactive product gives 404. At most 200 items. |
| POST | `/wishlist/merge` | Body `{ productIds: number[] }` (up to 100). Merges the guest list at sign-in and skips unknown products. |
| DELETE | `/wishlist/:productId` | Removes one product. |
| DELETE | `/wishlist` | Clears the list. |

In each item, `available` is `false` when the product is a Draft or its category is hidden. Such products cannot be added or merged.

---

## Saved addresses — `/account/addresses` (new)

Customer only. Every call works on the signed-in user's own addresses; another user's address gives 404.

| Method | Path | Notes |
|---|---|---|
| GET | `/account/addresses` | The default address comes first. |
| POST | `/account/addresses` | Body `{ label?, fullName, phone, address, city, state, postalCode, isDefault? }`. At most 10 addresses. |
| PATCH | `/account/addresses/:id` | Partial update. `isDefault: true` moves the default to this address. |
| DELETE | `/account/addresses/:id` | |

**Field rules**

- `phone`: an Indian mobile number, `(+91|0)?[6-9]XXXXXXXXX`.
- `postalCode`: 6 digits, not starting with 0. The database also enforces this.

**Default address rules**

- There is always exactly one default address while any address exists.
- The first address you save becomes the default.
- If you delete the default, the newest remaining address becomes the default.
- Sending `isDefault: false` for the current default gives 400.

---

## Other modules (unchanged this round)

| Area | Path prefix | Access |
|---|---|---|
| Carousel | `/carousel` | Public `GET`. Admin (`content.manage`) for the rest. |
| Large collections | `/large-collections` | Public `GET`. Admin (`content.manage`) for the rest. |
| Stalls | `/stalls/active` | Public. Admin (`content.manage`) for the rest. |
| Style stories | `/style-stories` | Public lists. Customer upload and `my-stories`. Admin (`content.manage`) approves and deletes. |
| Contact | `/contact` | `POST` is public and throttled. `GET` and `DELETE` need Admin (`support.manage`). |
| Custom orders | `/custom-orders` | Customer create and `my-orders`. Admin (`orders.view`, `orders.manage`). Status changes follow fixed steps: PENDING → REVIEWING → ACCEPTED → IN_PROGRESS → COMPLETED, and any of the first four → CANCELLED. COMPLETED and CANCELLED are final. Any other move answers 400 ("Custom order cannot move from X to Y."); a simultaneous change by another staff member answers 409. |
| Customers | `/customers` | Admin (`customers.view`). |
| Categories | `/categories` (public); `/admin/categories` | Admin (`products.manage`). |
| Inventory | `/admin/inventory` | Admin (`inventory.manage`). |
| Reports | `/admin/reports` | Admin (`reports.view`). |
| Settings | `/settings/public`; `/admin/settings` | Admin (`settings.manage`). |
| Admin team | `/admin/team` | Admin (`team.manage`). |
| Audit log, login history | `/admin/audit-logs`, `/admin/login-history` | Admin (`audit.view`). |
| Dashboard | `/admin/dashboard`, `/admin/overview` | Admin (`dashboard.view`). |
| Health | `/health/live` (liveness: 200 while the process runs, checks nothing else); `/health/ready` and `/health` (readiness: PostgreSQL, plus Redis in production; 200 or 503) | Public. Up/down states only. |
| Try-on | `POST /tryon` | Always **503**: disabled by `TryOnDisabledGuard`. |

## Endpoints added or changed this round

**Added**

- `GET`, `POST`, `DELETE /wishlist`
- `POST /wishlist/merge`
- `DELETE /wishlist/:productId`
- `GET`, `POST /account/addresses`
- `PATCH`, `DELETE /account/addresses/:id`

**Changed**

- `GET /products` and `GET /products/admin`: added `sort`, and `search` now includes the Telugu name.
- `POST /products` and `PATCH /products/:id`: added `teluguName`.
- `POST /orders`: added `idempotencyKey`, and the order-placed e-mail.
- `PATCH /orders/:id/status`: adds an audit log entry and a customer e-mail.
- `POST /auth/forgot-password` and `POST /auth/reset-password`: previously always returned 503; they now work and are throttled.
- `POST /auth/change-password`: now ends other sessions and returns a new token.

**Changed on 2026-12-04**

- `POST /auth/logout`: new. Staff sign-out ends every session.
- Sign-in tokens: staff 12 hours (was 7 days); customers unchanged at 7 days.
- `GET /orders` page response: added `statusCounts` and the `payment` filter.
- `PATCH /custom-orders/:id/status`: only the approved status steps are accepted.
