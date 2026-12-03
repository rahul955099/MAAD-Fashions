<template>
  <AdminLayout title="Admin team" :breadcrumbs="['Super Admin', 'Admin team']">
    <template #actions>
      <button
        type="button"
        class="rounded-full bg-[#9b4056] px-3 py-2 text-xs font-semibold text-white hover:bg-[#84354a] sm:px-4"
        :disabled="!meta"
        @click="openInvite"
      >
        + <span class="hidden sm:inline">Invite member</span>
      </button>
    </template>

    <!-- Filters -->
    <div class="mb-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
      <input
        v-model.trim="search"
        type="search"
        placeholder="Search name or email"
        aria-label="Search team members"
        class="rounded-full border border-[#ead9d8] bg-white px-4 py-2 text-xs outline-none focus:border-[#9b4056]"
      />
      <select v-model="roleFilter" aria-label="Filter by role" class="rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs">
        <option value="">All roles</option>
        <option v-for="role in STAFF_ROLES" :key="role" :value="role">{{ roleLabel(role) }}</option>
      </select>
      <select v-model="statusFilter" aria-label="Filter by status" class="rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs">
        <option value="">Any status</option>
        <option value="active">Active</option>
        <option value="invited">Invitation pending</option>
        <option value="suspended">Suspended</option>
      </select>
    </div>

    <p v-if="notice" class="mb-3 rounded-xl bg-green-50 px-4 py-2.5 text-xs text-green-700" role="status">{{ notice }}</p>

    <AdminState
      :loading="loading"
      :error="error"
      :retry="load"
      :empty="!filtered.length"
      :empty-text="members.length ? 'No team members match these filters.' : 'No team members yet.'"
    >
      <!-- Phones: one card per member so every action stays reachable -->
      <ul class="grid gap-2 md:hidden" aria-label="Team members">
        <li v-for="member in filtered" :key="member.id" class="rounded-2xl border border-[#ead9d8] bg-white p-3.5 text-xs shadow-sm">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="font-semibold text-[#302525]">{{ member.name }}<span v-if="member.id === me?.id" class="ml-1 text-[10px] font-normal text-[#9a8588]">(you)</span></p>
              <p class="break-all text-[11px] text-[#806d6d]">{{ member.email }}</p>
            </div>
            <span class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold" :class="statusOf(member).css">{{ statusOf(member).label }}</span>
          </div>
          <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#65575a]">
            <span class="rounded-full bg-[#f8e6ea] px-2 py-0.5 text-[10px] font-bold text-[#9b4056]">{{ roleLabel(member.role) }}</span>
            <span>{{ member.effectivePermissions.length }} permissions<span v-if="member.permissions.length" class="text-[#9b4056]"> (+{{ member.permissions.length }} extra)</span></span>
            <span>Last sign-in: {{ formatDateTime(member.lastLoginAt) }}</span>
          </div>
          <div class="mt-3 flex flex-wrap gap-1.5 border-t border-[#f5ecee] pt-2.5">
            <button type="button" class="btn-ghost" @click="openDetails(member)">View</button>
            <template v-if="isManageable(member)">
              <button type="button" class="btn-ghost" @click="openEdit(member)">Edit access</button>
              <button v-if="member.invitationPending || !member.lastLoginAt" type="button" class="btn-ghost" @click="ask('reinvite', member)">Resend invite</button>
              <button v-if="member.isActive" type="button" class="btn-ghost" @click="ask('suspend', member)">Suspend</button>
              <button v-else type="button" class="btn-ghost" @click="ask('reactivate', member)">Reactivate</button>
              <button type="button" class="btn-ghost text-red-700" @click="ask('remove', member)">Revoke access</button>
            </template>
            <span v-else class="self-center text-[10px] text-[#9a8588]">🔒 Protected</span>
          </div>
        </li>
      </ul>

      <div class="hidden overflow-x-auto rounded-2xl border border-[#ead9d8] bg-white shadow-sm md:block">
        <table class="w-full min-w-[48rem] text-left text-xs">
          <thead class="bg-[#fffaf8] text-[10px] uppercase tracking-wider text-[#9a8588]">
            <tr>
              <th class="px-4 py-2.5">Member</th>
              <th class="px-3 py-2.5">Role</th>
              <th class="px-3 py-2.5">Status</th>
              <th class="px-3 py-2.5">Permissions</th>
              <th class="px-3 py-2.5">Last sign-in</th>
              <th class="px-3 py-2.5">Added</th>
              <th class="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="member in filtered" :key="member.id" class="border-t border-[#f5ecee] align-top">
              <td class="px-4 py-3">
                <p class="font-semibold text-[#302525]">{{ member.name }}<span v-if="member.id === me?.id" class="ml-1 text-[10px] font-normal text-[#9a8588]">(you)</span></p>
                <p class="break-all text-[11px] text-[#806d6d]">{{ member.email }}</p>
              </td>
              <td class="px-3 py-3">
                <span class="rounded-full bg-[#f8e6ea] px-2 py-0.5 text-[10px] font-bold text-[#9b4056]">{{ roleLabel(member.role) }}</span>
              </td>
              <td class="px-3 py-3"><span class="rounded-full px-2 py-0.5 text-[10px] font-bold" :class="statusOf(member).css">{{ statusOf(member).label }}</span></td>
              <td class="px-3 py-3 text-[11px] text-[#65575a]">
                {{ member.effectivePermissions.length }} total
                <span v-if="member.permissions.length" class="block text-[10px] text-[#9b4056]">+{{ member.permissions.length }} extra</span>
              </td>
              <td class="px-3 py-3 text-[11px]">{{ formatDateTime(member.lastLoginAt) }}</td>
              <td class="px-3 py-3 text-[11px]">{{ formatDate(member.createdAt) }}</td>
              <td class="px-4 py-3">
                <div class="flex flex-wrap justify-end gap-1.5">
                  <button type="button" class="btn-ghost" @click="openDetails(member)">View</button>
                  <template v-if="isManageable(member)">
                    <button type="button" class="btn-ghost" @click="openEdit(member)">Edit access</button>
                    <button v-if="member.invitationPending || !member.lastLoginAt" type="button" class="btn-ghost" @click="ask('reinvite', member)">Resend invite</button>
                    <button v-if="member.isActive" type="button" class="btn-ghost" @click="ask('suspend', member)">Suspend</button>
                    <button v-else type="button" class="btn-ghost" @click="ask('reactivate', member)">Reactivate</button>
                    <button type="button" class="btn-ghost text-red-700" @click="ask('remove', member)">Revoke access</button>
                  </template>
                  <span v-else class="self-center text-[10px] text-[#9a8588]">🔒 Protected</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-[10px] text-[#9a8588]">
        {{ members.length }} team members. The Super Admin account is protected and cannot be changed here.
        Access changes sign the member out of existing sessions.
      </p>
    </AdminState>

    <!-- Invite / edit -->
    <AdminModal :open="editor.open" :title="editor.member ? `Edit access · ${editor.member.name}` : 'Invite a team member'" wide @close="editor.open = false">
      <form novalidate @submit.prevent="saveEditor">
        <div v-if="!editor.member" class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="invite-name" class="mb-1 block text-[11px] font-semibold">Name</label>
            <input id="invite-name" v-model="editor.name" maxlength="100" class="input" autocomplete="off" />
          </div>
          <div>
            <label for="invite-email" class="mb-1 block text-[11px] font-semibold">Email</label>
            <input id="invite-email" v-model="editor.email" type="email" maxlength="254" class="input" autocomplete="off" />
          </div>
        </div>

        <fieldset class="mt-4">
          <legend class="mb-1.5 text-[11px] font-semibold">Role</legend>
          <div class="grid gap-2 sm:grid-cols-2">
            <label
              v-for="role in meta?.roles || []"
              :key="role"
              class="flex cursor-pointer gap-2 rounded-xl border p-2.5 text-xs"
              :class="editor.role === role ? 'border-[#9b4056] bg-[#fff4f5]' : 'border-[#ead9d8]'"
            >
              <input v-model="editor.role" type="radio" :value="role" class="mt-0.5 accent-[#9b4056]" />
              <span><span class="block font-semibold">{{ roleLabel(role) }}</span><span class="text-[10px] text-[#806d6d]">{{ ROLE_INFO[role]?.description }}</span></span>
            </label>
          </div>
        </fieldset>

        <fieldset class="mt-4">
          <legend class="mb-1 text-[11px] font-semibold">Permissions</legend>
          <p class="mb-2 text-[10px] text-[#806d6d]">Role defaults are included automatically. Tick extra permissions to grant on top.</p>
          <div class="grid gap-1.5 sm:grid-cols-2">
            <label
              v-for="permission in meta?.grantablePermissions || []"
              :key="permission"
              class="flex gap-2 rounded-lg border border-[#f0e4e6] p-2 text-xs"
              :class="roleDefaults.includes(permission) ? 'bg-[#fffaf8] text-[#9a8588]' : 'cursor-pointer'"
            >
              <input
                type="checkbox"
                class="mt-0.5 accent-[#9b4056]"
                :checked="roleDefaults.includes(permission) || editor.permissions.includes(permission)"
                :disabled="roleDefaults.includes(permission)"
                @change="togglePermission(permission, $event.target.checked)"
              />
              <span>
                <span class="block font-medium">{{ permissionLabel(permission) }}<span v-if="roleDefaults.includes(permission)" class="ml-1 text-[9px] uppercase">role default</span></span>
                <span class="text-[10px] text-[#806d6d]">{{ PERMISSION_INFO[permission]?.description }}</span>
              </span>
            </label>
          </div>
          <p class="mt-2 text-[10px] text-[#9a8588]">Team management, settings and audit history are Super Admin only and cannot be granted.</p>
        </fieldset>

        <p v-if="editor.error" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ editor.error }}</p>
        <div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="rounded-full border border-[#ead9d8] px-4 py-2 text-xs font-semibold" @click="editor.open = false">Cancel</button>
          <button type="submit" class="rounded-full bg-[#9b4056] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60" :disabled="editor.busy">
            {{ editor.busy ? "Saving…" : editor.member ? "Save access" : "Create invitation" }}
          </button>
        </div>
      </form>
    </AdminModal>

    <!-- One-time setup link -->
    <AdminModal :open="Boolean(link.url)" title="One-time setup link" @close="closeLink">
      <p class="text-xs leading-5 text-[#65575a]">
        Send this link privately to <strong>{{ link.email }}</strong>. It can be used once and
        expires {{ formatDateTime(link.expiresAt) }}. It will not be shown again.
      </p>
      <div class="mt-3 flex gap-2">
        <input :value="link.url" readonly aria-label="Setup link" class="input font-mono text-[10px]" @focus="$event.target.select()" />
        <button type="button" class="shrink-0 rounded-full bg-[#9b4056] px-3 py-2 text-xs font-semibold text-white" @click="copyLink">
          {{ link.copied ? "Copied" : "Copy" }}
        </button>
      </div>
      <p class="mt-3 text-[10px] text-[#9a8588]">Email delivery is not configured yet, so share the link yourself through a trusted channel.</p>
    </AdminModal>

    <!-- Details -->
    <AdminModal :open="Boolean(details.member)" :title="details.member?.name || ''" wide @close="details.member = null">
      <template v-if="details.member">
        <dl class="grid gap-2 text-xs sm:grid-cols-2">
          <div><dt class="text-[10px] text-[#9a8588]">Email</dt><dd class="break-all">{{ details.member.email }}</dd></div>
          <div><dt class="text-[10px] text-[#9a8588]">Role</dt><dd>{{ roleLabel(details.member.role) }}</dd></div>
          <div><dt class="text-[10px] text-[#9a8588]">Status</dt><dd>{{ statusOf(details.member).label }}</dd></div>
          <div><dt class="text-[10px] text-[#9a8588]">Last sign-in</dt><dd>{{ formatDateTime(details.member.lastLoginAt) }}</dd></div>
        </dl>
        <h3 class="mt-4 text-[11px] font-semibold">Effective permissions</h3>
        <ul class="mt-1.5 flex flex-wrap gap-1.5">
          <li v-for="permission in details.member.effectivePermissions" :key="permission" class="rounded-full border border-[#ead9d8] px-2 py-0.5 text-[10px]">{{ permissionLabel(permission) }}</li>
        </ul>

        <AdminState class="mt-4" :loading="details.loading" :error="details.error">
          <div class="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <h3 class="text-[11px] font-semibold">Recent actions</h3>
              <p v-if="!details.actions.length" class="mt-1 text-[11px] text-[#806d6d]">No actions recorded.</p>
              <ul class="mt-1 max-h-56 space-y-1.5 overflow-y-auto">
                <li v-for="entry in details.actions" :key="entry.id" class="text-[11px]">
                  {{ humanizeCode(entry.action) }}<span class="block text-[10px] text-[#9a8588]">{{ formatDateTime(entry.createdAt) }}</span>
                </li>
              </ul>
            </div>
            <div>
              <h3 class="text-[11px] font-semibold">Recent sign-ins</h3>
              <p v-if="!details.logins.length" class="mt-1 text-[11px] text-[#806d6d]">No sign-ins recorded.</p>
              <ul class="mt-1 max-h-56 space-y-1.5 overflow-y-auto">
                <li v-for="login in details.logins" :key="login.id" class="text-[11px]">
                  <span :class="login.success ? 'text-green-700' : 'text-red-700'">{{ login.success ? "✓ Success" : `✕ Failed (${humanizeCode(login.reason)})` }}</span>
                  <span class="block text-[10px] text-[#9a8588]">{{ formatDateTime(login.createdAt) }} · {{ describeUserAgent(login.userAgent) }}</span>
                </li>
              </ul>
            </div>
          </div>
        </AdminState>
      </template>
    </AdminModal>

    <AdminConfirm
      :open="Boolean(confirm.action)"
      :title="confirmCopy.title"
      :message="confirmCopy.message"
      :confirm-label="confirmCopy.button"
      :danger="confirm.action === 'remove' || confirm.action === 'suspend'"
      :busy="confirm.busy"
      :error="confirm.error"
      @cancel="confirm.action = null"
      @confirm="runConfirmed"
    />
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import AdminModal from "../../components/admin/AdminModal.vue";
import AdminConfirm from "../../components/admin/AdminConfirm.vue";
import { authService } from "../../services/auth.js";
import { ApiError } from "../../services/api.js";
import { adminTeamService } from "../../services/adminTeam.js";
import {
  PERMISSION_INFO,
  ROLE_INFO,
  STAFF_ROLES,
  permissionLabel,
  roleLabel,
} from "../../admin/access.js";
import { describeUserAgent, formatDate, formatDateTime, humanizeCode } from "../../admin/format.js";

