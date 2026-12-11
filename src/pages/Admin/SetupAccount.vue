<template>
  <div class="flex min-h-screen items-center justify-center bg-[#fffaf8] px-4 py-8 text-[#302525]">
    <div class="w-full max-w-md">
      <div class="mb-6 text-center">
        <p class="text-[10px] font-semibold tracking-[0.28em] text-[#9b4056]">MAAD FASHIONS</p>
        <h1 class="mt-2 font-serif text-2xl font-bold sm:text-3xl">Set up your admin account</h1>
        <p class="mt-2 text-sm text-[#806d6d]">Choose a password to finish your invitation.</p>
      </div>

      <div class="rounded-2xl border border-[#eadedb] bg-white p-5 shadow-sm sm:p-7">
        <div v-if="done" class="text-center">
          <p class="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700" role="status">{{ done }}</p>
          <RouterLink
            to="/admin"
            class="mt-5 inline-block rounded-full bg-[#9b4056] px-6 py-3 text-sm font-semibold text-white hover:bg-[#84354a]"
          >
            Go to admin sign in
          </RouterLink>
        </div>

        <div v-else-if="!token" class="text-sm leading-6 text-[#65575a]">
          <p class="rounded-xl bg-amber-50 px-4 py-3 text-amber-800" role="alert">
            This setup link is missing or invalid. Setup links can be used once and
            expire. Ask the Super Admin to send you a new invitation.
          </p>
        </div>

        <form v-else novalidate @submit.prevent="submit">
          <label for="setup-password" class="mb-1.5 block text-xs font-semibold text-[#493838]">New password</label>
          <div class="relative">
            <input
              id="setup-password"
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
          <p class="mt-1.5 text-[11px] text-[#806d6d]">
            At least 10 characters, with uppercase, lowercase and a number.
          </p>

          <label for="setup-confirm" class="mb-1.5 mt-4 block text-xs font-semibold text-[#493838]">Confirm password</label>
          <input
            id="setup-confirm"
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
            {{ busy ? "Saving…" : "Set password" }}
          </button>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { ApiError } from "../../services/api.js";
import {
  adminTeamService,
  readSetupToken,
  validateNewPassword,
} from "../../services/adminTeam.js";

const token = ref("");
const password = ref("");
const confirmation = ref("");
const show = ref(false);
const busy = ref(false);
const error = ref("");
const done = ref("");

onMounted(() => {
  token.value = readSetupToken(window.location.hash);
  // Remove the one-time token from the address bar and browser history.
  if (window.location.hash) {
    window.history.replaceState(null, "", window.location.pathname);
  }
});

async function submit() {
  error.value = validateNewPassword(password.value, confirmation.value);
  if (error.value) return;

  busy.value = true;
  try {
    const result = await adminTeamService.completeSetup(token.value, password.value);
    done.value = result?.message || "Your password has been set. You can now sign in.";
    token.value = "";
  } catch (err) {
    error.value =
      err instanceof ApiError ? err.serverMessage : err?.message || "Could not complete setup.";
  } finally {
    password.value = "";
    confirmation.value = "";
    busy.value = false;
  }
}
</script>
