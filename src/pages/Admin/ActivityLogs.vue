<template>
  <AdminLayout title="Activity logs" :breadcrumbs="['Super Admin', 'Activity logs']">
    <template #actions>
      <button
        type="button"
        class="rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs font-semibold text-[#9b4056] disabled:opacity-40"
        :disabled="!page.items.length"
        @click="exportCsv"
      >
        Export <span class="hidden sm:inline">CSV</span>
      </button>
    </template>

    <form class="mb-3 grid gap-2 rounded-2xl border border-[#ead9d8] bg-white p-3 sm:grid-cols-2 lg:grid-cols-4" @submit.prevent="apply(1)">
      <input v-model.trim="filters.search" type="search" maxlength="100" placeholder="Search action, admin or record" aria-label="Search" class="field sm:col-span-2" />
      <select v-model="filters.actorId" aria-label="Admin" class="field">
        <option value="">All admins</option>
        <option v-for="actor in options.actors" :key="actor.id" :value="String(actor.id)">{{ actor.name }}</option>
      </select>
      <select v-model="filters.action" aria-label="Action" class="field">
        <option value="">All actions</option>
        <option v-for="action in options.actions" :key="action" :value="action">{{ humanizeCode(action) }}</option>
      </select>
      <select v-model="filters.targetType" aria-label="Module" class="field">
        <option value="">All modules</option>
        <option v-for="type in options.targetTypes" :key="type" :value="type">{{ type }}</option>
      </select>
      <label class="flex items-center gap-2 text-[10px] text-[#806d6d]">From <input v-model="filters.from" type="date" class="field min-w-0 flex-1" /></label>
      <label class="flex items-center gap-2 text-[10px] text-[#806d6d]">To <input v-model="filters.to" type="date" class="field min-w-0 flex-1" /></label>
      <div class="flex gap-2">
        <button type="submit" class="flex-1 rounded-full bg-[#9b4056] px-3 py-2 text-xs font-semibold text-white">Apply</button>
        <button type="button" class="rounded-full border border-[#ead9d8] px-3 py-2 text-xs" @click="reset">Reset</button>
      </div>
    </form>

    <AdminState :loading="loading" :error="error" :retry="() => apply(page.page)" :empty="!page.items.length" empty-text="No activity matches these filters.">
      <div class="overflow-x-auto rounded-2xl border border-[#ead9d8] bg-white shadow-sm">
        <table class="w-full min-w-[50rem] text-left text-xs">
          <thead class="bg-[#fffaf8] text-[10px] uppercase tracking-wider text-[#9a8588]">
            <tr>
              <th class="px-4 py-2.5">When</th>
              <th class="px-3 py-2.5">Admin</th>
              <th class="px-3 py-2.5">Action</th>
              <th class="px-3 py-2.5">Module</th>
              <th class="px-3 py-2.5">Record</th>
              <th class="px-3 py-2.5">IP</th>
              <th class="px-4 py-2.5 text-right">Details</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="entry in page.items" :key="entry.id" class="border-t border-[#f5ecee]">
              <td class="whitespace-nowrap px-4 py-2.5">{{ formatDateTime(entry.createdAt) }}</td>
              <td class="px-3 py-2.5">
                <template v-if="entry.actor">
                  <span class="block font-medium">{{ entry.actor.name }}</span>
                  <span class="block text-[10px] text-[#9a8588]">{{ entry.actor.email }}</span>
                </template>
                <span v-else class="text-[#806d6d]">System (backend script)</span>
              </td>
              <td class="px-3 py-2.5 font-medium">{{ humanizeCode(entry.action) }}</td>
              <td class="px-3 py-2.5">{{ entry.targetType || "—" }}</td>
              <td class="px-3 py-2.5">{{ entry.targetId ? `#${entry.targetId}` : "—" }}</td>
              <td class="px-3 py-2.5 text-[11px]">{{ entry.ipAddress || "Not recorded" }}</td>
              <td class="px-4 py-2.5 text-right">
                <button type="button" class="rounded-full border border-[#ead9d8] px-2.5 py-1 text-[10px] font-semibold hover:text-[#9b4056]" @click="selected = entry">View</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <AdminPagination :page="page.page" :total-pages="page.totalPages" :total="page.total" :disabled="loading" @change="apply" />
    </AdminState>
    <p class="mt-3 text-[10px] text-[#9a8588]">
      The activity log is read-only and cannot be edited or deleted. It records completed actions, so there is no success/failure column; failed sign-ins are in Login history.
    </p>

    <AdminModal :open="Boolean(selected)" title="Activity details" @close="selected = null">
      <dl v-if="selected" class="grid gap-2 text-xs">
        <div><dt class="text-[10px] text-[#9a8588]">Action</dt><dd class="font-semibold">{{ humanizeCode(selected.action) }} <code class="text-[10px] text-[#a18c90]">{{ selected.action }}</code></dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">When</dt><dd>{{ formatDateTime(selected.createdAt) }}</dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">By</dt><dd>{{ selected.actor ? `${selected.actor.name} (${selected.actor.email})` : "System (backend script)" }}</dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">Record</dt><dd>{{ selected.targetType || "—" }} {{ selected.targetId ? `#${selected.targetId}` : "" }}</dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">IP address</dt><dd>{{ selected.ipAddress || "Not recorded" }}</dd></div>
        <div>
          <dt class="text-[10px] text-[#9a8588]">Details</dt>
          <dd><pre class="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-[#fffaf8] p-2.5 text-[10px]">{{ selected.details ? JSON.stringify(selected.details, null, 2) : "None" }}</pre></dd>
        </div>
      </dl>
    </AdminModal>
  </AdminLayout>