const me = computed(() => authService.state.admin.user);
const members = ref([]);
const meta = ref(null);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const search = ref("");
const roleFilter = ref("");
const statusFilter = ref("");

const messageOf = (err, fallback) =>
  err instanceof ApiError ? err.serverMessage : err?.message || fallback;

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [list, roles] = await Promise.all([adminTeamService.listMembers(), adminTeamService.getMeta()]);
    members.value = list;
    meta.value = roles;
  } catch (err) {
    error.value = messageOf(err, "Could not load the team.");
  } finally {
    loading.value = false;
  }
}

function statusOf(member) {
  if (!member.isActive) return { key: "suspended", label: "Suspended", css: "bg-red-50 text-red-700" };
  if (member.invitationPending && !member.lastLoginAt) return { key: "invited", label: "Invitation pending", css: "bg-amber-50 text-amber-800" };
  return { key: "active", label: "Active", css: "bg-green-50 text-green-700" };
}

function isManageable(member) {
  return member.role !== "SUPER_ADMIN" && member.id !== me.value?.id;
}

const filtered = computed(() => {
  const term = search.value.toLowerCase();
  return members.value.filter(
    (m) =>
      (!term || m.name.toLowerCase().includes(term) || m.email.toLowerCase().includes(term)) &&
      (!roleFilter.value || m.role === roleFilter.value) &&
      (!statusFilter.value || statusOf(m).key === statusFilter.value),
  );
});

