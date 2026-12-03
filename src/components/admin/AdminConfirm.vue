<template>
  <AdminModal :open="open" :title="title" @close="$emit('cancel')">
    <p class="text-sm leading-6 text-[#65575a]">{{ message }}</p>
    <p v-if="error" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ error }}</p>
    <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button
        type="button"
        class="rounded-full border border-[#ead9d8] px-4 py-2 text-xs font-semibold text-[#65575a] hover:bg-[#fff4f5]"
        :disabled="busy"
        @click="$emit('cancel')"
      >
        Cancel
      </button>
      <button
        type="button"
        class="rounded-full px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
        :class="danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#9b4056] hover:bg-[#84354a]'"
        :disabled="busy"
        @click="$emit('confirm')"
      >
        {{ busy ? "Working…" : confirmLabel }}
      </button>
    </div>
  </AdminModal>
</template>

<script setup>
import AdminModal from "./AdminModal.vue";

defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  message: { type: String, required: true },
  confirmLabel: { type: String, default: "Confirm" },
  danger: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  error: { type: String, default: "" },
});
defineEmits(["confirm", "cancel"]);
</script>
