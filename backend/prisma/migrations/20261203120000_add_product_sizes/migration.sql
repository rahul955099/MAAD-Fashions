-- Sizes each product is offered in. Additive only: one new column with an
-- empty-list default. Stock stays per product (no per-size inventory).

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "sizes" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Existing products: keep exactly what the storefront offered until now
-- (every product page showed S, M, L and XL). The owner can then edit each
-- product, e.g. remove sizes from products that have none.
UPDATE "Product" SET "sizes" = ARRAY['S', 'M', 'L', 'XL']::TEXT[];
