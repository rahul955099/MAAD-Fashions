<template>
  <AdminLayout title="Inventory" :breadcrumbs="['Store', 'Inventory']">
    <template #actions>
      <button type="button" class="btn-outline" :disabled="loading" @click="refreshAll">Refresh</button>
    </template>

    <!-- KPIs (active products only) -->
    <section class="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" aria-label="Stock summary">
      <template v-if="summary">
        <div class="kpi"><p class="kpi-label">Active products</p><p class="kpi-value">{{ count(summary.activeProducts) }}</p></div>
        <div class="kpi"><p class="kpi-label">Units in stock</p><p class="kpi-value">{{ count(summary.totalUnits) }}</p></div>
        <button type="button" class="kpi text-left" :class="filters.status === 'in_stock' && 'ring-2 ring-emerald-300'" @click="quickStatus('in_stock')">
          <p class="kpi-label">In stock</p><p class="kpi-value text-emerald-700">{{ count(summary.inStock) }}</p>
        </button>
        <button type="button" class="kpi text-left" :class="filters.status === 'low_stock' && 'ring-2 ring-amber-300'" @click="quickStatus('low_stock')">
          <p class="kpi-label">Low stock</p><p class="kpi-value text-amber-700">{{ count(summary.lowStock) }}</p>
        </button>
        <button type="button" class="kpi text-left" :class="filters.status === 'out_of_stock' && 'ring-2 ring-red-300'" @click="quickStatus('out_of_stock')">
          <p class="kpi-label">Out of stock</p><p class="kpi-value text-red-700">{{ count(summary.outOfStock) }}</p>
        </button>
        <div class="kpi">
          <p class="kpi-label">Stock changes (30 days)</p>
          <p class="kpi-value">{{ count(movementTotal) }}</p>
        </div>
      </template>
      <p v-else-if="summaryError" class="col-span-full rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ summaryError }}</p>
    </section>
    <p v-if="summary" class="-mt-2 mb-3 text-[10px] text-[#9a8588]">{{ summary.statusRule }}</p>

    <form class="mb-3 grid gap-2 rounded-2xl border border-[#ead9d8] bg-white p-3 sm:grid-cols-2 lg:grid-cols-6" @submit.prevent="apply(1)">
      <input v-model.trim="filters.search" type="search" maxlength="100" placeholder="Search name or #ID" aria-label="Search products" class="field sm:col-span-2" />
      <select v-model="filters.category" aria-label="Category" class="field">
        <option value="">All categories</option>
        <option v-for="c in summary?.categories ?? []" :key="c.name" :value="c.name">{{ c.displayName }}</option>
      </select>
      <select v-model="filters.status" aria-label="Stock status" class="field">
        <option value="">Any stock level</option>
        <option v-for="s in STOCK_STATUSES" :key="s" :value="s">{{ STOCK_STATUS_LABELS[s] }}</option>
      </select>
      <select v-model="filters.active" aria-label="Product visibility" class="field">
        <option value="all">Active and hidden</option>
        <option value="active">Active only</option>
        <option value="inactive">Hidden (draft) only</option>
      </select>
      <select v-model="filters.sort" aria-label="Sort" class="field">
        <option value="name_asc">Name A–Z</option>
        <option value="name_desc">Name Z–A</option>
        <option value="stock_asc">Lowest stock first</option>
        <option value="stock_desc">Highest stock first</option>
        <option value="updated_desc">Recently updated</option>
      </select>
      <div class="flex gap-2 lg:col-span-6 lg:justify-end">
        <button type="submit" class="btn-primary flex-1 lg:flex-none">Apply</button>
        <button type="button" class="btn-outline" @click="reset">Reset</button>
      </div>
    </form>

    <AdminState :loading="loading" :error="error" :retry="() => apply(page.page)" :empty="!page.items.length" empty-text="No products match these filters.">
      <!-- Cards: phones and small tablets -->
      <ul class="grid gap-2 md:hidden" aria-label="Products">
        <li v-for="p in page.items" :key="p.id" class="rounded-2xl border border-[#ead9d8] bg-white p-3 shadow-sm">
          <div class="flex gap-3">
            <img v-if="p.image" :src="p.image.url" :alt="p.image.altText || p.name" class="h-14 w-14 shrink-0 rounded-lg object-cover" loading="lazy" />
            <div v-else class="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[#f7efef] text-[10px] text-[#9a8588]">No image</div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold">{{ p.name }}</p>
              <p class="text-[10px] text-[#9a8588]">#{{ p.id }} · {{ p.categoryDisplayName }}<span v-if="!p.isActive"> · Hidden</span></p>
              <div class="mt-1 flex flex-wrap items-center gap-2">
                <span class="text-base font-bold">{{ count(p.stock) }}</span>
                <span class="badge" :class="badgeClass(p.status)">{{ STOCK_STATUS_LABELS[p.status] }}</span>
                <span class="text-[10px] text-[#9a8588]">alert at ≤ {{ p.lowStockThreshold }}</span>
              </div>
            </div>
          </div>
          <div class="mt-2 grid grid-cols-2 gap-2">
            <button type="button" class="btn-primary" @click="openAdjust(p)">Change stock</button>
            <button type="button" class="btn-outline" @click="openHistory(p)">History</button>
          </div>
        </li>
      </ul>

      <!-- Table: tablets and desktop -->
      <div class="hidden overflow-x-auto rounded-2xl border border-[#ead9d8] bg-white shadow-sm md:block">
        <table class="w-full min-w-[46rem] text-left text-xs">
          <thead class="bg-[#fffaf8] text-[10px] uppercase tracking-wider text-[#9a8588]">
            <tr>
              <th class="px-4 py-2.5">Product</th>
              <th class="px-3 py-2.5">Category</th>
              <th class="px-3 py-2.5 text-right">Stock</th>
              <th class="px-3 py-2.5">Status</th>
              <th class="px-3 py-2.5 text-right">Alert at</th>
              <th class="px-3 py-2.5">Last change</th>
              <th class="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in page.items" :key="p.id" class="border-t border-[#f5ecee]">
              <td class="px-4 py-2.5">
                <div class="flex items-center gap-2.5">
                  <img v-if="p.image" :src="p.image.url" :alt="p.image.altText || p.name" class="h-9 w-9 shrink-0 rounded-md object-cover" loading="lazy" />
                  <div v-else class="h-9 w-9 shrink-0 rounded-md bg-[#f7efef]"></div>
                  <span class="min-w-0">
                    <span class="block max-w-[16rem] truncate font-medium">{{ p.name }}</span>
                    <span class="text-[10px] text-[#9a8588]">#{{ p.id }}<span v-if="!p.isActive"> · Hidden</span></span>
                  </span>
                </div>
              </td>
              <td class="px-3 py-2.5">{{ p.categoryDisplayName }}<span v-if="p.categoryTeluguName" class="block text-[10px] text-[#9a8588]">{{ p.categoryTeluguName }}</span></td>
              <td class="px-3 py-2.5 text-right text-sm font-bold">{{ count(p.stock) }}</td>
              <td class="px-3 py-2.5"><span class="badge" :class="badgeClass(p.status)">{{ STOCK_STATUS_LABELS[p.status] }}</span></td>
              <td class="px-3 py-2.5 text-right">≤ {{ p.lowStockThreshold }}</td>
              <td class="whitespace-nowrap px-3 py-2.5">{{ p.lastMovementAt ? formatDateTime(p.lastMovementAt) : "No changes yet" }}</td>
              <td class="whitespace-nowrap px-4 py-2.5 text-right">
                <button type="button" class="btn-small mr-1" @click="openAdjust(p)">Change stock</button>
                <button type="button" class="btn-small" @click="openHistory(p)">History</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <AdminPagination :page="page.page" :total-pages="page.totalPages" :total="page.total" :disabled="loading" @change="apply" />
    </AdminState>

    <!-- Change stock -->
    <AdminModal :open="Boolean(adjusting)" :title="adjusting ? `Change stock: ${adjusting.name}` : 'Change stock'" @close="closeAdjust">
      <form v-if="adjusting" class="grid gap-3 text-xs" @submit.prevent="submitAdjust">
        <p class="rounded-lg bg-[#fffaf8] px-3 py-2">
          Current stock: <strong class="text-sm">{{ count(adjusting.stock) }}</strong>
          <span class="badge ml-1" :class="badgeClass(adjusting.status)">{{ STOCK_STATUS_LABELS[adjusting.status] }}</span>
        </p>
        <fieldset>
          <legend class="mb-1 font-semibold">What happened?</legend>
          <div class="grid grid-cols-3 gap-1.5">
            <label v-for="t in typeOptions" :key="t.value" class="choice" :class="adjustForm.type === t.value && 'choice-on'">
              <input v-model="adjustForm.type" type="radio" name="type" :value="t.value" class="sr-only" />
              <span class="font-semibold">{{ t.label }}</span>
              <span class="text-[10px] text-[#806d6d]">{{ t.hint }}</span>
            </label>
          </div>
        </fieldset>
        <label class="grid gap-1">
          <span class="font-semibold">{{ adjustForm.type === "ADJUSTMENT" ? "Counted stock" : "Units" }}</span>
          <input v-model="adjustForm.quantity" type="number" inputmode="numeric" min="0" step="1" required class="field-box" />
        </label>
        <label class="grid gap-1">
          <span class="font-semibold">Reason</span>
          <input v-model="adjustForm.reason" type="text" minlength="3" maxlength="200" required placeholder="e.g. New delivery from supplier, damaged in storage, stock count" class="field-box" />
        </label>
        <p v-if="preview.ok" class="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800" aria-live="polite">
          Stock will change from <strong>{{ count(adjusting.stock) }}</strong> to <strong>{{ count(preview.resultingStock) }}</strong>.
        </p>
        <p v-else-if="preview.message && adjustForm.quantity !== ''" class="rounded-lg bg-amber-50 px-3 py-2 text-amber-800" aria-live="polite">{{ preview.message }}</p>
        <p v-if="adjustError" class="rounded-lg bg-red-50 px-3 py-2 text-red-700" role="alert">{{ adjustError }}</p>
        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn-outline" :disabled="saving" @click="closeAdjust">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="saving || !preview.ok">{{ saving ? "Saving…" : "Save stock change" }}</button>
        </div>

        <details class="mt-1 rounded-lg border border-[#ead9d8] p-3">
          <summary class="cursor-pointer font-semibold">Low-stock alert level (now ≤ {{ adjusting.lowStockThreshold }})</summary>
          <div class="mt-2 flex items-end gap-2">
            <label class="grid flex-1 gap-1">
              <span class="text-[10px] text-[#806d6d]">Show "Low stock" when stock is at or below</span>
              <input v-model="thresholdValue" type="number" min="0" step="1" class="field-box" />
            </label>
            <button type="button" class="btn-outline" :disabled="saving" @click="saveThreshold">Save</button>
          </div>
          <p v-if="thresholdMessage" class="mt-1 text-[11px]" :class="thresholdOk ? 'text-emerald-700' : 'text-red-700'" role="status">{{ thresholdMessage }}</p>
        </details>
      </form>
    </AdminModal>

    <!-- History -->
    <AdminModal :open="Boolean(historyFor)" :title="historyFor ? `Stock history: ${historyFor.name}` : 'Stock history'" wide @close="historyFor = null">
      <div v-if="historyFor" class="text-xs">
        <div class="mb-2 flex flex-wrap items-center gap-2">
          <select v-model="historyType" aria-label="Change type" class="field" @change="loadHistory(1)">
            <option value="">All changes</option>
            <option v-for="t in MOVEMENT_TYPES" :key="t" :value="t">{{ MOVEMENT_LABELS[t] }}</option>
          </select>
          <span class="text-[10px] text-[#9a8588]">Current stock: {{ count(historyFor.stock) }}</span>
        </div>
        <AdminState :loading="historyLoading" :error="historyError" :retry="() => loadHistory(history.page)" :empty="!history.items.length" empty-text="No stock changes recorded yet.">
          <ul class="divide-y divide-[#f5ecee]">
            <li v-for="m in history.items" :key="m.id" class="flex flex-wrap items-start justify-between gap-2 py-2">
              <div class="min-w-0">
                <p class="font-semibold">{{ MOVEMENT_LABELS[m.type] }}
                  <span :class="m.quantityChange > 0 ? 'text-emerald-700' : 'text-red-700'">{{ m.quantityChange > 0 ? "+" : "" }}{{ m.quantityChange }}</span>
                </p>
                <p class="text-[10px] text-[#806d6d]">{{ m.previousStock }} → {{ m.resultingStock }} · {{ m.reason || "—" }}</p>
                <p class="text-[10px] text-[#9a8588]">{{ formatDateTime(m.createdAt) }} · {{ m.actor ? `${m.actor.name} (${roleLabel(m.actor.role)})` : m.orderId ? "Customer checkout" : "System" }}</p>
              </div>
              <RouterLink v-if="m.orderId && canSeeOrders" to="/admin/orders" class="text-[10px] font-semibold text-[#9b4056]">Order #{{ m.orderId }}</RouterLink>
              <span v-else-if="m.orderId" class="text-[10px] text-[#9a8588]">Order #{{ m.orderId }}</span>
            </li>
          </ul>
          <AdminPagination :page="history.page" :total-pages="history.totalPages" :total="history.total" :disabled="historyLoading" @change="loadHistory" />
        </AdminState>
      </div>
    </AdminModal>
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import AdminModal from "../../components/admin/AdminModal.vue";
import AdminPagination from "../../components/admin/AdminPagination.vue";
import { ApiError } from "../../services/api.js";
import { authService } from "../../services/auth.js";
import {
  MOVEMENT_LABELS,
  MOVEMENT_TYPES,
  STOCK_STATUSES,
  STOCK_STATUS_LABELS,
  buildAdjustmentPayload,
  stockStatus,
  storeOpsService,
} from "../../services/storeOps.js";
import { PERMISSIONS, canAccess, roleLabel } from "../../admin/access.js";
import { formatDateTime } from "../../admin/format.js";

