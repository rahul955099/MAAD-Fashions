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
   ADD TO CART
========================================= */

const addToCart = (product) => {
  if (cart.recoveryRequired) return false;

  const existingItem = cart.items.find(
    (item) => String(item.id) === String(product.id),
  );

  if (existingItem) {
    const quantity = Number(existingItem.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity >= 99) {
      return false;
    }
    existingItem.quantity = quantity + 1;
  } else {
    cart.items.push({
      ...product,
      quantity: 1,
      size: product.size || "",
    });
  }

  return saveCart();
};

/* =========================================
   REMOVE FROM CART
========================================= */

const removeFromCart = (productId) => {
  if (cart.recoveryRequired) return false;

  const index = cart.items.findIndex(
    (item) => String(item.id) === String(productId),
  );

  if (index !== -1) {
    cart.items.splice(index, 1);
    return saveCart();
  }
  return false;
};

/* =========================================
   INCREASE QUANTITY
========================================= */

const increaseQuantity = (productId) => {
  if (cart.recoveryRequired) return false;

  const item = cart.items.find((item) => String(item.id) === String(productId));

  if (item) {
    const quantity = Number(item.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity >= 99) {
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

const decreaseQuantity = (productId) => {
  if (cart.recoveryRequired) return false;

  const item = cart.items.find((item) => String(item.id) === String(productId));

  if (!item) return false;

  const quantity = Number(item.quantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return false;
  }

  if (quantity > 1) {
    item.quantity = quantity - 1;
  } else {
    removeFromCart(productId);
    return true;
  }

  return saveCart();
};

/* =========================================
   SET PRODUCT SIZE
========================================= */

const setItemSize = (productId, size) => {
  if (cart.recoveryRequired) return false;

  const item = cart.items.find((item) => String(item.id) === String(productId));

  if (!item) return false;

  item.size = size;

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
    clearCart,
  };
}
