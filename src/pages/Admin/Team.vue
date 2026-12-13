<template>
  <AdminLayout title="Admin team" :breadcrumbs="['Super Admin', 'Admin team']">
    <template #actions>
      <button
        type="button"
        class="rounded-full bg-[#9b4056] px-3 py-2 text-xs font-semibold text-white hover:bg-[#84354a] sm:px-4"
        :disabled="!meta"
        @click="openInvite"
      >
        + <span class="hidden sm:inline">Invite admin</span>
      </button>
    </template>

    <!-- Tabs -->
    <div class="mb-3 flex gap-1.5" role="tablist" aria-label="Admin team sections">
      <button
        v-for="item in TABS"
        :key="item.key"
        type="button"
        role="tab"
        :aria-selected="tab === item.key"
        class="rounded-full border px-3 py-1.5 text-xs font-semibold"
        :class="tab === item.key ? 'border-[#9b4056] bg-[#9b4056] text-white' : 'border-[#ead9d8] bg-white text-[#65575a]'"
        @click="tab = item.key"
      >
        {{ item.label }}<span v-if="item.key === 'invitations' && pendingInvitations" class="ml-1 rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-800">{{ pendingInvitations }}</span>
      </button>
    </div>

    <p v-if="notice" class="mb-3 rounded-xl bg-green-50 px-4 py-2.5 text-xs text-green-700" role="status">{{ notice }}</p>
    <p v-if="warning" class="mb-3 rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-800" role="alert">{{ warning }}</p>

    <template v-if="tab === 'members'">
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
        <option value="invited">Setup link pending</option>
        <option value="suspended">Suspended</option>
      </select>
    </div>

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
              <button v-if="member.invitationPending || !member.lastLoginAt" type="button" class="btn-ghost" @click="ask('reinvite', member)">New setup link</button>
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
                    <button v-if="member.invitationPending || !member.lastLoginAt" type="button" class="btn-ghost" @click="ask('reinvite', member)">New setup link</button>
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
    </template>

    <!-- Invitations -->
    <template v-else>
      <AdminState
        :loading="loading"
        :error="invitationsError"
        :retry="load"
        :empty="!invitations.length"
        empty-text="No invitations yet. Use “Invite admin” to add a team member."
      >
        <ul class="grid gap-2" aria-label="Invitations">
          <li v-for="invitation in invitations" :key="invitation.id" class="rounded-2xl border border-[#ead9d8] bg-white p-3.5 text-xs shadow-sm">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="font-semibold text-[#302525]">{{ invitation.name }}</p>
                <p class="break-all text-[11px] text-[#806d6d]">{{ invitation.email }}</p>
              </div>
              <span class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold" :class="INVITATION_BADGES[invitation.status]?.css">{{ INVITATION_BADGES[invitation.status]?.label || invitation.status }}</span>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#65575a]">
              <span class="rounded-full bg-[#f8e6ea] px-2 py-0.5 text-[10px] font-bold text-[#9b4056]">{{ roleLabel(invitation.role) }}</span>
              <span>{{ invitation.effectivePermissions.length }} permissions<span v-if="invitation.permissions.length" class="text-[#9b4056]"> (+{{ invitation.permissions.length }} extra)</span></span>
              <span>Sent {{ invitation.sendCount }}× · last {{ formatDateTime(invitation.lastSentAt) }}</span>
              <span v-if="invitation.status === 'PENDING'">Expires {{ formatDateTime(invitation.expiresAt) }}</span>
              <span v-else-if="invitation.status === 'EXPIRED'">Expired {{ formatDateTime(invitation.expiresAt) }}</span>
              <span v-else-if="invitation.status === 'ACCEPTED'">Accepted {{ formatDateTime(invitation.acceptedAt) }}</span>
              <span v-else-if="invitation.status === 'REVOKED'">Revoked {{ formatDateTime(invitation.revokedAt) }}</span>
              <span v-else-if="invitation.status === 'DECLINED'">Declined by the invitee {{ formatDateTime(invitation.declinedAt) }}</span>
              <span v-if="invitation.invitedBy">by {{ invitation.invitedBy.name }}</span>
              <span v-if="invitation.status === 'PENDING' && !invitation.deliveredByEmail" class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">Not e-mailed</span>
            </div>
            <div v-if="invitation.status === 'PENDING' || invitation.status === 'EXPIRED'" class="mt-3 flex flex-wrap gap-1.5 border-t border-[#f5ecee] pt-2.5">
              <button
                type="button"
                class="btn-ghost disabled:opacity-50"
                :disabled="!invitation.resendsLeft"
                :title="invitation.resendsLeft ? '' : 'Send limit reached. Revoke and create a new invitation.'"
                @click="ask('resendInvitation', invitation)"
              >
                Resend
              </button>
              <button v-if="invitation.status === 'PENDING'" type="button" class="btn-ghost text-red-700" @click="ask('revokeInvitation', invitation)">Revoke</button>
            </div>
          </li>
        </ul>
        <p class="mt-2 text-[10px] text-[#9a8588]">
          An invitation gives no access by itself. The account is created (or an existing customer account is upgraded)
          only when the invitee opens the link and sets a password. Links expire after 72 hours and work once.
          An existing customer account can only be upgraded through a link delivered by e-mail, never a copied link.
        </p>
      </AdminState>
    </template>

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
          <div v-for="group in grantableGroups" :key="group.name" class="mb-2">
          <p class="mb-1 text-[10px] font-bold uppercase tracking-wide text-[#9b4056]">{{ group.name }}</p>
          <div class="grid gap-1.5 sm:grid-cols-2">
            <label
              v-for="permission in group.permissions"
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
          </div>
          <p class="mt-2 text-[10px] text-[#9a8588]">Admin management, store settings, Super Admin controls and audit history are Super Admin only and cannot be granted.</p>
        </fieldset>

        <div class="mt-4 rounded-xl bg-[#fffaf8] p-3">
          <p class="text-[11px] font-semibold">Permission preview</p>
          <p class="mb-1.5 text-[10px] text-[#806d6d]">{{ editor.member ? editor.member.name : editor.name || "This member" }} will be able to:</p>
          <ul class="flex flex-wrap gap-1.5">
            <li v-for="permission in previewPermissions" :key="permission" class="rounded-full border border-[#ead9d8] bg-white px-2 py-0.5 text-[10px]">{{ permissionLabel(permission) }}</li>
          </ul>
          <p v-if="!editor.member" class="mt-2 text-[10px] text-[#9a8588]">
            An e-mail invitation is sent. Nothing changes for this email address until the invitation is accepted.
          </p>
        </div>

        <p v-if="editor.error" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ editor.error }}</p>
        <div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="rounded-full border border-[#ead9d8] px-4 py-2 text-xs font-semibold" @click="editor.open = false">Cancel</button>
          <button type="submit" class="rounded-full bg-[#9b4056] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60" :disabled="editor.busy">
            {{ editor.busy ? "Saving…" : editor.member ? "Save access" : "Send invitation" }}
          </button>
        </div>
      </form>
    </AdminModal>

    <!-- One-time setup link -->
    <AdminModal :open="Boolean(link.url)" :title="link.kind === 'invitation' ? 'Invitation link' : 'One-time setup link'" @close="closeLink">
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
      <p class="mt-3 text-[10px] text-[#9a8588]">
        {{ link.kind === 'invitation'
          ? "The invitation e-mail could not be sent (e-mail is not configured or delivery failed), so share the link yourself through a trusted channel."
          : "Share this link yourself through a trusted channel." }}
      </p>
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
      :danger="confirm.action === 'remove' || confirm.action === 'suspend' || confirm.action === 'revokeInvitation'"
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
import { adminTeamService, loadTeamPage } from "../../services/adminTeam.js";
import {
  PERMISSION_INFO,
  ROLE_INFO,
  STAFF_ROLES,
  permissionLabel,
  roleLabel,
} from "../../admin/access.js";
import { describeUserAgent, formatDate, formatDateTime, humanizeCode } from "../../admin/format.js";

