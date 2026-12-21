/**
 * The unit price a customer pays: the discount price when one is set,
 * otherwise the regular price. Orders and quotes use only this.
 */
export function effectiveUnitPrice<T>(product: {
  price: T;
  salePrice?: T | null;
}): T {
  return product.salePrice != null ? product.salePrice : product.price;
}
