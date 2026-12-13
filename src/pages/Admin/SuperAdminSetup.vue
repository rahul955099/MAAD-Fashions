<template>
  <div class="flex min-h-screen items-center justify-center bg-[#fffaf8] px-4 py-8 text-[#302525]">
    <div class="w-full max-w-md">
      <div class="mb-6 text-center">
        <p class="text-[10px] font-semibold tracking-[0.28em] text-[#9b4056]">MAAD FASHIONS</p>
        <h1 class="mt-2 font-serif text-2xl font-bold sm:text-3xl">Set up the Super Admin account</h1>
        <p class="mt-2 text-sm text-[#806d6d]">Confirm the owner e-mail and choose a password.</p>
      </div>

      <div class="rounded-2xl border border-[#eadedb] bg-white p-5 shadow-sm sm:p-7">
        <!-- Completed -->
        <div v-if="done" class="text-center">
          <p class="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700" role="status">{{ done }}</p>
          <p class="mt-3 text-xs text-[#806d6d]" aria-live="polite">
            Taking you to admin sign in in {{ redirectIn }} second{{ redirectIn === 1 ? "" : "s" }}…
          </p>
          <RouterLink
            to="/admin"
            class="mt-5 inline-block rounded-full bg-[#9b4056] px-6 py-3 text-sm font-semibold text-white hover:bg-[#84354a]"
          >
            Go to admin sign in
          </RouterLink>
        </div>

        <!-- Checking the link -->
        <p v-else-if="loading" class="text-center text-sm text-[#806d6d]" role="status">Checking your setup link…</p>

        <!-- Missing, invalid, expired or used -->
        <div v-else-if="!setup" class="text-sm leading-6 text-[#65575a]">
          <p class="rounded-xl bg-amber-50 px-4 py-3 text-amber-800" role="alert">
            {{ linkError || "This Super Admin setup link is missing or invalid. Setup links work once and expire after 30 minutes. Run the setup command again to get a new link." }}
          </p>
        </div>

        <!-- Valid link -->
        <form v-else novalidate @submit.prevent="submit">
          <dl class="mb-4 grid gap-2 rounded-xl bg-[#fffaf8] p-3 text-xs">
            <div class="flex justify-between gap-3"><dt class="text-[#9a8588]">Email</dt><dd class="break-all text-right font-semibold">{{ setup.email }}</dd></div>
            <div class="flex justify-between gap-3"><dt class="text-[#9a8588]">Role</dt><dd class="text-right font-semibold">Super Admin (store owner)</dd></div>
            <div class="flex justify-between gap-3"><dt class="text-[#9a8588]">Link expires</dt><dd class="text-right">{{ formatDateTime(setup.expiresAt) }}</dd></div>
          </dl>

          <p v-if="setup.alreadySuperAdmin" class="mb-4 rounded-xl bg-[#fff4f5] px-3 py-2 text-[11px] leading-5 text-[#65575a]">
            This e-mail is already the Super Admin. The password you choose here replaces the
            old one, and you will be signed out on every device.
          </p>
          <label
            v-else-if="setup.existingAccount"
            class="mb-4 flex items-start gap-2 rounded-xl bg-[#fff4f5] px-3 py-2 text-[11px] leading-5 text-[#65575a]"
          >
            <input v-model="confirmConversion" type="checkbox" class="mt-1 accent-[#9b4056]" />
            <span>
              This e-mail already has a MAAD Fashions customer account. I confirm that this
              account becomes the Super Admin account. The password I choose here replaces the
              old one, and I will be signed out on other devices.
            </span>
          </label>

          <label for="owner-password" class="mb-1.5 block text-xs font-semibold text-[#493838]">New password</label>
          <div class="relative">
            <input
              id="owner-password"
              v-model="password"
              :type="show ? 'text' : 'password'"
              autocomplete="new-password"
              maxlength="72"
              required
              class="w-full rounded-xl border border-[#dfceca] px-4 py-3 pr-16 text-sm outline-none focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056]/20"
            />
            <button
              type="button"
              class="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#9b4056]"
              :aria-label="show ? 'Hide password' : 'Show password'"
              @click="show = !show"
            >
              {{ show ? "Hide" : "Show" }}
            </button>
          </div>
          <p class="mt-1.5 text-[11px] text-[#806d6d]">At least 10 characters, with uppercase, lowercase and a number.</p>

          <label for="owner-confirm" class="mb-1.5 mt-4 block text-xs font-semibold text-[#493838]">Confirm password</label>
          <input
            id="owner-confirm"
            v-model="confirmation"
            :type="show ? 'text' : 'password'"
            autocomplete="new-password"
            maxlength="72"
            required
            class="w-full rounded-xl border border-[#dfceca] px-4 py-3 text-sm outline-none focus:border-[#9b4056] focus:ring-1 focus:ring-[#9b4056]/20"
          />

          <p v-if="error" class="mt-4 rounded-xl bg-red-50 px-4 py-3 text-xs text-red-700" role="alert">{{ error }}</p>

          <button
            type="submit"
            :disabled="busy"
            class="mt-5 w-full rounded-full bg-[#9b4056] px-6 py-3 text-sm font-semibold text-white hover:bg-[#84354a] disabled:opacity-60"
          >
            {{ busy ? "Saving…" : "Complete setup" }}
          </button>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { ApiError } from "../../services/api.js";
import {
  adminTeamService,
  readSetupToken,
  validateNewPassword,
} from "../../services/adminTeam.js";
import { formatDateTime } from "../../admin/format.js";

// The token lives only in memory: it is removed from the address bar (and
// browser history) as soon as the page opens, and only sent in POST bodies.
let token = "";
const setup = ref(null);
const loading = ref(true);
const linkError = ref("");
const password = ref("");
const confirmation = ref("");
const confirmConversion = ref(false);
const show = ref(false);
const busy = ref(false);
const error = ref("");
const done = ref("");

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
  token = readSetupToken(window.location.hash);
  if (window.location.hash) {
    window.history.replaceState(null, "", window.location.pathname);
  }
  if (!token) {
    loading.value = false;
    return;
  }
  try {
    setup.value = await adminTeamService.previewSuperAdminSetup(token);
  } catch (err) {
    linkError.value = messageOf(err, "");
  } finally {
    loading.value = false;
  }
});

async function submit() {
  error.value = validateNewPassword(password.value, confirmation.value);
  if (error.value) return;
  const needsConversion = setup.value.existingAccount && !setup.value.alreadySuperAdmin;
  if (needsConversion && !confirmConversion.value) {
    error.value = "Tick the box to confirm that your customer account becomes the Super Admin account.";
    return;
  }

  busy.value = true;
  try {
    const result = await adminTeamService.completeSuperAdminSetup(token, password.value, {
      confirmAccountConversion: needsConversion && confirmConversion.value,
    });
    done.value = result?.message || "Your Super Admin account is ready. You can now sign in.";
    token = "";
    setup.value = null;
    startRedirect();
  } catch (err) {
    error.value = messageOf(err, "Could not complete the setup.");
  } finally {
    password.value = "";
    confirmation.value = "";
    busy.value = false;
  }
}
</script>
