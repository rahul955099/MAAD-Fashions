<template>
  <div ref="root" class="relative">
    <button
      type="button"
      class="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#ead9d8] bg-white text-sm text-[#806d6d] transition hover:border-[#b83259] hover:text-[#b83259]"
      :aria-expanded="open"
      aria-haspopup="true"
      :aria-label="total ? `${total} items need attention` : 'Items needing attention'"
      @click="toggle"
    >
      <span aria-hidden="true">🔔</span>
      <span
        v-if="total"
        class="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#b83259] px-1 text-[9px] font-bold text-white"
      >
        {{ total > 99 ? "99+" : total }}
      </span>
    </button>

    <div
      v-if="open"
      class="absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-[#ead9d8] bg-white p-2 shadow-lg"
      role="dialog"
      aria-label="Items needing attention"
    >
      <p class="px-2 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#a18c90]">
        Needs attention
      </p>
      <p v-if="loading" class="px-2 py-3 text-xs text-[#806d6d]">Loading…</p>
      <p v-else-if="error" class="px-2 py-3 text-xs text-red-600">{{ error }}</p>
      <p v-else-if="!items.length" class="px-2 py-3 text-xs text-[#806d6d]">
        Nothing needs your attention right now.
      </p>
      <RouterLink
        v-for="item in items"
        v-else
        :key="item.label"
        :to="item.to"
        class="flex items-center justify-between rounded-lg px-2 py-2 text-xs text-[#493838] hover:bg-[#fff4f5]"
        @click="open = false"
      >
        <span>{{ item.label }}</span>
        <span class="rounded-full bg-[#f8e6ea] px-2 py-0.5 text-[10px] font-bold text-[#9b4056]">
          {{ item.count }}
        </span>
      </RouterLink>
      <p class="px-2 pb-1 pt-2 text-[10px] leading-4 text-[#a18c90]">
        Live counts from the store database for the areas you can access.
      </p>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { adminTeamService } from "../../services/adminTeam.js";
import { authService } from "../../services/auth.js";
import { PERMISSIONS, canAccess } from "../../admin/access.js";

// Low stock opens Inventory when allowed, otherwise the products list.
const lowStockLink = () =>
  canAccess(authService.state.admin.user, PERMISSIONS.INVENTORY_MANAGE)
    ? "/admin/inventory?status=low_stock"
    : "/admin/products";

const open = ref(false);
const loading = ref(false);
const error = ref("");
const items = ref([]);
const total = ref(0);
const root = ref(null);

function buildItems(overview) {
  const pending = overview?.pendingActions ?? {};
  const list = [
    { label: "Pending orders", count: pending.orders, to: "/admin/orders" },
    { label: "New custom-order requests", count: pending.customOrders, to: "/admin/custom-orders" },
    { label: "Unread customer messages", count: pending.messages, to: "/admin/contact-messages" },
    { label: "Style stories to review", count: pending.styleStories, to: "/admin/style-stories" },
    { label: "Low-stock products", count: overview?.products?.lowStockCount, to: lowStockLink() },
    { label: "Pending team invitations", count: overview?.team?.pendingInvites, to: "/admin/team" },
  ];
  return list.filter((item) => Number.isInteger(item.count) && item.count > 0);
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    items.value = buildItems(await adminTeamService.getOverview(7));
    total.value = items.value.reduce((sum, item) => sum + item.count, 0);
  } catch (err) {
    error.value = err?.message || "Could not load notifications.";
  } finally {
    loading.value = false;
  }
}

function toggle() {
  open.value = !open.value;
  if (open.value) load();
}

function onDocumentClick(event) {
  if (open.value && root.value && !root.value.contains(event.target)) {
    open.value = false;
  }
}

onMounted(() => {
  document.addEventListener("click", onDocumentClick);
  load();
});
onBeforeUnmount(() => document.removeEventListener("click", onDocumentClick));
</script>
