<template>
  <div
    class="min-h-screen overflow-x-hidden bg-[#fffaf8] pb-20 pt-24 text-[#302525] lg:pb-0"
  >
    <div class="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8">
      <!-- HEADER -->

      <div class="mb-6 text-center sm:mb-10">
        <p
          class="text-[10px] font-semibold tracking-[0.25em] text-[#9b4056] sm:text-sm sm:tracking-[0.3em]"
        >
          MAAD FASHIONS
        </p>
        <h1
          class="mt-1 font-serif text-3xl font-bold text-[#302525] sm:mt-2 sm:text-5xl"
        >
          Checkout
        </h1>
        <p class="mt-2 text-sm text-[#806d6d] sm:mt-3">Complete your order</p>
      </div>

      <div class="grid gap-4 pb-6 sm:gap-6 lg:grid-cols-3 lg:gap-8">
        <!-- LEFT -->

        <div
          class="rounded-2xl border border-[#eadedb] bg-white p-4 shadow-[0_8px_30px_rgba(80,40,45,0.04)] sm:p-6 lg:col-span-2 lg:p-8"
        >
          <form novalidate @submit.prevent="submitOrder">
            <div
              v-if="cartItems.length === 0"
              class="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              role="status"
            >
              Your cart is empty.
              <RouterLink to="/cart" class="font-semibold underline">
                Return to cart
              </RouterLink>
            </div>
            <!-- DELIVERY -->

            <div class="mb-5 sm:mb-7">
              <h2
                class="font-serif text-xl font-semibold text-[#302525] sm:text-2xl"
              >
                Delivery Details
              </h2>
              <p class="mt-1 text-xs text-[#806d6d] sm:text-sm">
                Enter the address where you want your COD order delivered.
              </p>
            </div>

            <!-- SAVED ADDRESSES (signed-in customers) -->
            <fieldset
              v-if="savedAddresses.length"
              class="mb-5 rounded-xl border border-[#eadedb] bg-[#fffaf8] p-3 sm:p-4"
            >
              <legend class="px-1 text-xs font-semibold text-[#5d4b48] sm:text-sm">
                Deliver to a saved address
              </legend>
              <div class="grid gap-2 sm:grid-cols-2">
                <label
                  v-for="saved in savedAddresses"
                  :key="saved.id"
                  class="flex cursor-pointer gap-2 rounded-xl border bg-white p-3 text-xs sm:text-sm"
                  :class="selectedAddressId === saved.id ? 'border-[#9b4056] ring-1 ring-[#9b4056]/30' : 'border-[#eadedb]'"
                >
                  <input
                    type="radio"
                    name="saved-address"
                    class="mt-0.5 accent-[#9b4056]"
                    :checked="selectedAddressId === saved.id"
                    @change="useSavedAddress(saved)"
                  />
                  <span class="min-w-0">
                    <strong class="block text-[#302525]">
                      {{ saved.label || saved.fullName }}<span v-if="saved.isDefault" class="font-normal text-[#9b4056]"> · Default</span>
                    </strong>
                    <span class="block truncate text-[#806d6d]">
                      {{ saved.address }}, {{ saved.city }} {{ saved.postalCode }}
                    </span>
                  </span>
                </label>
              </div>
            </fieldset>

            <div
              v-if="ordersPaused"
              class="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              role="status"
            >
              <strong class="block">Orders are paused</strong>
              {{ ordersPausedMessage }}
            </div>
            <div
              v-if="errorMessage"
              class="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              role="alert"
            >
              {{ errorMessage }}
            </div>
            <div
              v-if="authMessage"
              class="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              role="status"
            >
              {{ authMessage }}
              <RouterLink
                v-if="loginRequired"
                :to="{ name: 'Login', query: { redirect: '/checkout' } }"
                class="ml-1 font-semibold underline underline-offset-2"
              >
                Sign in
              </RouterLink>
              <button
                v-else
                type="button"
                class="ml-1 font-semibold underline underline-offset-2"
                @click="refreshCustomerSession(true)"
              >
                Retry verification
              </button>
            </div>

            <!-- FULL NAME -->

            <div class="mb-4 sm:mb-5">
              <label
                class="mb-1.5 block text-sm font-medium text-[#493838] sm:mb-2"
              >
                Full Name
              </label>
              <input
                v-model="customer.name"
                type="text"
                autocomplete="name"
                maxlength="100"
                required
                placeholder="Enter your full name"
                @input="clearFieldError('name')"
                class="w-full rounded-xl border border-[#dfceca] bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-[#b4a3a0] focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056] sm:px-4 sm:py-3"
              />
              <p v-if="fieldErrors.name" class="mt-1 text-xs text-red-600">
                {{ fieldErrors.name }}
              </p>
            </div>

            <!-- EMAIL -->

            <div class="mb-4 sm:mb-5">
              <label
                class="mb-1.5 block text-sm font-medium text-[#493838] sm:mb-2"
              >
                Email Address
              </label>
              <input
                v-model="customer.email"
                type="email"
                autocomplete="email"
                maxlength="254"
                required
                placeholder="Enter your email"
                @input="clearFieldError('email')"
                class="w-full rounded-xl border border-[#dfceca] bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-[#b4a3a0] focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056] sm:px-4 sm:py-3"
              />
              <p v-if="fieldErrors.email" class="mt-1 text-xs text-red-600">
                {{ fieldErrors.email }}
              </p>
            </div>

            <!-- PHONE -->

            <div class="mb-4 sm:mb-5">
              <label
                class="mb-1.5 block text-sm font-medium text-[#493838] sm:mb-2"
              >
                Phone Number
              </label>
              <input
                v-model="customer.phone"
                type="tel"
                inputmode="tel"
                autocomplete="tel"
                maxlength="20"
                required
                placeholder="Enter your phone number"
                @input="clearFieldError('phone')"
                class="w-full rounded-xl border border-[#dfceca] bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-[#b4a3a0] focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056] sm:px-4 sm:py-3"
              />
              <p v-if="fieldErrors.phone" class="mt-1 text-xs text-red-600">
                {{ fieldErrors.phone }}
              </p>
            </div>

            <!-- ADDRESS -->

            <div class="mb-4 sm:mb-5">
              <label
                class="mb-1.5 block text-sm font-medium text-[#493838] sm:mb-2"
              >
                Address
              </label>
              <textarea
                v-model="customer.address"
                rows="3"
                autocomplete="street-address"
                maxlength="300"
                required
                placeholder="House number, street, area"
                @input="clearFieldError('address')"
                class="w-full resize-none rounded-xl border border-[#dfceca] bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-[#b4a3a0] focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056] sm:px-4"
              ></textarea>
              <p v-if="fieldErrors.address" class="mt-1 text-xs text-red-600">
                {{ fieldErrors.address }}
              </p>
            </div>

            <!-- CITY / STATE / PIN -->

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-5">
              <!-- CITY -->

              <div>
                <label
                  class="mb-1.5 block text-sm font-medium text-[#493838] sm:mb-2"
                >
                  City
                </label>
                <input
                  v-model="customer.city"
                  type="text"
                  autocomplete="address-level2"
                  maxlength="100"
                  required
                  placeholder="City"
                  @input="clearFieldError('city')"
                  class="w-full rounded-xl border border-[#dfceca] bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-[#b4a3a0] focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056] sm:px-4"
                />
                <p v-if="fieldErrors.city" class="mt-1 text-xs text-red-600">
                  {{ fieldErrors.city }}
                </p>
              </div>

              <!-- STATE -->

              <div>
                <label
                  class="mb-1.5 block text-sm font-medium text-[#493838] sm:mb-2"
                >
                  State
                </label>
                <input
                  v-model="customer.state"
                  type="text"
                  autocomplete="address-level1"
                  maxlength="100"
                  required
                  placeholder="State"
                  @input="clearFieldError('state')"
                  class="w-full rounded-xl border border-[#dfceca] bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-[#b4a3a0] focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056] sm:px-4"
                />
                <p v-if="fieldErrors.state" class="mt-1 text-xs text-red-600">
                  {{ fieldErrors.state }}
                </p>
              </div>

              <!-- PIN -->

              <div>
                <label
                  class="mb-1.5 block text-sm font-medium text-[#493838] sm:mb-2"
                >
                  PIN Code
                </label>
                <input
                  v-model="customer.pincode"
                  type="text"
                  inputmode="numeric"
                  autocomplete="postal-code"
                  maxlength="20"
                  required
                  placeholder="PIN Code"
                  @input="clearFieldError('pincode')"
                  class="w-full rounded-xl border border-[#dfceca] bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-[#b4a3a0] focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056] sm:px-4"
                />
                <p v-if="fieldErrors.pincode" class="mt-1 text-xs text-red-600">
                  {{ fieldErrors.pincode }}
                </p>
              </div>
            </div>

            <label
              v-if="canSaveAddress"
              class="mt-4 flex items-center gap-2 text-xs text-[#5d4b48] sm:text-sm"
            >
              <input
                v-model="saveNewAddress"
                type="checkbox"
                class="h-4 w-4 accent-[#9b4056]"
              />
              Save this address to my account
            </label>

            <!-- PAYMENT -->

            <div class="mt-8 sm:mt-10">
              <h2
                class="font-serif text-xl font-semibold text-[#302525] sm:text-2xl"
              >
                Payment Method
              </h2>
              <p class="mt-1 text-xs text-[#806d6d] sm:text-sm">
                Cash on Delivery is the only payment method for this launch.
              </p>
            </div>

            <div
              class="mt-4 rounded-xl border border-[#9b4056] bg-[#fff7f8] p-4"
            >
              <p class="text-sm font-semibold text-[#302525]">
                Cash on Delivery
              </p>
              <p class="mt-1 text-xs text-[#806d6d] sm:text-sm">
                Your order remains unpaid until delivery.
              </p>
            </div>
            <!-- SUBMIT -->

            <button
              type="submit"
              :disabled="processing || cartItems.length === 0 || cartRecoveryRequired || ordersPaused"
              class="mt-6 w-full rounded-full bg-[#9b4056] py-3.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(155,64,86,0.16)] transition hover:bg-[#84354a] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:mt-8 sm:py-4 sm:text-lg"
            >
              {{
                processing
                  ? "Placing Order..."
                  : `Place COD Order • ₹${displayTotal.toLocaleString("en-IN")}`
              }}
            </button>

            <p class="mt-3 text-center text-[11px] text-[#a08d8a] sm:text-xs">
              Your order details are securely submitted to MAAD Fashions.
            </p>
          </form>
        </div>

        <!-- RIGHT -->

        <div
          class="h-fit rounded-2xl border border-[#eadedb] bg-white p-4 shadow-[0_8px_30px_rgba(80,40,45,0.04)] sm:p-6 lg:sticky lg:top-28"
        >
          <div class="flex items-center justify-between">
            <h2
              class="font-serif text-xl font-semibold text-[#302525] sm:text-2xl"
            >
              Order Summary
            </h2>
            <span
              class="rounded-full bg-[#fff4f5] px-2.5 py-1 text-[10px] font-semibold text-[#9b4056] sm:text-xs"
            >
              {{ cartItems.length }}
              {{ cartItems.length === 1 ? "item" : "items" }}
            </span>
          </div>

          <!-- CART ITEMS -->

          <div class="mt-5 space-y-3 sm:mt-6 sm:space-y-4">
            <div
              v-for="item in cartItems"
              :key="`${item.id}|${item.size || ''}`"
              class="flex items-center justify-between gap-3 border-b border-[#eee1de] pb-3 sm:pb-4"
            >
              <div class="min-w-0">
                <p
                  class="truncate text-sm font-medium text-[#302525] sm:text-base"
                >
                  {{ item.name }}
                </p>
                <p class="mt-0.5 text-xs text-[#806d6d] sm:text-sm">
                  Qty: {{ item.quantity }}<span v-if="item.size">
                    · Size: {{ item.size }}</span>
                </p>
              </div>
              <p
                class="shrink-0 text-sm font-semibold text-[#913c52] sm:text-base"
              >
                ₹{{
                  (Number(item.price) * Number(item.quantity)).toLocaleString(
                    "en-IN",
                  )
                }}
              </p>
            </div>
          </div>

          <!-- SUBTOTAL -->

          <div
            class="mt-5 flex justify-between border-b border-[#eee1de] pb-3.5 sm:mt-6 sm:pb-4"
          >
            <span class="text-sm text-[#806d6d]">
              {{ serverQuote ? "Subtotal" : "Estimated subtotal" }}
            </span>
            <span class="text-sm font-medium sm:text-base">
              ₹{{
                (serverQuote ? Number(serverQuote.subtotal) : cartTotal).toLocaleString(
                  "en-IN",
                )
              }}
            </span>
          </div>

          <!-- DELIVERY -->

          <div class="flex justify-between py-3.5 sm:py-4">
            <span class="text-sm text-[#806d6d]">Delivery charges</span>
            <span class="text-right text-xs font-medium text-[#806d6d]">
              Not specified by the current API
            </span>
          </div>

          <!-- TOTAL -->

          <div
            class="flex items-center justify-between border-t border-[#eee1de] pt-4 sm:pt-5"
          >
            <span class="text-base font-semibold text-[#302525] sm:text-xl">
              {{ serverQuote ? "Total" : "Estimated total" }}
            </span>
            <span class="text-lg font-bold text-[#913c52] sm:text-xl">
              ₹{{ displayTotal.toLocaleString("en-IN") }}
            </span>
          </div>

          <!-- SERVER QUOTE STATUS -->

          <p
            v-if="quoteLoading"
            class="mt-3 text-xs text-[#806d6d]"
            role="status"
          >
            Confirming current prices and stock…
          </p>
          <p
            v-else-if="serverQuote && serverQuote.valid"
            class="mt-3 text-xs text-[#4f7a55]"
          >
            Prices and stock confirmed by MAAD Fashions.
          </p>
          <div
            v-if="quoteIssues.length"
            class="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-700"
            role="alert"
          >
            <p class="font-semibold">Please update your cart:</p>
            <ul class="mt-1 list-disc pl-4">
              <li v-for="issue in quoteIssues" :key="issue">{{ issue }}</li>
            </ul>
          </div>
          <div
            v-if="quoteError"
            class="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800"
            role="alert"
          >
            {{ quoteError }}
            <button
              type="button"
              class="ml-1 font-semibold underline"
              @click="refreshQuote"
            >
              Retry
            </button>
          </div>

          <!-- DEMO PAYMENT -->

          <div
            class="mt-5 rounded-xl bg-[#fff4e6] p-3 text-center text-[11px] leading-5 text-[#8a6237] sm:mt-6 sm:text-sm"
          >
            Online payments are not enabled.             The backend rechecks product availability and calculates the actual total. COD orders remain unpaid until delivery.
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useCart } from "../context/CartContext.js";
import { authService } from "../services/auth.js";
import { createCheckoutCoordinator } from "../services/checkout.js";
import { createIdempotencyKey, ordersService } from "../services/orders.js";
import { accountService, deliveryContactErrors } from "../services/account.js";
import { hasValidSize } from "../services/productSizes.js";

