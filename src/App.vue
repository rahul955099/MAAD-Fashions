<script setup>
import { computed } from "vue";
import { useRoute } from "vue-router";

import Navbar from "./components/Navbar.vue";
import MobileBottomNav from "./components/MobileBottomNav.vue";
import SiteFooter from "./components/SiteFooter.vue";
import { showsCustomerChrome } from "./content/footerLinks.js";

const route = useRoute();

// Customer navigation and footer are hidden on all admin pages
const isAdminPage = computed(() => !showsCustomerChrome(route.path));
</script>

<template>
  <div class="min-h-screen">
    <!-- ================= CUSTOMER NAVBAR ================= -->
    <Navbar v-if="!isAdminPage" />

    <!-- ================= PAGE CONTENT ================= -->
    <RouterView />

    <!-- ================= CUSTOMER FOOTER ================= -->
    <SiteFooter v-if="!isAdminPage" />

    <!-- ================= MOBILE BOTTOM NAV ================= -->
    <MobileBottomNav v-if="!isAdminPage" />
  </div>
</template>
