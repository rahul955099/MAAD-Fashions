<template>
  <main class="flex min-h-screen items-start justify-center bg-[#fffaf8] px-4 pb-24 pt-24 sm:pt-28">
    <section class="w-full max-w-md rounded-3xl border border-[#eadedb] bg-white p-6 shadow-[0_12px_40px_rgba(101,55,61,0.08)] sm:p-8">
      <p class="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#9b4056] sm:text-xs">
        MAAD Fashions
      </p>
      <h1 class="mt-1 text-2xl font-semibold text-[#302525]">Claim Super Admin access</h1>

      <!-- DONE -->
      <div v-if="done" class="mt-5" role="status">
        <p class="rounded-xl bg-[#eef8f0] px-4 py-3 text-sm text-[#256b3a]">{{ done }}</p>
        <p v-if="signingIn" class="mt-3 text-xs text-[#806d6d]" aria-live="polite">
          Signing you in to the admin panel…
        </p>
        <template v-else>
          <p class="mt-3 text-xs text-[#806d6d]" aria-live="polite">
            Taking you to the admin panel in {{ redirectIn }} second{{ redirectIn === 1 ? "" : "s" }}…
          </p>
          <RouterLink
            to="/admin"
            class="mt-5 block rounded-full bg-[#9b4056] py-3 text-center text-sm font-semibold text-white hover:bg-[#84354a]"
          >
            Go to the admin panel
          </RouterLink>
        </template>
      </div>

      <!-- CHECKING -->
      <p v-else-if="loading" class="mt-5 text-sm text-[#806d6d]" role="status">Checking for an open claim…</p>

      <!-- NO OPEN CLAIM -->
      <div v-else-if="!claim" class="mt-5 text-sm leading-6 text-[#65575a]" role="alert">
        <p class="rounded-xl bg-amber-50 px-4 py-3 text-amber-800">
          {{
            loadError ||
            "There is no open Super Admin claim for this account. A claim is opened by the store owner with the backend setup command (--claim-existing-account) and stays open for 15 minutes."
          }}
        </p>
        <RouterLink
          to="/account"
          class="mt-5 block rounded-full border border-[#9b4056] py-3 text-center text-sm font-semibold text-[#9b4056] hover:bg-[#fff0f3]"
        >
          Back to my account
        </RouterLink>
      </div>

      <!-- OPEN CLAIM -->
      <form v-else class="mt-5" novalidate @submit.prevent="submit">
        <dl class="mb-4 grid gap-2 rounded-xl bg-[#fffaf8] p-3 text-xs">
          <div class="flex justify-between gap-3"><dt class="text-[#9a8588]">Account</dt><dd class="break-all text-right font-semibold">{{ claim.email }}</dd></div>
          <div class="flex justify-between gap-3"><dt class="text-[#9a8588]">New role</dt><dd class="text-right font-semibold">Super Admin (store owner)</dd></div>
          <div class="flex justify-between gap-3"><dt class="text-[#9a8588]">Claim closes</dt><dd class="text-right">{{ formatDateTime(claim.expiresAt) }}</dd></div>
        </dl>

        <label for="claim-current" class="mb-1.5 block text-xs font-semibold text-[#493838]">Current password</label>
        <input
          id="claim-current"
          v-model="currentPassword"
          :type="show ? 'text' : 'password'"
          autocomplete="current-password"
          maxlength="72"
          required
          class="w-full rounded-xl border border-[#dfceca] px-4 py-3 text-sm outline-none focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056]/20"
        />
        <p class="mt-1.5 text-[11px] text-[#806d6d]">For safety, one wrong password cancels this claim.</p>

        <label for="claim-new" class="mb-1.5 mt-4 block text-xs font-semibold text-[#493838]">New admin password</label>
        <div class="relative">
          <input
            id="claim-new"
            v-model="newPassword"
            :type="show ? 'text' : 'password'"
            autocomplete="new-password"
            maxlength="72"
            required
            class="w-full rounded-xl border border-[#dfceca] px-4 py-3 pr-16 text-sm outline-none focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056]/20"
          />
          <button
            type="button"
            class="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#9b4056]"
            :aria-label="show ? 'Hide passwords' : 'Show passwords'"
            @click="show = !show"
          >
            {{ show ? "Hide" : "Show" }}
          </button>
        </div>
        <p class="mt-1.5 text-[11px] text-[#806d6d]">At least 10 characters, with uppercase, lowercase and a number.</p>

        <label for="claim-confirm" class="mb-1.5 mt-4 block text-xs font-semibold text-[#493838]">Confirm new password</label>
        <input
          id="claim-confirm"
          v-model="confirmation"
          :type="show ? 'text' : 'password'"
          autocomplete="new-password"
          maxlength="72"
          required
          class="w-full rounded-xl border border-[#dfceca] px-4 py-3 text-sm outline-none focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056]/20"
        />

        <label class="mt-4 flex items-start gap-2 rounded-xl bg-[#fff4f5] px-3 py-2 text-[11px] leading-5 text-[#65575a]">
          <input v-model="confirmConversion" type="checkbox" class="mt-1 accent-[#9b4056]" />
          <span>
            I confirm that this customer account becomes the Super Admin account. It keeps its
            orders and addresses, the new password replaces the old one, and I will be signed out
            on every device.
          </span>
        </label>

        <p v-if="error" class="mt-4 rounded-xl bg-red-50 px-4 py-3 text-xs text-red-700" role="alert">{{ error }}</p>

        <button
          type="submit"
          :disabled="busy"
          class="mt-5 w-full rounded-full bg-[#9b4056] px-6 py-3 text-sm font-semibold text-white hover:bg-[#84354a] disabled:opacity-60"
        >
          {{ busy ? "Saving…" : "Claim Super Admin access" }}
        </button>
      </form>
    </section>
  </main>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { ApiError } from "../services/api.js";
