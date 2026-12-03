<template>
  <div
    v-if="totalPages > 1 || total > 0"
    class="mt-3 flex flex-col items-center justify-between gap-2 text-xs text-[#806d6d] sm:flex-row"
  >
    <p>
      {{ total }} {{ total === 1 ? "record" : "records" }}<span v-if="totalPages > 1"> · page {{ page }} of {{ totalPages }}</span>
    </p>
    <div v-if="totalPages > 1" class="flex gap-2">
      <button
        type="button"
        class="rounded-full border border-[#ead9d8] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
        :disabled="page <= 1 || disabled"
        @click="$emit('change', page - 1)"
      >
        ‹ Previous
      </button>
      <button
        type="button"
        class="rounded-full border border-[#ead9d8] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
        :disabled="page >= totalPages || disabled"
        @click="$emit('change', page + 1)"
      >
        Next ›
      </button>
    </div>
  </div>
</template>

<script setup>
defineProps({
  page: { type: Number, required: true },
  totalPages: { type: Number, required: true },
  total: { type: Number, required: true },
  disabled: { type: Boolean, default: false },
});
defineEmits(["change"]);
</script>