const route = useRoute();
const router = useRouter();
const canSeeOrders = computed(() => canAccess(authService.state.admin.user, PERMISSIONS.ORDERS_VIEW));

const typeOptions = [
  { value: "STOCK_IN", label: "Add", hint: "New stock arrived" },
  { value: "STOCK_OUT", label: "Remove", hint: "Damaged, lost, sample" },
  { value: "ADJUSTMENT", label: "Set count", hint: "After a stock count" },
];

const emptyFilters = () => ({ search: "", category: "", status: "", active: "all", sort: "name_asc" });
const filters = reactive(emptyFilters());
const page = reactive({ items: [], page: 1, totalPages: 0, total: 0 });
const loading = ref(false);
const error = ref("");
const summary = ref(null);
const summaryError = ref("");

const adjusting = ref(null);
const adjustForm = reactive({ type: "STOCK_IN", quantity: "", reason: "" });
const adjustError = ref("");
const saving = ref(false);
const thresholdValue = ref("");
const thresholdMessage = ref("");
const thresholdOk = ref(false);

const historyFor = ref(null);
const historyType = ref("");
const history = reactive({ items: [], page: 1, totalPages: 0, total: 0 });
const historyLoading = ref(false);
const historyError = ref("");

const count = (v) => Number(v ?? 0).toLocaleString("en-IN");
const message = (err, fallback) => (err instanceof ApiError ? err.serverMessage : err?.message || fallback);
const movementTotal = computed(() => (summary.value?.movementsLast30Days ?? []).reduce((sum, row) => sum + row.count, 0));

