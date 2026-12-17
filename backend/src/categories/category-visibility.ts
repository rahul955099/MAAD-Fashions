import type { Prisma } from '../generated/prisma/client';

/**
 * Storefront visibility of products.
 *
 * A product is public only when it is active AND its category is not hidden
 * (Category.isActive = false). Hiding a category in Admin → Categories must
 * remove its products from every public path: listings, search, suggestions,
 * related products, product details, wishlists and checkout. Admin routes do
 * not use these helpers, so staff can still manage those products.
 *
 * Product.category stores the category's `name`. A category with no Category
 * row is treated as visible; only an explicitly hidden one is excluded.
 */
type CategoryReader = Pick<Prisma.TransactionClient, 'category'>;

export async function hiddenCategoryNames(
  db: CategoryReader,
): Promise<string[]> {
  const rows = await db.category.findMany({
    where: { isActive: false },
    select: { name: true },
  });
  return rows.map((row) => row.name);
}

/** Conditions every public product query must include. */
export function publicProductConditions(
  hiddenCategories: readonly string[],
): Prisma.ProductWhereInput[] {
  const conditions: Prisma.ProductWhereInput[] = [{ isActive: true }];
  if (hiddenCategories.length > 0) {
    conditions.push({ category: { notIn: [...hiddenCategories] } });
  }
  return conditions;
}

export function publicProductWhere(
  hiddenCategories: readonly string[],
): Prisma.ProductWhereInput {
  const conditions = publicProductConditions(hiddenCategories);
  return conditions.length === 1 ? conditions[0] : { AND: conditions };
}

export function isPubliclyAvailable(
  product: { isActive: boolean; category: string },
  hiddenCategories: readonly string[],
): boolean {
  return product.isActive && !hiddenCategories.includes(product.category);
}
