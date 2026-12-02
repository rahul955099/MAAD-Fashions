<template>
  <AdminLayout title="Access denied" :breadcrumbs="['Access denied']">
    <section class="mx-auto max-w-lg rounded-2xl border border-[#ead9d8] bg-white p-6 text-center shadow-sm sm:p-8">
      <p class="font-serif text-4xl font-bold text-[#b83259]">403</p>
      <h2 class="mt-2 font-serif text-xl font-semibold">You don't have access to this page</h2>
      <p class="mt-2 text-sm leading-6 text-[#806d6d]">
        Your role ({{ roleName }}) does not include permission for
        <span v-if="from" class="font-semibold text-[#493838]">{{ from }}</span><span v-else>this area</span>.
        If you need it, ask the Super Admin to update your access.
      </p>
      <RouterLink
        :to="home"
        class="mt-5 inline-block rounded-full bg-[#9b4056] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#84354a]"
      >
        Go to my dashboard
      </RouterLink>
    </section>
  </AdminLayout>
</template>

<script setup>
import { computed } from "vue";
import { useRoute } from "vue-router";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import { authService } from "../../services/auth.js";
import { homePathFor, roleLabel } from "../../admin/access.js";

const route = useRoute();
const user = computed(() => authService.state.admin.user);
const roleName = computed(() => roleLabel(user.value?.role));
const home = computed(() => homePathFor(user.value));
const from = computed(() => {
  const value = route.query.from;
  return typeof value === "string" && value.startsWith("/admin/") ? value : "";
});
</script>