const router = useRouter();
const {
  cartItems,
  cartTotal,
  clearCart,
  cartRecoveryRequired,
  updateOfferedSizes,
} = useCart();
const checkoutCoordinator = createCheckoutCoordinator({
  orderClient: ordersService,
  clearCart,
});

const customer = reactive({
  name: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
});
const fieldErrors = reactive({
  name: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
});
const processing = ref(false);
const errorMessage = ref("");

// Sent with every retry of this checkout; a repeated submission returns the
// order already placed instead of creating a duplicate. Renewed after success.
let orderAttemptKey = createIdempotencyKey();

/* SAVED ADDRESSES */
const savedAddresses = ref([]);
const selectedAddressId = ref(null);
const saveNewAddress = ref(false);

function useSavedAddress(saved) {
  selectedAddressId.value = saved.id;
  customer.name = saved.fullName;
  customer.phone = saved.phone;
  customer.address = saved.address;
  customer.city = saved.city;
  customer.state = saved.state;
  customer.pincode = saved.postalCode;
  for (const field of Object.keys(fieldErrors)) fieldErrors[field] = "";
}

async function loadSavedAddresses() {
  try {
    savedAddresses.value = await accountService.listAddresses();
    const preferred = savedAddresses.value.find((a) => a.isDefault);
    if (preferred && !customer.address) useSavedAddress(preferred);
  } catch {
    savedAddresses.value = [];
  }
}