const me = computed(() => authService.state.admin.user);
const TABS = [
  { key: "members", label: "Members" },
  { key: "invitations", label: "Invitations" },
];
const INVITATION_BADGES = {
  PENDING: { label: "Pending", css: "bg-amber-50 text-amber-800" },
  ACCEPTED: { label: "Accepted", css: "bg-green-50 text-green-700" },
  EXPIRED: { label: "Expired", css: "bg-gray-100 text-gray-600" },
  REVOKED: { label: "Revoked", css: "bg-red-50 text-red-700" },
  DECLINED: { label: "Declined", css: "bg-gray-100 text-gray-600" },
};
const tab = ref("members");
const members = ref([]);
const invitations = ref([]);
const pendingInvitations = computed(
  () => invitations.value.filter((i) => i.status === "PENDING").length,
);
const meta = ref(null);
const loading = ref(false);
const error = ref("");
const invitationsError = ref("");
const notice = ref("");
const warning = ref("");
const search = ref("");
const roleFilter = ref("");
const statusFilter = ref("");

const messageOf = (err, fallback) =>
  err instanceof ApiError ? err.serverMessage : err?.message || fallback;

/** Members and invitations load independently: one failing never hides the other. */
async function load() {
  loading.value = true;
  error.value = "";
  invitationsError.value = "";
  try {
    const page = await loadTeamPage(adminTeamService);
    members.value = page.members;
    meta.value = page.meta;
    invitations.value = page.invitations;
    error.value = page.error;
    invitationsError.value = page.invitationsError;
  } finally {
    loading.value = false;
  }
}

