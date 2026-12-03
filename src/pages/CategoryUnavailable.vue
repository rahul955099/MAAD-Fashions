<template>
  <div class="min-h-screen overflow-x-hidden bg-[#fff8f6] pb-20 text-[#352629] lg:pb-0">
    <main class="mx-auto flex max-w-xl flex-col items-center px-4 pb-16 pt-28 text-center sm:pt-36">
      <p class="text-[10px] font-semibold tracking-[0.3em] text-[#a33f58] sm:text-xs">MAAD FASHIONS</p>
      <h1 class="mt-3 font-serif text-3xl font-bold sm:text-4xl">This collection is not available</h1>
      <p class="mt-4 text-sm leading-6 text-[#6d5a5d]">
        <span v-if="label">{{ label }} is</span><span v-else>This category is</span>
        not available right now. Please explore our other collections.
      </p>
      <div class="mt-8 flex flex-wrap justify-center gap-3">
        <RouterLink
          v-for="c in others"
          :key="c.slug"
          :to="CATEGORY_ROUTES[c.slug] ?? '/'"
          class="rounded-full border border-[#eadedb] bg-white px-5 py-2.5 text-sm font-medium text-[#5d4b48] transition hover:border-[#9b4056] hover:text-[#9b4056]"
        >
          {{ c.displayName }}
        </RouterLink>
        <RouterLink to="/" class="rounded-full bg-[#9b4056] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#84354a]">
          Back to home
        </RouterLink>
      </div>
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { CATEGORY_ROUTES, storefront } from "../services/storefrontState.js";

const route = useRoute();
const slug = computed(() => String(route.params.slug || ""));
// Built-in names are shown even if the category list could not be loaded.
const builtInLabels = {
  dresses: "Dresses",
  sarees: "Sarees",
  "kids-wear": "Kids Wear",
  "customised-dresses": "Customised Dresses",
};
const label = computed(() => builtInLabels[slug.value] ?? "");
const others = computed(() =>
  storefront.state.categories.filter((c) => c.slug !== slug.value && CATEGORY_ROUTES[c.slug]),
);

onMounted(() => storefront.loadCategories());
</script>
