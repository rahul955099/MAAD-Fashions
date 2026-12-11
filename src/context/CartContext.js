import { reactive, computed } from "vue";

const STORAGE_KEY = "maad_cart";

export function parseStoredCart(value) {
  if (!value) {
    return { items: [], error: "", recoveryRequired: false };
  }

  try {
    const parsedCart = JSON.parse(value);
    if (!Array.isArray(parsedCart)) {
      return {
        items: [],
        error: "Saved cart data is not a product list. Recover it before checkout.",
        recoveryRequired: true,
      };
    }

    return {
      items: parsedCart.map((item, index) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          return {
            id: `invalid-cart-item-${index}`,
            name: "Unrecognized saved cart item",
            quantity: null,
            size: "",
            __invalidCartItem: true,
            originalValue: item,
          };
        }

        const quantity = Number(item.quantity);
        return {
          ...item,
          id: item.id ?? `invalid-cart-item-${index}`,
          quantity:
            Number.isSafeInteger(quantity) && quantity > 0
              ? quantity
              : item.quantity,
          size: typeof item.size === "string" ? item.size : "",
        };
      }),
      error: "",
      recoveryRequired: false,
    };
  } catch {
    return {
      items: [],
      error: "Saved cart data could not be read. Recover it before checkout.",
      recoveryRequired: true,
    };
  }
}

function loadCart() {
  try {
    if (typeof globalThis.localStorage === "undefined") {
      return {
        items: [],
        error: "Cart storage is unavailable in this browser.",
        recoveryRequired: false,
      };
    }
    return parseStoredCart(globalThis.localStorage.getItem(STORAGE_KEY));
  } catch {
    return {
      items: [],
      error: "Saved cart data could not be read. Recover it before checkout.",
      recoveryRequired: true,
    };
  }
}

const initialCart = loadCart();
const cart = reactive({
  items: initialCart.items,
  error: initialCart.error,
  recoveryRequired: initialCart.recoveryRequired,
});

/* =========================================
   SAVE CART
========================================= */

function saveCart() {
  try {
    if (cart.recoveryRequired) {
      return false;
    }
    if (typeof globalThis.localStorage === "undefined") {
      cart.error = "Cart storage is unavailable in this browser.";
      return false;
    }
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart.items));
    cart.error = "";
    return true;
  } catch {
    console.error("Unable to save cart");
    cart.error = "Your cart could not be saved in this browser.";
    return false;
  }
}

/* =========================================
   CART LINES (pure helpers, exported for tests)
   A line is one product in one size: the same product in two sizes is two
   lines, each keeping its own size and quantity.
========================================= */

const MAX_LINE_QUANTITY = 99;

const sizeKey = (size) => (typeof size === "string" ? size.trim() : "");

/** Index of the line for this product and size, or -1. */
export function findLineIndex(items, productId, size) {
  return items.findIndex(
    (item) =>
      String(item.id) === String(productId) && sizeKey(item.size) === sizeKey(size),
  );
}

/** Adds one unit of `product` (in product.size) to `items`. */
export function addLine(items, product) {
  const index = findLineIndex(items, product.id, product.size);
  if (index !== -1) {
    const quantity = Number(items[index].quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity >= MAX_LINE_QUANTITY) {
      return false;
    }
    items[index].quantity = quantity + 1;
    return true;
  }
  items.push({ ...product, quantity: 1, size: sizeKey(product.size) });
  return true;
}

/**
 * Changes the size of one line. If the product is already in the bag in the
 * new size, the two lines are merged (up to the quantity limit).
 */
export function changeLineSize(items, productId, fromSize, toSize) {
  const index = findLineIndex(items, productId, fromSize);
  if (index === -1) return false;
  const target = sizeKey(toSize);
  if (target === sizeKey(fromSize)) return true;

  const existing = findLineIndex(items, productId, target);
  if (existing === -1) {
    items[index].size = target;
    return true;
  }
  const merged = Number(items[existing].quantity) + Number(items[index].quantity);
  if (!Number.isSafeInteger(merged) || merged > MAX_LINE_QUANTITY) return false;
  items[existing].quantity = merged;
  items.splice(index, 1);
  return true;
}

