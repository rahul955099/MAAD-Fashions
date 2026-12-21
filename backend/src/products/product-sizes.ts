import { BadRequestException } from '@nestjs/common';

/**
 * Sizes a product is offered in (Product.sizes), e.g. ["S", "M", "L"],
 * ["Free Size"] or ["2-3Y", "4-5Y"]. An empty list means the product has no
 * size choice. Stock stays per product: sizes are a choice recorded on the
 * order line, not separate inventory.
 */
export const MAX_PRODUCT_SIZES = 12;
export const MAX_SIZE_LENGTH = 20;
// Same characters the order line accepts (OrderItemDto.size).
export const PRODUCT_SIZE_PATTERN = /^[A-Za-z0-9 ./+-]+$/;

/**
 * Trims, validates and de-duplicates (case-insensitively, first spelling
 * wins) the sizes an admin enters. Keeps the admin's order.
 */
export function normalizeProductSizes(value: unknown): string[] {
  if (value == null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new BadRequestException('Product sizes must be a list.');
  }

  const sizes: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    const size = typeof entry === 'string' ? entry.trim() : '';
    if (
      !size ||
      size.length > MAX_SIZE_LENGTH ||
      !PRODUCT_SIZE_PATTERN.test(size)
    ) {
      throw new BadRequestException(
        `Each size must be 1-${MAX_SIZE_LENGTH} letters, numbers, spaces or . / + -`,
      );
    }
    const key = size.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      sizes.push(size);
    }
  }

  if (sizes.length > MAX_PRODUCT_SIZES) {
    throw new BadRequestException(
      `A product can offer at most ${MAX_PRODUCT_SIZES} sizes.`,
    );
  }
  return sizes;
}

export type ResolvedOrderSize =
  { size: string | null; issue: null } | { size: null; issue: string };

/**
 * The size stored on an order line for a product offering `offered` sizes.
 * - Product without sizes: any size sent is ignored (stored as null).
 * - Product with sizes: one of them is required; the product's own spelling
 *   is stored (matching is case-insensitive).
 */
export function resolveOrderSize(
  offered: readonly string[] | null | undefined,
  requested: unknown,
): ResolvedOrderSize {
  const sizes: readonly string[] = offered ?? [];
  if (sizes.length === 0) {
    return { size: null, issue: null };
  }

  const wanted = typeof requested === 'string' ? requested.trim() : '';
  if (!wanted) {
    return { size: null, issue: 'Choose a size for this product.' };
  }

  const match = sizes.find(
    (size) => size.toLowerCase() === wanted.toLowerCase(),
  );
  return match
    ? { size: match, issue: null }
    : {
        size: null,
        issue: `Size ${wanted.slice(0, MAX_SIZE_LENGTH)} is not available for this product.`,
      };
}