const canSaveAddress = computed(
  () =>
    authService.state.customer.status === "authenticated" &&
    selectedAddressId.value === null &&
    savedAddresses.value.length < 10 &&
    !matchesSavedAddress.value,
);

const matchesSavedAddress = computed(() =>
  savedAddresses.value.some(
    (a) =>
      a.address === customer.address.trim() &&
      a.postalCode === customer.pincode.trim() &&
      a.city === customer.city.trim(),
  ),
);

// Server-side quote: prices, totals and stock come from the database, never
// from the browser. The order endpoint recalculates them again on submit.
const serverQuote = ref(null);
const quoteLoading = ref(false);
const quoteError = ref("");
let quoteRequestId = 0;

// The store owner can pause new orders (Store Settings). The quote reports it;
// the backend also refuses the order itself, so this is only a friendly notice.
const ordersPaused = computed(() => serverQuote.value?.acceptingOrders === false);
const ordersPausedMessage = computed(
  () =>
    serverQuote.value?.ordersPausedMessage ||
    "We are not accepting new orders right now. Please check back soon.",
);

const quoteIssues = computed(() =>
  (serverQuote.value?.items ?? [])
    .filter((line) => !line.available)
    .map(
      (line) =>
        `${line.name || "A product"}${line.size ? ` (${line.size})` : ""}: ${line.issue}`,
    ),
);
const displayTotal = computed(() =>
  serverQuote.value ? Number(serverQuote.value.total) : cartTotal.value,
);

