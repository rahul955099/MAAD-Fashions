<template>
  <AdminLayout title="Roles & permissions" :breadcrumbs="['Super Admin', 'Roles & permissions']">
    <AdminState :loading="loading" :error="error" :retry="load">
      <template v-if="meta">
        <!-- Roles -->
        <section class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Roles">
          <article v-for="role in roles" :key="role" class="rounded-xl border border-[#ead9d8] bg-white p-3.5 shadow-sm">
            <div class="flex items-start justify-between gap-2">
              <h2 class="text-sm font-semibold">{{ roleLabel(role) }}</h2>
              <span class="shrink-0 rounded-full bg-[#f8e6ea] px-2 py-0.5 text-[10px] font-bold text-[#9b4056]">
                {{ memberCount(role) }} {{ memberCount(role) === 1 ? "member" : "members" }}
              </span>
            </div>
            <p class="mt-1 text-[11px] leading-4 text-[#806d6d]">{{ ROLE_INFO[role]?.description }}</p>
            <p class="mt-2 text-[10px] text-[#9a8588]">{{ permissionsFor(role).length }} permissions by default</p>
          </article>
        </section>

        <!-- Matrix -->
        <section class="mt-4 rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
          <h2 class="text-sm font-semibold">Default permissions by role</h2>
          <p class="text-[11px] text-[#806d6d]">
            Defined on the server. The Super Admin always has every permission; the last three rows can never be granted to anyone else.
          </p>
          <div class="mt-3 overflow-x-auto">
            <table class="w-full min-w-[46rem] text-left text-[11px]">
              <thead class="text-[10px] uppercase tracking-wider text-[#9a8588]">
                <tr>
                  <th class="py-2 pr-3">Permission</th>
                  <th v-for="role in roles" :key="role" class="px-1.5 py-2 text-center">{{ roleLabel(role) }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="permission in allPermissions" :key="permission" class="border-t border-[#f5ecee]">
                  <th scope="row" class="py-2 pr-3 font-normal">
                    <span class="block font-semibold text-[#302525]">{{ permissionLabel(permission) }}</span>
                    <span class="text-[10px] text-[#806d6d]">{{ PERMISSION_INFO[permission]?.description }}</span>
                    <code class="block text-[9px] text-[#a18c90]">{{ permission }}</code>
                  </th>
                  <td v-for="role in roles" :key="role" class="px-1.5 text-center">
                    <span v-if="permissionsFor(role).includes(permission)" class="text-[#9b4056]" :aria-label="`${roleLabel(role)} has ${permissionLabel(permission)}`">✓</span>
                    <span v-else class="text-[#e0d2d5]" :aria-label="`${roleLabel(role)} does not have ${permissionLabel(permission)}`">–</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Per-member grants -->
        <section class="mt-4 rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm sm:p-5">
          <h2 class="text-sm font-semibold">Extra permissions for team members</h2>
          <p class="text-[11px] text-[#806d6d]">
            Grant or revoke individual permissions on top of a member's role. Saving signs the member out so the change applies immediately.
          </p>
          <p v-if="notice" class="mt-3 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-700" role="status">{{ notice }}</p>
          <p v-if="!manageable.length" class="mt-3 text-xs text-[#806d6d]">No team members to manage yet. Invite one from the Admin Team page.</p>
          <div v-else class="mt-3 space-y-3">
            <article v-for="member in manageable" :key="member.id" class="rounded-xl border border-[#f0e4e6] p-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-xs font-semibold">
                  {{ member.name }}
                  <span class="ml-1 rounded-full bg-[#f8e6ea] px-2 py-0.5 text-[10px] font-bold text-[#9b4056]">{{ roleLabel(member.role) }}</span>
                  <span v-if="!member.isActive" class="ml-1 text-[10px] font-normal text-red-700">(suspended)</span>
                </p>
                <button
                  type="button"
                  class="rounded-full bg-[#9b4056] px-3 py-1.5 text-[10px] font-semibold text-white disabled:opacity-40"
                  :disabled="!isDirty(member) || saving === member.id"
                  @click="save(member)"
                >
                  {{ saving === member.id ? "Saving…" : "Save" }}
                </button>
              </div>
              <div class="mt-2 flex flex-wrap gap-1.5">
                <label
                  v-for="permission in meta.grantablePermissions"
                  :key="permission"
                  class="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px]"
                  :class="permissionsFor(member.role).includes(permission) ? 'border-[#f0e4e6] bg-[#fffaf8] text-[#a18c90]' : 'cursor-pointer border-[#ead9d8]'"
                  :title="PERMISSION_INFO[permission]?.description"
                >
                  <input
                    type="checkbox"
                    class="accent-[#9b4056]"
                    :checked="permissionsFor(member.role).includes(permission) || drafts[member.id]?.includes(permission)"
                    :disabled="permissionsFor(member.role).includes(permission)"
                    @change="toggle(member, permission, $event.target.checked)"
                  />
                  {{ permissionLabel(permission) }}
                </label>
              </div>
              <p v-if="errors[member.id]" class="mt-2 text-[11px] text-red-700" role="alert">{{ errors[member.id] }}</p>
            </article>
          </div>
        </section>

        <p class="mt-3 text-[10px] text-[#9a8588]">
          Custom roles are not supported by the backend yet; roles and their defaults are fixed in server code.
        </p>
      </template>
    </AdminState>
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import { authService } from "../../services/auth.js";
import { ApiError } from "../../services/api.js";
import { adminTeamService } from "../../services/adminTeam.js";
import { PERMISSION_INFO, PERMISSIONS, ROLE_INFO, permissionLabel, roleLabel } from "../../admin/access.js";

const me = computed(() => authService.state.admin.user);
const meta = ref(null);
const members = ref([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const saving = ref(null);
const drafts = reactive({});
const errors = reactive({});

const allPermissions = Object.values(PERMISSIONS);
const roles = computed(() => ["SUPER_ADMIN", ...(meta.value?.roles ?? [])]);
const manageable = computed(() =>
  members.value.filter((m) => m.role !== "SUPER_ADMIN" && m.id !== me.value?.id),
);

function permissionsFor(role) {
  return role === "SUPER_ADMIN" ? allPermissions : meta.value?.roleDefaults?.[role] ?? [];
}
function memberCount(role) {
  return members.value.filter((m) => m.role === role).length;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [roleMeta, list] = await Promise.all([adminTeamService.getMeta(), adminTeamService.listMembers()]);
    meta.value = roleMeta;
    members.value = list;
    for (const member of list) {
      drafts[member.id] = [...member.permissions];
      errors[member.id] = "";
    }
  } catch (err) {
    error.value = err instanceof ApiError ? err.serverMessage : err?.message || "Could not load roles.";
  } finally {
    loading.value = false;
  }
}

function toggle(member, permission, checked) {
  const current = drafts[member.id] ?? [];
  drafts[member.id] = checked ? [...new Set([...current, permission])] : current.filter((p) => p !== permission);
}

function isDirty(member) {
  const a = [...(drafts[member.id] ?? [])].sort().join();
  const b = [...member.permissions].sort().join();
  return a !== b;
}

async function save(member) {
  saving.value = member.id;
  errors[member.id] = "";
  notice.value = "";
  try {
    await adminTeamService.updateAccess(member.id, { permissions: drafts[member.id] });
    notice.value = `Permissions updated for ${member.name}.`;
    await load();
  } catch (err) {
    errors[member.id] = err instanceof ApiError ? err.serverMessage : err?.message || "Could not save.";
  } finally {
    saving.value = null;
  }
}

onMounted(load);
</script>
