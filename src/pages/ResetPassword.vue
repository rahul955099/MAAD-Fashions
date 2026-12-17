<template>
  <main class="flex min-h-screen items-start justify-center bg-[#fffaf8] px-4 pb-24 pt-24 sm:pt-28">
    <section class="w-full max-w-md rounded-3xl border border-[#eadedb] bg-white p-6 shadow-[0_12px_40px_rgba(101,55,61,0.08)] sm:p-8">
      <p class="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#9b4056] sm:text-xs">
        MAAD Fashions
      </p>
      <h1 class="mt-1 text-2xl font-semibold text-[#302525]">Choose a new password</h1>

      <!-- DONE -->
      <div v-if="done" class="mt-5" role="status">
        <p class="rounded-xl bg-[#eef8f0] px-4 py-3 text-sm text-[#256b3a]">
          {{ done }}
        </p>
        <RouterLink
          to="/login"
          class="mt-5 block rounded-full bg-[#9b4056] py-3 text-center text-sm font-semibold text-white hover:bg-[#84354a]"
        >
          Sign in
        </RouterLink>
      </div>

      <!-- INVALID LINK -->
      <div v-else-if="!token" class="mt-5" role="alert">
        <p class="rounded-xl bg-[#fff5f6] px-4 py-3 text-sm text-[#9b2c46]">
          This reset link is invalid or incomplete. Request a new one from the
          sign-in page using “Forgot password?”.
        </p>
        <RouterLink
          to="/login"
          class="mt-5 block rounded-full border border-[#9b4056] py-3 text-center text-sm font-semibold text-[#9b4056] hover:bg-[#fff0f3]"
        >
          Back to sign in
        </RouterLink>
      </div>

      <!-- FORM -->
      <form v-else class="mt-5 space-y-4" novalidate @submit.prevent="submit">
        <div>
          <label for="new-password" class="block text-sm font-medium text-[#5d4b48]">New password</label>
          <input
            id="new-password"
            v-model="password"
            type="password"
            autocomplete="new-password"
            maxlength="72"
            class="mt-1 w-full rounded-xl border border-[#dfccca] px-4 py-2.5 text-sm outline-none focus:border-[#9b4056] focus:ring-2 focus:ring-[#9b4056]/10"
          />
          <p class="mt-1 text-xs text-[#8d7975]">
            8 to 72 characters, with uppercase, lowercase and a number.
          </p>
        </div>
        <div>
          <label for="confirm-password" class="block text-sm font-medium text-[#5d4b48]">Confirm password</label>
          <input
            id="confirm-password"
            v-model="confirm"
            type="password"
            autocomplete="new-password"
            maxlength="72"
            class="mt-1 w-full rounded-xl border border-[#dfccca] px-4 py-2.5 text-sm outline-none focus:border-[#9b4056] focus:ring-2 focus:ring-[#9b4056]/10"
          />
        </div>

        <p v-if="error" role="alert" class="rounded-xl bg-[#fff5f6] px-4 py-2.5 text-sm text-[#9b2c46]">
          {{ error }}
        </p>

        <button
          type="submit"
          :disabled="saving"
          class="w-full rounded-full bg-[#9b4056] py-3 text-sm font-semibold text-white transition hover:bg-[#84354a] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {{ saving ? "Saving…" : "Set new password" }}
        </button>
      </form>
    </section>
  </main>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { RouterLink } from "vue-router";

import {
  accountService,
  readResetToken,
  validateNewPassword,
} from "../services/account.js";
import { authService } from "../services/auth.js";

const token = ref("");
const password = ref("");
const confirm = ref("");
const error = ref("");
const done = ref("");
const saving = ref(false);

onMounted(() => {
  token.value = readResetToken(window.location.hash);
  // Remove the token from the address bar and browser history.
  if (window.location.hash) {
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
  }
});

async function submit() {
  error.value = validateNewPassword(password.value, confirm.value);
  if (error.value) return;

  saving.value = true;
  try {
    const result = await accountService.resetPassword(token.value, password.value);
    // Every session ended on the server; clear any stale one on this device.
    authService.logout("customer");
    done.value = result?.message || "Your password has been reset. You can now sign in.";
  } catch (err) {
    error.value = err?.serverMessage || err?.message || "The password could not be reset.";
  } finally {
    password.value = "";
    confirm.value = "";
    saving.value = false;
  }
}
</script>
