<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[60] flex items-end justify-center bg-[#302525]/40 p-0 sm:items-center sm:p-4"
      @click.self="$emit('close')"
      @keydown.esc="$emit('close')"
    >
      <div
        ref="panel"
        class="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
        :class="wide ? 'sm:max-w-2xl' : 'sm:max-w-md'"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        tabindex="-1"
      >
        <div class="mb-3 flex items-start justify-between gap-3">
          <h2 class="font-serif text-lg font-semibold text-[#302525]">{{ title }}</h2>
          <button
            type="button"
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg text-[#806d6d] hover:bg-[#fff0f3]"
            aria-label="Close"
            @click="$emit('close')"
          >
            ×
          </button>
        </div>
        <slot />
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { nextTick, ref, watch } from "vue";

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  wide: { type: Boolean, default: false },
});
defineEmits(["close"]);

const panel = ref(null);
watch(
  () => props.open,
  async (value) => {
    if (value) {
      await nextTick();
      panel.value?.focus();
    }
  },
);
</script>