function badgeClass(status) {
  return {
    in_stock: "bg-emerald-50 text-emerald-800",
    low_stock: "bg-amber-50 text-amber-800",
    out_of_stock: "bg-red-50 text-red-700",
  }[status];
}

async function loadSummary() {
  summaryError.value = "";
  try {
    summary.value = await storeOpsService.inventorySummary();
  } catch (err) {
    summaryError.value = message(err, "Could not load the stock summary.");
  }
}

async function apply(pageNumber = 1) {
  loading.value = true;
  error.value = "";
  try {
    Object.assign(page, await storeOpsService.listInventory({ ...filters, page: pageNumber, limit: 20 }));
  } catch (err) {
    error.value = message(err, "Could not load inventory.");
  } finally {
    loading.value = false;
  }
}

function refreshAll() {
  loadSummary();
  apply(page.page);
}

function reset() {
  Object.assign(filters, emptyFilters());
  apply(1);
}

function quickStatus(status) {
  filters.status = filters.status === status ? "" : status;
  filters.active = filters.status ? "active" : "all";
  apply(1);
}

const preview = computed(() => {
  if (!adjusting.value) return { ok: false };
  try {
    const { resultingStock } = buildAdjustmentPayload(
      { ...adjustForm, reason: adjustForm.reason.trim().length >= 3 ? adjustForm.reason : "xxx" },
      adjusting.value.stock,
    );
    return { ok: adjustForm.reason.trim().length >= 3, resultingStock, message: "Give a reason (at least 3 characters)." };
  } catch (err) {
    return { ok: false, message: err.message };
  }
});