/* Invite / edit */
const editor = reactive({ open: false, member: null, name: "", email: "", role: "", permissions: [], busy: false, error: "" });
const roleDefaults = computed(() => meta.value?.roleDefaults?.[editor.role] ?? []);

function openInvite() {
  Object.assign(editor, { open: true, member: null, name: "", email: "", role: meta.value?.roles?.[0] ?? "", permissions: [], busy: false, error: "" });
}
function openEdit(member) {
  Object.assign(editor, { open: true, member, role: member.role, permissions: [...member.permissions], busy: false, error: "" });
}
function togglePermission(permission, checked) {
  editor.permissions = checked
    ? [...new Set([...editor.permissions, permission])]
    : editor.permissions.filter((p) => p !== permission);
}

async function saveEditor() {
  editor.error = "";
  editor.busy = true;
  // Only send extras that are not already part of the chosen role.
  const extras = editor.permissions.filter((p) => !roleDefaults.value.includes(p));
  try {
    if (editor.member) {
      await adminTeamService.updateAccess(editor.member.id, { role: editor.role, permissions: extras });
      notice.value = `Access updated for ${editor.member.name}. They will need to sign in again.`;
    } else {
      const result = await adminTeamService.invite({ name: editor.name, email: editor.email, role: editor.role, permissions: extras });
      showLink(result);
      notice.value = `Invitation created for ${result.member.email}.`;
    }
    editor.open = false;
    await load();
  } catch (err) {
    editor.error = messageOf(err, "Could not save.");
  } finally {
    editor.busy = false;
  }
}

