// Hidden categories: their storefront page shows "not available" instead of
// a product list. Product pages (/product/:id) are never affected.
import { storefront } from "../services/storefrontState.js";

const WAIT_MS = 2500;

export async function categoryGuard(to, state = storefront, { waitMs = WAIT_MS } = {}) {
  const slug = to.meta?.categorySlug;
  if (!slug) return true;
  // Do not hold up navigation if the API is slow: show the page as before.
  await Promise.race([
    state.loadCategories(),
    new Promise((resolve) => setTimeout(resolve, waitMs)),
  ]);
  if (state.isCategoryShown(slug)) return true;
  return { name: "CategoryUnavailable", params: { slug }, replace: true };
}
