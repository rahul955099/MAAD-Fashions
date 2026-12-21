<template>
  <main class="min-h-screen bg-[#fffaf8] px-4 pb-24 pt-24 sm:px-8 sm:pt-28">
    <div class="mx-auto max-w-6xl">
      <!-- SEARCH BAR -->
      <form
        class="flex items-center gap-2 rounded-2xl border border-[#dfccca] bg-white px-4 py-2.5 shadow-sm focus-within:border-[#9b4056] focus-within:ring-2 focus-within:ring-[#9b4056]/10 sm:px-5 sm:py-3"
        role="search"
        @submit.prevent="submitSearch"
      >
        <label for="maad-search" class="sr-only">Search products</label>
        <input
          id="maad-search"
          v-model="draft"
          type="search"
          maxlength="100"
          placeholder="Search dresses, sarees, styles..."
          class="min-w-0 flex-1 bg-transparent text-sm text-[#302525] outline-none placeholder:text-[#a99591] sm:text-base"
        />
        <button
          type="submit"
          class="shrink-0 rounded-full bg-[#9b4056] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#84354a] sm:text-sm"
        >
          Search
        </button>
      </form>

      <!-- HEADER + SORT -->
      <div
        v-if="query"
        class="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
      >
        <div class="min-w-0">
          <p class="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#9b4056] sm:text-xs">
            Search results
          </p>
          <h1 class="mt-1 truncate text-xl font-semibold text-[#302525] sm:text-2xl">
            “{{ query }}”
          </h1>
          <p v-if="!loading && !error" class="mt-1 text-xs text-[#8d7975] sm:text-sm" aria-live="polite">
            {{ total }} {{ total === 1 ? "product" : "products" }} found
          </p>
        </div>

        <label class="flex items-center gap-2 text-xs text-[#5d4b48] sm:text-sm">
          Sort by
          <select
            :value="sort"
            class="rounded-full border border-[#dfccca] bg-white px-3 py-1.5 text-xs text-[#302525] outline-none focus:border-[#9b4056] sm:text-sm"
            @change="changeSort($event.target.value)"
          >
            <option v-for="option in SORT_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </label>
      </div>

      <!-- EMPTY QUERY -->
      <div
        v-if="!query"
        class="mt-10 rounded-3xl border border-dashed border-[#dfccca] bg-white px-6 py-12 text-center"
      >
        <h1 class="text-lg font-semibold text-[#302525]">Search MAAD Fashions</h1>
        <p class="mt-1 text-sm text-[#8d7975]">
          Type a product name, style or Telugu name to find it.
        </p>
      </div>

      <!-- LOADING -->
      <div
        v-else-if="loading"
        class="mt-6 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4"
        aria-busy="true"
      >
        <div
          v-for="n in 8"
          :key="n"
          class="h-[260px] animate-pulse rounded-[18px] bg-[#f3e6e4] sm:h-[340px]"
        ></div>
      </div>

      <!-- ERROR -->
      <div
        v-else-if="error"
        role="alert"
        class="mt-8 rounded-3xl border border-[#f0c8cf] bg-[#fff5f6] px-6 py-10 text-center"
      >
        <p class="font-semibold text-[#9b2c46]">{{ error }}</p>
        <button
          type="button"
          class="mt-4 rounded-full border border-[#9b4056] px-5 py-2 text-sm font-semibold text-[#9b4056] hover:bg-[#fff0f3]"
          @click="load"
        >
          Try again
        </button>
      </div>

      <!-- NO RESULTS -->
      <div
        v-else-if="results.length === 0"
        class="mt-8 rounded-3xl border border-dashed border-[#dfccca] bg-white px-6 py-12 text-center"
      >
        <h2 class="font-semibold text-[#302525]">No products found</h2>
        <p class="mt-1 text-sm text-[#8d7975]">
          Try another word, or browse a collection.
        </p>
        <div class="mt-5 flex flex-wrap justify-center gap-2">
          <RouterLink
            v-for="link in collectionLinks"
            :key="link.path"
            :to="link.path"
            class="rounded-full border border-[#eadedb] px-4 py-2 text-sm text-[#5d4b48] hover:border-[#9b4056] hover:text-[#9b4056]"
          >
            {{ link.label }}
          </RouterLink>
        </div>
      </div>

      <!-- RESULTS -->
      <template v-else>
        <div class="mt-6 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          <article
            v-for="product in results"
            :key="product.id"
            class="group relative overflow-hidden rounded-[16px] border border-[#ead9d5] bg-white shadow-[0_4px_18px_rgba(101,55,61,0.06)] transition hover:shadow-[0_14px_34px_rgba(101,55,61,0.12)] sm:rounded-[22px]"
          >
            <RouterLink :to="`/product/${product.id}`" class="block">
              <div class="flex h-[170px] items-center justify-center overflow-hidden bg-gradient-to-br from-[#f8e7e8] to-[#ead0d3] sm:h-[250px]">
                <img
                  v-if="imageOf(product)"
                  :src="imageOf(product)"
                  :alt="product.name"
                  loading="lazy"
                  class="h-full w-full object-contain p-1.5 transition duration-500 sm:group-hover:scale-[1.03]"
                />
                <span v-else class="text-4xl text-[#9b4056]">✦</span>
              </div>
              <div class="px-2.5 py-2 sm:px-4 sm:py-3">
                <p class="truncate text-[9px] uppercase tracking-[0.16em] text-[#b36b7a] sm:text-[10px]">
                  {{ product.category }}<template v-if="product.subCategory"> · {{ product.subCategory }}</template>
                </p>
                <h2 class="mt-0.5 line-clamp-1 text-[13px] font-semibold text-[#352629] sm:text-base">
                  {{ product.name }}
                </h2>
                <p v-if="product.teluguName" lang="te" class="line-clamp-1 text-[11px] text-[#6f5357] sm:text-sm">
                  {{ product.teluguName }}
                </p>
                <div class="mt-1 flex items-center justify-between gap-2">
                  <strong class="text-[13px] font-bold text-[#8f3b52] sm:text-lg">
                    ₹{{ Number(product.price || 0).toLocaleString("en-IN") }}
                    <s
                      v-if="product.compareAtPrice"
                      class="ml-1 text-[11px] font-normal text-[#8b777a] sm:text-sm"
                      aria-label="Regular price"
                    >
                      ₹{{ Number(product.compareAtPrice).toLocaleString("en-IN") }}
                    </s>
                  </strong>
                  <span
                    v-if="product.stock <= 0"
                    class="rounded-full bg-[#f6e7ea] px-2 py-0.5 text-[9px] font-semibold text-[#9b2c46] sm:text-[11px]"
                  >
                    Out of stock
                  </span>
                </div>
              </div>
            </RouterLink>

            <button
              type="button"
              class="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 shadow-md transition active:scale-95 sm:right-3 sm:top-3 sm:h-10 sm:w-10"
              :class="isInWishlist(product.id) ? 'text-[#c6284f]' : 'text-[#8d7975]'"
              :aria-label="isInWishlist(product.id) ? 'Remove from wishlist' : 'Add to wishlist'"
              :aria-pressed="isInWishlist(product.id)"
              @click="toggleWishlist(product)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 sm:h-5 sm:w-5" viewBox="0 0 24 24" :fill="isInWishlist(product.id) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.8">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z" />
              </svg>
            </button>
          </article>
        </div>

        <!-- PAGINATION -->
        <nav
          v-if="totalPages > 1"
          class="mt-8 flex items-center justify-center gap-3 text-sm"
          aria-label="Search result pages"
        >
          <button
            type="button"
            :disabled="page <= 1"
            class="rounded-full border border-[#dfccca] px-4 py-2 text-[#5d4b48] hover:border-[#9b4056] disabled:cursor-not-allowed disabled:opacity-40"
            @click="goToPage(page - 1)"
          >
            Previous
          </button>
          <span class="text-[#8d7975]">Page {{ page }} of {{ totalPages }}</span>
          <button
            type="button"
            :disabled="page >= totalPages"
            class="rounded-full border border-[#dfccca] px-4 py-2 text-[#5d4b48] hover:border-[#9b4056] disabled:cursor-not-allowed disabled:opacity-40"
            @click="goToPage(page + 1)"
          >
            Next
          </button>
        </nav>
      </template>
    </div>
  </main>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";