function statusOf(member) {
  if (!member.isActive) return { key: "suspended", label: "Suspended", css: "bg-red-50 text-red-700" };
  if (member.invitationPending && !member.lastLoginAt) return { key: "invited", label: "Setup link pending", css: "bg-amber-50 text-amber-800" };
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
const previewPermissions = computed(() => [...new Set([...roleDefaults.value, ...editor.permissions])]);
// Grantable permissions grouped by area (Products, Orders, …) in list order.
const grantableGroups = computed(() => {
  const groups = new Map();
  for (const permission of meta.value?.grantablePermissions || []) {
    const name = PERMISSION_INFO[permission]?.group || "Other";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(permission);
  }
  return [...groups].map(([name, permissions]) => ({ name, permissions }));
});

function openInvite() {
  Object.assign(editor, { open: true, member: null, name: "", email: "", role: meta.value?.roles?.includes("ADMIN") ? "ADMIN" : (meta.value?.roles?.[0] ?? ""), permissions: [], busy: false, error: "" });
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
  warning.value = "";
  editor.busy = true;
  // Only send extras that are not already part of the chosen role.
  const extras = editor.permissions.filter((p) => !roleDefaults.value.includes(p));
  try {
    if (editor.member) {
      await adminTeamService.updateAccess(editor.member.id, { role: editor.role, permissions: extras });
      notice.value = `Access updated for ${editor.member.name}. They will need to sign in again.`;
    } else {
      const result = await adminTeamService.invite({ name: editor.name, email: editor.email, role: editor.role, permissions: extras });
      announceInvitation(result, "created");
      tab.value = "invitations";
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
const link = reactive({ url: "", email: "", expiresAt: null, copied: false, kind: "setup" });
function showLink({ url, email, expiresAt, kind }) {
  Object.assign(link, { url, email, expiresAt, kind, copied: false });
}
function closeLink() {
  Object.assign(link, { url: "", email: "", expiresAt: null, copied: false, kind: "setup" });
}
/**
 * E-mailed: just confirm. Existing account without e-mail: no link exists,
 * explain why. Otherwise: show the one-time link once.
 */
function announceInvitation(result, verb) {
  const email = result.invitation.email;
  warning.value = "";
  if (result.emailSent) {
    notice.value = `Invitation ${verb} and e-mailed to ${email}. It expires ${formatDateTime(result.expiresAt)}.`;
  } else if (result.requiresEmailDelivery) {
    notice.value = "";
    warning.value =
      `Invitation ${verb} for ${email}, but the e-mail could not be delivered. ` +
      "An invitation can only be accepted from a delivered e-mail, which proves the invitee owns this address " +
      "(no copy link is available). Check the e-mail settings, then use Resend.";
  } else {
    showLink({ url: result.setupUrl, email, expiresAt: result.expiresAt, kind: "invitation" });
    notice.value = `Invitation ${verb} for ${email}. E-mail was not sent: share the link yourself.`;
  }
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
      return { title: "Send a new setup link?", message: `A new one-time link is created for ${name} and e-mailed to ${confirm.member?.email} (shown here instead only on a local development server). Any earlier link stops working.`, button: "Send link" };
    case "resendInvitation":
      return { title: "Resend invitation?", message: `A new link is sent to ${confirm.member?.email}. The previous link stops working and the 72-hour period starts again.`, button: "Resend" };
    case "revokeInvitation":
      return { title: "Revoke invitation?", message: `The invitation for ${confirm.member?.email} stops working immediately. No account is changed.`, button: "Revoke" };
    default:
      return { title: "", message: "", button: "" };
  }
});

async function runConfirmed() {
  const { action, member } = confirm;
  confirm.busy = true;
  confirm.error = "";
  warning.value = "";
  try {
    if (action === "suspend" || action === "reactivate") {
      await adminTeamService.setActive(member.id, action === "reactivate");
      notice.value = `${member.name} has been ${action === "suspend" ? "suspended" : "reactivated"}.`;
    } else if (action === "remove") {
      await adminTeamService.removeAccess(member.id);
      notice.value = `Admin access removed for ${member.name}.`;
    } else if (action === "reinvite") {
      const result = await adminTeamService.reinvite(member.id);
      if (result.emailSent) {
        // Outside local development the link is only e-mailed, never shown.
        notice.value = `A new setup link was e-mailed to ${member.email}.`;
      } else {
        showLink({ url: result.setupUrl, email: member.email, expiresAt: result.expiresAt, kind: "setup" });
        notice.value = `New setup link created for ${member.name}.`;
      }
    } else if (action === "resendInvitation") {
      announceInvitation(await adminTeamService.resendInvitation(member.id), "resent");
    } else if (action === "revokeInvitation") {
      await adminTeamService.revokeInvitation(member.id);
      notice.value = `Invitation for ${member.email} revoked.`;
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
