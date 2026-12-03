<template>
  <AdminLayout title="My profile" :breadcrumbs="['My profile']">
    <div class="grid gap-4 lg:grid-cols-5">
      <section class="rounded-2xl border border-[#ead9d8] bg-white p-5 shadow-sm lg:col-span-3">
        <h2 class="text-sm font-semibold">Account</h2>
        <AdminState :loading="loading && !user" :error="loadError" :retry="refresh">
          <dl class="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div><dt class="text-[11px] text-[#9a8588]">Name</dt><dd class="font-medium">{{ user?.name }}</dd></div>
            <div><dt class="text-[11px] text-[#9a8588]">Email</dt><dd class="break-all font-medium">{{ user?.email }}</dd></div>
            <div>
              <dt class="text-[11px] text-[#9a8588]">Role</dt>
              <dd><span class="rounded-full bg-[#f8e6ea] px-2 py-0.5 text-[11px] font-bold text-[#9b4056]">{{ roleLabel(user?.role) }}</span></dd>
            </div>
            <div>
              <dt class="text-[11px] text-[#9a8588]">Status</dt>
              <dd>
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-bold"
                  :class="user?.isActive === false ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'"
                >
                  {{ user?.isActive === false ? "Suspended" : "Active" }}
                </span>
              </dd>
            </div>
            <div><dt class="text-[11px] text-[#9a8588]">Last sign-in</dt><dd class="font-medium">{{ formatDateTime(user?.lastLoginAt) }}</dd></div>
            <div><dt class="text-[11px] text-[#9a8588]">Member since</dt><dd class="font-medium">{{ formatDate(user?.createdAt) }}</dd></div>
          </dl>

          <h3 class="mt-5 text-xs font-semibold text-[#493838]">Your permissions</h3>
          <ul class="mt-2 flex flex-wrap gap-1.5">
            <li
              v-for="permission in user?.permissions || []"
              :key="permission"
              class="rounded-full border border-[#ead9d8] bg-[#fffaf8] px-2.5 py-1 text-[11px] text-[#65575a]"
              :title="PERMISSION_INFO[permission]?.description"
            >
              {{ permissionLabel(permission) }}
            </li>
          </ul>
          <p class="mt-3 text-[11px] leading-5 text-[#9a8588]">
            Your role and permissions can only be changed by the Super Admin.
          </p>
        </AdminState>
      </section>

      <section class="rounded-2xl border border-[#ead9d8] bg-white p-5 shadow-sm lg:col-span-2">
        <h2 class="text-sm font-semibold">Change password</h2>
        <form class="mt-3 space-y-3" novalidate @submit.prevent="changePassword">
          <div>
            <label for="current-password" class="mb-1 block text-[11px] font-semibold text-[#493838]">Current password</label>
            <input
              id="current-password"
              v-model="form.current"
              :type="show ? 'text' : 'password'"
              autocomplete="current-password"
              maxlength="72"
              class="w-full rounded-lg border border-[#dfceca] px-3 py-2.5 text-sm outline-none focus:border-[#9b4056]"
            />
          </div>
          <div>
            <label for="new-password" class="mb-1 block text-[11px] font-semibold text-[#493838]">New password</label>
            <input
              id="new-password"
              v-model="form.next"
              :type="show ? 'text' : 'password'"
              autocomplete="new-password"
              maxlength="72"
              class="w-full rounded-lg border border-[#dfceca] px-3 py-2.5 text-sm outline-none focus:border-[#9b4056]"
            />
          </div>
          <div>
            <label for="confirm-password" class="mb-1 block text-[11px] font-semibold text-[#493838]">Confirm new password</label>
            <input
              id="confirm-password"
              v-model="form.confirm"
              :type="show ? 'text' : 'password'"
              autocomplete="new-password"
              maxlength="72"
              class="w-full rounded-lg border border-[#dfceca] px-3 py-2.5 text-sm outline-none focus:border-[#9b4056]"
            />
          </div>
          <label class="flex items-center gap-2 text-[11px] text-[#65575a]">
            <input v-model="show" type="checkbox" class="accent-[#9b4056]" /> Show passwords
          </label>
          <p v-if="passwordError" class="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ passwordError }}</p>
          <p v-if="passwordDone" class="rounded-lg bg-green-50 px-3 py-2 text-xs text-green-700" role="status">{{ passwordDone }}</p>
          <button
            type="submit"
            :disabled="saving"
            class="w-full rounded-full bg-[#9b4056] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#84354a] disabled:opacity-60"
          >
            {{ saving ? "Saving…" : "Update password" }}
          </button>
        </form>
      </section>
    </div>
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import { authService } from "../../services/auth.js";
import { ApiError } from "../../services/api.js";
import { adminTeamService, validateNewPassword } from "../../services/adminTeam.js";
import { PERMISSION_INFO, permissionLabel, roleLabel } from "../../admin/access.js";
import { formatDate, formatDateTime } from "../../admin/format.js";

const user = computed(() => authService.state.admin.user);
const loading = ref(false);
const loadError = ref("");
const show = ref(false);
const saving = ref(false);
const passwordError = ref("");
const passwordDone = ref("");
const form = reactive({ current: "", next: "", confirm: "" });

async function refresh() {
  loading.value = true;
  loadError.value = "";
  try {
    const session = await adminTeamService.refreshProfile();
    if (session.status !== "authenticated") {
      loadError.value = "Could not verify your account. Try again.";
    }
  } catch (err) {
    loadError.value = err?.message || "Could not load your profile.";
  } finally {
    loading.value = false;
  }
}

async function changePassword() {
  passwordError.value = "";
  passwordDone.value = "";
  if (!form.current) {
    passwordError.value = "Enter your current password.";
    return;
  }
  // The change-password API accepts 8+ characters; match its rules.
  passwordError.value = validateNewPassword(form.next, form.confirm, 8);
  if (passwordError.value) return;

  saving.value = true;
  try {
    const result = await adminTeamService.changePassword(form.current, form.next);
    passwordDone.value = result?.message || "Password changed.";
  } catch (err) {
    passwordError.value =
      err instanceof ApiError ? err.serverMessage : err?.message || "Could not change the password.";
  } finally {
    form.current = "";
    form.next = "";
    form.confirm = "";
    saving.value = false;
  }
}

onMounted(refresh);
</script>
