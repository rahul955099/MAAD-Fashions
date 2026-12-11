<template>
  <div
    v-if="loading"
    class="flex items-center justify-center gap-2 rounded-xl border border-[#ead9d8] bg-white px-4 py-8 text-xs text-[#806d6d]"
    role="status"
  >
    <span class="h-4 w-4 animate-spin rounded-full border-2 border-[#f3dce2] border-t-[#9b4056]"></span>
    {{ loadingText }}
  </div>
  <div
    v-else-if="error"
    class="flex flex-col items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs text-red-700 sm:flex-row sm:items-center sm:justify-between"
    role="alert"
  >
    <span>{{ error }}</span>
    <button
      v-if="retry"
      type="button"
      class="rounded-full border border-red-200 bg-white px-3 py-1 font-semibold hover:bg-red-100"
      @click="retry"
    >
      Try again
    </button>
  </div>
  <div
    v-else-if="empty"
    class="rounded-xl border border-dashed border-[#e3cfd3] bg-white px-4 py-8 text-center text-xs text-[#806d6d]"
  >
    {{ emptyText }}
  </div>
  <slot v-else />
</template>

<script setup>
defineProps({
  loading: { type: Boolean, default: false },
  error: { type: String, default: "" },
  empty: { type: Boolean, default: false },
  emptyText: { type: String, default: "Nothing to show yet." },
  loadingText: { type: String, default: "Loading…" },
  retry: { type: Function, default: null },
});
</script>
