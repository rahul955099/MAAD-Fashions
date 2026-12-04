// Sizes a product is offered in (product.sizes from the API). An empty list
// means the product has no size choice. Stock is per product, not per size;
// the server checks every size again when the order is placed.

export const MAX_PRODUCT_SIZES = 12;
export const MAX_SIZE_LENGTH = 20;
const SIZE_PATTERN = /^[A-Za-z0-9 ./+-]+$/;

// Suggestions for the admin form only; the admin may also type others.
export const SIZE_PRESETS = Object.freeze(["XS", "S", "M", "L", "XL", "XXL", "Free Size"]);

/** The offered sizes of a product or cart line, cleaned; [] when none. */
export function offeredSizes(product) {
  const list = Array.isArray(product?.sizes) ? product.sizes : [];
  const seen = new Set();
  const sizes = [];
  for (const entry of list) {
    const size = typeof entry === "string" ? entry.trim() : "";
    if (size && !seen.has(size.toLowerCase())) {
      seen.add(size.toLowerCase());
      sizes.push(size);
    }
  }
  return sizes;
}

/** True when the product asks the customer to choose a size. */
export function requiresSize(product) {
  return offeredSizes(product).length > 0;
}

/**
 * A cart line is ready for checkout when its product has no sizes, or its
 * chosen size is one of them. Lines saved before sizes were known (no
 * `sizes` list yet) are checked by the server quote instead.
 */
export function hasValidSize(item) {
  const sizes = offeredSizes(item);
  if (sizes.length === 0) return true;
  const chosen = typeof item?.size === "string" ? item.size.trim().toLowerCase() : "";
  return sizes.some((size) => size.toLowerCase() === chosen);
}

/** Admin input -> clean list. Throws a readable error for invalid sizes. */
export function normalizeSizeList(values) {
  if (values == null) return [];
  if (!Array.isArray(values)) throw new Error("Sizes must be a list.");
  const sizes = [];
  const seen = new Set();
  for (const value of values) {
    const size = typeof value === "string" ? value.trim() : "";
    if (!size || size.length > MAX_SIZE_LENGTH || !SIZE_PATTERN.test(size)) {
      throw new Error(
        `Each size must be 1-${MAX_SIZE_LENGTH} letters, numbers, spaces or . / + -`,
      );
    }
    if (!seen.has(size.toLowerCase())) {
      seen.add(size.toLowerCase());
      sizes.push(size);
    }
  }
  if (sizes.length > MAX_PRODUCT_SIZES) {
    throw new Error(`A product can offer at most ${MAX_PRODUCT_SIZES} sizes.`);
  }
  return sizes;
}

// Body measurements for the standard sizes, shown in the size guide. Only the
// rows for sizes the product is offered in are shown.
export const SIZE_CHART = Object.freeze([
  Object.freeze({ size: "S", bust: '34"', waist: '28"', hip: '36"' }),
  Object.freeze({ size: "M", bust: '36"', waist: '30"', hip: '38"' }),
  Object.freeze({ size: "L", bust: '38"', waist: '32"', hip: '40"' }),
  Object.freeze({ size: "XL", bust: '40"', waist: '34"', hip: '42"' }),
]);

/** Size-guide rows for the sizes a product offers ([] when none match). */
export function sizeChartRows(product) {
  const wanted = new Set(offeredSizes(product).map((size) => size.toLowerCase()));
  return SIZE_CHART.filter((row) => wanted.has(row.size.toLowerCase()));
}
