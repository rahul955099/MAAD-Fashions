<template>
  <main class="flex min-h-screen items-start justify-center bg-[#fffaf8] px-4 pb-24 pt-28 sm:pt-32">
    <section class="w-full max-w-lg text-center">
      <p class="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#9b4056] sm:text-xs">
        Page not found
      </p>
      <h1 class="mt-2 font-serif text-3xl text-[#302525] sm:text-4xl">
        We couldn't find that page
      </h1>
      <p class="mt-3 text-sm text-[#806d6d]">
        The link may be old or mistyped. Try searching, or go back to the home page.
      </p>
      <div class="mt-6 flex flex-wrap justify-center gap-3">
        <RouterLink
          to="/"
          class="rounded-full bg-[#9b4056] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#84354a]"
        >
          Home
        </RouterLink>
        <RouterLink
          to="/search"
          class="rounded-full border border-[#9b4056] px-5 py-2.5 text-sm font-semibold text-[#9b4056] hover:bg-[#fff0f3]"
        >
          Search products
        </RouterLink>
      </div>
    </section>
  </main>
</template>

<script setup>
import { RouterLink } from "vue-router";
</script>
