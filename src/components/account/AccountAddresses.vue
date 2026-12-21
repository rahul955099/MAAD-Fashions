<template>
  <div class="rounded-2xl border border-[#ead9d8] bg-white p-5 shadow-sm sm:p-7">
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-[#302525] sm:text-xl">Saved addresses</h2>
        <p class="text-xs text-[#806d6d] sm:text-sm">
          Up to {{ MAX_ADDRESSES }} addresses. The default one is filled in at checkout.
        </p>
      </div>
      <button
        v-if="!editing && addresses.length < MAX_ADDRESSES && !loading"
        type="button"
        class="rounded-full bg-[#9b4056] px-4 py-2 text-xs font-semibold text-white hover:bg-[#84354a] sm:text-sm"
        @click="startCreate"
      >
        + Add address
      </button>
    </div>

    <p v-if="message" role="status" class="mb-4 rounded-xl bg-[#eef8f0] px-4 py-2.5 text-sm text-[#256b3a]">
      {{ message }}
    </p>
    <p v-if="error" role="alert" class="mb-4 rounded-xl bg-[#fff5f6] px-4 py-2.5 text-sm text-[#9b2c46]">
      {{ error }}
    </p>

    <!-- FORM -->
    <form
      v-if="editing"
      class="mb-6 grid gap-3 rounded-2xl border border-[#f0e2df] bg-[#fffaf8] p-4 sm:grid-cols-2 sm:p-5"
      novalidate
      @submit.prevent="save"
    >
      <label class="text-xs font-medium text-[#5d4b48] sm:col-span-2">
        Label (optional)
        <input v-model="form.label" maxlength="30" placeholder="Home, Office…" :class="inputClass" />
      </label>
      <label class="text-xs font-medium text-[#5d4b48]">
        Full name *
        <input v-model="form.fullName" maxlength="100" autocomplete="name" :class="inputClass" />
      </label>
      <label class="text-xs font-medium text-[#5d4b48]">
        Mobile number *
        <input v-model="form.phone" maxlength="16" inputmode="tel" autocomplete="tel" :class="inputClass" />
      </label>
      <label class="text-xs font-medium text-[#5d4b48] sm:col-span-2">
        Address *
        <textarea v-model="form.address" rows="2" maxlength="300" autocomplete="street-address" :class="inputClass"></textarea>
      </label>
      <label class="text-xs font-medium text-[#5d4b48]">
        City *
        <input v-model="form.city" maxlength="100" autocomplete="address-level2" :class="inputClass" />
      </label>
      <label class="text-xs font-medium text-[#5d4b48]">
        State *
        <input v-model="form.state" maxlength="100" autocomplete="address-level1" :class="inputClass" />
      </label>
      <label class="text-xs font-medium text-[#5d4b48]">
        PIN code *
        <input v-model="form.postalCode" maxlength="6" inputmode="numeric" autocomplete="postal-code" :class="inputClass" />
      </label>
      <label v-if="!editingId" class="flex items-center gap-2 self-end text-xs text-[#5d4b48] sm:text-sm">
        <input v-model="form.isDefault" type="checkbox" class="h-4 w-4 accent-[#9b4056]" />
        Make this my default address
      </label>
      <div class="flex flex-wrap gap-2 sm:col-span-2">
        <button
          type="submit"
          :disabled="saving"
          class="rounded-full bg-[#9b4056] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {{ saving ? "Saving…" : editingId ? "Save address" : "Add address" }}
        </button>
        <button
          type="button"
          :disabled="saving"
          class="rounded-full border border-[#ead9d8] px-5 py-2 text-sm font-semibold text-[#806d6d] disabled:opacity-50"
          @click="cancel"
        >
          Cancel
        </button>
      </div>
    </form>

    <!-- LIST -->
    <p v-if="loading" class="text-sm text-[#806d6d]" aria-busy="true">Loading your addresses…</p>
    <div
      v-else-if="addresses.length === 0 && !editing"
      class="rounded-2xl border border-dashed border-[#dfccca] px-5 py-8 text-center text-sm text-[#806d6d]"
    >
      You have no saved addresses yet.
    </div>
    <ul v-else class="grid gap-3 sm:grid-cols-2">
      <li
        v-for="item in addresses"
        :key="item.id"
        class="rounded-2xl border p-4 text-sm"
        :class="item.isDefault ? 'border-[#9b4056] bg-[#fff7f8]' : 'border-[#ead9d8]'"
      >
        <div class="flex items-center justify-between gap-2">
          <p class="font-semibold text-[#302525]">
            {{ item.label || "Address" }}
          </p>
          <span
            v-if="item.isDefault"
            class="rounded-full bg-[#9b4056] px-2 py-0.5 text-[10px] font-semibold text-white"
          >
            Default
          </span>
        </div>
        <p class="mt-1 text-[#5d4b48]">{{ item.fullName }} · {{ item.phone }}</p>
        <p class="text-[#806d6d]">
          {{ item.address }}, {{ item.city }}, {{ item.state }} {{ item.postalCode }}
        </p>
        <div class="mt-3 flex flex-wrap gap-3 text-xs font-semibold">
          <button type="button" class="text-[#9b4056] hover:underline" @click="startEdit(item)">Edit</button>
          <button
            v-if="!item.isDefault"
            type="button"
            class="text-[#9b4056] hover:underline"
            :disabled="saving"
            @click="setDefault(item)"
          >
            Make default
          </button>
          <button
            type="button"
            class="text-red-600 hover:underline"
            :disabled="saving"
            @click="remove(item)"
          >
            Delete
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from "vue";
import { accountService, MAX_ADDRESSES } from "../../services/account.js";

const inputClass =
  "mt-1 w-full rounded-xl border border-[#ead9d8] bg-white px-3 py-2 text-sm text-[#302525] outline-none focus:border-[#9b4056]";

const addresses = ref([]);
const loading = ref(true);
const saving = ref(false);
const editing = ref(false);
const editingId = ref(null);
const error = ref("");
const message = ref("");
const form = reactive(emptyForm());

function emptyForm() {
  return {
    label: "",
    fullName: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    postalCode: "",
    isDefault: false,
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    addresses.value = await accountService.listAddresses();
  } catch (err) {
    error.value = err?.message || "Your addresses could not be loaded.";
  } finally {
    loading.value = false;
  }
}

function startCreate() {
  Object.assign(form, emptyForm(), { isDefault: addresses.value.length === 0 });
  editingId.value = null;
  editing.value = true;
  message.value = "";
  error.value = "";
}

function startEdit(item) {
  Object.assign(form, emptyForm(), { ...item, label: item.label || "" });
  editingId.value = item.id;
  editing.value = true;
  message.value = "";
  error.value = "";
}

function cancel() {
  editing.value = false;
  editingId.value = null;
  error.value = "";
}

async function run(action, success) {
  if (saving.value) return;
  saving.value = true;
  error.value = "";
  message.value = "";
  try {
    await action();
    message.value = success;
    await load();
    return true;
  } catch (err) {
    error.value = err?.serverMessage || err?.message || "The address could not be saved.";
    return false;
  } finally {
    saving.value = false;
  }
}

async function save() {
  const ok = await run(
    () =>
      editingId.value
        ? accountService.updateAddress(editingId.value, form)
        : accountService.createAddress(form),
    editingId.value ? "Address updated." : "Address added.",
  );
  if (ok) cancel();
}

function setDefault(item) {
  run(() => accountService.makeDefault(item.id), "Default address changed.");
}

function remove(item) {
  if (!window.confirm(`Delete the address "${item.label || item.address}"?`)) return;
  run(() => accountService.removeAddress(item.id), "Address deleted.");
}

onMounted(load);
</script>
