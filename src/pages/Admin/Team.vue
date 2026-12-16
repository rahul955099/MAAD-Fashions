<template>
  <AdminLayout title="Admin Team" :breadcrumbs="['Owner', 'Admin Team']">
    <template #actions>
      <button
        type="button"
        class="rounded-full bg-[#1f3d2c] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2c5240] sm:px-4"
        @click="openInvite"
      >
        + <span class="hidden sm:inline">Add administrator</span>
      </button>
    </template>

    <!-- Summary -->
    <section class="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4" aria-label="Team summary">
      <div class="card">
        <p class="card-label">Total members</p>
        <p class="card-value">{{ loading && !members.length ? "…" : members.length }}</p>
      </div>
      <div class="card">
        <p class="card-label">Owner</p>
        <p class="card-value">{{ owner ? 1 : "…" }}</p>
        <p class="truncate text-[11px] text-[#5d6b62]">{{ owner?.name || "" }}</p>
      </div>
      <div class="card">
        <p class="card-label">Administrators</p>
        <p class="card-value">{{ admins.length }}</p>
        <p class="text-[11px] text-[#5d6b62]">{{ activeAdmins.length }} active</p>
      </div>
      <div class="card">
        <p class="card-label">Pending invitations</p>
        <p class="card-value">{{ pendingInvitations.length }}</p>
      </div>
    </section>

    <p v-if="notice" class="mb-3 rounded-xl bg-green-50 px-4 py-2.5 text-xs text-green-800" role="status">{{ notice }}</p>
    <p v-if="warning" class="mb-3 rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-800" role="alert">{{ warning }}</p>

    <!-- Members -->
    <section class="rounded-2xl border border-[#e3e8e2] bg-white shadow-sm">
      <header class="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef1ec] px-4 py-3">
        <h2 class="text-sm font-semibold text-[#26302a]">Members</h2>
        <button
          type="button"
          class="rounded-full border border-[#1f3d2c] px-3 py-1.5 text-[11px] font-semibold text-[#1f3d2c] hover:bg-[#eef4ef] disabled:opacity-50"
          :disabled="!eligibleNewOwners.length"
          :title="eligibleNewOwners.length ? '' : 'Add an active administrator first.'"
          @click="openTransfer"
        >
          Transfer ownership
        </button>
      </header>

      <AdminState
        :loading="loading"
        :error="error"
        :retry="load"
        :empty="!members.length"
        empty-text="No team members yet."
      >
        <ul class="divide-y divide-[#eef1ec]" aria-label="Team members">
          <li
            v-for="member in members"
            :key="member.id"
            class="flex flex-col gap-2.5 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
          >
            <div class="min-w-0">
              <p class="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-[#26302a]">
                {{ member.name }}
                <span v-if="member.id === me?.id" class="text-[10px] font-normal text-[#7b877f]">(you)</span>
                <span
                  class="rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide"
                  :class="member.role === 'SUPER_ADMIN' ? 'bg-[#1f3d2c] text-white' : 'bg-[#eef4ef] text-[#1f3d2c]'"
                >
                  {{ ROLE_INFO[member.role]?.badge || member.role }}
                </span>
                <span class="rounded-full px-2 py-0.5 text-[10px] font-bold" :class="statusOf(member).css">{{ statusOf(member).label }}</span>
              </p>
              <p class="mt-0.5 break-all text-[11px] text-[#5d6b62]">{{ member.email }}</p>
              <p class="mt-0.5 text-[10px] text-[#7b877f]">
                Member ID #{{ member.id }} · Last sign-in {{ formatDateTime(member.lastLoginAt) }}
              </p>
            </div>

            <div class="flex shrink-0 flex-wrap gap-1.5">
              <template v-if="isManageable(member)">
                <button
                  v-if="member.invitationPending && !member.lastLoginAt"
                  type="button"
                  class="btn"
                  @click="ask('reinvite', member)"
                >
                  New setup link
                </button>
                <button v-if="member.isActive" type="button" class="btn" @click="ask('suspend', member)">Suspend</button>
                <button v-else type="button" class="btn" @click="ask('reactivate', member)">Reactivate</button>
                <button type="button" class="btn text-red-700" @click="ask('remove', member)">Remove</button>
              </template>
              <span v-else-if="member.role === 'SUPER_ADMIN'" class="self-center text-[10px] text-[#7b877f]">🔒 Owner account</span>
            </div>
          </li>
        </ul>
        <p class="border-t border-[#eef1ec] px-4 py-2.5 text-[10px] leading-4 text-[#7b877f]">
          Every admin has the same full access to store operations. Only the owner manages this team, store settings and
          the audit history. Suspending or removing an admin signs them out everywhere; removed admins keep their
          account as a customer.
        </p>
      </AdminState>
    </section>

    <!-- Invitations -->
    <section class="mt-4 rounded-2xl border border-[#e3e8e2] bg-white shadow-sm">
      <header class="border-b border-[#eef1ec] px-4 py-3">
        <h2 class="text-sm font-semibold text-[#26302a]">Invitations</h2>
      </header>
      <AdminState
        :loading="loading"
        :error="invitationsError"
        :retry="load"
        :empty="!openInvitations.length"
        empty-text="No open invitations. Use “Add administrator” to invite someone."
      >
        <ul class="divide-y divide-[#eef1ec]" aria-label="Invitations">
          <li
            v-for="invitation in openInvitations"
            :key="invitation.id"
            class="flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
          >
            <div class="min-w-0">
              <p class="flex flex-wrap items-center gap-2 font-semibold text-[#26302a]">
                {{ invitation.name }}
                <span class="rounded-full px-2 py-0.5 text-[10px] font-bold" :class="INVITATION_BADGES[invitation.status]?.css">
                  {{ INVITATION_BADGES[invitation.status]?.label || invitation.status }}
                </span>
                <span v-if="invitation.status === 'PENDING' && !invitation.deliveredByEmail" class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  Not e-mailed
                </span>
              </p>
              <p class="mt-0.5 break-all text-[11px] text-[#5d6b62]">{{ invitation.email }}</p>
              <p class="mt-0.5 text-[10px] text-[#7b877f]">
                {{ invitation.status === "PENDING" ? "Expires" : "Expired" }} {{ formatDateTime(invitation.expiresAt) }}
                · sent {{ invitation.sendCount }}×
              </p>
            </div>
            <div class="flex shrink-0 flex-wrap gap-1.5">
              <button
                type="button"
                class="btn disabled:opacity-50"
                :disabled="!invitation.resendsLeft"
                :title="invitation.resendsLeft ? '' : 'Send limit reached. Revoke it and send a new invitation.'"
                @click="ask('resendInvitation', invitation)"
              >
                Resend
              </button>
              <button v-if="invitation.status === 'PENDING'" type="button" class="btn text-red-700" @click="ask('revokeInvitation', invitation)">
                Revoke
              </button>
            </div>
          </li>
        </ul>
        <p class="border-t border-[#eef1ec] px-4 py-2.5 text-[10px] leading-4 text-[#7b877f]">
          An invitation gives no access by itself. The person becomes an admin only after opening the link and setting a
          password. Links work once and expire after 72 hours.
        </p>
      </AdminState>
    </section>

    <!-- Add administrator -->
    <AdminModal :open="invite.open" title="Add administrator" @close="invite.open = false">
      <form novalidate @submit.prevent="sendInvite">
        <div class="grid gap-3">
          <div>
            <label for="invite-name" class="mb-1 block text-[11px] font-semibold">Name</label>
            <input id="invite-name" v-model="invite.name" maxlength="100" class="input" autocomplete="off" />
          </div>
          <div>
            <label for="invite-email" class="mb-1 block text-[11px] font-semibold">Email</label>
            <input id="invite-email" v-model="invite.email" type="email" maxlength="254" class="input" autocomplete="off" />
          </div>
        </div>
        <p class="mt-3 rounded-xl bg-[#f5f8f4] px-3 py-2.5 text-[11px] leading-5 text-[#3d4a42]">
          <strong>Admin access:</strong> {{ ROLE_INFO.ADMIN.description }} An e-mail invitation is sent; nothing
          changes for this address until it is accepted.
        </p>
        <p v-if="invite.error" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ invite.error }}</p>
        <div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="rounded-full border border-[#d9e0d8] px-4 py-2 text-xs font-semibold" @click="invite.open = false">Cancel</button>
          <button type="submit" class="rounded-full bg-[#1f3d2c] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60" :disabled="invite.busy">
            {{ invite.busy ? "Sending…" : "Send invitation" }}
          </button>
        </div>
      </form>
    </AdminModal>

    <!-- Transfer ownership (two steps, re-authenticated) -->
    <AdminModal :open="transfer.open" title="Transfer ownership" @close="closeTransfer">
      <form v-if="transfer.step === 1" novalidate @submit.prevent="transferNext">
        <p class="text-xs leading-5 text-[#3d4a42]">
          The store has exactly one owner. Choose the administrator who will become the new owner.
        </p>
        <label for="transfer-target" class="mb-1 mt-3 block text-[11px] font-semibold">New owner</label>
        <select id="transfer-target" v-model.number="transfer.targetId" class="input">
          <option :value="0" disabled>Choose an administrator</option>
          <option v-for="member in eligibleNewOwners" :key="member.id" :value="member.id">
            {{ member.name }} · {{ member.email }} (#{{ member.id }})
          </option>
        </select>
        <ul class="mt-3 list-disc space-y-1 rounded-xl bg-amber-50 py-2.5 pl-7 pr-3 text-[11px] leading-5 text-amber-900">
          <li>The selected administrator becomes the owner (Super Admin).</li>
          <li>You become an administrator and lose the Admin Team and other owner-only areas.</li>
          <li>Both of you are signed out everywhere and must sign in again.</li>
          <li>Only the new owner can transfer ownership back.</li>
        </ul>
        <label class="mt-3 flex items-start gap-2 text-[11px] leading-5">
          <input v-model="transfer.understood" type="checkbox" class="mt-1 accent-[#1f3d2c]" />
          I understand these changes.
        </label>
        <p v-if="transfer.error" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ transfer.error }}</p>
        <div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="rounded-full border border-[#d9e0d8] px-4 py-2 text-xs font-semibold" @click="closeTransfer">Cancel</button>
          <button type="submit" class="rounded-full bg-[#1f3d2c] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60" :disabled="!transfer.targetId || !transfer.understood">
            Continue
          </button>
        </div>
      </form>

      <form v-else novalidate @submit.prevent="transferNow">
        <p class="rounded-xl bg-[#f5f8f4] px-3 py-2.5 text-xs leading-5 text-[#26302a]">
          New owner: <strong>{{ transferTarget?.name }}</strong><br />
          <span class="break-all text-[11px] text-[#5d6b62]">{{ transferTarget?.email }} · Member ID #{{ transferTarget?.id }}</span>
        </p>
        <label for="transfer-password" class="mb-1 mt-3 block text-[11px] font-semibold">Your current password</label>
        <input
          id="transfer-password"
          v-model="transfer.password"
          type="password"
          maxlength="72"
          autocomplete="current-password"
          class="input"
        />
        <label for="transfer-confirm" class="mb-1 mt-3 block text-[11px] font-semibold">
          Type <span class="font-mono">{{ TRANSFER_CONFIRMATION }}</span> to confirm
        </label>
        <input
          id="transfer-confirm"
          v-model="transfer.confirmation"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          class="input font-mono"
        />
        <p v-if="transfer.error" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ transfer.error }}</p>
        <div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="rounded-full border border-[#d9e0d8] px-4 py-2 text-xs font-semibold" :disabled="transfer.busy" @click="transfer.step = 1">Back</button>
          <button
            type="submit"
            class="rounded-full bg-red-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            :disabled="transfer.busy || !transfer.password || transfer.confirmation.trim() !== TRANSFER_CONFIRMATION"
          >
            {{ transfer.busy ? "Transferring…" : "Transfer ownership now" }}
          </button>
        </div>
      </form>
    </AdminModal>

    <!-- One-time link (only when e-mail is not configured) -->
    <AdminModal :open="Boolean(link.url)" :title="link.kind === 'invitation' ? 'Invitation link' : 'One-time setup link'" @close="closeLink">
      <p class="text-xs leading-5 text-[#3d4a42]">
        Send this link privately to <strong>{{ link.email }}</strong>. It can be used once and
        expires {{ formatDateTime(link.expiresAt) }}. It will not be shown again.
      </p>
      <div class="mt-3 flex gap-2">
        <input :value="link.url" readonly aria-label="Setup link" class="input font-mono text-[10px]" @focus="$event.target.select()" />
        <button type="button" class="shrink-0 rounded-full bg-[#1f3d2c] px-3 py-2 text-xs font-semibold text-white" @click="copyLink">
          {{ link.copied ? "Copied" : "Copy" }}
        </button>
      </div>
    </AdminModal>

    <AdminConfirm
      :open="Boolean(confirm.action)"
      :title="confirmCopy.title"
      :message="confirmCopy.message"
      :confirm-label="confirmCopy.button"
      :danger="['remove', 'suspend', 'revokeInvitation'].includes(confirm.action)"
      :busy="confirm.busy"
      :error="confirm.error"
      @cancel="confirm.action = null"
      @confirm="runConfirmed"
    />
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import AdminModal from "../../components/admin/AdminModal.vue";
import AdminConfirm from "../../components/admin/AdminConfirm.vue";
import { authService } from "../../services/auth.js";
import { ApiError } from "../../services/api.js";
import { TRANSFER_CONFIRMATION, adminTeamService, loadTeamPage } from "../../services/adminTeam.js";
import { ROLE_INFO } from "../../admin/access.js";
import { formatDateTime } from "../../admin/format.js";

