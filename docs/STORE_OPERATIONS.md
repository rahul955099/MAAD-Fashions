# MAAD Fashions — Store Operations (Inventory, Categories, Reports, Settings)

Four admin modules that read and write PostgreSQL through the NestJS API.
Every rule below is enforced by the backend; the admin UI only mirrors it.

| Module | Admin page | API prefix | Permission |
| --- | --- | --- | --- |
| Inventory | `/admin/inventory` | `/admin/inventory` | `inventory.manage` |
| Categories | `/admin/categories` | `/admin/categories` | `products.manage` |
| Reports | `/admin/reports` | `/admin/reports` | `reports.view` (money also needs `finance.view`) |
| Store settings | `/admin/settings` | `/admin/settings` | `settings.manage` (Super Admin only) |

Public, read-only: `GET /categories` (shown categories) and
`GET /settings/public` (safe subset of the store settings).

## Permissions by role

| Role | Inventory | Categories | Reports | Money in reports | Store settings |
| --- | --- | --- | --- | --- | --- |
| Super Admin | ✔ | ✔ | ✔ | ✔ | ✔ |
| Administrator | ✔ | ✔ | ✔ | ✔ | ✘ |
| Product Manager | ✔ | ✔ | ✘ | ✘ | ✘ |
| Order Manager | ✘ | ✘ | ✘ | ✘ | ✘ |
| Customer Support | ✘ | ✘ | ✘ | ✘ | ✘ |
| Marketing Manager | ✘ | ✘ | ✘ | ✘ | ✘ |
| Reports Manager | ✘ | ✘ | ✔ | ✔ | ✘ |

The Super Admin can grant `inventory.manage`, `products.manage`,
`reports.view` and `finance.view` to individual team members.
`settings.manage` can never be granted: it belongs to the Super Admin only.
Anonymous requests get 401, customers and staff without the permission get 403.

## Inventory

**Stock status** (per product, `Product.lowStockThreshold`, default 5):
`0` = out of stock, `1..threshold` = low stock, above = in stock.

**Changing stock**: `POST /admin/inventory/:productId/adjustments`

```json
{ "type": "STOCK_IN | STOCK_OUT | ADJUSTMENT", "quantity": 5, "reason": "New delivery", "expectedStock": 10 }
```

- `STOCK_IN` adds and `STOCK_OUT` removes `quantity` (1 to 1,000,000).
  `ADJUSTMENT` sets the counted stock to `quantity` (0 or more).
- A reason (3–200 characters) is required.
- Stock can never go below 0. Removing more than is in stock gives 400.
- `expectedStock` (optional) is the stock the admin was looking at. If
  someone changed it in the meantime, the API answers 409 and changes nothing.
- One database transaction locks the product row (`SELECT … FOR UPDATE`),
  updates the stock, writes a `StockMovement` row and an `AdminActivityLog`
  row. Either all three are saved or none. Parallel changes run one after
  another, so no update is lost.

**Automatic history**: placing an order writes an `ORDER_PLACED` movement
for each product, and a customer cancellation writes `ORDER_CANCELLED` when
the stock is returned. These rows have no admin (`actorId` is empty) and keep
the order id.

**Product editing**: the opening stock is set when a product is created
(`POST /products`). `PATCH /products/:id` refuses any `stock` value (including
`null`) with 400 and never writes stock, so every later change goes through
Inventory with a reason and a history row, and a product edit can never
overwrite a concurrent inventory change or order. The product form shows the
stock read-only with a link to Inventory.

Other endpoints: `GET /admin/inventory` (search by name or `#id`, category,
status, active/hidden, sort, pagination), `GET /admin/inventory/summary`,
`GET /admin/inventory/:productId`, `GET /admin/inventory/:productId/movements`,
`PATCH /admin/inventory/:productId/threshold` (`{ "lowStockThreshold": 0..100000 }`).

## Categories

The store keeps its four existing categories: Dresses (`/dresses`),
Sarees (`/sarees`), Kids Wear (`/kids-wear`) and Customised
(`/customised-dresses`). They are rows in the `Category` table.

- Editable: display name, Telugu name (must be written in Telugu script),
  description, image (uploaded through the product image upload), display
  order, shown/hidden.
- Fixed: `name` (the value stored on each product) and `slug` (the page
  address). New categories cannot be created and categories cannot be
  deleted; hide one instead.
