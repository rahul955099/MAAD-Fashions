<template>
  <AdminLayout title="Login history" :breadcrumbs="['Super Admin', 'Login history']">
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

    <form class="mb-3 grid gap-2 rounded-2xl border border-[#ead9d8] bg-white p-3 sm:grid-cols-2 lg:grid-cols-6" @submit.prevent="apply(1)">
      <input v-model.trim="filters.search" type="search" maxlength="100" placeholder="Search email or exact IP" aria-label="Search" class="field sm:col-span-2" />
      <select v-model="filters.success" aria-label="Result" class="field">
        <option value="">All results</option>
        <option value="true">Successful</option>
        <option value="false">Failed</option>
      </select>
      <label class="flex items-center gap-2 text-[10px] text-[#806d6d]">From <input v-model="filters.from" type="date" class="field min-w-0 flex-1" /></label>
      <label class="flex items-center gap-2 text-[10px] text-[#806d6d]">To <input v-model="filters.to" type="date" class="field min-w-0 flex-1" /></label>
      <div class="flex gap-2">
        <button type="submit" class="flex-1 rounded-full bg-[#9b4056] px-3 py-2 text-xs font-semibold text-white">Apply</button>
        <button type="button" class="rounded-full border border-[#ead9d8] px-3 py-2 text-xs" @click="reset">Reset</button>
      </div>
    </form>

    <AdminState :loading="loading" :error="error" :retry="() => apply(page.page)" :empty="!page.items.length" empty-text="No sign-in attempts match these filters.">
      <div class="overflow-x-auto rounded-2xl border border-[#ead9d8] bg-white shadow-sm">
        <table class="w-full min-w-[46rem] text-left text-xs">
          <thead class="bg-[#fffaf8] text-[10px] uppercase tracking-wider text-[#9a8588]">
            <tr>
              <th class="px-4 py-2.5">When</th>
              <th class="px-3 py-2.5">Email</th>
              <th class="px-3 py-2.5">Role</th>
              <th class="px-3 py-2.5">Result</th>
              <th class="px-3 py-2.5">IP</th>
              <th class="px-3 py-2.5">Device</th>
              <th class="px-4 py-2.5 text-right">Details</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="event in page.items" :key="event.id" class="border-t border-[#f5ecee]">
              <td class="whitespace-nowrap px-4 py-2.5">{{ formatDateTime(event.createdAt) }}</td>
              <td class="break-all px-3 py-2.5">{{ event.email }}</td>
              <td class="px-3 py-2.5">{{ event.user ? roleLabel(event.user.role) : "Unknown account" }}</td>
              <td class="px-3 py-2.5">
                <span class="rounded-full px-2 py-0.5 text-[10px] font-bold" :class="event.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'">
                  {{ event.success ? "✓ Success" : `✕ ${humanizeCode(event.reason) || "Failed"}` }}
                </span>
              </td>
              <td class="px-3 py-2.5 text-[11px]">{{ event.ipAddress || "Not recorded" }}</td>
              <td class="px-3 py-2.5 text-[11px]">{{ describeUserAgent(event.userAgent) }}</td>
              <td class="px-4 py-2.5 text-right">
                <button type="button" class="rounded-full border border-[#ead9d8] px-2.5 py-1 text-[10px] font-semibold hover:text-[#9b4056]" @click="selected = event">View</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <AdminPagination :page="page.page" :total-pages="page.totalPages" :total="page.total" :disabled="loading" @change="apply" />
    </AdminState>
    <p class="mt-3 text-[10px] text-[#9a8588]">
      Includes staff and customer sign-in attempts. Passwords, tokens and session secrets are never stored or shown.
    </p>

    <AdminModal :open="Boolean(selected)" title="Sign-in attempt" @close="selected = null">
      <dl v-if="selected" class="grid gap-2 text-xs">
        <div><dt class="text-[10px] text-[#9a8588]">When</dt><dd>{{ formatDateTime(selected.createdAt) }}</dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">Email entered</dt><dd class="break-all">{{ selected.email }}</dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">Account</dt><dd>{{ selected.user ? `${selected.user.name} · ${roleLabel(selected.user.role)}` : "No matching account" }}</dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">Result</dt><dd>{{ selected.success ? "Success" : `Failed — ${humanizeCode(selected.reason)}` }}</dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">IP address</dt><dd>{{ selected.ipAddress || "Not recorded" }}</dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">Device</dt><dd>{{ describeUserAgent(selected.userAgent) }}</dd></div>
        <div><dt class="text-[10px] text-[#9a8588]">User agent</dt><dd class="break-all text-[10px]">{{ selected.userAgent || "Not recorded" }}</dd></div>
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
import { roleLabel } from "../../admin/access.js";
import { describeUserAgent, formatDateTime, humanizeCode } from "../../admin/format.js";
import { downloadCsv, toCsv } from "../../admin/csv.js";

const emptyFilters = () => ({ search: "", success: "", from: "", to: "" });
const filters = reactive(emptyFilters());
const page = reactive({ items: [], page: 1, totalPages: 0, total: 0 });
const loading = ref(false);
const error = ref("");
const selected = ref(null);

async function apply(pageNumber = 1) {
  loading.value = true;
  error.value = "";
  try {
    Object.assign(page, await adminTeamService.listLoginHistory({ ...filters, page: pageNumber, limit: 25 }));
  } catch (err) {
    error.value = err instanceof ApiError ? err.serverMessage : err?.message || "Could not load login history.";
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
    ["When", "Email", "Account", "Role", "Success", "Reason", "IP", "User agent"],
    page.items.map((e) => [
      new Date(e.createdAt).toISOString(),
      e.email,
      e.user?.name ?? "",
      e.user?.role ?? "",
      e.success ? "yes" : "no",
      e.reason ?? "",
      e.ipAddress ?? "",
      e.userAgent ?? "",
    ]),
  );
  downloadCsv(`maad-login-history-page-${page.page}.csv`, csv);
}

onMounted(() => apply(1));
</script>

<style scoped>
@reference "../../index.css";
.field {
  @apply rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs outline-none focus:border-[#9b4056];
}
</style>
