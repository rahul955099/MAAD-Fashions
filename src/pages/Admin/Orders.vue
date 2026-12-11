<template>
  <div class="min-h-screen bg-[#fffaf8] text-[#302525]">
    <AdminSidebar :open="sidebarOpen" @close="sidebarOpen = false" />

    <div class="min-h-screen lg:pl-64">
      <header
        class="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-[#ead9d8] bg-[#fffaf8]/95 px-5 backdrop-blur-md sm:px-8"
      >
        <button
          @click="sidebarOpen = true"
          class="flex h-10 w-10 items-center justify-center rounded-xl border border-[#ead9d8] bg-white text-lg text-[#65575a] lg:hidden"
        >
          ☰
        </button>

        <div class="hidden lg:block">
          <p class="text-[10px] font-bold tracking-[0.3em] text-[#9b4056]">
            MAAD FASHIONS
          </p>

          <h1 class="mt-1 font-serif text-xl font-semibold">Orders</h1>
        </div>

        <div
          class="ml-auto flex items-center gap-3 rounded-full border border-[#ead9d8] bg-white py-1.5 pl-1.5 pr-4"
        >
          <div
            class="flex h-9 w-9 items-center justify-center rounded-full bg-[#f3dce2] font-serif font-bold text-[#9b4056]"
          >
            A
          </div>

          <div class="hidden sm:block">
            <p class="text-xs font-semibold">Admin</p>

            <p class="text-[10px] text-[#9a8588]">Administrator</p>
          </div>
        </div>
      </header>

      <main class="px-5 py-8 sm:px-8 lg:px-10">
        <!-- HEADER -->
        <section>
          <p class="text-xs font-semibold tracking-[0.25em] text-[#9b4056]">
            STORE MANAGEMENT
          </p>

          <h2 class="mt-2 font-serif text-3xl font-semibold sm:text-4xl">
            Customer Orders
          </h2>

          <p class="mt-2 text-sm text-[#806d6d]">
            View and manage orders placed through MAAD Fashions.
          </p>
        </section>

        <!-- STATS -->
        <section class="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <!-- TOTAL -->
          <div class="rounded-2xl border border-[#ead9d8] bg-white p-5">
            <div class="flex items-center justify-between">
              <p class="text-sm text-[#806d6d]">Total Orders</p>

              <span
                class="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f8e6ea] text-[#9b4056]"
              >
                ▣
              </span>
            </div>

            <p class="mt-4 font-serif text-3xl font-semibold">
              {{ totalOrders }}
            </p>
          </div>

          <!-- PENDING -->
          <div class="rounded-2xl border border-[#ead9d8] bg-white p-5">
            <div class="flex items-center justify-between">
              <p class="text-sm text-[#806d6d]">Pending</p>

              <span
                class="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600"
              >
                ◷
              </span>
            </div>

            <p class="mt-4 font-serif text-3xl font-semibold text-amber-600">
              {{ pendingOrders }}
            </p>
          </div>

          <!-- PROCESSING -->
          <div class="rounded-2xl border border-[#ead9d8] bg-white p-5">
            <div class="flex items-center justify-between">
              <p class="text-sm text-[#806d6d]">Processing</p>

              <span
                class="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"
              >
                ↻
              </span>
            </div>

            <p class="mt-4 font-serif text-3xl font-semibold text-blue-600">
              {{ processingOrders }}
            </p>
          </div>

          <!-- COMPLETED -->
          <div class="rounded-2xl border border-[#ead9d8] bg-white p-5">
            <div class="flex items-center justify-between">
              <p class="text-sm text-[#806d6d]">Completed</p>

              <span
                class="flex h-9 w-9 items-center justify-center rounded-xl bg-green-50 text-green-600"
              >
                ✓
              </span>
            </div>

            <p class="mt-4 font-serif text-3xl font-semibold text-green-600">
              {{ completedOrders }}
            </p>
          </div>
        </section>

        <!-- FILTERS -->
        <section class="mt-8 rounded-2xl border border-[#ead9d8] bg-white p-5">
          <div class="flex flex-col gap-4 lg:flex-row">
            <div class="relative flex-1">
              <span
                class="absolute left-4 top-1/2 -translate-y-1/2 text-[#a18c90]"
              >
                ⌕
              </span>

              <input
                v-model="search"
                type="text"
                placeholder="Search order ID or customer..."
                class="w-full rounded-xl border border-[#ead9d8] bg-[#fffaf8] py-3 pl-11 pr-4 text-sm outline-none transition focus:border-[#9b4056] focus:ring-2 focus:ring-[#9b4056]/10"
              />
            </div>

            <select
              v-model="selectedStatus"
              class="rounded-xl border border-[#ead9d8] bg-[#fffaf8] px-4 py-3 text-sm text-[#65575a] outline-none focus:border-[#9b4056]"
            >
              <option value="All">All Order Status</option>
              <option value="Pending">Pending</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Processing">Processing</option>
              <option value="Shipped">Shipped</option>
              <option value="Delivered">Delivered</option>
              <option value="Cancelled">Cancelled</option>
            </select>

            <select
              v-model="selectedPayment"
              class="rounded-xl border border-[#ead9d8] bg-[#fffaf8] px-4 py-3 text-sm text-[#65575a] outline-none focus:border-[#9b4056]"
            >
              <option value="All">All Payments</option>
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
            </select>
          </div>
        </section>

        <!-- ORDERS TABLE -->
        <section
          class="mt-6 overflow-hidden rounded-2xl border border-[#ead9d8] bg-white"
        >
          <div
            class="flex items-center justify-between border-b border-[#ead9d8] px-6 py-5"
          >
            <div>
              <p class="text-[10px] font-bold tracking-[0.3em] text-[#9b4056]">
                RECENT ORDERS
              </p>

              <h3 class="mt-1 font-serif text-xl font-semibold">Orders</h3>
            </div>

            <p class="text-xs text-[#9a8588]">
              {{ pageInfo.total }} {{ pageInfo.total === 1 ? "order" : "orders" }}
            </p>
          </div>

          <!-- LOADING -->
          <div
            v-if="loading"
            class="flex flex-col items-center justify-center px-6 py-16"
          >
            <div
              class="h-10 w-10 animate-spin rounded-full border-4 border-[#f3dce2] border-t-[#9b4056]"
            ></div>

            <p class="mt-4 text-sm font-semibold text-[#65575a]">
              Loading orders...
            </p>
          </div>

          <!-- ERROR -->
          <div
            v-else-if="errorMessage"
            class="flex flex-col items-center justify-center px-6 py-16 text-center"
          >
            <div
              class="flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-xl text-red-600"
            >
              !
            </div>

            <p class="mt-4 font-semibold">Unable to load orders</p>

            <p class="mt-1 max-w-md text-sm text-[#806d6d]">
              {{ errorMessage }}
            </p>

            <button
              @click="fetchOrders"
              class="mt-5 rounded-xl bg-[#9b4056] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#83364a]"
            >
              Try Again
            </button>
          </div>

          <template v-else>
            <!-- MOBILE -->
            <div class="divide-y divide-[#f0e5e3] md:hidden">
              <div
                v-for="order in filteredOrders"
                :key="order.databaseId"
                class="p-5"
              >
                <div class="flex items-start justify-between">
                  <div>
                    <p class="text-sm font-bold text-[#9b4056]">
                      {{ order.id }}
                    </p>

                    <p class="mt-1 text-sm font-semibold">
                      {{ order.customer }}
                    </p>

                    <p class="mt-1 text-xs text-[#9a8588]">
                      {{ order.date }}
                    </p>
                  </div>

                  <span
                    class="rounded-full px-3 py-1.5 text-[10px] font-semibold"
                    :class="orderStatusClass(order.status)"
                  >
                    {{ order.status }}
                  </span>
                </div>

                <div
                  class="mt-5 grid grid-cols-2 gap-4 rounded-xl bg-[#fffaf8] p-4"
                >
                  <div>
                    <p
                      class="text-[10px] uppercase tracking-wider text-[#9a8588]"
                    >
                      Amount
                    </p>

                    <p class="mt-1 font-semibold">
                      ₹{{ order.amount.toLocaleString("en-IN") }}
                    </p>
                  </div>

                  <div>
                    <p
                      class="text-[10px] uppercase tracking-wider text-[#9a8588]"
                    >
                      Payment
                    </p>

                    <p
                      class="mt-1 text-sm font-semibold"
                      :class="paymentClass(order.payment)"
                    >
                      {{ order.payment }}
                    </p>
                  </div>
                </div>

                <div class="mt-4 flex gap-2">
                  <button
                    @click="viewOrder(order)"
                    class="flex-1 rounded-lg border border-[#ead9d8] py-2.5 text-xs font-semibold text-[#9b4056] hover:bg-[#fff4f5]"
                  >
                    View Order
                  </button>

                  <select
                    v-model="order.status"
                    @change="updateOrderStatus(order)"
                    :disabled="updatingOrderId === order.databaseId"
                    class="flex-1 rounded-lg border border-[#ead9d8] bg-white px-2 py-2 text-xs font-semibold text-[#65575a] outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option>Pending</option>
                    <option>Confirmed</option>
                    <option>Processing</option>
                    <option>Shipped</option>
                    <option>Delivered</option>
                    <option>Cancelled</option>
                  </select>
                </div>
              </div>

              <!-- MOBILE EMPTY -->
              <div
                v-if="filteredOrders.length === 0"
                class="px-6 py-16 text-center"
              >
                <div
                  class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#f8e6ea] text-xl text-[#9b4056]"
                >
                  ▣
                </div>

                <p class="mt-4 font-semibold">No orders found</p>

                <p class="mt-1 text-sm text-[#806d6d]">
                  Try changing your search or filters.
                </p>
              </div>
            </div>

            <!-- DESKTOP -->
            <div class="hidden overflow-x-auto md:block">
              <table class="w-full min-w-[900px]">
                <thead>
                  <tr class="border-b border-[#ead9d8] bg-[#fffaf8] text-left">
                    <th
                      class="px-6 py-4 text-[10px] font-bold tracking-[0.15em] text-[#9a8588]"
                    >
                      ORDER
                    </th>

                    <th
                      class="px-6 py-4 text-[10px] font-bold tracking-[0.15em] text-[#9a8588]"
                    >
                      CUSTOMER
                    </th>

                    <th
                      class="px-6 py-4 text-[10px] font-bold tracking-[0.15em] text-[#9a8588]"
                    >
                      DATE
                    </th>

                    <th
                      class="px-6 py-4 text-[10px] font-bold tracking-[0.15em] text-[#9a8588]"
                    >
                      AMOUNT
                    </th>

                    <th
                      class="px-6 py-4 text-[10px] font-bold tracking-[0.15em] text-[#9a8588]"
                    >
                      PAYMENT
                    </th>

                    <th
                      class="px-6 py-4 text-[10px] font-bold tracking-[0.15em] text-[#9a8588]"
                    >
                      STATUS
                    </th>

                    <th
                      class="px-6 py-4 text-right text-[10px] font-bold tracking-[0.15em] text-[#9a8588]"
                    >
                      ACTION
                    </th>
                  </tr>
                </thead>

                <tbody class="divide-y divide-[#f0e5e3]">
                  <tr
                    v-for="order in filteredOrders"
                    :key="order.databaseId"
                    class="transition hover:bg-[#fffaf8]"
                  >
                    <td class="px-6 py-5">
                      <p class="text-sm font-bold text-[#9b4056]">
                        {{ order.id }}
                      </p>

                      <p class="mt-1 text-xs text-[#9a8588]">
                        {{ order.items }} item{{ order.items > 1 ? "s" : "" }}
                      </p>
                    </td>

                    <td class="px-6 py-5">
                      <p class="text-sm font-semibold">
                        {{ order.customer }}
                      </p>

                      <p class="mt-1 text-xs text-[#9a8588]">
                        {{ order.email }}
                      </p>
                    </td>

                    <td class="px-6 py-5 text-sm text-[#65575a]">
                      {{ order.date }}
                    </td>

                    <td class="px-6 py-5">
                      <p class="text-sm font-semibold">
                        ₹{{ order.amount.toLocaleString("en-IN") }}
                      </p>
                    </td>

                    <td class="px-6 py-5">
                      <span
                        class="rounded-full px-3 py-1.5 text-xs font-semibold"
                        :class="paymentBadgeClass(order.payment)"
                      >
                        {{ order.payment }}
                      </span>
                    </td>

                    <td class="px-6 py-5">
                      <select
                        v-model="order.status"
                        @change="updateOrderStatus(order)"
                        :disabled="updatingOrderId === order.databaseId"
                        class="rounded-lg border border-[#ead9d8] bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#9b4056] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <option>Pending</option>
                        <option>Confirmed</option>
                        <option>Processing</option>
                        <option>Shipped</option>
                        <option>Delivered</option>
                        <option>Cancelled</option>
                      </select>
                    </td>

                    <td class="px-6 py-5">
                      <div class="flex justify-end">
                        <button
                          @click="viewOrder(order)"
                          class="rounded-lg border border-[#ead9d8] px-4 py-2 text-xs font-semibold text-[#9b4056] transition hover:bg-[#fff4f5]"
                        >
                          View
                        </button>
                      </div>
                    </td>
                  </tr>

                  <tr v-if="filteredOrders.length === 0">
                    <td colspan="7" class="px-6 py-16 text-center">
                      <div
                        class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#f8e6ea] text-xl text-[#9b4056]"
                      >
                        ▣
                      </div>

                      <p class="mt-4 font-semibold">No orders found</p>

                      <p class="mt-1 text-sm text-[#806d6d]">
                        Try changing your search or filters.
                      </p>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>

          <div class="px-6 pb-5">
            <AdminPagination
              :page="pageInfo.page"
              :total-pages="pageInfo.totalPages"
              :total="pageInfo.total"
              :disabled="loading"
              @change="goToPage"
            />
          </div>
        </section>

        <footer
          class="mt-10 border-t border-[#ead9d8] py-6 text-xs text-[#9a8588]"
        >
          © {{ new Date().getFullYear() }} MAAD Fashions Admin
        </footer>
      </main>
    </div>

    <!-- ORDER DETAILS MODAL -->
    <div
      v-if="selectedOrder"
      class="fixed inset-0 z-[60] flex items-center justify-center bg-[#302525]/40 px-4 py-6"
      @click.self="selectedOrder = null"
    >
      <div
        class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white shadow-2xl"
      >
        <div
          class="flex items-center justify-between border-b border-[#ead9d8] px-6 py-5"
        >
          <div>
            <p class="text-[10px] font-bold tracking-[0.3em] text-[#9b4056]">
              ORDER DETAILS
            </p>

            <h3 class="mt-1 font-serif text-2xl font-semibold">
              {{ selectedOrder.id }}
            </h3>
          </div>

          <button
            @click="selectedOrder = null"
            class="flex h-9 w-9 items-center justify-center rounded-full text-xl text-[#806d6d] hover:bg-[#fff0f3]"
          >
            ×
          </button>
        </div>

        <div class="space-y-6 p-6">
          <!-- CUSTOMER -->
          <div class="rounded-2xl bg-[#fffaf8] p-5">
            <p class="text-[10px] font-bold tracking-[0.2em] text-[#9b4056]">
              CUSTOMER
            </p>

            <div class="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p class="text-xs text-[#9a8588]">Name</p>

                <p class="mt-1 text-sm font-semibold">
                  {{ selectedOrder.customer }}
                </p>
              </div>

              <div>
                <p class="text-xs text-[#9a8588]">Email</p>

                <p class="mt-1 text-sm font-semibold">
                  {{ selectedOrder.email }}
                </p>
              </div>

              <div>
                <p class="text-xs text-[#9a8588]">Phone</p>

                <p class="mt-1 text-sm font-semibold">
                  {{ selectedOrder.phone }}
                </p>
              </div>

              <div>
                <p class="text-xs text-[#9a8588]">Order Date</p>

                <p class="mt-1 text-sm font-semibold">
                  {{ selectedOrder.date }}
                </p>
              </div>
            </div>
          </div>

          <!-- ORDER ITEMS -->
          <div>
            <p class="text-[10px] font-bold tracking-[0.2em] text-[#9b4056]">
              ORDER ITEMS
            </p>

            <div
              class="mt-4 divide-y divide-[#ead9d8] rounded-2xl border border-[#ead9d8]"
            >
              <div
                v-for="(item, index) in selectedOrder.products"
                :key="`${item.name}-${index}`"
                class="flex items-center justify-between gap-4 p-4"
              >
                <div class="flex min-w-0 items-center gap-3">
                  <div
                    v-if="item.image"
                    class="h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl border border-[#ead9d8] bg-[#fffaf8]"
                  >
                    <img
                      :src="item.image"
                      :alt="item.name"
                      class="h-full w-full object-cover"
                    />
                  </div>

                  <div>
                    <p class="text-sm font-semibold">
                      {{ item.name }}
                    </p>

                    <p class="mt-1 text-xs text-[#9a8588]">
                      <template v-if="item.size">
                        Size: {{ item.size }} ·
                      </template>
                      Quantity: {{ item.quantity }}
                    </p>
                  </div>
                </div>

                <p class="flex-shrink-0 text-sm font-semibold">
                  ₹{{ item.price.toLocaleString("en-IN") }}
                </p>
              </div>

              <div
                v-if="selectedOrder.products.length === 0"
                class="p-5 text-center text-sm text-[#806d6d]"
              >
                No items found for this order.
              </div>
            </div>
          </div>

          <!-- DELIVERY ADDRESS -->
          <div class="rounded-2xl border border-[#ead9d8] p-5">
            <p class="text-[10px] font-bold tracking-[0.2em] text-[#9b4056]">
              DELIVERY ADDRESS
            </p>

            <p class="mt-3 text-sm leading-6 text-[#65575a]">
              {{ selectedOrder.address || "Address not available" }}
            </p>
          </div>

          <!-- PAYMENT -->
          <div class="rounded-2xl border border-[#ead9d8] p-5">
            <div class="flex items-center justify-between">
              <div>
                <p
                  class="text-[10px] font-bold tracking-[0.2em] text-[#9b4056]"
                >
                  PAYMENT
                </p>

                <p class="mt-2 text-sm font-semibold">
                  {{ selectedOrder.payment }}
                </p>
              </div>

              <div class="text-right">
                <p class="text-xs text-[#9a8588]">Method</p>

                <p class="mt-1 text-sm font-semibold">
                  {{ selectedOrder.paymentMethod }}
                </p>
              </div>
            </div>
          </div>

          <!-- TOTAL -->
          <div class="rounded-2xl bg-[#302525] p-5 text-white">
            <div class="flex justify-between text-sm text-white/70">
              <span>Subtotal</span>

              <span> ₹{{ selectedOrder.amount.toLocaleString("en-IN") }} </span>
            </div>

            <div class="my-4 border-t border-white/10"></div>

            <div class="flex justify-between">
              <span class="font-semibold">Total</span>

              <span class="font-serif text-2xl font-semibold text-[#f3b8c5]">
                ₹{{ selectedOrder.amount.toLocaleString("en-IN") }}
              </span>
            </div>
          </div>

          <!-- STATUS -->
          <div>
            <label
              class="mb-2 block text-xs font-bold tracking-[0.15em] text-[#65575a]"
            >
              UPDATE ORDER STATUS
            </label>

            <select
              v-model="selectedOrder.status"
              @change="updateOrderStatus(selectedOrder)"
              :disabled="updatingOrderId === selectedOrder.databaseId"
              class="w-full rounded-xl border border-[#ead9d8] bg-[#fffaf8] px-4 py-3 text-sm font-semibold outline-none focus:border-[#9b4056] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option>Pending</option>
              <option>Confirmed</option>
              <option>Processing</option>
              <option>Shipped</option>
              <option>Delivered</option>
              <option>Cancelled</option>
            </select>

            <p
              v-if="updatingOrderId === selectedOrder.databaseId"
              class="mt-2 text-xs text-[#9b4056]"
            >
              Updating order status...
            </p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import AdminSidebar from "../../components/admin/AdminSidebar.vue";
import { computed, onMounted, ref, watch } from "vue";
import AdminPagination from "../../components/admin/AdminPagination.vue";
import { adminPortalService } from "../../services/adminPortal.js";
import { API_BASE_URL } from "../../services/api.js";

const API_URL = API_BASE_URL;

const sidebarOpen = ref(false);

const search = ref("");
const selectedStatus = ref("All");
const selectedPayment = ref("All");

const selectedOrder = ref(null);

const orders = ref([]);
// Orders are loaded one page at a time; search and filters run on the server.
const PAGE_SIZE = 20;
const pageInfo = ref({ page: 1, totalPages: 0, total: 0 });
const statusCounts = ref({});
const loading = ref(false);
const errorMessage = ref("");
const updatingOrderId = ref(null);

// ============================================================
// AUTH
// ============================================================

// ============================================================
// STATUS HELPERS
// ============================================================

function formatStatus(status) {
  const statusMap = {
    PENDING: "Pending",
    CONFIRMED: "Confirmed",
    PROCESSING: "Processing",
    SHIPPED: "Shipped",
    DELIVERED: "Delivered",
    CANCELLED: "Cancelled",
  };

  return (
    statusMap[
      String(status || "")
        .trim()
        .toUpperCase()
    ] || "Pending"
  );
}

function backendStatus(status) {
  const statusMap = {
    Pending: "PENDING",
    Confirmed: "CONFIRMED",
    Processing: "PROCESSING",
    Shipped: "SHIPPED",
    Delivered: "DELIVERED",
    Cancelled: "CANCELLED",
  };

  return statusMap[status] || "PENDING";
}

// ============================================================
// PAYMENT HELPERS
// ============================================================

function formatPaymentStatus(payment) {
  // Normally payment is an object.
  // This also safely handles null/undefined.

  const status = String(payment?.status || "").toUpperCase();

  if (status === "PAID") {
    return "Paid";
  }

  if (status === "FAILED") {
    return "Failed";
  }

  return "Pending";
}

function formatPaymentMethod(payment) {
  const method = String(payment?.method || "").toUpperCase();

  const methodMap = {
    COD: "Cash on Delivery",
    UPI: "UPI",
    CARD: "Card",
    RAZORPAY: "Razorpay",
  };

  return methodMap[method] || method || "—";
}

// ============================================================
// DATE FORMAT
// ============================================================

function formatDate(date) {
  if (!date) {
    return "—";
  }

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "—";
  }

  return parsedDate.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

// ============================================================
// IMAGE URL
// ============================================================

function getImageUrl(url) {
  if (!url) {
    return "";
  }

  // Already a complete URL
  if (
    url.startsWith("http://") ||
    url.startsWith("https://") ||
    url.startsWith("data:")
  ) {
    return url;
  }

  // Local frontend public image
  if (url.startsWith("/")) {
    return url;
  }

  // If backend returns a relative path
  return `${API_URL}/${url.replace(/^\/+/, "")}`;
}

// ============================================================
// FORMAT BACKEND ORDER
// ============================================================

function formatOrder(order) {
  const orderItems = Array.isArray(order?.items) ? order.items : [];

  const products = orderItems.map((item) => ({
    name: item?.product?.name || "Product",

    quantity: Number(item?.quantity || 1),

    size: typeof item?.size === "string" ? item.size : "",

    price: Number(item?.price || 0),

    image: getImageUrl(item?.product?.images?.[0]?.url || ""),
  }));

  const totalAmount = Number(order?.totalAmount || 0);

  const itemCount = orderItems.reduce(
    (total, item) => total + Number(item?.quantity || 0),
    0,
  );

  return {
    // Display order number
    id: order?.orderNumber || `MAAD-${order?.id ?? ""}`,

    // Actual PostgreSQL/Prisma order ID
    databaseId: Number(order?.id),

    // Customer
    customer: order?.shippingName || order?.user?.name || "Customer",

    email: order?.shippingEmail || order?.user?.email || "—",

    phone: order?.shippingPhone || order?.user?.phone || "—",

    // Date
    date: formatDate(order?.createdAt),

    // Total
    amount: totalAmount,

    // Number of products/quantities
    items: itemCount,

    // Payment
    payment: formatPaymentStatus(order?.payment),

    paymentMethod: formatPaymentMethod(order?.payment),

    // Status
    status: formatStatus(order?.status),

    // Address
    address: [order?.address, order?.city, order?.state, order?.postalCode]
      .filter(Boolean)
      .join(", "),

    // Products
    products,

    // Keep original backend response
    raw: order,
  };
}

// ============================================================
// FETCH ORDERS
// ============================================================

// Only the newest request may update the list (fast typing in the search box).
let latestRequest = 0;

async function fetchOrders({ page = pageInfo.value.page, quiet = false } = {}) {
  const requestId = ++latestRequest;
  if (!quiet) loading.value = true;
  errorMessage.value = "";

  try {
    const result = await adminPortalService.listOrdersPage({
      page,
      limit: PAGE_SIZE,
      search: search.value.trim() || undefined,
      status:
        selectedStatus.value === "All"
          ? undefined
          : selectedStatus.value.toUpperCase(),
      payment:
        selectedPayment.value === "All"
          ? undefined
          : selectedPayment.value.toLowerCase(),
    });
    if (requestId !== latestRequest) return;

    // A page past the end (for example after the last order on it changed
    // status) falls back to the last page that exists.
    if (result.items.length === 0 && result.page > 1 && result.totalPages > 0) {
      await fetchOrders({ page: result.totalPages, quiet });
      return;
    }

    orders.value = result.items.map(formatOrder);
    pageInfo.value = {
      page: result.page,
      totalPages: result.totalPages,
      total: result.total,
    };
    statusCounts.value = result.statusCounts;
  } catch (error) {
    if (requestId !== latestRequest) return;
    console.error("Orders fetch error");

    errorMessage.value =
      error?.message ||
      "Unable to load orders. Please make sure the backend is running.";

    orders.value = [];
  } finally {
    if (requestId === latestRequest) loading.value = false;
  }
}

function goToPage(page) {
  fetchOrders({ page });
}

// Filters: back to page 1. Search waits until typing pauses.
let searchTimer;
watch(search, () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => fetchOrders({ page: 1 }), 300);
});
watch([selectedStatus, selectedPayment], () => fetchOrders({ page: 1 }));

