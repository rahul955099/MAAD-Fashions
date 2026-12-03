<template>
  <AdminLayout title="Reports" :breadcrumbs="['Insights', 'Reports']">
    <template #actions>
      <div class="flex items-center gap-1.5">
        <select v-model="dataset" aria-label="Export" class="field max-w-[9rem]">
          <option value="summary">Summary</option>
          <option value="daily">Daily trend</option>
          <option value="products">Top products</option>
          <option value="categories">Categories</option>
        </select>
        <button type="button" class="btn-outline" :disabled="exporting || !report" @click="exportCsv">
          {{ exporting ? "…" : "Export" }} <span class="hidden sm:inline">CSV</span>
        </button>
      </div>
    </template>

    <!-- Range -->
    <form class="mb-3 flex flex-wrap items-end gap-2 rounded-2xl border border-[#ead9d8] bg-white p-3" @submit.prevent="load">
      <div class="flex flex-wrap gap-1" role="group" aria-label="Date range">
        <button
          v-for="p in presets"
          :key="p.value"
          type="button"
          class="chip"
          :class="range.range === p.value && 'chip-on'"
          :aria-pressed="range.range === p.value"
          @click="choose(p.value)"
        >
          {{ p.label }}
        </button>
      </div>
      <template v-if="range.range === 'custom'">
        <label class="flex items-center gap-1 text-[10px] text-[#806d6d]">From <input v-model="range.from" type="date" :max="todayIst" min="2020-01-01" class="field" /></label>
        <label class="flex items-center gap-1 text-[10px] text-[#806d6d]">To <input v-model="range.to" type="date" :max="todayIst" min="2020-01-01" class="field" /></label>
        <button type="submit" class="btn-primary">Show</button>
      </template>
    </form>
    <p v-if="exportError" class="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ exportError }}</p>

    <AdminState :loading="loading" :error="error" :retry="load">
      <template v-if="report">
        <p class="mb-3 text-[11px] text-[#806d6d]">
          {{ formatDay(report.range.from) }} – {{ formatDay(report.range.to) }} ({{ report.range.days }} {{ report.range.days === 1 ? "day" : "days" }}, India time)
          <span v-if="!report.finance" class="ml-1 rounded-full bg-[#f7efef] px-2 py-0.5 text-[10px]">Money figures need the "View revenue" permission</span>
        </p>

        <section class="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" aria-label="Order totals">
          <div v-for="tile in orderTiles" :key="tile.label" class="kpi">
            <p class="kpi-label">{{ tile.label }}</p>
            <p class="kpi-value" :class="tile.tone">{{ tile.value }}</p>
          </div>
        </section>

        <section v-if="report.finance" class="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" aria-label="Money">
          <div v-for="tile in financeTiles" :key="tile.label" class="kpi">
            <p class="kpi-label">{{ tile.label }}</p>
            <p class="kpi-value">{{ tile.value }}</p>
            <p class="text-[10px] text-[#9a8588]">{{ tile.hint }}</p>
          </div>
        </section>

        <div class="grid gap-4 lg:grid-cols-3">
          <section class="panel lg:col-span-2">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-sm font-semibold">{{ chartTitle }}</h3>
              <div v-if="report.finance" class="flex gap-1" role="group" aria-label="Chart measure">
                <button type="button" class="chip" :class="metric === 'placed' && 'chip-on'" @click="metric = 'placed'">Orders</button>
                <button type="button" class="chip" :class="metric === 'orderValue' && 'chip-on'" @click="metric = 'orderValue'">Order value</button>
              </div>
            </div>
            <AdminBarChart :title="chartTitle" :points="chartPoints" :format="metric === 'orderValue' ? formatMoney : count" />
            <p v-if="!report.orders.totalOrders" class="mt-2 text-xs text-[#806d6d]">No orders were placed in this period.</p>
          </section>

          <section class="panel">
            <h3 class="mb-2 text-sm font-semibold">Orders by status</h3>
            <ul class="space-y-1.5 text-xs">
              <li v-for="(value, status) in report.orders.statusCounts" :key="status" class="flex items-center gap-2">
                <span class="w-24 shrink-0">{{ humanizeCode(status) }}</span>
                <span class="h-2 flex-1 overflow-hidden rounded-full bg-[#f7efef]">
                  <span class="block h-full rounded-full bg-[#9b4056]" :style="{ width: share(value) }"></span>
                </span>
                <span class="w-10 shrink-0 text-right font-semibold">{{ count(value) }}</span>
              </li>
            </ul>
          </section>

          <section class="panel lg:col-span-2">
            <h3 class="mb-2 text-sm font-semibold">Top products <span class="font-normal text-[#9a8588]">(excluding cancelled orders)</span></h3>
            <p v-if="!report.topProducts.length" class="text-xs text-[#806d6d]">No products sold in this period.</p>
            <div v-else class="overflow-x-auto">
              <table class="w-full min-w-[28rem] text-left text-xs">
                <thead class="text-[10px] uppercase tracking-wider text-[#9a8588]">
                  <tr><th class="py-1.5 pr-2">Product</th><th class="px-2">Category</th><th class="px-2 text-right">Units</th><th class="px-2 text-right">Orders</th><th v-if="report.finance" class="pl-2 text-right">Sales</th></tr>
                </thead>
                <tbody>
                  <tr v-for="p in report.topProducts" :key="p.productId" class="border-t border-[#f5ecee]">
                    <td class="max-w-[14rem] truncate py-1.5 pr-2 font-medium">{{ p.name }}</td>
                    <td class="px-2">{{ categoryLabel(p.category) }}</td>
                    <td class="px-2 text-right">{{ count(p.units) }}</td>
                    <td class="px-2 text-right">{{ count(p.orders) }}</td>
                    <td v-if="report.finance" class="pl-2 text-right">{{ formatMoney(p.salesValue) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="panel">
            <h3 class="mb-2 text-sm font-semibold">Categories</h3>
            <ul class="divide-y divide-[#f5ecee] text-xs">
              <li v-for="c in report.categories" :key="c.category" class="flex items-center justify-between gap-2 py-1.5">
                <span class="font-medium">{{ c.displayName }}</span>
                <span class="text-right">
                  {{ count(c.units) }} units · {{ count(c.orders) }} orders
                  <span v-if="report.finance" class="block text-[10px] text-[#806d6d]">{{ formatMoney(c.salesValue) }}</span>
                </span>
              </li>
            </ul>
          </section>
        </div>

        <details class="mt-4 rounded-2xl border border-[#ead9d8] bg-white p-3 text-[11px] leading-5 text-[#65575a]">
          <summary class="cursor-pointer font-semibold">How these numbers are calculated</summary>
          <ul class="mt-2 list-disc space-y-1 pl-4">
            <li>Orders are counted on the day they were placed, in India time (IST).</li>
            <li>Completed means delivered. In progress means confirmed, processing or shipped.</li>
            <li>Order value adds up every order that was not cancelled. Cancelled orders are shown separately and never counted as sales.</li>
            <li>All orders are Cash on Delivery. "COD awaiting collection" is the value of open COD orders whose payment is still pending.</li>
            <li>"Recorded payments" only counts payments marked as paid. Online payments are not available, so this stays at zero until payments are recorded.</li>
            <li>Products and categories count units from orders that were not cancelled.</li>
          </ul>
        </details>
      </template>
    </AdminState>
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import AdminBarChart from "../../components/admin/AdminBarChart.vue";
import { ApiError } from "../../services/api.js";
import { storeOpsService } from "../../services/storeOps.js";
import { downloadCsv } from "../../admin/csv.js";
import { formatMoney, humanizeCode } from "../../admin/format.js";

const presets = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "365d", label: "1 year" },
  { value: "custom", label: "Custom" },
];