async function refreshQuote() {
  const requestId = ++quoteRequestId;
  if (!cartItems.value.length || cartRecoveryRequired.value) {
    serverQuote.value = null;
    quoteError.value = "";
    quoteLoading.value = false;
    return;
  }

  quoteLoading.value = true;
  quoteError.value = "";
  try {
    const quote = await ordersService.quoteCart(cartItems.value);
    if (requestId === quoteRequestId) {
      serverQuote.value = quote;
      // Keep each line's offered sizes in step with the product.
      for (const line of quote.items) {
        if (Array.isArray(line.sizes) && (line.sizes.length || line.available)) {
          updateOfferedSizes(line.productId, line.sizes);
        }
      }
    }
  } catch (error) {
    if (requestId === quoteRequestId) {
      serverQuote.value = null;
      quoteError.value =
        error?.message || "Current prices could not be confirmed.";
    }
  } finally {
    if (requestId === quoteRequestId) quoteLoading.value = false;
  }
}

watch(
  () =>
    cartItems.value
      .map((item) => `${item.id}:${item.quantity}:${item.size || ""}`)
      .join("|"),
  refreshQuote,
  { immediate: true },
);
const authMessage = ref("");
const loginRequired = ref(false);

function clearFieldError(field) {
  fieldErrors[field] = "";
  errorMessage.value = "";
  // Typing in an address field means it is no longer the saved one.
  if (field !== "email") selectedAddressId.value = null;
}