function openAdjust(product) {
  adjusting.value = { ...product };
  Object.assign(adjustForm, { type: "STOCK_IN", quantity: "", reason: "" });
  adjustError.value = "";
  thresholdValue.value = String(product.lowStockThreshold);
  thresholdMessage.value = "";
}

function closeAdjust() {
  if (saving.value) return;
  adjusting.value = null;
  if (route.query.product) router.replace({ query: { ...route.query, product: undefined } });
}

async function reloadProduct(id) {
  const fresh = await storeOpsService.inventoryProduct(id);
  if (adjusting.value?.id === id) adjusting.value = fresh;
  const index = page.items.findIndex((p) => p.id === id);
  if (index >= 0) page.items[index] = fresh;
  return fresh;
}

async function submitAdjust() {
  adjustError.value = "";
  let payload;
  try {
    payload = buildAdjustmentPayload(adjustForm, adjusting.value.stock);
  } catch (err) {
    adjustError.value = err.message;
    return;
  }
  saving.value = true;
  try {
    const result = await storeOpsService.adjustStock(adjusting.value.id, payload.body);
    const id = adjusting.value.id;
    adjusting.value.stock = result.stock;
    adjusting.value.status = stockStatus(result.stock, adjusting.value.lowStockThreshold);
    saving.value = false;
    closeAdjust();
    await Promise.all([reloadProduct(id).catch(() => apply(page.page)), loadSummary()]);
  } catch (err) {
    adjustError.value = message(err, "Could not save the stock change.");
    if (err instanceof ApiError && err.status === 409) {
      // Someone else changed the stock: show the latest value.
      await reloadProduct(adjusting.value.id).catch(() => {});
    }
  } finally {
    saving.value = false;
  }
}

