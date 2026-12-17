<template>
  <div class="min-h-screen overflow-x-hidden bg-[#f5f6f3] text-[#26302a]">
    <AdminSidebar :open="sidebarOpen" :collapsed="collapsed" @close="sidebarOpen = false" />

    <div class="min-h-screen transition-all duration-300" :class="collapsed ? 'lg:pl-[4.5rem]' : 'lg:pl-64'">
      <header
        class="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[#e3e8e2] bg-white/95 px-4 backdrop-blur-md sm:px-6"
      >
        <button
          type="button"
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#e3e8e2] bg-white text-[#3d4a42] lg:hidden"
          aria-label="Open menu"
          @click="sidebarOpen = true"
        >
          ☰
        </button>
        <button
          type="button"
          class="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#e3e8e2] bg-white text-[#3d4a42] hover:text-[#1f3d2c] lg:flex"
          :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          @click="toggleCollapsed"
        >
          {{ collapsed ? "»" : "«" }}
        </button>

        <div class="min-w-0 flex-1">
          <nav aria-label="Breadcrumb" class="hidden text-[10px] text-[#7d8a81] sm:block">
            <ol class="flex items-center gap-1">
              <li><RouterLink to="/admin/dashboard" class="hover:text-[#1f3d2c]">Admin</RouterLink></li>
              <li v-for="crumb in breadcrumbs" :key="crumb" class="flex items-center gap-1">
                <span aria-hidden="true">/</span><span>{{ crumb }}</span>
              </li>
            </ol>
          </nav>
          <h1 class="truncate font-serif text-lg font-semibold leading-tight sm:text-xl">{{ title }}</h1>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <slot name="actions" />
          <!-- Back to the shop in the same tab, without signing in again. -->
          <RouterLink
            :to="storefrontPath"
            class="hidden items-center gap-1.5 rounded-full border border-[#e3e8e2] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1f3d2c] transition hover:border-[#1f3d2c] md:flex"
          >
            <span aria-hidden="true">↗</span> Storefront
          </RouterLink>
          <AdminNotifications />

          <div ref="menuRoot" class="relative">
            <button
              type="button"
              class="flex items-center gap-2 rounded-full border border-[#e3e8e2] bg-white py-1 pl-1 pr-1 sm:pr-3"
              :aria-expanded="menuOpen"
              aria-haspopup="true"
              @click="menuOpen = !menuOpen"
            >
              <span class="flex h-7 w-7 items-center justify-center rounded-full bg-[#1f3d2c] font-serif text-xs font-bold text-white">
                {{ initial }}
              </span>
              <span class="hidden text-left sm:block">
                <span class="block max-w-[9rem] truncate text-[11px] font-semibold leading-tight">{{ user?.name || "Admin" }}</span>
                <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#2f6b47]">{{ roleName }}</span>
              </span>
            </button>
            <div
              v-if="menuOpen"
              class="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-[#e3e8e2] bg-white p-2 text-xs shadow-lg"
            >
              <p class="truncate px-2 pt-1 font-semibold">{{ user?.name }}</p>
              <p class="truncate px-2 text-[#6b776f]">{{ user?.email }}</p>
              <p class="px-2 pb-2 pt-1">
                <span class="rounded-full bg-[#e6f0e9] px-2 py-0.5 text-[10px] font-bold text-[#1f3d2c]">{{ roleName }}</span>
              </p>
              <RouterLink to="/admin/profile" class="block rounded-lg px-2 py-2 hover:bg-[#f0f4f1]" @click="menuOpen = false">
                My profile
              </RouterLink>
              <RouterLink :to="storefrontPath" class="block rounded-lg px-2 py-2 hover:bg-[#f0f4f1]" @click="menuOpen = false">
                View storefront
              </RouterLink>
              <button type="button" class="block w-full rounded-lg px-2 py-2 text-left text-[#9b4056] hover:bg-[#f0f4f1]" @click="logout">
                Log out
              </button>
            </div>
          </div>
        </div>
      </header>

      <main class="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
        <slot />
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AdminSidebar from "./AdminSidebar.vue";
import AdminNotifications from "./AdminNotifications.vue";
import { authService } from "../../services/auth.js";
import { roleLabel } from "../../admin/access.js";
import { lastStorefrontPath } from "../../admin/workspaceSwitch.js";

defineProps({
  title: { type: String, required: true },
  breadcrumbs: { type: Array, default: () => [] },
});

const COLLAPSE_KEY = "maadAdminSidebarCollapsed";
const route = useRoute();
const router = useRouter();
const sidebarOpen = ref(false);
const menuOpen = ref(false);
const menuRoot = ref(null);
const collapsed = ref(
  typeof window !== "undefined" && window.localStorage?.getItem(COLLAPSE_KEY) === "1",
);

const user = computed(() => authService.state.admin.user);
const roleName = computed(() => roleLabel(user.value?.role));
const initial = computed(() =>
  String(user.value?.name || "A").trim().charAt(0).toUpperCase(),
);

const storefrontPath = computed(() => {
  void route.fullPath;
  return lastStorefrontPath();
});

function toggleCollapsed() {
  collapsed.value = !collapsed.value;
  window.localStorage?.setItem(COLLAPSE_KEY, collapsed.value ? "1" : "0");
}

// Staff sign-out ends the session on every device (server side too).
function logout() {
  void authService.logoutEverywhere("admin");
  router.replace("/admin");
}

// A 401 from any admin API (expired token, suspension, access change)
// invalidates the session: send the user back to sign in.
watch(
  () => authService.state.admin.status,
  (status) => {
    if (status === "invalid") {
      authService.logout("admin");
      router.replace({ name: "AdminLogin", query: { expired: "1", redirect: route.fullPath } });
    }
  },
);

function onDocumentClick(event) {
  if (menuOpen.value && menuRoot.value && !menuRoot.value.contains(event.target)) {
    menuOpen.value = false;
  }
}
onMounted(() => document.addEventListener("click", onDocumentClick));
onBeforeUnmount(() => document.removeEventListener("click", onDocumentClick));
</script>
