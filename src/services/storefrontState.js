// Storefront view of the admin-managed categories and store settings.
//
// Loaded once per page load from the public endpoints (GET /categories and
// GET /settings/public). If they cannot be reached, the storefront keeps its
// previous behaviour: every built-in category stays visible and checkout is
// not blocked here (the backend still refuses orders while they are paused).
import { reactive } from "vue";
import { storeOpsService } from "./storeOps.js";

/** Built-in category pages, by URL slug (matches the Category table seeds). */
export const CATEGORY_ROUTES = Object.freeze({
  dresses: "/dresses",
  sarees: "/sarees",
  "kids-wear": "/kids-wear",
  "customised-dresses": "/customised-dresses",
});

export function slugForPath(path) {
  const match = Object.entries(CATEGORY_ROUTES).find(([, route]) => route === path);
  return match ? match[0] : null;
}

export function createStorefrontState({ service = storeOpsService } = {}) {
  const state = reactive({
    categoriesLoaded: false,
    // null = unknown (not loaded or failed): treat every category as shown.
    activeSlugs: null,
    categories: [],
    settings: null,
  });
  let categoriesPromise = null;
  let settingsPromise = null;

  function loadCategories({ force = false } = {}) {
    if (!categoriesPromise || force) {
      categoriesPromise = service
        .publicCategories()
        .then((list) => {
          state.categories = list;
          state.activeSlugs = new Set(list.map((c) => c.slug));
        })
        .catch(() => {
          state.activeSlugs = null;
          categoriesPromise = null; // try again on the next navigation
        })
        .finally(() => {
          state.categoriesLoaded = true;
        });
    }
    return categoriesPromise;
  }

  function loadSettings({ force = false } = {}) {
    if (!settingsPromise || force) {
      settingsPromise = service
        .publicSettings()
        .then((settings) => {
          state.settings = settings;
        })
        .catch(() => {
          settingsPromise = null;
        });
    }
    return settingsPromise;
  }

  /** True unless the admin has hidden this category. */
  function isCategoryShown(slug) {
    return !state.activeSlugs || state.activeSlugs.has(slug);
  }

  /** First category page that is shown (for "Categories" shortcuts). */
  function firstCategoryPath() {
    const slug = Object.keys(CATEGORY_ROUTES).find((s) => isCategoryShown(s));
    return slug ? CATEGORY_ROUTES[slug] : "/";
  }

  function category(slug) {
    return state.categories.find((c) => c.slug === slug) ?? null;
  }

  return { state, loadCategories, loadSettings, isCategoryShown, firstCategoryPath, category };
}

export const storefront = createStorefrontState();
