<template>
  <!-- Self-managed mode: pages without their own menu button get one here. -->
  <button
    v-if="selfManaged && !isOpen"
    type="button"
    class="fixed bottom-4 left-4 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-[#9b4056] text-white shadow-lg lg:hidden"
    aria-label="Open admin menu"
    @click="internalOpen = true"
  >
    ☰
  </button>

  <!-- Mobile overlay -->
  <div
    v-if="isOpen"
    class="fixed inset-0 z-40 bg-[#302525]/30 lg:hidden"
    aria-hidden="true"
    @click="close"
  ></div>

  <aside
    class="fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[#ead9d8] bg-white transition-all duration-300 lg:translate-x-0"
    :class="[
      isOpen ? 'translate-x-0' : '-translate-x-full',
      collapsed ? 'w-64 lg:w-[4.5rem]' : 'w-64',
    ]"
    aria-label="Admin navigation"
  >
    <!-- Brand -->
    <div
      class="flex h-16 shrink-0 items-center border-b border-[#ead9d8]"
      :class="collapsed ? 'px-5 lg:justify-center lg:px-0' : 'px-5'"
    >
      <RouterLink to="/admin/dashboard" class="flex items-center gap-2.5" @click="close">
        <img
          src="../../assets/maad-logo.jpeg"
          alt="MAAD Fashions"
          class="h-9 w-9 rounded-full border border-[#ead9d8] object-cover"
        />
        <span :class="collapsed ? 'lg:hidden' : ''">
          <span class="block font-serif text-lg font-bold leading-none tracking-wide text-[#9b4056]">MAAD</span>
          <span class="block text-[8px] font-bold tracking-[0.35em] text-[#806d6d]">FASHIONS · ADMIN</span>
        </span>
      </RouterLink>

      <button
        type="button"
        class="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-lg text-[#806d6d] hover:bg-[#fff0f3] lg:hidden"
        aria-label="Close menu"
        @click="close"
      >
        ×
      </button>
    </div>

    <!-- Navigation -->
    <nav class="flex-1 overflow-y-auto px-3 py-4">
      <div v-for="section in sections" :key="section.section" class="mb-4">
        <p
          class="mb-1.5 px-3 text-[9px] font-bold uppercase tracking-[0.25em] text-[#a18c90]"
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
              ? 'bg-[#f8e6ea] font-semibold text-[#9b4056]'
              : 'text-[#65575a] hover:bg-[#fff4f5] hover:text-[#9b4056]',
            collapsed ? 'lg:justify-center lg:px-0' : '',
          ]"
          :title="collapsed ? item.label : undefined"
          :aria-current="isActive(item.to) ? 'page' : undefined"
          @click="close"
        >
          <span
            class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs"
            :class="isActive(item.to) ? 'bg-[#b83259] text-white' : 'bg-[#f8e6ea] text-[#9b4056]'"
            aria-hidden="true"
          >
            {{ item.icon }}
          </span>
          <span :class="collapsed ? 'lg:sr-only' : ''">{{ item.label }}</span>
        </RouterLink>
      </div>
    </nav>

    <!-- Signed-in user -->
    <div class="shrink-0 border-t border-[#ead9d8] p-3">
      <div
        class="flex items-center gap-2.5 rounded-lg px-2 py-2"
        :class="collapsed ? 'lg:justify-center lg:px-0' : ''"
      >
        <span
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f3dce2] font-serif text-sm font-bold text-[#9b4056]"
          aria-hidden="true"
        >
          {{ initial }}
        </span>
        <div class="min-w-0" :class="collapsed ? 'lg:hidden' : ''">
          <p class="truncate text-xs font-semibold text-[#302525]">{{ user?.name || "Admin" }}</p>
          <p class="truncate text-[10px] text-[#9a8588]">{{ roleName }}</p>
        </div>
      </div>
      <button
        type="button"
        class="mt-1 flex w-full items-center justify-center gap-2 rounded-lg border border-[#ead9d8] px-3 py-2 text-xs font-semibold text-[#9b4056] transition hover:bg-[#fff0f3]"
        @click="logout"
      >
        <span aria-hidden="true">⎋</span>
        <span :class="collapsed ? 'lg:sr-only' : ''">Log out</span>
      </button>
    </div>
  </aside>
</template>

<script setup>
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { authService } from "../../services/auth.js";
import { roleLabel, visibleNavigation } from "../../admin/access.js";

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

function isActive(path) {
  return route.path === path || route.path.startsWith(`${path}/`);
}

// Staff sign-out ends the session on every device (server side too).
function logout() {
  void authService.logoutEverywhere("admin");
  router.replace("/admin");
}
</script>