import { accountService } from "../services/account.js";
import { authService, postLoginPath } from "../services/auth.js";
import { formatDateTime } from "../admin/format.js";

const claim = ref(null);
const loading = ref(true);
const loadError = ref("");
const currentPassword = ref("");
const newPassword = ref("");
const confirmation = ref("");
const confirmConversion = ref(false);
const show = ref(false);
const busy = ref(false);
const error = ref("");
const done = ref("");
const signingIn = ref(false);

const REDIRECT_SECONDS = 4;
const router = useRouter();
const redirectIn = ref(REDIRECT_SECONDS);
let redirectTimer = null;

function stopRedirect() {
  if (redirectTimer) clearInterval(redirectTimer);
  redirectTimer = null;
}

function startRedirect() {
  stopRedirect();
  redirectIn.value = REDIRECT_SECONDS;
  redirectTimer = setInterval(() => {
    redirectIn.value -= 1;
    if (redirectIn.value <= 0) {
      stopRedirect();
      router.replace("/admin").catch(() => {});
    }
  }, 1000);
}

onBeforeUnmount(stopRedirect);

const messageOf = (err, fallback) =>
  err instanceof ApiError ? err.serverMessage : err?.message || fallback;

onMounted(async () => {
  try {
    const status = await accountService.superAdminClaimStatus();
    claim.value = status.open ? status : null;
  } catch (err) {
    loadError.value = messageOf(err, "");
  } finally {
    loading.value = false;
  }
});

async function submit() {
  error.value = "";
  busy.value = true;
  // Kept only for the automatic sign-in right after a successful claim.
  const claimEmail = claim.value?.email ?? "";
  const chosenPassword = newPassword.value;
  try {
    const result = await accountService.claimSuperAdmin({
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
      confirmation: confirmation.value,
      confirmAccountConversion: confirmConversion.value,
    });
    done.value =
      result?.message ||
      "Your account is now the Super Admin account. Sign in to the admin panel with your new password.";
    claim.value = null;
    // The server ended every old session (including the customer one). Sign
    // in again with the new password through the normal login, so the new
    // session and its role come from the server; then open the admin panel.
    signingIn.value = true;
    try {
      const { user } = await authService.signIn(
        { email: result?.email || claimEmail, password: chosenPassword },
        true,
      );
      await router.replace(postLoginPath(user));
    } catch {
      // Not fatal: the claim is complete. /admin leads to the sign-in page.
      signingIn.value = false;
      startRedirect();
    }
  } catch (err) {
    error.value = messageOf(err, "Could not complete the claim.");
    // A wrong current password cancels the claim on the server.
    if (err instanceof ApiError && err.status === 403) {
      claim.value = null;
      loadError.value = error.value;
    }
  } finally {
    currentPassword.value = "";
    newPassword.value = "";
    confirmation.value = "";
    busy.value = false;
  }
}
</script>