/** Records the sizes a product is offered in on every line of it. */
export function setOfferedSizes(items, productId, sizes) {
  let changed = false;
  for (const item of items) {
    if (String(item.id) === String(productId)) {
      item.sizes = Array.isArray(sizes) ? [...sizes] : [];
      changed = true;
    }
  }
  return changed;
}

/* =========================================
   ADD TO CART
========================================= */

const addToCart = (product) => {
  if (cart.recoveryRequired) return false;
  if (!addLine(cart.items, product)) return false;
  return saveCart();
};

/* =========================================
   REMOVE FROM CART (one line: product + size)
========================================= */

const removeFromCart = (productId, size) => {
  if (cart.recoveryRequired) return false;

  const index = findLineIndex(cart.items, productId, size);

  if (index !== -1) {
    cart.items.splice(index, 1);
    return saveCart();
  }
  return false;
};

/* =========================================
   INCREASE QUANTITY
========================================= */

const increaseQuantity = (productId, size) => {
  if (cart.recoveryRequired) return false;

  const item = cart.items[findLineIndex(cart.items, productId, size)];

  if (item) {
    const quantity = Number(item.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity >= MAX_LINE_QUANTITY) {
      return false;
    }
    item.quantity = quantity + 1;
    return saveCart();
  }
  return false;
};

/* =========================================
   DECREASE QUANTITY
========================================= */

const decreaseQuantity = (productId, size) => {
  if (cart.recoveryRequired) return false;

  const item = cart.items[findLineIndex(cart.items, productId, size)];

  if (!item) return false;

  const quantity = Number(item.quantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return false;
  }

  if (quantity > 1) {
    item.quantity = quantity - 1;
  } else {
    removeFromCart(productId, size);
    return true;
  }

  return saveCart();
};

/* =========================================
   SET PRODUCT SIZE (of one line)
========================================= */

const setItemSize = (productId, fromSize, toSize) => {
  if (cart.recoveryRequired) return false;
  if (!changeLineSize(cart.items, productId, fromSize, toSize)) return false;
  return saveCart();
};

/* =========================================
   OFFERED SIZES (from the server quote)
========================================= */

const updateOfferedSizes = (productId, sizes) => {
  if (cart.recoveryRequired) return false;
  if (!setOfferedSizes(cart.items, productId, sizes)) return false;
  return saveCart();
};

/* =========================================
   CLEAR CART
========================================= */

const clearCart = () => {
  cart.items.splice(0, cart.items.length);
  cart.error = "";
  cart.recoveryRequired = false;
  return saveCart();
};

/* =========================================
   CART ITEMS
========================================= */

const cartItems = computed(() => cart.items);

/* =========================================
   TOTAL NUMBER OF PRODUCTS
========================================= */

const cartCount = computed(() => {
  return cart.items.reduce((total, item) => {
    const quantity = Number(item?.quantity);
    return total + (Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0);
  }, 0);
});

/* =========================================
   CART TOTAL PRICE
========================================= */

const cartTotal = computed(() => {
  return cart.items.reduce((total, item) => {
    const price = Number(item?.price);
    const quantity = Number(item?.quantity);
    if (
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1
    ) {
      return total;
    }
    return total + price * quantity;
  }, 0);
});

/* =========================================
   EXPORT
========================================= */

export function useCart() {
  return {
    cartItems,
    cartCount,
    cartTotal,
    cartError: computed(() => cart.error),
    cartRecoveryRequired: computed(() => cart.recoveryRequired),

    addToCart,
    removeFromCart,
    increaseQuantity,
    decreaseQuantity,
    setItemSize,
    updateOfferedSizes,
    clearCart,
  };
}