- Display names must be unique (case-insensitive).
- Product counts are counted live from the products table.
- **Hidden** categories disappear from the menu, search suggestions, home
  page tiles and footer, and their page shows "This collection is not
  available". Their products stay in the database and product pages
  (`/product/:id`) still open. If the category list cannot be loaded, the
  storefront shows every category as before.

## Reports

`GET /admin/reports/overview?range=today|7d|30d|90d|365d|custom&from=YYYY-MM-DD&to=YYYY-MM-DD`
and `GET /admin/reports/export?dataset=summary|daily|products|categories&…`
(CSV download).

Calculation rules:

- Dates are India time (Asia/Kolkata). An order belongs to the IST day it
  was placed. Custom ranges: up to 366 days, from 2020-01-01, not in the future.
- Completed = delivered. In progress = confirmed, processing or shipped.
- Order value = sum of all orders that were not cancelled. Cancelled orders
  are reported separately and never counted as sales.
- COD awaiting collection = open COD orders whose payment is still pending.
- Recorded payments = payments marked paid. COD orders are never marked paid
  automatically, so this is 0 until payment recording exists.
- Product and category figures count units from orders that were not cancelled.
- Without `finance.view`, the API leaves every money field out of the
  response and the CSV (it is not hidden by the UI, it is never sent).
- CSV cells that start with `=`, `+`, `-`, `@`, tab or carriage return are
  prefixed with `'` so spreadsheets do not run them as formulas.

## Store settings (Super Admin)

`GET /admin/settings` and `PATCH /admin/settings` (only changed fields).

- Store profile: name, description, logo.
- Contact: email, phone, address, city, state, 6-digit PIN code, country.
- Business hours: all seven days, each closed or open `HH:MM`–`HH:MM`
  (India time, closing after opening). A fully closed week is refused — use
  "Temporarily closed".
- Temporarily closed + notice (storefront notice only).
- **Accept new orders**: when off, `POST /orders` is refused with 409 and the
  pause message, inside the order transaction. Checkout shows the message and
  disables the button. Existing orders are not affected.
- Unknown fields are refused (400). Every change is written to the activity
  log with before/after values.

Fixed policies shown read-only: Cash on Delivery is the only payment method
(no online payments), no delivery charge is configured (checkout total =
items subtotal), customers can cancel while an order is pending or
confirmed, default low-stock threshold 5, time zone Asia/Kolkata.

## Audit log actions

`INVENTORY_STOCK_IN`, `INVENTORY_STOCK_OUT`, `INVENTORY_ADJUSTMENT`,
`INVENTORY_THRESHOLD_UPDATED`, `CATEGORY_UPDATED`, `CATEGORY_ACTIVATED`,
`CATEGORY_DEACTIVATED`, `STORE_SETTINGS_UPDATED`. A save that changes
nothing writes nothing.

## Database migration

`backend/prisma/migrations/20261203003000_add_inventory_categories_settings/`

- Adds `Product.lowStockThreshold` (default 5) and the tables
  `StockMovement`, `Category` and `StoreSettings`.
- Check constraints: threshold ≥ 0; movement stock values ≥ 0, change ≠ 0
  and previous + change = resulting; exactly one settings row (`id = 1`);
  display order ≥ 0.
- Seeds the four existing categories and an empty settings row
  (`ON CONFLICT DO NOTHING`). No products, prices, stock, addresses or other
  store data are invented.
- Existing product and order data are not changed (existing products get the
  default threshold of 5).

Apply locally after the tests pass:

```powershell
Set-Location .\backend
npm run local:test:db        # applies it to maad_local_test and runs the DB tests
npm run local:migrate        # applies it to maad_local
npm run local:migrate:status
```

## Tests

- Backend unit tests: `src/inventory`, `src/categories`, `src/reports`,
  `src/settings` (`*.spec.ts`), plus order and dashboard updates.
- Database integration tests: `backend/test/db/store-ops.db-spec.ts`
  (permissions for every endpoint, stock transactions and concurrency, order
  history rows, constraints, category visibility, report figures around IST
  midnight, CSV safety, settings persistence and the order pause).
- Frontend unit tests: `src/services/storeOps.test.js`,
  `src/router/categoryGuard.test.js`, `src/admin/access.test.js`,
  `src/services/adminProducts.test.js`.
