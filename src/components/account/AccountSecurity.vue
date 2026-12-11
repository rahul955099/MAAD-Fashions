<template>
  <div class="rounded-2xl border border-[#ead9d8] bg-white p-5 shadow-sm sm:p-7">
    <h2 class="text-lg font-semibold text-[#302525] sm:text-xl">Change password</h2>
    <p class="mt-1 text-xs text-[#806d6d] sm:text-sm">
      Changing your password signs you out on every other device.
    </p>

    <form class="mt-5 grid max-w-md gap-3" novalidate @submit.prevent="submit">
      <label class="text-xs font-medium text-[#5d4b48]">
        Current password
        <input v-model="current" type="password" autocomplete="current-password" maxlength="72" :class="inputClass" />
      </label>
      <label class="text-xs font-medium text-[#5d4b48]">
        New password
        <input v-model="next" type="password" autocomplete="new-password" maxlength="72" :class="inputClass" />
        <span class="mt-1 block font-normal text-[#8d7975]">
          8 to 72 characters, with uppercase, lowercase and a number.
        </span>
      </label>
      <label class="text-xs font-medium text-[#5d4b48]">
        Confirm new password
        <input v-model="confirm" type="password" autocomplete="new-password" maxlength="72" :class="inputClass" />
      </label>

      <p v-if="error" role="alert" class="rounded-xl bg-[#fff5f6] px-4 py-2.5 text-sm text-[#9b2c46]">
        {{ error }}
      </p>
      <p v-if="done" role="status" class="rounded-xl bg-[#eef8f0] px-4 py-2.5 text-sm text-[#256b3a]">
        {{ done }}
      </p>

      <button
        type="submit"
        :disabled="saving"
        class="justify-self-start rounded-full bg-[#9b4056] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {{ saving ? "Saving…" : "Change password" }}
      </button>
    </form>
  </div>
</template>

<script setup>
import { ref } from "vue";
import { accountService, validateNewPassword } from "../../services/account.js";

const inputClass =
  "mt-1 w-full rounded-xl border border-[#ead9d8] bg-white px-3 py-2 text-sm text-[#302525] outline-none focus:border-[#9b4056]";

const current = ref("");
const next = ref("");
const confirm = ref("");
const error = ref("");
const done = ref("");
const saving = ref(false);

async function submit() {
  done.value = "";
  error.value = current.value ? validateNewPassword(next.value, confirm.value) : "Enter your current password.";
  if (error.value) return;

  saving.value = true;
  try {
    const result = await accountService.changePassword(current.value, next.value);
    done.value = result?.message || "Password changed.";
  } catch (err) {
    error.value = err?.serverMessage || err?.message || "The password could not be changed.";
  } finally {
    current.value = "";
    next.value = "";
    confirm.value = "";
    saving.value = false;
  }
}
</script>
