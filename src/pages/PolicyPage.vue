<template>
  <main class="bg-[#fffaf8] px-4 pb-16 pt-28 sm:px-6 sm:pt-32 lg:px-8">
    <article v-if="policy" class="mx-auto w-full max-w-3xl">
      <p
        class="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#9b4056] sm:text-xs"
      >
        Customer care
      </p>
      <h1 class="mt-2 font-serif text-3xl text-[#302525] sm:text-4xl">
        {{ policy.title }}
      </h1>
      <p class="mt-3 text-sm leading-6 text-[#6f5d5e] sm:text-base">
        {{ policy.intro }}
      </p>

      <div
        v-if="hasPending"
        class="mt-6 rounded-xl border border-[#ead9d5] bg-white p-4 text-sm leading-6 text-[#5d4b4d]"
        role="note"
      >
        Parts of this policy are still being finalised. They are marked
        <span class="font-semibold text-[#8a5a12]">Being finalised</span>
        below. If one of them matters for your order, please
        <RouterLink to="/contact" class="font-semibold text-[#9b4056] underline underline-offset-2">
          contact us
        </RouterLink>
        first.
      </div>

      <nav
        aria-label="On this page"
        class="mt-6 rounded-xl border border-[#ead9d5] bg-white p-4"
      >
        <p class="text-xs font-semibold uppercase tracking-[0.18em] text-[#806d6d]">
          On this page
        </p>
        <ul class="mt-2 grid gap-1.5 text-sm sm:grid-cols-2">
          <li v-for="section in policy.sections" :key="section.id">
            <a
              :href="`#${section.id}`"
              class="text-[#9b4056] underline-offset-2 hover:underline"
            >
              {{ section.heading }}
            </a>
          </li>
        </ul>
      </nav>

      <section
        v-for="section in policy.sections"
        :id="section.id"
        :key="section.id"
        class="mt-8 scroll-mt-28"
        :aria-labelledby="`${section.id}-heading`"
      >
        <div class="flex flex-wrap items-center gap-2">
          <h2
            :id="`${section.id}-heading`"
            class="font-serif text-xl text-[#302525] sm:text-2xl"
          >
            {{ section.heading }}
          </h2>
          <span
            v-if="section.status === SECTION_STATUS.PENDING"
            class="rounded-full bg-[#fff4dd] px-2.5 py-0.5 text-[11px] font-semibold text-[#8a5a12]"
          >
            Being finalised
          </span>
        </div>

        <p
          v-for="(paragraph, index) in section.body"
          :key="index"
          class="mt-3 text-sm leading-7 text-[#4f3f41] sm:text-[15px]"
        >
          {{ paragraph }}
        </p>

        <ul
          v-if="section.items?.length"
          class="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-6 text-[#4f3f41] sm:text-[15px]"
        >
          <li v-for="item in section.items" :key="item">{{ item }}</li>
        </ul>

        <p
          v-if="section.status === SECTION_STATUS.PENDING"
          class="mt-3 text-sm leading-6 text-[#806d6d]"
        >
          {{ PENDING_NOTE }}
        </p>
      </section>

      <section class="mt-10 rounded-xl bg-[#302525] p-5 text-white sm:p-6">
        <h2 class="font-serif text-xl">Questions?</h2>
        <p class="mt-2 text-sm leading-6 text-white/70">
          Send us a message and we will reply by email.
        </p>
        <RouterLink
          to="/contact"
          class="mt-4 inline-flex rounded-full bg-[#e4aab5] px-5 py-2.5 text-sm font-semibold text-[#302525] transition hover:bg-white"
        >
          Contact us
        </RouterLink>
      </section>

      <nav aria-label="Other policies" class="mt-8">
        <p class="text-xs font-semibold uppercase tracking-[0.18em] text-[#806d6d]">
          Other policies
        </p>
        <ul class="mt-2 flex flex-wrap gap-2">
          <li v-for="other in otherPolicies" :key="other.slug">
            <RouterLink
              :to="other.path"
              class="inline-flex rounded-full border border-[#ead9d5] bg-white px-4 py-2 text-sm text-[#302525] transition hover:border-[#9b4056] hover:text-[#9b4056]"
            >
              {{ other.title }}
            </RouterLink>
          </li>
        </ul>
      </nav>
    </article>
  </main>
</template>

<script setup>
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";
import {
  PENDING_NOTE,
  POLICIES,
  SECTION_STATUS,
  findPolicy,
  hasPendingSections,
} from "../content/policies.js";

const route = useRoute();

const policy = computed(() => findPolicy(route.meta.policySlug));
const hasPending = computed(() => hasPendingSections(policy.value));
const otherPolicies = computed(() =>
  POLICIES.filter((other) => other.slug !== policy.value?.slug),
);
</script>