const router = useRouter();
const me = computed(() => authService.state.admin.user);
const INVITATION_BADGES = {
  PENDING: { label: "Pending", css: "bg-amber-50 text-amber-800" },
  EXPIRED: { label: "Expired", css: "bg-gray-100 text-gray-600" },
};

const members = ref([]);
const invitations = ref([]);
const loading = ref(false);
const error = ref("");
const invitationsError = ref("");
const notice = ref("");
const warning = ref("");

// Owner first, then administrators by name.
const sortedMembers = (list) =>
  [...list].sort((a, b) =>
    a.role === b.role ? a.name.localeCompare(b.name) : a.role === "SUPER_ADMIN" ? -1 : 1,
  );
const owner = computed(() => members.value.find((m) => m.role === "SUPER_ADMIN"));
const admins = computed(() => members.value.filter((m) => m.role === "ADMIN"));
const activeAdmins = computed(() => admins.value.filter((m) => m.isActive));
const eligibleNewOwners = computed(() => activeAdmins.value.filter((m) => m.id !== me.value?.id));
const openInvitations = computed(() =>
  invitations.value.filter((i) => i.status === "PENDING" || i.status === "EXPIRED"),
);
const pendingInvitations = computed(() => invitations.value.filter((i) => i.status === "PENDING"));