// Today's date in India, for the date pickers' upper bound.
const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

const range = reactive({ range: "30d", from: "", to: "" });
const report = ref(null);
const loading = ref(false);
const error = ref("");
const metric = ref("placed");
const dataset = ref("summary");
const exporting = ref(false);
const exportError = ref("");

const count = (v) => Number(v ?? 0).toLocaleString("en-IN");
const message = (err, fallback) => (err instanceof ApiError ? err.serverMessage : err?.message || fallback);
const formatDay = (date) =>
  new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

async function load() {
  loading.value = true;
  error.value = "";
  try {
    report.value = await storeOpsService.reportOverview({ ...range });
    if (!report.value.finance) metric.value = "placed";
  } catch (err) {
    error.value = message(err, "Could not load the report.");
  } finally {
    loading.value = false;
  }
}

function choose(value) {
  range.range = value;
  if (value === "custom") {
    if (!range.to) range.to = todayIst;
    if (!range.from) range.from = report.value?.range.from ?? todayIst;
    return;
  }
  load();
}

async function exportCsv() {
  exportError.value = "";
  exporting.value = true;
  try {
    const csv = await storeOpsService.exportReport({ ...range }, dataset.value);
    const { from, to } = report.value.range;
    downloadCsv(`maad-report-${dataset.value}-${from}-to-${to}.csv`, csv);
  } catch (err) {
    exportError.value = message(err, "Could not export the report.");
  } finally {
    exporting.value = false;
  }
}

