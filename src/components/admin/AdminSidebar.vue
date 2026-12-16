<template>
  <!-- Self-managed mode: pages without their own menu button get one here. -->
  <button
    v-if="selfManaged && !isOpen"
    type="button"
    class="fixed bottom-4 left-4 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-[#1f3d2c] text-white shadow-lg lg:hidden"
    aria-label="Open admin menu"
    @click="internalOpen = true"
  >
    ☰
  </button>

  <!-- Mobile overlay -->
  <div
    v-if="isOpen"
    class="fixed inset-0 z-40 bg-[#10231a]/40 lg:hidden"
    aria-hidden="true"
    @click="close"
  ></div>

  <aside
    class="fixed inset-y-0 left-0 z-50 flex flex-col bg-[#1f3d2c] text-[#dbe7df] shadow-xl transition-all duration-300 lg:translate-x-0 lg:shadow-none"
    :class="[
      isOpen ? 'translate-x-0' : '-translate-x-full',
      collapsed ? 'w-64 lg:w-[4.5rem]' : 'w-64',
    ]"
    aria-label="Admin navigation"
  >
    <!-- Brand -->
    <div
      class="flex h-16 shrink-0 items-center border-b border-white/10"
      :class="collapsed ? 'px-5 lg:justify-center lg:px-0' : 'px-5'"
    >
      <RouterLink to="/admin/dashboard" class="flex items-center gap-2.5" @click="close">
        <img
          src="../../assets/maad-logo.jpeg"
          alt="MAAD Fashions"
          class="h-9 w-9 rounded-full border-2 border-white/20 object-cover"
        />
        <span :class="collapsed ? 'lg:hidden' : ''">
          <span class="block font-serif text-lg font-bold leading-none tracking-wide text-white">MAAD</span>
          <span class="block text-[8px] font-bold tracking-[0.35em] text-[#9fc2ad]">FASHIONS · ADMIN</span>
        </span>
      </RouterLink>

      <button
        type="button"
        class="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-lg text-[#9fc2ad] hover:bg-white/10 lg:hidden"
        aria-label="Close menu"
        @click="close"
      >
        ×
      </button>
    </div>

    <!-- Switch to the shop (same sign-in, same tab) -->
    <div class="shrink-0 px-3 pt-3">
      <RouterLink
        :to="storefrontPath"
        class="flex items-center gap-3 rounded-lg border border-white/15 px-3 py-2 text-[13px] font-semibold text-white transition hover:bg-white/10"
        :class="collapsed ? 'lg:justify-center lg:px-0' : ''"
        :title="collapsed ? 'View storefront' : undefined"
        @click="close"
      >
        <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#b83259] text-xs text-white" aria-hidden="true">↗</span>
        <span :class="collapsed ? 'lg:sr-only' : ''">View storefront</span>
      </RouterLink>
    </div>

    <!-- Navigation -->
    <nav class="flex-1 overflow-y-auto px-3 py-4">
      <div v-for="section in sections" :key="section.section" class="mb-4">
        <p
          class="mb-1.5 px-3 text-[9px] font-bold uppercase tracking-[0.25em] text-[#8fb39d]"
          :class="collapsed ? 'lg:sr-only' : ''"
        >
          {{ section.section }}
        </p>
        <RouterLink
          v-for="item in section.items"
          :key="item.to"
          :to="item.to"
          class="mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition"
          :class="[
            isActive(item.to)
              ? 'bg-white font-semibold text-[#1f3d2c] shadow-sm'
              : 'text-[#dbe7df] hover:bg-white/10 hover:text-white',
            collapsed ? 'lg:justify-center lg:px-0' : '',
          ]"
          :title="collapsed ? item.label : undefined"
          :aria-current="isActive(item.to) ? 'page' : undefined"
          @click="close"
        >
          <span
            class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs"
            :class="isActive(item.to) ? 'bg-[#1f3d2c] text-white' : 'bg-white/10 text-[#cfe1d5]'"
            aria-hidden="true"
          >
            {{ item.icon }}
          </span>
          <span :class="collapsed ? 'lg:sr-only' : ''">{{ item.label }}</span>
        </RouterLink>
      </div>
    </nav>

    <!-- Signed-in user -->
    <div class="shrink-0 border-t border-white/10 p-3">
      <div
        class="flex items-center gap-2.5 rounded-lg px-2 py-2"
        :class="collapsed ? 'lg:justify-center lg:px-0' : ''"
      >
        <span
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white font-serif text-sm font-bold text-[#1f3d2c]"
          aria-hidden="true"
        >
          {{ initial }}
        </span>
        <div class="min-w-0" :class="collapsed ? 'lg:hidden' : ''">
          <p class="truncate text-xs font-semibold text-white">{{ user?.name || "Admin" }}</p>
          <p class="truncate text-[10px] text-[#9fc2ad]">{{ roleName }}</p>
        </div>
      </div>
      <button
        type="button"
        class="mt-1 flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
        @click="logout"
      >
        <span aria-hidden="true">⎋</span>
        <span :class="collapsed ? 'lg:sr-only' : ''">Log out</span>
      </button>
    </div>
  </aside>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { authService } from "../../services/auth.js";
import { roleLabel, visibleNavigation } from "../../admin/access.js";
import { lastStorefrontPath, rememberAdminPath } from "../../admin/workspaceSwitch.js";

const props = defineProps({
  open: { type: Boolean, default: false },
  collapsed: { type: Boolean, default: false },
  // Manage the mobile drawer internally (for pages without a menu button).
  selfManaged: { type: Boolean, default: false },
});
const emit = defineEmits(["close"]);

const internalOpen = ref(false);
const isOpen = computed(() => (props.selfManaged ? internalOpen.value : props.open));
function close() {
  internalOpen.value = false;
  emit("close");
}

const route = useRoute();
const router = useRouter();

const user = computed(() => authService.state.admin.user);
const sections = computed(() => visibleNavigation(user.value));
const roleName = computed(() => roleLabel(user.value?.role));
const initial = computed(() =>
  String(user.value?.name || "A").trim().charAt(0).toUpperCase(),
);

// Every admin page shows this sidebar: remember the page so "Admin panel"
// in the shop header returns here.
watch(
  () => route.fullPath,
  (path) => rememberAdminPath(path),
  { immediate: true },
);

// Recomputed on each route change so it follows the latest shop page.
const storefrontPath = computed(() => {
  void route.fullPath;
  return lastStorefrontPath();
});

function isActive(path) {
  return route.path === path || route.path.startsWith(`${path}/`);
}

// Staff sign-out ends the session on every device (server side too).
function logout() {
  void authService.logoutEverywhere("admin");
  router.replace("/admin");
}
</script>
