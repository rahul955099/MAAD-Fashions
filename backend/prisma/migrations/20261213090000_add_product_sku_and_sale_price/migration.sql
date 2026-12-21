-- Additive only: two nullable columns. Existing products keep NULL in both,
-- so prices, orders and image URLs are unchanged.
ALTER TABLE "Product" ADD COLUMN "salePrice" DECIMAL(10,2);
ALTER TABLE "Product" ADD COLUMN "sku" TEXT;

-- NULLs never collide, so products without a SKU are unaffected.
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");

-- A discount must be a real discount.
ALTER TABLE "Product" ADD CONSTRAINT "Product_salePrice_check"
  CHECK ("salePrice" IS NULL OR ("salePrice" >= 0 AND "salePrice" < "price"));

-- SKUs are compared and stored upper-case without surrounding spaces.
ALTER TABLE "Product" ADD CONSTRAINT "Product_sku_format_check"
  CHECK ("sku" IS NULL OR ("sku" = upper(btrim("sku")) AND length("sku") BETWEEN 1 AND 64));