// ============================================================
// FILTERED ORDERS
// ============================================================

// The server already applied search and filters to this page.
const filteredOrders = computed(() => orders.value);

// ============================================================
// STATISTICS
// ============================================================

// Store-wide totals from the server (not just the visible page).
const totalOrders = computed(() =>
  Object.values(statusCounts.value).reduce((sum, count) => sum + count, 0),
);

const pendingOrders = computed(() => statusCounts.value.PENDING ?? 0);

const processingOrders = computed(() => statusCounts.value.PROCESSING ?? 0);

const completedOrders = computed(() => statusCounts.value.DELIVERED ?? 0);

// ============================================================
// VIEW ORDER
// ============================================================

function viewOrder(order) {
  selectedOrder.value = order;
}

// ============================================================
// UPDATE ORDER STATUS
// ============================================================

async function updateOrderStatus(order) {
  if (!order) {
    return;
  }

  if (!order.databaseId) {
    errorMessage.value =
      "Unable to update order status because its database ID is missing.";

    return;
  }

  const newStatus = backendStatus(order.status);

  updatingOrderId.value = order.databaseId;

  try {
    const updatedOrder = await adminPortalService.updateOrderStatus(
      order.databaseId,
      newStatus,
    );

    const formattedOrder = formatOrder(updatedOrder);

    // Update table/list
    const index = orders.value.findIndex(
      (item) => item.databaseId === order.databaseId,
    );

    if (index !== -1) {
      orders.value[index] = formattedOrder;
    }

    // Update modal if this order is currently open
    if (
      selectedOrder.value &&
      selectedOrder.value.databaseId === order.databaseId
    ) {
      selectedOrder.value = formattedOrder;
    }

    // Refresh the summary cards and the current page without a spinner.
    await fetchOrders({ quiet: true });
  } catch (error) {
    console.error("Order status update error");

    alert(error?.message || "Unable to update order status.");

    // Reload the order so UI returns to the real backend value
    await fetchOrders();

    // Re-open the corresponding order if possible
    if (selectedOrder.value) {
      const refreshedOrder = orders.value.find(
        (item) => item.databaseId === selectedOrder.value.databaseId,
      );

      selectedOrder.value = refreshedOrder || null;
    }
  } finally {
    updatingOrderId.value = null;
  }
}

