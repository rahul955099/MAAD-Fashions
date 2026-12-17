<template>
  <!-- Bottom padding on small screens keeps the footer clear of the fixed
       mobile bottom navigation (72px, hidden from lg up). -->
  <footer
    class="border-t border-[#eadedb] bg-[#302525] pb-[calc(72px+env(safe-area-inset-bottom))] text-white lg:pb-0"
  >
    <div class="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:px-10 lg:py-16">
      <div class="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <!-- BRAND -->
        <div>
          <p class="font-serif text-3xl font-semibold tracking-wide text-white">
            MAAD
          </p>
          <p class="mt-1 text-[10px] font-semibold tracking-[0.35em] text-[#e4aab5]">
            FASHIONS
          </p>
          <p class="mt-5 max-w-sm text-sm leading-7 text-white/70">
            Contemporary Indian fashion created for your celebrations,
            everyday moments and everything in between.
          </p>
        </div>

        <!-- LINK GROUPS -->
        <nav
          v-for="group in groups"
          :key="group.heading"
          :aria-label="`Footer: ${group.heading}`"
        >
          <h2 class="text-xs font-semibold uppercase tracking-[0.25em] text-[#e4aab5]">
            {{ group.heading }}
          </h2>
          <ul class="mt-4 space-y-1 text-sm text-white/70">
            <li v-for="link in group.links" :key="link.to">
              <RouterLink
                :to="link.to"
                class="inline-block py-1.5 transition hover:text-white focus-visible:text-white focus-visible:underline"
              >
                {{ link.label }}
              </RouterLink>
            </li>
          </ul>
        </nav>
      </div>

      <div class="my-8 h-px bg-white/10 lg:my-10"></div>

      <div
        class="flex flex-col gap-3 text-xs text-white/60 sm:flex-row sm:items-center sm:justify-between"
      >
        <p>© {{ year }} MAAD Fashions. All rights reserved.</p>
        <div class="flex flex-wrap items-center gap-3">
          <span>Cash on delivery</span>
          <span class="h-1 w-1 rounded-full bg-white/30" aria-hidden="true"></span>
          <span>Made for your moments.</span>
        </div>
      </div>
    </div>
  </footer>
</template>

<script setup>
import { computed } from "vue";
import { RouterLink } from "vue-router";
import { visibleFooterGroups } from "../content/footerLinks.js";
import { storefront } from "../services/storefrontState.js";

const groups = computed(() =>
  visibleFooterGroups((slug) => storefront.isCategoryShown(slug)),
);
const year = new Date().getFullYear();
</script>