function validateCustomer() {
  const limits = {
    name: 100,
    email: 254,
    phone: 20,
    address: 300,
    city: 100,
    state: 100,
    pincode: 20,
  };
  let valid = true;

  for (const [field, maxLength] of Object.entries(limits)) {
    const value = String(customer[field] || "").trim();
    if (!value) {
      fieldErrors[field] = "This field is required.";
      valid = false;
    } else if (value.length > maxLength) {
      fieldErrors[field] = `Use ${maxLength} characters or fewer.`;
      valid = false;
    } else {
      fieldErrors[field] = "";
    }
  }

  if (
    customer.email.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())
  ) {
    fieldErrors.email = "Enter a valid email address.";
    valid = false;
  }

  // Same phone and PIN rules as saved addresses (and the API).
  const contact = deliveryContactErrors(customer);
  for (const field of ["phone", "pincode"]) {
    if (contact[field] && !fieldErrors[field]) {
      fieldErrors[field] = contact[field];
      valid = false;
    }
  }

  return valid;
}

async function refreshCustomerSession(force = false) {
  authMessage.value = "";
  loginRequired.value = false;

  try {
    const session = await authService.restoreSession("customer", { force });
    if (
      session.status === "authenticated" &&
      authService.isAuthenticated("customer")
    ) {
      const profile = authService.state.customer.user;
      await loadSavedAddresses();
      if (!customer.name) customer.name = profile?.name || "";
      if (!customer.email) customer.email = profile?.email || "";
      if (!customer.phone) customer.phone = profile?.phone || "";
      return;
    }

    if (session.status === "unavailable") {
      authMessage.value =
        "Your cached profile is not verified right now. Restore your connection and retry before placing an order.";
      return;
    }

    loginRequired.value = true;
    authMessage.value = "Sign in with a customer account before placing an order.";
  } catch (error) {
    authMessage.value =
      error?.message || "Your customer session could not be verified.";
  }
}