async function saveThreshold() {
  thresholdMessage.value = "";
  saving.value = true;
  try {
    await storeOpsService.updateThreshold(adjusting.value.id, thresholdValue.value);
    await Promise.all([reloadProduct(adjusting.value.id), loadSummary()]);
    thresholdOk.value = true;
    thresholdMessage.value = "Alert level saved.";
  } catch (err) {
    thresholdOk.value = false;
    thresholdMessage.value = message(err, "Could not save the alert level.");
  } finally {
    saving.value = false;
  }
}

async function loadHistory(pageNumber = 1) {
  historyLoading.value = true;
  historyError.value = "";
  try {
    Object.assign(history, await storeOpsService.movements(historyFor.value.id, { page: pageNumber, limit: 10, type: historyType.value }));
  } catch (err) {
    historyError.value = message(err, "Could not load stock history.");
  } finally {
    historyLoading.value = false;
  }
}

function openHistory(product) {
  historyFor.value = product;
  historyType.value = "";
  Object.assign(history, { items: [], page: 1, totalPages: 0, total: 0 });
  loadHistory(1);
}

onMounted(async () => {
  if (STOCK_STATUSES.includes(route.query.status)) {
    filters.status = route.query.status;
    filters.active = "active";
  }
  await Promise.all([loadSummary(), apply(1)]);
  const productId = Number(route.query.product);
  if (Number.isSafeInteger(productId) && productId > 0) {
    try {
      openAdjust(await storeOpsService.inventoryProduct(productId));
    } catch (err) {
      error.value = message(err, "That product could not be found.");
    }
  }
});
</script>

<style scoped>
@reference "../../index.css";
.field {
  @apply min-w-0 rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs outline-none focus:border-[#9b4056];
}
.field-box {
  @apply w-full rounded-xl border border-[#ead9d8] bg-[#fffaf8] px-3 py-2.5 text-sm outline-none focus:border-[#9b4056];
}
.btn-primary {
  @apply rounded-full bg-[#9b4056] px-4 py-2 text-xs font-semibold text-white hover:bg-[#84354a] disabled:opacity-50;
}
.btn-outline {
  @apply rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs font-semibold text-[#65575a] hover:text-[#9b4056] disabled:opacity-50;
}
.btn-small {
  @apply rounded-full border border-[#ead9d8] px-2.5 py-1 text-[10px] font-semibold hover:text-[#9b4056];
}
.kpi {
  @apply rounded-2xl border border-[#ead9d8] bg-white p-3 shadow-sm;
}
.kpi-label {
  @apply text-[10px] uppercase tracking-wider text-[#9a8588];
}
.kpi-value {
  @apply mt-1 text-xl font-bold;
}
.badge {
  @apply inline-block rounded-full px-2 py-0.5 text-[10px] font-bold;
}
.choice {
  @apply flex cursor-pointer flex-col gap-0.5 rounded-xl border border-[#ead9d8] p-2 text-center;
}
.choice-on {
  @apply border-[#9b4056] bg-[#fff0f3];
}
</style>
