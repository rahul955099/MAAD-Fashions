// Customer policy routes, page titles and scrolling, kept apart from
// router/index.js so they can be tested without loading every page.
import { POLICIES } from "../content/policies.js";

export const SITE_NAME = "MAAD Fashions";

/** One route per policy page, all rendered by the same component. */
export function createPolicyRoutes(component) {
  return POLICIES.map((policy) => ({
    path: policy.path,
    name: policy.routeName,
    component,
    meta: { title: policy.title, policySlug: policy.slug },
  }));
}

/** Browser tab title for a route: "<page> | MAAD Fashions". */
export function pageTitle(route) {
  const title = typeof route?.meta?.title === "string" ? route.meta.title.trim() : "";
  return title ? `${title} | ${SITE_NAME}` : SITE_NAME;
}

// Offset for the fixed navbar when jumping to an #anchor.
const ANCHOR_OFFSET = 96;

/**
 * Back/forward restores the old position; a link with #anchor scrolls to it;
 * any other new page starts at the top (instead of mid-page).
 */
export function scrollBehavior(to, from, savedPosition) {
  if (savedPosition) return savedPosition;
  if (to.hash) return { el: to.hash, top: ANCHOR_OFFSET, behavior: "smooth" };
  if (to.path === from?.path) return false;
  return { top: 0 };
}