async function submitOrder() {
  if (processing.value) return;
  errorMessage.value = "";
  authMessage.value = "";
  loginRequired.value = false;

  if (cartRecoveryRequired.value) {
    errorMessage.value = "Recover the unreadable saved cart before checkout.";
    return;
  }
  if (!cartItems.value.length) {
    errorMessage.value = "Your cart is empty.";
    return;
  }
  if (!validateCustomer()) {
    errorMessage.value = "Review the delivery details highlighted above.";
    return;
  }
  if (cartItems.value.some((item) => !hasValidSize(item))) {
    errorMessage.value =
      "Select an available size for every product that has sizes before placing your COD order.";
    return;
  }

  if (ordersPaused.value) {
    errorMessage.value = ordersPausedMessage.value;
    return;
  }

  if (serverQuote.value && !serverQuote.value.valid) {
    errorMessage.value =
      "Some items are unavailable in the requested quantity. Update your cart before placing the order.";
    return;
  }

  processing.value = true;
  try {
    const session = await authService.restoreSession("customer");
    if (
      session.status !== "authenticated" ||
      !authService.isAuthenticated("customer")
    ) {
      if (session.status === "unavailable") {
        authMessage.value =
          "Your session could not be verified. Your cart is preserved; retry when online.";
      } else {
        loginRequired.value = true;
        authMessage.value =
          "Sign in with a customer account before placing an order.";
      }
      return;
    }

    const order = await checkoutCoordinator.placeOrder(
      { ...customer },
      cartItems.value,
      { idempotencyKey: orderAttemptKey },
    );
    orderAttemptKey = createIdempotencyKey();

    if (saveNewAddress.value && !matchesSavedAddress.value) {
      // Best effort: the order is already placed even if this fails.
      await accountService
        .createAddress({
          fullName: customer.name,
          phone: customer.phone,
          address: customer.address,
          city: customer.city,
          state: customer.state,
          postalCode: customer.pincode,
        })
        .catch(() => {});
    }

    try {
      await router.push({
        name: "OrderConfirmation",
        state: { usr: order },
      });
    } catch {
      errorMessage.value =
        `Order ${order.orderNumber} was confirmed, but the confirmation page could not open. View it in your account order history.`;
    }
  } catch (error) {
    if (error?.status === 401) {
      loginRequired.value = true;
      authMessage.value =
        "Your customer session expired. Sign in again to continue.";
    } else {
      errorMessage.value =
        error?.message || "Unable to place your COD order. Please try again.";
      // Stock or prices may have changed; show the current server view.
      refreshQuote();
    }
  } finally {
    processing.value = false;
  }
}

onMounted(() => refreshCustomerSession());
</script>