// ============================================================
// STATUS CLASS
// ============================================================

function orderStatusClass(status) {
  const classes = {
    Pending: "bg-amber-50 text-amber-700",

    Confirmed: "bg-sky-50 text-sky-700",

    Processing: "bg-blue-50 text-blue-700",

    Shipped: "bg-purple-50 text-purple-700",

    Delivered: "bg-green-50 text-green-700",

    Cancelled: "bg-red-50 text-red-700",
  };

  return classes[status] || "bg-gray-100 text-gray-600";
}

// ============================================================
// PAYMENT BADGE CLASS
// ============================================================

function paymentBadgeClass(payment) {
  const classes = {
    Paid: "bg-green-50 text-green-700",

    Pending: "bg-amber-50 text-amber-700",

    Failed: "bg-red-50 text-red-700",
  };

  return classes[payment] || "bg-gray-100 text-gray-600";
}

// ============================================================
// PAYMENT TEXT CLASS
// ============================================================

function paymentClass(payment) {
  const classes = {
    Paid: "text-green-600",

    Pending: "text-amber-600",

    Failed: "text-red-600",
  };

  return classes[payment] || "text-[#65575a]";
}

// ============================================================
// LOGOUT
// ============================================================


// ============================================================
// INITIAL LOAD
// ============================================================

onMounted(() => {
  fetchOrders({ page: 1 });
});
</script>
