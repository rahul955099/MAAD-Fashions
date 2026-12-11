# Database Setup

The project uses PostgreSQL through Prisma 7. The schema is in `backend/prisma/schema.prisma`.

## Databases

| Database | Purpose | Where |
|---|---|---|
| `maad_local` | Local development | Docker project `maad-local`, `127.0.0.1:5437` |
| `maad_local_test` | Database integration tests (`npm run local:test:db`) | Same container |
| Production | Live store | Managed PostgreSQL, set through `DATABASE_URL` (never commit it) |

Redis for rate limiting runs locally at `127.0.0.1:6380`, in the same Docker project.

## Local setup (Windows PowerShell)

Run these from `backend\`:

```powershell
npm run local:env              # creates .env.local with random local passwords (gitignored)
npm run local:up               # starts Postgres + Redis (project maad-local only)
npm run local:migrate          # prisma migrate deploy on maad_local
npm run local:migrate:status   # should report "Database schema is up to date"
npm run local:seed             # optional sample data
npm run local:bootstrap-super-admin
```

**Safety guards in `scripts/local-env.cjs`:**

- The scripts only connect to `127.0.0.1` or `localhost` and to the `maad_local*` databases.
- They never run `prisma db push`, never reset, and never touch other Docker containers or volumes.

## Migration rules

- **Change the schema only with a new migration.** Never use `prisma db push` and never use `migrate reset` on shared data.
- **Never edit a migration that has already been applied.** Add a new one instead.
- **Keep `migration_lock.toml` unchanged.** It is kept as is (provider `postgresql`).
- **Production:** run `npx prisma migrate deploy` with the production `DATABASE_URL` at deploy time. Take a backup first.

## Migrations

There are 16 migrations in total. The three newest are additive only: no columns or tables are dropped. Only the product-sizes migration changes existing rows (it fills the new column). For the production risk of each migration, see [PRODUCTION_DATABASE_SAFETY.md](PRODUCTION_DATABASE_SAFETY.md).

**`20261203120000_add_product_sizes`**

| Change | Details |
|---|---|
| `Product.sizes TEXT[]` | Default: an empty list. Stock stays per product (no per-size stock). |
| Data update | Every existing product is set to `S, M, L, XL`, the sizes the storefront showed before. The owner can then edit each product. |

**`20261203110000_separate_password_reset_token`** (pre-commit hardening)

| Change | Details |
|---|---|
| `User.passwordResetTokenHash TEXT NULL` | SHA-256 hash of the customer "forgot password" token. UNIQUE (`User_passwordResetTokenHash_key`); several NULLs are allowed. |
| `User.passwordResetExpiresAt TIMESTAMP(3) NULL` | The link expires 30 minutes after the request. |

After this migration, `resetPasswordToken` and `resetPasswordExpires` hold only account-setup and staff-invitation tokens. The names are historical.

**`20261203100000_add_wishlist_addresses_telugu_name_order_idempotency`**

| Change | Details |
|---|---|
| `Product.teluguName TEXT NULL` | Optional Telugu display name. |
| `Order.idempotencyKey TEXT NULL` | Unique per user through `Order_userId_idempotencyKey_key (userId, idempotencyKey)`. Several NULLs are allowed, so existing orders are unaffected. CHECK constraint: the length is 16–64. |
| New table `WishlistItem` | `id`, `userId` → User (ON DELETE CASCADE), `productId` → Product (ON DELETE CASCADE), `createdAt`. UNIQUE `(userId, productId)`. INDEX `(userId, createdAt)`. |
| New table `CustomerAddress` | `id`, `userId` → User (ON DELETE CASCADE), `label?`, `fullName`, `phone`, `address`, `city`, `state`, `postalCode`, `isDefault`, `createdAt`, `updatedAt`. INDEX `userId`. CHECK: `postalCode ~ '^[1-9][0-9]{5}$'`. |

The SQL for both migrations was generated with `prisma migrate diff` from the configured datasource to the schema, then checked by hand. Both have been applied to:

- `maad_local` (status is up to date);
- `maad_local_test` (applied by the database test runner).

## Rolling back

Prisma has no automatic down migrations. Roll back newest first, and remove each migration's row from `_prisma_migrations`.

Undo `20261203120000_add_product_sizes`. This removes the sizes chosen per product:

```sql
ALTER TABLE "Product" DROP COLUMN "sizes";
```

Undo `20261203110000_separate_password_reset_token`. This only cancels pending reset links:

```sql
DROP INDEX "User_passwordResetTokenHash_key";
ALTER TABLE "User" DROP COLUMN "passwordResetTokenHash", DROP COLUMN "passwordResetExpiresAt";
```

Undo `20261203100000_…`, only on a database **with no real data in those tables**:

```sql
DROP TABLE "WishlistItem";
DROP TABLE "CustomerAddress";
DROP INDEX "Order_userId_idempotencyKey_key";
ALTER TABLE "Order" DROP CONSTRAINT "Order_idempotencyKey_length_check", DROP COLUMN "idempotencyKey";
ALTER TABLE "Product" DROP COLUMN "teluguName";
```

**Do not run this on production** without a backup and approval. It deletes customer wishlists and saved addresses.

## Test data in local databases (inventory taken 2026-12-03; nothing was deleted)

### `maad_local` (development)

| Record | Count | Test data? |
|---|---|---|
| Users | 8 | 1 seed admin (`@maad-fashions.invalid`); 5 seed/sample customers (`@example.test`); **your own Super Admin account**; 1 disposable E2E customer (`@maad-test.invalid`) |
| Products | 6 | Seed sample catalogue. None are test fixtures. |
| Orders | 7 | 3 from `@example.test` sample customers; 3 from your Super Admin account (2 cancelled, 1 pending); 1 cancelled E2E order (`@maad-test.invalid`) |
| Wishlist / addresses | 1 / 1 | Belong to the E2E customer |

This does not affect normal local testing: the E2E customer's order is cancelled and its stock was restored.

### `maad_local_test` (test database only)

Counts were taken before the hardening test runs, which added a few more fixtures.

| Record | Count | Notes |
|---|---|---|
| Users | 428 | All test accounts (`@maad-test.invalid` or `@example.*`) |
| Products | 152 (all active) | 108 have test names (Parity, StepC, Hardening, E2E…) |
| Orders | 221 | All placed by test accounts. 75 are `STEPC-…` report fixtures in a fixed past range (March 2021). |
| Audit log / login events / stock movements | 730 / 425 / 300 | Written by the tests |

Effect on testing: the test suites use before/after differences, so most tests do not depend on totals. **One exception:** the Step C test "exports CSV safely" expects its new product in the report's top 10 for 2021-03-10 to 03-11. That range already holds 17 fixture products from earlier runs, and ties are broken by product name, which includes a random run id. So the test fails intermittently (2 failures in 5 runs on 2026-12-03). The cause is the test design plus accumulated data, not product code. Possible fixes:

- give each run its own date range, or
- assert on the product row in an export that is not limited to the top 10.