/* Setup link (shown once, kept only in memory) */
const link = reactive({ url: "", email: "", expiresAt: null, copied: false });
function showLink(result) {
  Object.assign(link, { url: result.setupUrl, email: result.member.email, expiresAt: result.expiresAt, copied: false });
}
function closeLink() {
  Object.assign(link, { url: "", email: "", expiresAt: null, copied: false });
}
async function copyLink() {
  try {
    await navigator.clipboard.writeText(link.url);
    link.copied = true;
  } catch {
    link.copied = false;
  }
}

/* Details */
const details = reactive({ member: null, loading: false, error: "", actions: [], logins: [] });
async function openDetails(member) {
  Object.assign(details, { member, loading: true, error: "", actions: [], logins: [] });
  try {
    const result = await adminTeamService.memberActivity(member.id);
    details.actions = result.actions;
    details.logins = result.logins;
  } catch (err) {
    details.error = messageOf(err, "Could not load activity.");
  } finally {
    details.loading = false;
  }
}

/* Confirmed actions */
const confirm = reactive({ action: null, member: null, busy: false, error: "" });
function ask(action, member) {
  Object.assign(confirm, { action, member, busy: false, error: "" });
}
const confirmCopy = computed(() => {
  const name = confirm.member?.name ?? "";
  switch (confirm.action) {
    case "suspend":
      return { title: "Suspend account?", message: `${name} will be signed out and cannot sign in until reactivated.`, button: "Suspend" };
    case "reactivate":
      return { title: "Reactivate account?", message: `${name} will be able to sign in again with their existing access.`, button: "Reactivate" };
    case "remove":
      return { title: "Revoke admin access?", message: `${name} loses all admin access and becomes a customer account. Their history stays in the audit log.`, button: "Revoke access" };
    case "reinvite":
      return { title: "Create a new setup link?", message: `A new one-time link will be created for ${name}. Any earlier link stops working.`, button: "Create link" };
    default:
      return { title: "", message: "", button: "" };
  }
});

async function runConfirmed() {
  const { action, member } = confirm;
  confirm.busy = true;
  confirm.error = "";
  try {
    if (action === "suspend" || action === "reactivate") {
      await adminTeamService.setActive(member.id, action === "reactivate");
      notice.value = `${member.name} has been ${action === "suspend" ? "suspended" : "reactivated"}.`;
    } else if (action === "remove") {
      await adminTeamService.removeAccess(member.id);
      notice.value = `Admin access removed for ${member.name}.`;
    } else if (action === "reinvite") {
      showLink(await adminTeamService.reinvite(member.id));
      notice.value = `New setup link created for ${member.name}.`;
    }
    confirm.action = null;
    await load();
  } catch (err) {
    confirm.error = messageOf(err, "The action failed.");
  } finally {
    confirm.busy = false;
  }
}

onMounted(load);
</script>

<style scoped>
@reference "../../index.css";
.btn-ghost {
  @apply rounded-full border border-[#ead9d8] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#65575a] transition hover:border-[#d7aeb9] hover:text-[#9b4056];
}
.input {
  @apply w-full rounded-lg border border-[#dfceca] px-3 py-2 text-sm outline-none focus:border-[#9b4056];
}
</style>