const orderTiles = computed(() => {
  const o = report.value?.orders;
  if (!o) return [];
  return [
    { label: "Orders placed", value: count(o.totalOrders) },
    { label: "Completed", value: count(o.completedOrders), tone: "text-emerald-700" },
    { label: "Pending", value: count(o.pendingOrders), tone: "text-amber-700" },
    { label: "In progress", value: count(o.inProgressOrders) },
    { label: "Cancelled", value: count(o.cancelledOrders), tone: "text-red-700" },
    { label: "Cash on Delivery", value: count(o.codOrders) },
  ];
});

const financeTiles = computed(() => {
  const f = report.value?.finance;
  if (!f) return [];
  return [
    { label: "Order value", value: formatMoney(f.orderValue), hint: "Excludes cancelled" },
    { label: "Completed value", value: formatMoney(f.completedValue), hint: "Delivered orders" },
    { label: "Average order", value: formatMoney(f.averageOrderValue), hint: "Excludes cancelled" },
    { label: "COD awaiting collection", value: formatMoney(f.pendingCodValue), hint: `${count(f.pendingCodOrders)} orders` },
    { label: "Cancelled value", value: formatMoney(f.cancelledValue), hint: "Not counted as sales" },
    { label: "Recorded payments", value: formatMoney(f.recordedPayments), hint: `${count(f.recordedPaymentCount)} marked paid` },
  ];
});

// Long ranges are grouped so the bars stay readable on phones.
const bucketing = computed(() => {
  const days = report.value?.range.days ?? 0;
  return days > 92 ? "month" : days > 31 ? "week" : "day";
});

const chartTitle = computed(() => {
  const what = metric.value === "orderValue" ? "Order value" : "Orders placed";
  return `${what} by ${bucketing.value}`;
});

const chartPoints = computed(() => {
  const trend = report.value?.trend ?? [];
  const key = metric.value;
  if (bucketing.value === "day") {
    return trend.map((row) => ({ label: formatDay(row.date), value: Number(row[key] ?? 0) }));
  }
  const buckets = [];
  trend.forEach((row, index) => {
    const id = bucketing.value === "month" ? row.date.slice(0, 7) : Math.floor(index / 7);
    let bucket = buckets[buckets.length - 1];
    if (!bucket || bucket.id !== id) {
      bucket = { id, first: row.date, last: row.date, value: 0 };
      buckets.push(bucket);
    }
    bucket.last = row.date;
    bucket.value += Number(row[key] ?? 0);
  });
  return buckets.map((b) => ({
    label:
      bucketing.value === "month"
        ? new Date(`${b.first}T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" })
        : `${formatDay(b.first)} – ${formatDay(b.last)}`,
    value: Math.round(b.value * 100) / 100,
  }));
});

function share(value) {
  const total = report.value?.orders.totalOrders ?? 0;
  return total ? `${(value / total) * 100}%` : "0%";
}

function categoryLabel(name) {
  return report.value?.categories.find((c) => c.category === name)?.displayName ?? name;
}

onMounted(load);
</script>

<style scoped>
@reference "../../index.css";
.field {
  @apply min-w-0 rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs outline-none focus:border-[#9b4056];
}
.btn-primary {
  @apply rounded-full bg-[#9b4056] px-4 py-2 text-xs font-semibold text-white hover:bg-[#84354a] disabled:opacity-50;
}
.btn-outline {
  @apply rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs font-semibold text-[#9b4056] disabled:opacity-40;
}
.chip {
  @apply rounded-full border border-[#ead9d8] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#65575a];
}
.chip-on {
  @apply border-[#9b4056] bg-[#9b4056] text-white;
}
.kpi {
  @apply rounded-2xl border border-[#ead9d8] bg-white p-3 shadow-sm;
}
.kpi-label {
  @apply text-[10px] uppercase tracking-wider text-[#9a8588];
}
.kpi-value {
  @apply mt-1 text-lg font-bold;
}
.panel {
  @apply rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm;
}
</style>