import { catalogService } from "../services/catalog.js";
import { useWishlist } from "../context/WishlistContext.js";
import { CATEGORY_ROUTES, storefront } from "../services/storefrontState.js";

const PAGE_SIZE = 24;
const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "name_asc", label: "Name: A to Z" },
];
const SORT_VALUES = new Set(SORT_OPTIONS.map((option) => option.value));
const COLLECTION_LABELS = {
  dresses: "Dresses",
  sarees: "Sarees",
  "kids-wear": "Kids Wear",
  "customised-dresses": "Customised",
};

const route = useRoute();
const router = useRouter();
const { toggleWishlist, isInWishlist } = useWishlist();

const query = computed(() => String(route.query.q ?? "").trim().slice(0, 100));
const sort = computed(() =>
  SORT_VALUES.has(route.query.sort) ? route.query.sort : "newest",
);
const page = computed(() => {
  const value = Number(route.query.page);
  return Number.isSafeInteger(value) && value > 0 && value <= 10_000 ? value : 1;
});

const draft = ref(query.value);
const results = ref([]);
const total = ref(0);
const totalPages = ref(0);
const loading = ref(false);
const error = ref("");
let requestSeq = 0;

const collectionLinks = computed(() =>
  Object.entries(CATEGORY_ROUTES)
    .filter(([slug]) => storefront.isCategoryShown(slug))
    .map(([slug, path]) => ({ path, label: COLLECTION_LABELS[slug] ?? slug })),
);

function imageOf(product) {
  const first = product.images?.[0];
  return (typeof first === "string" ? first : first?.url) || "";
}

async function load() {
  const seq = ++requestSeq;
  if (!query.value) {
    results.value = [];
    total.value = 0;
    totalPages.value = 0;
    return;
  }
  loading.value = true;
  error.value = "";
  try {
    const response = await catalogService.getProductsPage({
      page: page.value,
      limit: PAGE_SIZE,
      search: query.value,
      sort: sort.value,
    });
    if (seq !== requestSeq) return;
    results.value = response.items;
    total.value = response.total;
    totalPages.value = response.totalPages;
  } catch {
    if (seq !== requestSeq) return;
    error.value = "Products could not be loaded. Check your connection and try again.";
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
}

function updateQuery(changes) {
  router.push({ path: "/search", query: { ...route.query, ...changes } });
}

function submitSearch() {
  const q = draft.value.trim().slice(0, 100);
  if (!q) return;
  updateQuery({ q, page: undefined });
}

function changeSort(value) {
  updateQuery({ sort: value === "newest" ? undefined : value, page: undefined });
}

function goToPage(value) {
  updateQuery({ page: value > 1 ? String(value) : undefined });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

watch(
  () => [query.value, sort.value, page.value],
  () => {
    draft.value = query.value;
    load();
  },
  { immediate: true },
);
</script>