const messageOf = (err, fallback) =>
  err instanceof ApiError ? err.serverMessage : err?.message || fallback;

async function load() {
  loading.value = true;
  try {
    const page = await loadTeamPage(adminTeamService);
    members.value = sortedMembers(page.members);
    invitations.value = page.invitations;
    error.value = page.error;
    invitationsError.value = page.invitationsError;
  } finally {
    loading.value = false;
  }
}

function statusOf(member) {
  if (!member.isActive) return { label: "Suspended", css: "bg-red-50 text-red-700" };
  if (member.invitationPending && !member.lastLoginAt) return { label: "Setup pending", css: "bg-amber-50 text-amber-800" };
  return { label: "Active", css: "bg-green-50 text-green-800" };
}

function isManageable(member) {
  return member.role === "ADMIN" && member.id !== me.value?.id;
}

/* Add administrator */
const invite = reactive({ open: false, name: "", email: "", busy: false, error: "" });
function openInvite() {
  Object.assign(invite, { open: true, name: "", email: "", busy: false, error: "" });
}
async function sendInvite() {
  invite.error = "";
  invite.busy = true;
  warning.value = "";
  try {
    announceInvitation(await adminTeamService.invite({ name: invite.name, email: invite.email }), "sent");
    invite.open = false;
    await load();
  } catch (err) {
    invite.error = messageOf(err, "Could not send the invitation.");
  } finally {
    invite.busy = false;
  }
}

