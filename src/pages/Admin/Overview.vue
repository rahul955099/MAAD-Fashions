<template>
  <AdminLayout title="Dashboard" :breadcrumbs="['Dashboard']">
    <template #actions>
      <label class="sr-only" for="overview-range">Date range</label>
      <select
        id="overview-range"
        v-model.number="days"
        class="hidden rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs font-semibold text-[#65575a] sm:block"
        @change="load"
      >
        <option v-for="range in OVERVIEW_RANGES" :key="range" :value="range">Last {{ range }} days</option>
      </select>
      <button
        type="button"
        class="flex h-9 w-9 items-center justify-center rounded-full border border-[#ead9d8] bg-white text-[#806d6d] hover:text-[#b83259] disabled:opacity-50"
        :disabled="loading"
        aria-label="Refresh dashboard"
        @click="load"
      >
        <span :class="{ 'animate-spin': loading }">↻</span>
      </button>
    </template>

    <div class="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p class="text-[10px] font-bold uppercase tracking-[0.25em] text-[#9b4056]">Welcome back</p>
        <h2 class="mt-1 font-serif text-xl font-semibold sm:text-2xl">{{ user?.name || "Admin" }}</h2>
        <p class="text-xs text-[#806d6d]">
          {{ roleLabel(user?.role) }} · showing the areas your role can access
        </p>
      </div>
      <select
        v-model.number="days"
        class="rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs font-semibold text-[#65575a] sm:hidden"
        aria-label="Date range"
        @change="load"
      >
        <option v-for="range in OVERVIEW_RANGES" :key="range" :value="range">Last {{ range }} days</option>
      </select>
    </div>

    <AdminState :loading="loading && !data" :error="error" :retry="load" loading-text="Loading live store figures…">
      <template v-if="data">
        <p v-if="!hasAnySection" class="rounded-xl border border-[#ead9d8] bg-white p-5 text-sm text-[#806d6d]">
          Your role has no dashboard figures. Use the menu to open the areas you manage.
        </p>

        <!-- KPI tiles -->
        <section v-if="tiles.length" class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" aria-label="Key figures">
          <component
            :is="tile.to ? 'RouterLink' : 'div'"
            v-for="tile in tiles"
            :key="tile.label"
            :to="tile.to"
            class="rounded-xl border border-[#ead9d8] bg-white p-3.5 shadow-sm transition"
            :class="tile.to ? 'hover:border-[#d7aeb9]' : ''"
          >
            <p class="text-[10px] font-semibold uppercase tracking-wider text-[#9a8588]">{{ tile.label }}</p>
            <p class="mt-1 font-serif text-xl font-semibold text-[#302525] sm:text-2xl">{{ tile.value }}</p>
            <p v-if="tile.hint" class="mt-0.5 text-[10px] text-[#806d6d]">{{ tile.hint }}</p>
          </component>
        </section>

        <!-- Sales overview -->
        <section v-if="data.series" class="mt-4 rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-semibold">Sales overview</h3>
              <p class="text-[11px] text-[#806d6d]">
                Last {{ data.range.days }} days · {{ bucketLabel }} · dates in UTC
              </p>
            </div>
            <button
              type="button"
              class="rounded-full border border-[#ead9d8] px-3 py-1 text-[11px] font-semibold text-[#9b4056] hover:bg-[#fff4f5]"
              :aria-pressed="showTable"
              @click="showTable = !showTable"
            >
              {{ showTable ? "Show charts" : "Show as table" }}
            </button>
          </div>

          <div v-if="!showTable" class="grid gap-6 lg:grid-cols-2">
            <div v-if="'orders' in (data.series[0] || {})">
              <p class="mb-5 text-xs font-semibold text-[#493838]">Orders placed (excluding cancelled)</p>
              <AdminBarChart title="Orders placed" :points="chartPoints('orders')" />
            </div>
            <div v-if="'deliveredValue' in (data.series[0] || {})">
              <p class="mb-5 text-xs font-semibold text-[#493838]">Delivered order value</p>
              <AdminBarChart title="Delivered order value" :points="chartPoints('deliveredValue')" :format="formatMoney" />
            </div>
          </div>
          <div v-else class="max-h-72 overflow-auto rounded-lg border border-[#f0e4e6]">
            <table class="w-full text-left text-xs">
              <thead class="sticky top-0 bg-[#fffaf8] text-[10px] uppercase tracking-wider text-[#9a8588]">
                <tr>
                  <th class="px-3 py-2">Period</th>
                  <th v-if="'orders' in (data.series[0] || {})" class="px-3 py-2 text-right">Orders</th>
                  <th v-if="'deliveredValue' in (data.series[0] || {})" class="px-3 py-2 text-right">Delivered value</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in buckets" :key="row.label" class="border-t border-[#f5ecee]">
                  <td class="px-3 py-1.5">{{ row.label }}</td>
                  <td v-if="row.orders !== undefined" class="px-3 py-1.5 text-right">{{ row.orders }}</td>
                  <td v-if="row.deliveredValue !== undefined" class="px-3 py-1.5 text-right">{{ formatMoney(row.deliveredValue) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div class="mt-4 grid gap-4 lg:grid-cols-3">
          <!-- Order status summary -->
          <section v-if="data.orders" class="rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
            <h3 class="text-sm font-semibold">Order status</h3>
            <p class="text-[11px] text-[#806d6d]">All {{ data.orders.total }} orders</p>
            <ul class="mt-3 space-y-2.5">
              <li v-for="row in statusRows" :key="row.status">
                <div class="flex justify-between text-[11px]">
                  <span class="text-[#493838]">{{ row.label }}</span>
                  <span class="font-semibold">{{ row.count }}</span>
                </div>
                <div class="mt-1 h-1.5 rounded-full bg-[#f6ecee]">
                  <div class="h-1.5 rounded-full bg-[#9b4056]" :style="{ width: `${row.share}%` }"></div>
                </div>
              </li>
            </ul>
          </section>

          <!-- Pending actions -->
          <section v-if="pendingRows.length" class="rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
            <h3 class="text-sm font-semibold">Pending actions</h3>
            <ul class="mt-3 divide-y divide-[#f5ecee]">
              <li v-for="row in pendingRows" :key="row.label">
                <RouterLink :to="row.to" class="flex items-center justify-between py-2 text-xs hover:text-[#9b4056]">
                  <span>{{ row.label }}</span>
                  <span
                    class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                    :class="row.count ? 'bg-[#f8e6ea] text-[#9b4056]' : 'bg-[#f4f1f1] text-[#9a8588]'"
                  >
                    {{ row.count }}
                  </span>
                </RouterLink>
              </li>
            </ul>
          </section>

          <!-- Low stock -->
          <section v-if="data.products" class="rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
            <h3 class="text-sm font-semibold">Low-stock alerts</h3>
            <p class="text-[11px] text-[#806d6d]">Active products at or below their low-stock threshold</p>
            <p v-if="!data.products.lowStock.length" class="mt-3 text-xs text-[#806d6d]">No products are low on stock.</p>
            <ul v-else class="mt-2 divide-y divide-[#f5ecee]">
              <li v-for="product in data.products.lowStock" :key="product.id" class="flex items-center justify-between gap-2 py-2 text-xs">
                <span class="min-w-0">
                  <span class="block truncate font-medium">{{ product.name }}</span>
                  <span class="text-[10px] text-[#9a8588]">{{ product.category }}</span>
                </span>
                <span
                  class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                  :class="product.stock === 0 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'"
                >
                  {{ product.stock === 0 ? "⚠ Out of stock" : `${product.stock} left` }}
                </span>
              </li>
            </ul>
          </section>
        </div>

        <div class="mt-4 grid gap-4 lg:grid-cols-2">
          <!-- Recent orders -->
          <section v-if="data.orders" class="rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-semibold">Recent orders</h3>
              <RouterLink to="/admin/orders" class="text-[11px] font-semibold text-[#9b4056] hover:underline">View all</RouterLink>
            </div>
            <p v-if="!data.orders.recent.length" class="mt-3 text-xs text-[#806d6d]">No orders yet.</p>
            <div v-else class="mt-2 overflow-x-auto">
              <table class="w-full min-w-[22rem] text-left text-xs">
                <thead class="text-[10px] uppercase tracking-wider text-[#9a8588]">
                  <tr><th class="py-1.5 pr-2">Order</th><th class="pr-2">Customer</th><th class="pr-2">Status</th><th class="text-right">Total</th></tr>
                </thead>
                <tbody>
                  <tr v-for="order in data.orders.recent" :key="order.id" class="border-t border-[#f5ecee]">
                    <td class="py-2 pr-2 font-medium">{{ order.orderNumber }}<span class="block text-[10px] font-normal text-[#9a8588]">{{ formatDate(order.createdAt) }}</span></td>
                    <td class="pr-2">{{ order.shippingName }}</td>
                    <td class="pr-2"><span class="rounded-full bg-[#f8e6ea] px-2 py-0.5 text-[10px] font-semibold text-[#9b4056]">{{ humanizeCode(order.status) }}</span></td>
                    <td class="text-right">{{ formatMoney(order.totalAmount) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Recent customers -->
          <section v-if="data.customers" class="rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-semibold">Recent customers</h3>
              <RouterLink to="/admin/customers" class="text-[11px] font-semibold text-[#9b4056] hover:underline">View all</RouterLink>
            </div>
            <p v-if="!data.customers.recent.length" class="mt-3 text-xs text-[#806d6d]">No customers yet.</p>
            <ul v-else class="mt-2 divide-y divide-[#f5ecee]">
              <li v-for="customer in data.customers.recent" :key="customer.id" class="flex items-center justify-between gap-2 py-2 text-xs">
                <span class="min-w-0">
                  <span class="block truncate font-medium">{{ customer.name }}</span>
                  <span class="block truncate text-[10px] text-[#9a8588]">{{ customer.email }}</span>
                </span>
                <span class="shrink-0 text-[10px] text-[#806d6d]">{{ formatDate(customer.createdAt) }}</span>
              </li>
            </ul>
          </section>

          <!-- Pending invitations (Super Admin only; the API refuses anyone else) -->
          <section v-if="canManageTeam" class="rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-semibold">Pending invitations</h3>
              <RouterLink to="/admin/team" class="text-[11px] font-semibold text-[#9b4056] hover:underline">Admin team</RouterLink>
            </div>
            <p v-if="invitationsError" class="mt-3 text-xs text-[#b42318]">{{ invitationsError }}</p>
            <p v-else-if="!pendingInvitations.length" class="mt-3 text-xs text-[#806d6d]">No invitations are waiting to be accepted.</p>
            <ul v-else class="mt-2 divide-y divide-[#f5ecee]">
              <li v-for="invite in pendingInvitations.slice(0, 5)" :key="invite.id" class="py-2 text-xs">
                <span class="font-medium">{{ invite.name || invite.email }}</span>
                <span class="block text-[10px] text-[#9a8588]">
                  {{ roleLabel(invite.role) }} · {{ invite.email }} · expires {{ formatDateTime(invite.expiresAt) }}
                </span>
              </li>
            </ul>
          </section>

          <!-- Recent admin activity -->
          <section v-if="data.activity" class="rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-semibold">Recent admin activity</h3>
              <RouterLink to="/admin/activity-logs" class="text-[11px] font-semibold text-[#9b4056] hover:underline">View log</RouterLink>
            </div>
            <p v-if="!data.activity.recent.length" class="mt-3 text-xs text-[#806d6d]">No admin activity recorded yet.</p>
            <ul v-else class="mt-2 divide-y divide-[#f5ecee]">
              <li v-for="entry in data.activity.recent" :key="entry.id" class="py-2 text-xs">
                <span class="font-medium">{{ humanizeCode(entry.action) }}</span>
                <span class="block text-[10px] text-[#9a8588]">
                  {{ entry.actor?.name || "System (backend script)" }} · {{ formatDateTime(entry.createdAt) }}
                </span>
              </li>
            </ul>
          </section>

          <!-- Activity summary -->
          <section v-if="data.activity" class="rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
            <h3 class="text-sm font-semibold">Admin activity summary</h3>
            <p class="text-[11px] text-[#806d6d]">Last {{ data.range.days }} days</p>
            <div class="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div class="rounded-lg bg-[#fffaf8] p-2.5"><p class="text-[10px] text-[#9a8588]">Successful sign-ins</p><p class="font-semibold">{{ data.activity.successfulLogins }}</p></div>
              <div class="rounded-lg bg-[#fffaf8] p-2.5"><p class="text-[10px] text-[#9a8588]">Failed sign-ins</p><p class="font-semibold">{{ data.activity.failedLogins }}</p></div>
            </div>
            <p v-if="!data.activity.summary.length" class="mt-3 text-xs text-[#806d6d]">No admin actions in this period.</p>
            <ul v-else class="mt-3 space-y-1.5">
              <li v-for="row in data.activity.summary" :key="row.action" class="flex justify-between text-xs">
                <span>{{ humanizeCode(row.action) }}</span><span class="font-semibold">{{ row.count }}</span>
              </li>
            </ul>
          </section>
        </div>

        <p class="mt-4 text-[10px] text-[#9a8588]">Updated {{ formatDateTime(data.range.to) }}.</p>
      </template>
    </AdminState>
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import AdminBarChart from "../../components/admin/AdminBarChart.vue";
import { authService } from "../../services/auth.js";
import { adminTeamService, OVERVIEW_RANGES } from "../../services/adminTeam.js";
import { PERMISSIONS, canAccess, roleLabel } from "../../admin/access.js";
import { formatDate, formatDateTime, formatMoney, humanizeCode } from "../../admin/format.js";

const user = computed(() => authService.state.admin.user);
const days = ref(30);
const data = ref(null);
const loading = ref(false);
const error = ref("");
const showTable = ref(false);

const canManageTeam = computed(() => canAccess(user.value, PERMISSIONS.ADMIN_MANAGE));
const invitations = ref([]);
const invitationsError = ref("");
const pendingInvitations = computed(() =>
  invitations.value.filter((invite) => invite.status === "PENDING"),
);

async function loadInvitations() {
  if (!canManageTeam.value) return;
  invitationsError.value = "";
  try {
    invitations.value = await adminTeamService.listInvitations();
  } catch (err) {
    invitationsError.value = err?.message || "Could not load invitations.";
  }
}

async function load() {
  loading.value = true;
  error.value = "";
  void loadInvitations();
  try {
    data.value = await adminTeamService.getOverview(days.value);
  } catch (err) {
    error.value = err?.message || "Could not load the dashboard.";
  } finally {
    loading.value = false;
  }
}

const hasAnySection = computed(() =>
  ["orders", "finance", "customers", "products", "team", "activity"].some((key) => data.value?.[key]),
);

const count = (value) => Number(value ?? 0).toLocaleString("en-IN");

const tiles = computed(() => {
  const d = data.value;
  if (!d) return [];
  const list = [];
  if (d.finance) {
    list.push({
      label: "Total revenue",
      value: formatMoney(d.finance.deliveredRevenue),
      hint: `${formatMoney(d.finance.deliveredRevenueInRange)} in last ${d.range.days} days`,
    });
  }
  if (d.orders) {
    const s = d.orders.statusCounts;
    list.push(
      { label: "Total orders", value: count(d.orders.total), hint: `${count(d.orders.inRange)} in last ${d.range.days} days`, to: "/admin/orders" },
      { label: "Pending", value: count(s.PENDING), to: "/admin/orders" },
      { label: "Processing", value: count(s.CONFIRMED + s.PROCESSING), hint: "Confirmed + processing", to: "/admin/orders" },
      { label: "Delivered", value: count(s.DELIVERED), to: "/admin/orders" },
      { label: "Cancelled", value: count(s.CANCELLED), to: "/admin/orders" },
    );
  }
  if (d.customers) {
    list.push({ label: "Customers", value: count(d.customers.total), hint: `${count(d.customers.newInRange)} new`, to: "/admin/customers" });
  }
  if (d.products) {
    list.push(
      { label: "Active products", value: count(d.products.active), hint: `${count(d.products.total)} in catalogue`, to: "/admin/products" },
      { label: "Low stock", value: count(d.products.lowStockCount), hint: "At or below threshold", to: canAccess(user.value, PERMISSIONS.INVENTORY_MANAGE) ? "/admin/inventory?status=low_stock" : "/admin/products" },
    );
  }
  if (d.team) {
    list.push({ label: "Active team", value: count(d.team.active), hint: `${d.team.suspended} suspended · ${d.team.pendingInvites} invited`, to: "/admin/team" });
  }
  return list;
});

const STATUS_LABELS = [
  ["PENDING", "Pending"],
  ["CONFIRMED", "Confirmed"],
  ["PROCESSING", "Processing"],
  ["SHIPPED", "Shipped"],
  ["DELIVERED", "Delivered"],
  ["CANCELLED", "Cancelled"],
];
const statusRows = computed(() => {
  const counts = data.value?.orders?.statusCounts ?? {};
  const total = data.value?.orders?.total || 0;
  return STATUS_LABELS.map(([status, label]) => ({
    status,
    label,
    count: counts[status] ?? 0,
    share: total ? Math.round(((counts[status] ?? 0) / total) * 100) : 0,
  }));
});

const pendingRows = computed(() => {
  const p = data.value?.pendingActions ?? {};
  return [
    { label: "Orders awaiting confirmation", count: p.orders, to: "/admin/orders" },
    { label: "New custom-order requests", count: p.customOrders, to: "/admin/custom-orders" },
    { label: "Unread customer messages", count: p.messages, to: "/admin/contact-messages" },
    { label: "Style stories to review", count: p.styleStories, to: "/admin/style-stories" },
  ].filter((row) => row.count !== null && row.count !== undefined);
});

// Daily points; longer ranges are grouped by week or month to stay readable.
const bucketLabel = computed(() =>
  (data.value?.range.days ?? 0) > 90 ? "monthly" : (data.value?.range.days ?? 0) > 30 ? "weekly" : "daily",
);
const buckets = computed(() => {
  const series = data.value?.series ?? [];
  const mode = bucketLabel.value;
  const groups = new Map();
  for (const point of series) {
    const date = new Date(`${point.date}T00:00:00Z`);
    let key = point.date;
    let label = date.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
    if (mode === "monthly") {
      key = point.date.slice(0, 7);
      label = date.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
    } else if (mode === "weekly") {
      const start = new Date(date);
      start.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      key = start.toISOString().slice(0, 10);
      label = `Week of ${start.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}`;
    }
    const row = groups.get(key) ?? { label };
    if (point.orders !== undefined) row.orders = (row.orders ?? 0) + point.orders;
    if (point.deliveredValue !== undefined) row.deliveredValue = (row.deliveredValue ?? 0) + point.deliveredValue;
    groups.set(key, row);
  }
  return [...groups.values()];
});

function chartPoints(field) {
  return buckets.value.map((row) => ({ label: row.label, value: row[field] ?? 0 }));
}

onMounted(load);
</script>
