<template>
  <figure class="m-0">
    <figcaption class="sr-only">{{ title }}</figcaption>
    <div class="relative" @mouseleave="hover = null">
      <!-- Recessive grid: max value and baseline -->
      <div class="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[#efe3e5]"></div>
      <span class="pointer-events-none absolute right-0 top-0 -translate-y-full pb-0.5 text-[9px] text-[#9a8588]">
        {{ format(max) }}
      </span>

      <div class="flex h-36 items-end gap-[2px] border-b border-[#d9c7ca]" role="list" :aria-label="title">
        <div
          v-for="(point, index) in points"
          :key="point.label"
          class="group relative flex h-full min-w-0 flex-1 items-end"
          role="listitem"
          tabindex="0"
          :aria-label="`${point.label}: ${format(point.value)}`"
          @mouseenter="hover = index"
          @focus="hover = index"
          @blur="hover = null"
        >
          <div
            class="w-full rounded-t-[4px] transition-colors"
            :class="hover === index ? 'bg-[#7d3245]' : 'bg-[#9b4056]'"
            :style="{ height: barHeight(point.value) }"
          ></div>
        </div>
      </div>

      <div
        v-if="hover !== null && points[hover]"
        class="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-[#ead9d8] bg-white px-2.5 py-1.5 text-[11px] shadow-md"
        :style="{ left: tooltipLeft }"
        role="status"
      >
        <p class="text-[#806d6d]">{{ points[hover].label }}</p>
        <p class="font-semibold text-[#302525]">{{ format(points[hover].value) }}</p>
      </div>
    </div>
    <div class="mt-1 flex justify-between text-[9px] text-[#9a8588]">
      <span>{{ points[0]?.label }}</span>
      <span>{{ points[points.length - 1]?.label }}</span>
    </div>
  </figure>
</template>

<script setup>
import { computed, ref } from "vue";

const props = defineProps({
  title: { type: String, required: true },
  points: { type: Array, required: true },
  format: { type: Function, default: (value) => String(value) },
});

const hover = ref(null);
const max = computed(() => Math.max(0, ...props.points.map((p) => Number(p.value) || 0)));

function barHeight(value) {
  if (!max.value || !value) return "0px";
  // Keep tiny non-zero values visible.
  return `max(3px, ${(Number(value) / max.value) * 100}%)`;
}

const tooltipLeft = computed(() => {
  const count = props.points.length || 1;
  const center = ((hover.value ?? 0) + 0.5) / count;
  return `${Math.min(88, Math.max(12, center * 100))}%`;
});
</script>