/* One-time link (kept only in memory) */
const link = reactive({ url: "", email: "", expiresAt: null, copied: false, kind: "setup" });
function showLink({ url, email, expiresAt, kind }) {
  Object.assign(link, { url, email, expiresAt, kind, copied: false });
}
function closeLink() {
  Object.assign(link, { url: "", email: "", expiresAt: null, copied: false, kind: "setup" });
}
function announceInvitation(result, verb) {
  const email = result.invitation.email;
  if (result.emailSent) {
    notice.value = `Invitation ${verb} to ${email}. It expires ${formatDateTime(result.expiresAt)}.`;
  } else if (result.requiresEmailDelivery) {
    notice.value = "";
    warning.value =
      `Invitation ${verb} for ${email}, but the e-mail could not be delivered. This address already has a ` +
      "customer account, which can only be upgraded from a delivered e-mail. Check the e-mail settings, then use Resend.";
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

/* Transfer ownership */
const transfer = reactive({ open: false, step: 1, targetId: 0, understood: false, password: "", confirmation: "", busy: false, error: "" });
const transferTarget = computed(() => eligibleNewOwners.value.find((m) => m.id === transfer.targetId));
function openTransfer() {
  Object.assign(transfer, { open: true, step: 1, targetId: 0, understood: false, password: "", confirmation: "", busy: false, error: "" });
}
function closeTransfer() {
  if (transfer.busy) return;
  // Never keep the password around after the dialog closes.
  Object.assign(transfer, { open: false, password: "", confirmation: "", error: "" });
}
function transferNext() {
  transfer.error = transferTarget.value ? "" : "Choose an active administrator.";
  if (!transfer.error && transfer.understood) transfer.step = 2;
}
async function transferNow() {
  transfer.error = "";
  transfer.busy = true;
  try {
    await adminTeamService.transferOwnership({
      newOwnerId: transfer.targetId,
      currentPassword: transfer.password,
      confirmation: transfer.confirmation,
    });
    transfer.password = "";
    // The server ended this session; sign out locally and sign in again.
    authService.logout("admin");
    await router.replace({ name: "Login", query: { transferred: "1" } });
  } catch (err) {
    transfer.password = "";
    transfer.error = messageOf(err, "Ownership could not be transferred. Nothing was changed.");
  } finally {
    transfer.busy = false;
  }
}

/* Confirmed member and invitation actions */
const confirm = reactive({ action: null, member: null, busy: false, error: "" });
function ask(action, member) {
  Object.assign(confirm, { action, member, busy: false, error: "" });
}
const confirmCopy = computed(() => {
  const name = confirm.member?.name ?? "";
  const email = confirm.member?.email ?? "";
  switch (confirm.action) {
    case "suspend":
      return { title: "Suspend administrator?", message: `${name} is signed out everywhere and cannot sign in until reactivated.`, button: "Suspend" };
    case "reactivate":
      return { title: "Reactivate administrator?", message: `${name} can sign in again with full admin access.`, button: "Reactivate" };
    case "remove":
      return { title: "Remove administrator?", message: `${name} loses admin access and is signed out. Their account stays as a customer account, with its orders and history.`, button: "Remove" };
    case "reinvite":
      return { title: "Send a new setup link?", message: `A new one-time link is e-mailed to ${email}. Any earlier link stops working.`, button: "Send link" };
    case "resendInvitation":
      return { title: "Resend invitation?", message: `A new link is sent to ${email}. The previous link stops working and the 72 hours start again.`, button: "Resend" };
    case "revokeInvitation":
      return { title: "Revoke invitation?", message: `The invitation for ${email} stops working immediately. No account is changed.`, button: "Revoke" };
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
      notice.value = `${member.name} is no longer an administrator.`;
    } else if (action === "reinvite") {
      const result = await adminTeamService.reinvite(member.id);
      if (result.emailSent) {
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
.card {
  @apply rounded-2xl border border-[#e3e8e2] bg-white p-3.5 shadow-sm;
}
.card-label {
  @apply text-[10px] font-semibold uppercase tracking-wider text-[#7b877f];
}
.card-value {
  @apply mt-1 text-2xl font-semibold text-[#1f3d2c];
}
.btn {
  @apply rounded-full border border-[#d9e0d8] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#3d4a42] transition hover:border-[#1f3d2c] hover:text-[#1f3d2c];
}
.input {
  @apply w-full rounded-lg border border-[#d9e0d8] px-3 py-2 text-sm outline-none focus:border-[#1f3d2c];
}
</style>