</template>

<script setup>
import { onMounted, reactive, ref } from "vue";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import AdminModal from "../../components/admin/AdminModal.vue";
import AdminPagination from "../../components/admin/AdminPagination.vue";
import { ApiError } from "../../services/api.js";
import { adminTeamService } from "../../services/adminTeam.js";
import { formatDateTime, humanizeCode } from "../../admin/format.js";
import { downloadCsv, toCsv } from "../../admin/csv.js";

const emptyFilters = () => ({ search: "", actorId: "", action: "", targetType: "", from: "", to: "" });
const filters = reactive(emptyFilters());
const options = reactive({ actors: [], actions: [], targetTypes: [] });
const page = reactive({ items: [], page: 1, totalPages: 0, total: 0 });
const loading = ref(false);
const error = ref("");
const selected = ref(null);

async function apply(pageNumber = 1) {
  loading.value = true;
  error.value = "";
  try {
    Object.assign(page, await adminTeamService.listAuditLogs({ ...filters, page: pageNumber, limit: 25 }));
  } catch (err) {
    error.value = err instanceof ApiError ? err.serverMessage : err?.message || "Could not load activity.";
  } finally {
    loading.value = false;
  }
}

function reset() {
  Object.assign(filters, emptyFilters());
  apply(1);
}

function exportCsv() {
  const csv = toCsv(
    ["When", "Admin", "Admin email", "Action", "Module", "Record", "IP", "Details"],
    page.items.map((e) => [
      new Date(e.createdAt).toISOString(),
      e.actor?.name ?? "System",
      e.actor?.email ?? "",
      e.action,
      e.targetType ?? "",
      e.targetId ?? "",
      e.ipAddress ?? "",
      e.details ? JSON.stringify(e.details) : "",
    ]),
  );
  downloadCsv(`maad-activity-page-${page.page}.csv`, csv);
}

onMounted(async () => {
  try {
    Object.assign(options, await adminTeamService.auditFilters());
  } catch {
    // Filters stay empty; the list below still reports its own errors.
  }
  await apply(1);
});
</script>

<style scoped>
@reference "../../index.css";
.field {
  @apply rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs outline-none focus:border-[#9b4056];
}
</style>
