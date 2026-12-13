import { reactive, computed } from "vue";
import { api } from "../services/api.js";
import { authService } from "../services/auth.js";

// Guests: the wishlist is kept on this device (localStorage).
// Signed-in customers: the wishlist is stored in the database (GET/POST/DELETE
// /wishlist). At sign-in the device list is merged into the account and then
// cleared from the device; at sign-out the account list leaves the device.

const STORAGE_KEY = "maad_wishlist";

function storage() {
  return typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;
}

function loadGuestWishlist() {
  try {
    const parsed = JSON.parse(storage()?.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.id != null) : [];
  } catch {
    return [];
  }
}

function saveGuestWishlist(items) {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full or unavailable: the in-memory list still works.
  }
}

/** Server item -> the product shape the storefront components use. */
export function fromServerItem(item) {
  const product = item?.product ?? {};
  const image = product.image ?? product.images?.[0]?.url ?? null;
  return {
    id: Number(item.productId ?? product.id),
    name: product.name ?? "",
    teluguName: product.teluguName ?? null,
    category: product.category ?? "",
    subCategory: product.subCategory ?? "",
    // What the customer pays: the discount price when there is one.
    price: Number(product.salePrice ?? product.price ?? 0),
    stock: Number(product.stock ?? 0),
    image,
    images: image ? [{ url: image }] : [],
    available: item.available !== false,
  };
}

function toGuestItem(product) {
  const image = product?.image ?? product?.images?.[0]?.url ?? product?.imageUrl ?? null;
  return {
    id: product.id,
    name: product.name ?? "",
    teluguName: product.teluguName ?? null,
    category: product.category ?? "",
    subCategory: product.subCategory ?? "",
    price: Number(product.price ?? 0),
    stock: product.stock,
    image,
    images: image ? [{ url: image }] : [],
  };
}

export function createWishlist({ apiClient = api, authentication = authService } = {}) {
  const wishlist = reactive({
    items: loadGuestWishlist(),
    // "guest" (device list) or "account" (database list).
    mode: "guest",
    syncing: false,
    error: "",
  });
  let syncedToken = null;

  // A stored customer token that has not been found invalid. If it has
  // expired, the API answers 401, the auth service marks it invalid and
  // `auth-changed` brings the wishlist back to guest mode.
  const customerToken = () => {
    const token = authentication.getToken("customer");
    const status = authentication.state?.customer?.status;
    return token && (status === "authenticated" || status === "cached") ? token : null;
  };
  const authOptions = (token) => ({ auth: { context: "customer", token } });

  function applyServerList(response) {
    const items = Array.isArray(response?.items) ? response.items : [];
    wishlist.items = items.map(fromServerItem);
  }

  /** Called on start and whenever the customer session changes. */
  async function sync() {
    const token = customerToken();

    if (!token) {
      if (wishlist.mode === "account") {
        // Signed out: the account's list must not stay on this device.
        wishlist.mode = "guest";
        wishlist.items = loadGuestWishlist();
      }
      syncedToken = null;
      return;
    }
    if (token === syncedToken) return;
    syncedToken = token;

    wishlist.syncing = true;
    wishlist.error = "";
    try {
      const guestIds = loadGuestWishlist()
        .map((item) => Number(item.id))
        .filter((id) => Number.isSafeInteger(id) && id > 0)
        .slice(0, 100);
      const response = guestIds.length
        ? await apiClient.post("/wishlist/merge", { productIds: guestIds }, authOptions(token))
        : await apiClient.get("/wishlist", authOptions(token));
      if (customerToken() !== token) return;
      saveGuestWishlist([]);
      wishlist.mode = "account";
      applyServerList(response);
    } catch {
      syncedToken = null;
      wishlist.error = "Your saved wishlist could not be loaded. Showing this device's list.";
    } finally {
      wishlist.syncing = false;
    }
  }

  async function serverCall(change, request) {
    const token = customerToken();
    const before = wishlist.items.slice();
    change();
    if (wishlist.mode !== "account" || !token) {
      saveGuestWishlist(wishlist.items);
      return;
    }
    try {
      applyServerList(await request(authOptions(token)));
      wishlist.error = "";
    } catch (error) {
      wishlist.items = before;
      wishlist.error = error?.message || "The wishlist could not be updated.";
    }
  }

  const isInWishlist = (productId) =>
    wishlist.items.some((item) => String(item.id) === String(productId));

  const addToWishlist = (product) => {
    if (!product || product.id == null || isInWishlist(product.id)) return Promise.resolve();
    return serverCall(
      () => wishlist.items.unshift(toGuestItem(product)),
      (options) => apiClient.post("/wishlist", { productId: Number(product.id) }, options),
    );
  };

  const removeFromWishlist = (productId) => {
    if (!isInWishlist(productId)) return Promise.resolve();
    return serverCall(
      () => {
        wishlist.items = wishlist.items.filter((item) => String(item.id) !== String(productId));
      },
      (options) => apiClient.delete(`/wishlist/${Number(productId)}`, options),
    );
  };

  const toggleWishlist = (product) =>
    isInWishlist(product?.id) ? removeFromWishlist(product.id) : addToWishlist(product);

  const clearWishlist = () =>
    serverCall(
      () => {
        wishlist.items = [];
      },
      (options) => apiClient.delete("/wishlist", options),
    );

  return {
    state: wishlist,
    sync,
    wishlistItems: computed(() => wishlist.items),
    wishlistCount: computed(() => wishlist.items.length),
    wishlistError: computed(() => wishlist.error),
    addToWishlist,
    removeFromWishlist,
    toggleWishlist,
    isInWishlist,
    clearWishlist,
  };
}

const shared = createWishlist();

if (typeof window !== "undefined") {
  authService.refreshFromStorage?.("customer");
  shared.sync();
  window.addEventListener("auth-changed", () => {
    shared.sync();
  });
}

export function useWishlist() {
  return shared;
}
