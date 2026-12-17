<template>
  <div
    class="min-h-screen overflow-x-hidden bg-[#fffaf8] pb-20 text-[#302525] lg:pb-0"
  >
    <!-- MAIN -->
    <main class="mx-auto max-w-7xl px-4 pt-24 sm:px-6 lg:px-8 lg:pt-28">
      <!-- PAGE HEADER -->
      <div class="mb-8">
        <p
          class="mb-2 text-xs font-semibold uppercase tracking-[0.25em] text-[#ad3d5b]"
        >
          My Account
        </p>
        <h1 class="text-3xl font-bold tracking-tight sm:text-4xl">
          Welcome back<span v-if="firstName">, {{ firstName }}</span
          >.
        </h1>
        <p class="mt-2 max-w-2xl text-sm leading-6 text-[#806d6d] sm:text-base">
          Manage your profile, orders and MAAD Fashions shopping experience.
        </p>
      </div>

      <!-- ACCOUNT LAYOUT -->
      <div class="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <!-- PROFILE CARD -->
        <aside
          class="h-fit rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm"
        >
          <!-- PROFILE -->
          <div class="mb-5 rounded-2xl bg-[#fff0f2] p-5 text-center">
            <div
              class="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#ad3d5b] text-xl font-bold text-white shadow-md"
            >
              {{ initials }}
            </div>
            <h2 class="mt-3 text-base font-bold">
              {{ user?.name || "MAAD Customer" }}
            </h2>
            <p class="mt-1 break-all text-xs text-[#806d6d]">
              {{ user?.email || "" }}
            </p>
          </div>

          <!-- NAVIGATION -->
          <nav class="space-y-2">
            <button
              type="button"
              :class="menuClass('profile')"
              @click="changeSection('profile')"
            >
              <span>👤</span>
              <span>Profile</span>
            </button>

            <button
              type="button"
              :class="menuClass('orders')"
              @click="changeSection('orders')"
            >
              <span>🛍️</span>
              <span>My Orders</span>
            </button>

            <button
              type="button"
              :class="menuClass('custom')"
              @click="changeSection('custom')"
            >
              <span>✨</span>
              <span>Custom Orders</span>
            </button>

            <button
              type="button"
              :class="menuClass('wishlist')"
              @click="changeSection('wishlist')"
            >
              <span>♡</span>
              <span>Wishlist</span>
            </button>

            <button
              type="button"
              :class="menuClass('addresses')"
              @click="changeSection('addresses')"
            >
              <span>📍</span>
              <span>Addresses</span>
            </button>

            <button
              type="button"
              :class="menuClass('security')"
              @click="changeSection('security')"
            >
              <span>🔒</span>
              <span>Password</span>
            </button>

            <button
              type="button"
              class="mt-4 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-red-600 transition hover:bg-red-50 sm:gap-3 sm:px-4 sm:py-3 sm:text-sm"
              @click="logout"
            >
              <span>↪</span>
              <span>Logout</span>
            </button>
          </nav>
        </aside>

        <!-- RIGHT CONTENT -->
        <section>
          <!-- PROFILE -->
          <div
            v-if="activeSection === 'profile'"
            class="rounded-2xl border border-[#ead9d8] bg-white p-5 shadow-sm sm:p-7"
          >
            <div class="mb-6">
              <p
                class="text-xs font-semibold uppercase tracking-[0.2em] text-[#ad3d5b]"
              >
                Personal Information
              </p>
              <h2 class="mt-1 text-2xl font-bold">My Profile</h2>
              <p class="mt-2 text-sm text-[#806d6d]">
                Your account information with MAAD Fashions.
              </p>
              <p
                v-if="profileVerified"
                class="mt-3 text-xs font-medium text-green-700"
                role="status"
              >
                Profile verified with the backend.
              </p>
              <p
                v-else-if="user && !profileError && !profileLoading"
                class="mt-3 text-xs text-amber-800"
                role="status"
              >
                Cached profile details are not currently verified.
              </p>
              <div
                v-if="profileError"
                class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                role="status"
              >
                <span>{{ profileError }}</span>
                <button
                  type="button"
                  :disabled="profileLoading"
                  class="font-semibold underline underline-offset-2 disabled:opacity-50"
                  @click="refreshProfile(true)"
                >
                  Retry verification
                </button>
              </div>
              <p
                v-else-if="profileLoading"
                class="mt-4 text-sm text-[#806d6d]"
                role="status"
              >
                Verifying your account profile…
              </p>
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <div class="rounded-xl border border-[#ead9d8] bg-[#fffaf8] p-4">
                <p class="text-xs font-medium text-[#806d6d]">Full Name</p>
                <p class="mt-1 text-sm font-semibold">
                  {{ user?.name || "Not available" }}
                </p>
              </div>

              <div class="rounded-xl border border-[#ead9d8] bg-[#fffaf8] p-4">
                <p class="text-xs font-medium text-[#806d6d]">Email</p>
                <p class="mt-1 break-all text-sm font-semibold">
                  {{ user?.email || "Not available" }}
                </p>
              </div>

              <div class="rounded-xl border border-[#ead9d8] bg-[#fffaf8] p-4">
                <p class="text-xs font-medium text-[#806d6d]">Phone</p>
                <p class="mt-1 text-sm font-semibold">
                  {{ user?.phone || "Not available" }}
                </p>
              </div>

              <div class="rounded-xl border border-[#ead9d8] bg-[#fffaf8] p-4">
                <p class="text-xs font-medium text-[#806d6d]">Account Type</p>
                <p class="mt-1 text-sm font-semibold">Customer</p>
              </div>
            </div>

            <!-- EDIT PROFILE (name / phone) -->
            <div class="mt-6">
              <p
                v-if="profileSaveMessage"
                class="mb-3 text-sm text-[#4f7a55]"
                role="status"
              >
                {{ profileSaveMessage }}
              </p>
              <button
                v-if="!editingProfile"
                type="button"
                :disabled="!profileVerified"
                class="rounded-full border border-[#9b4056] px-5 py-2 text-sm font-semibold text-[#9b4056] transition hover:bg-[#fff0f3] disabled:opacity-50"
                @click="startProfileEdit"
              >
                Edit profile
              </button>
              <form
                v-else
                novalidate
                class="grid gap-4 rounded-xl border border-[#ead9d8] bg-white p-4 sm:grid-cols-2"
                @submit.prevent="saveProfile"
              >
                <label class="text-xs font-medium text-[#806d6d]">
                  Full Name
                  <input
                    v-model="profileForm.name"
                    type="text"
                    maxlength="100"
                    autocomplete="name"
                    required
                    class="mt-1 w-full rounded-lg border border-[#ead9d8] px-3 py-2 text-sm text-[#302525] outline-none focus:border-[#9b4056]"
                  />
                </label>
                <label class="text-xs font-medium text-[#806d6d]">
                  Phone
                  <input
                    v-model="profileForm.phone"
                    type="tel"
                    maxlength="20"
                    autocomplete="tel"
                    class="mt-1 w-full rounded-lg border border-[#ead9d8] px-3 py-2 text-sm text-[#302525] outline-none focus:border-[#9b4056]"
                  />
                </label>
                <p
                  v-if="profileSaveError"
                  class="text-xs text-red-600 sm:col-span-2"
                  role="alert"
                >
                  {{ profileSaveError }}
                </p>
                <div class="flex gap-3 sm:col-span-2">
                  <button
                    type="submit"
                    :disabled="savingProfile"
                    class="rounded-full bg-[#9b4056] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {{ savingProfile ? "Saving…" : "Save changes" }}
                  </button>
                  <button
                    type="button"
                    :disabled="savingProfile"
                    class="rounded-full border border-[#ead9d8] px-5 py-2 text-sm font-semibold text-[#806d6d] disabled:opacity-50"
                    @click="editingProfile = false"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>

          <!-- ORDERS -->
          <div
            v-else-if="activeSection === 'orders'"
            class="rounded-2xl border border-[#ead9d8] bg-white p-5 shadow-sm sm:p-7"
          >
            <!-- HEADER -->
            <div
              class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
            >
              <div>
                <p
                  class="text-xs font-semibold uppercase tracking-[0.2em] text-[#ad3d5b]"
                >
                  Shopping History
                </p>
                <h2 class="mt-1 text-2xl font-bold">My Orders</h2>
                <p class="mt-2 text-sm text-[#806d6d]">
                  View your recent MAAD Fashions orders.
                </p>
              </div>

              <button
                type="button"
                :disabled="ordersLoading"
                class="rounded-xl border border-[#ead9d9] px-4 py-2 text-xs font-semibold transition hover:bg-[#fff0f2]"
                @click="fetchMyOrders"
              >
                ↻ Refresh
              </button>
            </div>

            <div
              v-if="storiesError"
              class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
              role="status"
            >
              <span>{{ storiesError }}</span>
              <button
                type="button"
                :disabled="storiesLoading"
                class="font-semibold underline underline-offset-2 disabled:opacity-50"
                @click="fetchMyStories"
              >
                Retry Style Stories
              </button>
            </div>

            <!-- LOADING -->
            <div
              v-if="ordersLoading"
              class="rounded-2xl border border-dashed border-[#ead9d8] bg-[#fffaf8] px-5 py-12 text-center"
            >
              <div
                class="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#ead9d8] border-t-[#ad3d5b]"
              ></div>
              <p class="mt-3 text-sm text-[#806d6d]">Loading your orders...</p>
            </div>

            <!-- ERROR -->
            <div
              v-else-if="ordersError"
              class="rounded-2xl border border-red-200 bg-red-50 px-5 py-6 text-center"
            >
              <p class="text-sm font-medium text-red-600">
                {{ ordersError }}
              </p>

              <button
                type="button"
                class="mt-4 rounded-xl bg-[#ad3d5b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#91344c]"
                @click="fetchMyOrders"
              >
                Try Again
              </button>
            </div>

            <!-- EMPTY -->
            <div
              v-else-if="orders.length === 0"
              class="rounded-2xl border border-dashed border-[#ead9d8] bg-[#fffaf8] px-5 py-12 text-center"
            >
              <div class="text-4xl">🛍️</div>
              <h3 class="mt-4 text-lg font-bold">No orders yet</h3>
              <p class="mx-auto mt-2 max-w-md text-sm text-[#806d6d]">
                Your MAAD Fashions orders will appear here after you place an
                order.
              </p>

              <button
                type="button"
                class="mt-5 rounded-xl bg-[#ad3d5b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#91344c]"
                @click="router.push('/dresses')"
              >
                Start Shopping
              </button>
            </div>

            <!-- ORDERS -->
            <div v-else class="space-y-5">
              <div
                v-for="order in orders"
                :key="order.id"
                class="overflow-hidden rounded-2xl border border-[#ead9d8] bg-[#fffaf8]"
              >
                <!-- ORDER TOP -->
                <div
                  class="flex flex-col gap-3 border-b border-[#ead9d8] bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div>
                    <p class="text-sm font-bold">
                      Order #{{ order.orderNumber || order.id }}
                    </p>
                    <p class="mt-1 text-xs text-[#806d6d]">
                      {{ formatDate(order.createdAt) }}
                    </p>
                  </div>

                  <div class="flex items-center gap-3">
                    <span
                      class="rounded-full px-3 py-1 text-[11px] font-bold"
                      :class="statusClass(order.status)"
                    >
                      {{ formatStatus(order.status) }}
                    </span>

                    <p class="text-sm font-bold">
                      ₹{{ formatAmount(order.totalAmount) }}
                    </p>
                  </div>
                </div>

                <!-- ORDER DETAILS -->
                <div class="px-4 py-4 sm:px-5">
                  <div class="grid gap-3 text-xs sm:grid-cols-2">
                    <div>
                      <span class="text-[#806d6d]"> Items </span>
                      <p class="mt-1 font-semibold">
                        {{ order.items?.length || 0 }}
                      </p>
                    </div>

                    <div>
                      <span class="text-[#806d6d]"> City </span>
                      <p class="mt-1 font-semibold">
                        {{ order.city || "—" }}
                      </p>
                    </div>

                    <div>
                      <span class="text-[#806d6d]"> Shipping To </span>
                      <p class="mt-1 font-semibold">
                        {{ order.shippingName || "—" }}
                      </p>
                    </div>

                    <div>
                      <span class="text-[#806d6d]"> Phone </span>
                      <p class="mt-1 font-semibold">
                        {{ order.shippingPhone || "—" }}
                      </p>
                    </div>
                  </div>

                  <div
                    class="mt-4 rounded-xl border border-[#ead9d8] bg-white p-3"
                  >
                    <p class="text-xs font-medium text-[#806d6d]">
                      Delivery Address
                    </p>
                    <p class="mt-1 text-xs font-semibold leading-5">
                      {{ order.address || "—" }}, {{ order.city || "" }},
                      {{ order.state || "" }}
                      {{ order.postalCode || "" }}
                    </p>
                  </div>

                  <div
                    v-if="order.payment"
                    class="mt-3 rounded-xl border border-[#ead9d8] bg-white p-3 text-xs"
                  >
                    <span class="text-[#806d6d]">Payment</span>
                    <p class="mt-1 font-semibold">
                      {{ order.payment.method || "—" }} ·
                      {{ formatStatus(order.payment.status) }}
                    </p>
                  </div>

                  <div
                    v-if="Array.isArray(order.items) && order.items.length"
                    class="mt-4 rounded-xl border border-[#ead9d8] bg-white p-3"
                  >
                    <h3 class="text-xs font-semibold">Order Items</h3>
                    <ul class="mt-2 space-y-2">
                      <li
                        v-for="item in order.items"
                        :key="item.id"
                        class="flex items-start justify-between gap-3 text-xs"
                      >
                        <span class="min-w-0">
                          {{ getOrderItemName(item) }}
                          <template v-if="item.size">
                            · Size {{ item.size }}
                          </template>
                          · Qty {{ item.quantity ?? "—" }}
                        </span>
                        <span
                          v-if="getOrderItemPrice(item) !== null"
                          class="shrink-0 font-semibold"
                        >
                          ₹{{ formatAmount(getOrderItemPrice(item)) }} each
                        </span>
                      </li>
                    </ul>
                  </div>

                  <!-- CUSTOMER CANCELLATION (PENDING / CONFIRMED only) -->
                  <div
                    v-if="isCancellable(order)"
                    class="mt-4 flex flex-wrap items-center gap-3"
                  >
                    <button
                      type="button"
                      :disabled="cancellingOrderId !== null"
                      class="rounded-full border border-[#c2385b] px-4 py-2 text-xs font-semibold text-[#c2385b] transition hover:bg-[#fff0f3] disabled:opacity-50"
                      @click="cancelOrder(order)"
                    >
                      {{
                        cancellingOrderId === order.id
                          ? "Cancelling…"
                          : "Cancel order"
                      }}
                    </button>
                    <span class="text-[11px] text-[#806d6d]">
                      You can cancel until your order is being processed.
                    </span>
                  </div>
                  <p
                    v-if="orderActionErrors[order.id]"
                    class="mt-2 text-xs text-red-600"
                    role="alert"
                  >
                    {{ orderActionErrors[order.id] }}
                  </p>

                  <!-- DELIVERED PRODUCTS -->
                  <div
                    v-if="order.status === 'DELIVERED' && order.items?.length"
                    class="mt-5"
                  >
                    <div class="mb-3">
                      <p class="text-sm font-bold">Your Delivered Items</p>
                      <p class="mt-1 text-xs text-[#806d6d]">
                        Loved something from your order? Share your MAAD Style
                        Story.
                      </p>
                    </div>

                    <div class="space-y-3">
                      <div
                        v-for="item in order.items"
                        :key="item.id || `${order.id}-${getProductId(item)}`"
                        class="flex flex-col gap-4 rounded-2xl border border-[#ead9d8] bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <!-- PRODUCT -->
                        <div class="flex min-w-0 items-center gap-3">
                          <!-- IMAGE -->
                          <div
                            v-if="getProductImage(item)"
                            class="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-[#fff0f2]"
                          >
                            <img
                              :src="getProductImage(item)"
                              :alt="getProductName(item)"
                              class="h-full w-full object-cover"
                            />
                          </div>

                          <div
                            v-else
                            class="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[#fff0f2] text-2xl"
                          >
                            👗
                          </div>

                          <div class="min-w-0">
                            <p class="truncate text-sm font-bold">
                              {{ getProductName(item) }}
                            </p>

                            <p class="mt-1 text-xs text-[#806d6d]">
                              Qty: {{ item.quantity || 1 }}
                            </p>

                            <p
                              v-if="getProductPrice(item) !== null"
                              class="mt-1 text-xs font-semibold text-[#ad3d5b]"
                            >
                              ₹{{ formatAmount(getProductPrice(item)) }}
                            </p>
                          </div>
                        </div>

                        <!-- STORY ACTION -->
                        <div class="shrink-0">
                          <!-- ALREADY SHARED -->
                          <div
                            v-if="hasStoryForProduct(getProductId(item))"
                            class="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-2.5 text-xs font-bold text-green-700"
                          >
                            <span>✓</span>
                            <span>Style Story Shared</span>
                          </div>

                          <!-- SHARE BUTTON -->
                          <button
                            v-else
                            type="button"
                            class="w-full rounded-xl bg-[#ad3d5b] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#91344c] sm:w-auto"
                            @click="openStoryModal(item, order)"
                          >
                            📸 Share Your Style Story
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- NON DELIVERED -->
                  <div
                    v-else-if="order.items?.length"
                    class="mt-5 rounded-xl border border-[#ead9d8] bg-white px-4 py-3"
                  >
                    <p class="text-xs text-[#806d6d]">
                      Style Stories become available after your order is marked
                      <span class="font-bold text-[#ad3d5b]">Delivered</span>.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- CUSTOM ORDERS -->
          <div
            v-else-if="activeSection === 'custom'"
            class="rounded-2xl border border-[#ead9d8] bg-white p-5 shadow-sm sm:p-7"
          >
            <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p
                  class="text-xs font-semibold uppercase tracking-[0.2em] text-[#ad3d5b]"
                >
                  Made For You
                </p>
                <h2 class="mt-1 text-2xl font-bold">Custom Orders</h2>
                <p class="mt-2 text-sm text-[#806d6d]">
                  Requests returned by your customer account. Reference-image
                  uploads are not currently supported.
                </p>
              </div>
              <button
                type="button"
                :disabled="customOrdersLoading"
                class="rounded-xl border border-[#ead9d9] px-4 py-2 text-xs font-semibold transition hover:bg-[#fff0f2] disabled:opacity-50"
                @click="fetchMyCustomOrders"
              >
                ↻ Refresh
              </button>
            </div>

            <div
              v-if="customOrdersLoading"
              class="mt-8 rounded-2xl border border-dashed border-[#ead9d8] bg-[#fffaf8] px-5 py-12 text-center"
              role="status"
            >
              Loading your custom orders…
            </div>
            <div
              v-else-if="customOrdersError"
              class="mt-8 rounded-2xl border border-red-200 bg-red-50 px-5 py-6 text-center"
              role="alert"
            >
              <p class="text-sm font-medium text-red-600">
                {{ customOrdersError }}
              </p>
              <button
                type="button"
                class="mt-4 rounded-xl bg-[#ad3d5b] px-4 py-2 text-xs font-semibold text-white"
                @click="fetchMyCustomOrders"
              >
                Try Again
              </button>
            </div>
            <div
              v-else-if="customOrders.length === 0"
              class="mt-8 rounded-2xl border border-dashed border-[#ead9d8] bg-[#fffaf8] px-5 py-12 text-center"
            >
              <div class="text-4xl">✨</div>
              <h3 class="mt-4 text-lg font-bold">No custom orders yet</h3>
              <p class="mx-auto mt-2 max-w-md text-sm leading-6 text-[#806d6d]">
                Your custom requests will appear here after the backend confirms them.
              </p>
              <button
                type="button"
                class="mt-5 rounded-xl bg-[#ad3d5b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#91344c]"
                @click="router.push('/customised-dresses')"
              >
                Create Your Dress
              </button>
            </div>
            <div v-else class="mt-6 space-y-4">
              <article
                v-for="order in customOrders"
                :key="order.id"
                class="rounded-2xl border border-[#ead9d8] bg-[#fffaf8] p-4 sm:p-5"
              >
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 class="font-semibold">
                      {{ order.orderNumber || `Custom order ${order.id}` }}
                    </h3>
                    <p class="mt-1 text-xs text-[#806d6d]">
                      {{ formatDate(order.createdAt) }}
                    </p>
                  </div>
                  <span
                    class="rounded-full bg-orange-100 px-3 py-1 text-[11px] font-bold text-orange-800"
                  >
                    {{ formatStatus(order.status) }}
                  </span>
                </div>
                <dl class="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                  <div v-if="order.dressType">
                    <dt class="text-[#806d6d]">Dress type</dt>
                    <dd class="mt-1 font-semibold">{{ order.dressType }}</dd>
                  </div>
                  <div v-if="order.fabric">
                    <dt class="text-[#806d6d]">Fabric</dt>
                    <dd class="mt-1 font-semibold">{{ order.fabric }}</dd>
                  </div>
                  <div v-if="order.color">
                    <dt class="text-[#806d6d]">Preferred colour</dt>
                    <dd class="mt-1 font-semibold">{{ order.color }}</dd>
                  </div>
                  <div v-if="order.budget != null">
                    <dt class="text-[#806d6d]">Budget</dt>
                    <dd class="mt-1 font-semibold">₹{{ formatAmount(order.budget) }}</dd>
                  </div>
                </dl>
                <p
                  v-if="order.description"
                  class="mt-4 whitespace-pre-line border-t border-[#ead9d8] pt-3 text-sm leading-6"
                >
                  {{ order.description }}
                </p>
                <ul
                  v-if="Array.isArray(order.images) && order.images.length"
                  class="mt-4 flex flex-wrap gap-3 border-t border-[#ead9d8] pt-3"
                >
                  <li v-for="image in order.images" :key="image.id">
                    <img
                      :src="image.url"
                      alt="Custom order reference"
                      class="h-20 w-20 rounded-lg object-cover"
                    />
                  </li>
                </ul>
              </article>
            </div>
          </div>

          <!-- SAVED ADDRESSES -->
          <AccountAddresses v-else-if="activeSection === 'addresses'" />

          <!-- PASSWORD -->
          <AccountSecurity v-else-if="activeSection === 'security'" />

          <!-- WISHLIST -->
          <div
            v-else-if="activeSection === 'wishlist'"
            class="rounded-2xl border border-[#ead9d8] bg-white p-5 shadow-sm sm:p-7"
          >
            <p
              class="text-xs font-semibold uppercase tracking-[0.2em] text-[#ad3d5b]"
            >
              Saved For Later
            </p>
            <h2 class="mt-1 text-2xl font-bold">Wishlist</h2>

            <template v-if="wishlistItems.length">
              <ul class="mt-6 grid gap-3 sm:grid-cols-2">
                <li
                  v-for="item in wishlistItems.slice(0, 6)"
                  :key="item.id"
                  class="flex items-center gap-3 rounded-2xl border border-[#ead9d8] p-3"
                >
                  <img
                    v-if="item.image || item.images?.[0]?.url"
                    :src="item.image || item.images?.[0]?.url"
                    :alt="item.name"
                    class="h-14 w-14 shrink-0 rounded-xl bg-[#fff0f3] object-cover"
                    loading="lazy"
                  />
                  <div class="min-w-0 flex-1">
                    <RouterLink
                      :to="`/product/${item.id}`"
                      class="line-clamp-1 font-semibold text-[#302525] hover:text-[#ad3d5b]"
                    >
                      {{ item.name }}
                    </RouterLink>
                    <p v-if="item.teluguName" lang="te" class="truncate text-xs text-[#6f5357]">
                      {{ item.teluguName }}
                    </p>
                    <p class="text-sm text-[#806d6d]">
                      ₹{{ Number(item.price || 0).toLocaleString("en-IN") }}
                      <span v-if="item.available === false" class="ml-1 text-xs text-[#9b2c46]">· Unavailable</span>
                    </p>
                  </div>
                </li>
              </ul>
              <RouterLink
                to="/wishlist"
                class="mt-5 inline-block rounded-xl bg-[#ad3d5b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#91344c]"
              >
                View all {{ wishlistItems.length }} saved items
              </RouterLink>
            </template>

            <div
              v-else
              class="mt-8 rounded-2xl border border-dashed border-[#ead9d8] bg-[#fffaf8] px-5 py-12 text-center"
            >
              <div class="text-4xl">♡</div>
              <h3 class="mt-4 text-lg font-bold">Your wishlist is empty</h3>
              <p class="mx-auto mt-2 max-w-md text-sm leading-6 text-[#806d6d]">
                Save your favourite MAAD Fashions pieces here.
              </p>

              <button
                type="button"
                class="mt-5 rounded-xl bg-[#ad3d5b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#91344c]"
                @click="router.push('/dresses')"
              >
                Explore Collection
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>

    <!-- STYLE STORY MODAL -->
    <div
      v-if="storyModalOpen"
      class="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-[#302525]/50 px-4 py-6 backdrop-blur-sm"
      @click.self="closeStoryModal"
    >
      <div
        class="relative my-auto max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white shadow-2xl"
      >
        <!-- MODAL HEADER -->
        <div
          class="sticky top-0 z-10 flex items-start justify-between border-b border-[#ead9d8] bg-white px-5 py-4 sm:px-7"
        >
          <div class="pr-4">
            <p
              class="text-[10px] font-bold uppercase tracking-[0.2em] text-[#ad3d5b]"
            >
              MAAD STYLE STORIES
            </p>
            <h2 class="mt-1 text-xl font-bold sm:text-2xl">
              Share Your Style Story
            </h2>
            <p class="mt-1 text-xs text-[#806d6d]">
              Tell us how you styled your MAAD Fashions piece.
            </p>
          </div>

          <button
            type="button"
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#fff0f2] text-lg text-[#302525] transition hover:bg-[#f8dfe4]"
            @click="closeStoryModal"
          >
            ×
          </button>
        </div>

        <!-- MODAL BODY -->
        <div class="p-5 sm:p-7">
          <!-- PRODUCT PREVIEW -->
          <div
            v-if="selectedProduct"
            class="mb-6 flex items-center gap-3 rounded-2xl border border-[#ead9d8] bg-[#fffaf8] p-3"
          >
            <div
              v-if="getProductImage(selectedProduct)"
              class="h-14 w-14 overflow-hidden rounded-xl"
            >
              <img
                :src="getProductImage(selectedProduct)"
                :alt="getProductName(selectedProduct)"
                class="h-full w-full object-cover"
              />
            </div>

            <div
              v-else
              class="flex h-14 w-14 items-center justify-center rounded-xl bg-[#fff0f2] text-2xl"
            >
              👗
            </div>

            <div class="min-w-0">
              <p class="text-xs text-[#806d6d]">Sharing a story for</p>
              <p class="truncate text-sm font-bold">
                {{ getProductName(selectedProduct) }}
              </p>
            </div>
          </div>

          <!-- SUCCESS -->
          <div
            v-if="storySuccess"
            class="rounded-2xl border border-green-200 bg-green-50 px-5 py-10 text-center"
          >
            <div
              class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700"
            >
              ✓
            </div>
            <h3 class="mt-4 text-xl font-bold text-green-800">
              Story Submitted!
            </h3>
            <p class="mx-auto mt-2 max-w-md text-sm leading-6 text-green-700">
              Thank you for sharing your MAAD Style Story. It has been submitted
              for review and will appear after approval.
            </p>

            <button
              type="button"
              class="mt-6 rounded-xl bg-[#ad3d5b] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#91344c]"
              @click="closeStoryModal"
            >
              Done
            </button>
          </div>

          <!-- FORM -->
          <form v-else class="space-y-6" @submit.prevent="submitStyleStory">
            <!-- RATING -->
            <div>
              <label class="text-sm font-bold"> Your Rating </label>
              <p class="mt-1 text-xs text-[#806d6d]">
                How much did you love this piece?
              </p>

              <div class="mt-3 flex items-center gap-2">
                <button
                  v-for="star in 5"
                  :key="star"
                  type="button"
                  class="text-3xl transition-transform hover:scale-110"
                  :class="
                    star <= storyForm.rating
                      ? 'text-[#e0a33b]'
                      : 'text-[#d8caca]'
                  "
                  @click="storyForm.rating = star"
                >
                  ★
                </button>

                <span
                  v-if="storyForm.rating"
                  class="ml-2 text-xs font-semibold text-[#806d6d]"
                >
                  {{ storyForm.rating }}/5
                </span>
              </div>
            </div>

            <!-- STORY -->
            <div>
              <label for="style-story" class="text-sm font-bold">
                Your Style Story
              </label>
              <p class="mt-1 text-xs text-[#806d6d]">
                Tell us about your look, styling or experience.
              </p>

              <textarea
                id="style-story"
                v-model="storyForm.story"
                rows="5"
                maxlength="1000"
                placeholder="I styled this look for..."
                class="mt-3 w-full resize-none rounded-2xl border border-[#ead9d8] bg-[#fffaf8] px-4 py-3 text-sm outline-none transition placeholder:text-[#a99494] focus:border-[#ad3d5b] focus:ring-2 focus:ring-[#ad3d5b]/10"
              ></textarea>

              <div class="mt-1 text-right text-[11px] text-[#806d6d]">
                {{ storyForm.story.length }}/1000
              </div>
            </div>

            <!-- OCCASION -->
            <div>
              <label for="occasion" class="text-sm font-bold">
                Occasion
                <span class="font-normal text-[#806d6d]"> (optional) </span>
              </label>

              <input
                id="occasion"
                v-model="storyForm.occasion"
                type="text"
                maxlength="100"
                placeholder="Wedding, party, festival, birthday..."
                class="mt-3 w-full rounded-xl border border-[#ead9d8] bg-[#fffaf8] px-4 py-3 text-sm outline-none transition placeholder:text-[#a99494] focus:border-[#ad3d5b] focus:ring-2 focus:ring-[#ad3d5b]/10"
              />
            </div>

            <!-- MEDIA -->
            <div>
              <label class="text-sm font-bold"> Add Your Photo or Video </label>
              <p class="mt-1 text-xs leading-5 text-[#806d6d]">
                Share a photo or short video of your MAAD Fashions look. Photos
                up to 5 MB and videos up to 50 MB.
              </p>

              <!-- MEDIA SELECTOR -->
              <div class="mt-3 grid gap-3 sm:grid-cols-2">
                <label
                  class="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#ead9d8] bg-[#fffaf8] px-4 py-6 text-center transition hover:border-[#ad3d5b] hover:bg-[#fff0f2]"
                >
                  <span class="text-3xl"> 📸 </span>
                  <span class="mt-2 text-sm font-bold"> Choose Photo </span>
                  <span class="mt-1 text-[11px] text-[#806d6d]">
                    JPG, PNG, WEBP · Max 5 MB
                  </span>

                  <input
                    ref="imageInput"
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    class="hidden"
                    @change="handleImageSelect"
                  />
                </label>

                <label
                  class="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#ead9d8] bg-[#fffaf8] px-4 py-6 text-center transition hover:border-[#ad3d5b] hover:bg-[#fff0f2]"
                >
                  <span class="text-3xl"> 🎥 </span>
                  <span class="mt-2 text-sm font-bold"> Choose Video </span>
                  <span class="mt-1 text-[11px] text-[#806d6d]">
                    MP4, WEBM · Max 50 MB
                  </span>

                  <input
                    ref="videoInput"
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/x-msvideo"
                    class="hidden"
                    @change="handleVideoSelect"
                  />
                </label>
              </div>

              <!-- SELECTED MEDIA -->
              <div
                v-if="selectedMediaFile"
                class="mt-4 flex items-center justify-between rounded-xl border border-[#ead9d8] bg-white px-4 py-3"
              >
                <div class="flex min-w-0 items-center gap-3">
                  <span class="text-xl">
                    {{ storyForm.mediaType === "IMAGE" ? "📸" : "🎥" }}
                  </span>

                  <div class="min-w-0">
                    <p class="truncate text-xs font-bold">
                      {{ selectedMediaFile.name }}
                    </p>
                    <p class="mt-1 text-[11px] text-[#806d6d]">
                      {{ formatFileSize(selectedMediaFile.size) }}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  class="ml-3 shrink-0 text-xs font-bold text-red-500 hover:text-red-700"
                  @click="removeSelectedMedia"
                >
                  Remove
                </button>
              </div>

              <!-- UPLOAD PROGRESS -->
              <div
                v-if="uploadingMedia"
                class="mt-4 rounded-xl bg-[#fff0f2] px-4 py-3"
              >
                <div class="flex items-center justify-between">
                  <span class="text-xs font-semibold text-[#ad3d5b]">
                    Uploading your
                    {{ storyForm.mediaType === "IMAGE" ? "photo" : "video" }}...
                  </span>
                  <span class="text-xs text-[#806d6d]"> Please wait </span>
                </div>

                <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
                  <div
                    class="h-full w-1/2 animate-pulse rounded-full bg-[#ad3d5b]"
                  ></div>
                </div>
              </div>

              <!-- MEDIA ERROR -->
              <p
                v-if="mediaError"
                class="mt-3 text-xs font-medium text-red-600"
              >
                {{ mediaError }}
              </p>
            </div>

            <!-- FORM ERROR -->
            <div
              v-if="storyError"
              class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium leading-5 text-red-600"
            >
              {{ storyError }}
            </div>

            <!-- ACTIONS -->
            <div
              class="flex flex-col-reverse gap-3 border-t border-[#ead9d8] pt-5 sm:flex-row sm:justify-end"
            >
              <button
                type="button"
                class="rounded-xl border border-[#ead9d8] px-5 py-2.5 text-sm font-semibold transition hover:bg-[#fff0f2]"
                :disabled="submittingStory || uploadingMedia"
                @click="closeStoryModal"
              >
                Cancel
              </button>

              <button
                type="submit"
                class="rounded-xl bg-[#ad3d5b] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#91344c] disabled:cursor-not-allowed disabled:opacity-50"
                :disabled="submittingStory || uploadingMedia"
              >
                <span v-if="submittingStory"> Submitting... </span>
                <span v-else> Share My Style Story </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { authService } from "../services/auth.js";
import { useWishlist } from "../context/WishlistContext.js";
import { ordersService } from "../services/orders.js";
import { profileService } from "../services/profile.js";
import { customOrdersService } from "../services/customOrders.js";
import { styleStoriesService } from "../services/styleStories.js";
import AccountAddresses from "../components/account/AccountAddresses.vue";
import AccountSecurity from "../components/account/AccountSecurity.vue";

const router = useRouter();
const { wishlistItems } = useWishlist();
const props = defineProps({
  initialSection: {
    type: String,
    default: "profile",
  },
});

/* ACCOUNT STATE */
const activeSection = ref(props.initialSection);
const orders = ref([]);

/* PROFILE EDIT */
const editingProfile = ref(false);
const savingProfile = ref(false);
const profileSaveError = ref("");
const profileSaveMessage = ref("");
const profileForm = reactive({ name: "", phone: "" });

function startProfileEdit() {
  profileForm.name = user.value?.name || "";
  profileForm.phone = user.value?.phone || "";
  profileSaveError.value = "";
  profileSaveMessage.value = "";
  editingProfile.value = true;
}

async function saveProfile() {
  if (savingProfile.value) return;
  savingProfile.value = true;
  profileSaveError.value = "";
  try {
    await profileService.updateProfile(profileForm);
    editingProfile.value = false;
    profileSaveMessage.value = "Your profile has been updated.";
  } catch (error) {
    profileSaveError.value =
      error?.message || "Your profile could not be updated.";
  } finally {
    savingProfile.value = false;
  }
}

/* CUSTOMER ORDER CANCELLATION */
const CANCELLABLE_STATUSES = ["PENDING", "CONFIRMED"];
const cancellingOrderId = ref(null);
const orderActionErrors = reactive({});

function isCancellable(order) {
  return CANCELLABLE_STATUSES.includes(order?.status);
}

async function cancelOrder(order) {
  if (cancellingOrderId.value !== null || !isCancellable(order)) return;
  if (
    !window.confirm(
      `Cancel order #${order.orderNumber || order.id}? This cannot be undone.`,
    )
  ) {
    return;
  }

  cancellingOrderId.value = order.id;
  delete orderActionErrors[order.id];
  try {
    await ordersService.cancelMyOrder(order.id);
    await fetchMyOrders();
  } catch (error) {
    orderActionErrors[order.id] =
      error?.message || "This order could not be cancelled.";
  } finally {
    cancellingOrderId.value = null;
  }
}
const ordersLoading = ref(false);
const ordersError = ref("");
const customOrders = ref([]);
const customOrdersLoading = ref(false);
const customOrdersError = ref("");
const profileLoading = ref(true);
const profileError = ref("");
const storiesError = ref("");
let ordersRequest = null;
let customOrdersRequest = null;
let storiesRequest = null;

/* USER */
const user = computed(() => authService.state.customer.user);
const profileVerified = computed(() => authService.isAuthenticated("customer"));

const firstName = computed(() => {
  if (!user.value?.name) return "";
  return user.value.name.split(" ")[0];
});

const initials = computed(() => {
  if (!user.value?.name) return "M";

  const parts = user.value.name.trim().split(/\s+/);

  if (parts.length === 1) {
    return parts[0].charAt(0).toUpperCase();
  }

  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
});

const refreshProfile = async (force = false) => {
  profileLoading.value = true;
  profileError.value = "";

  try {
    const session = await authService.restoreSession("customer", { force });
    if (
      session.status === "authenticated" &&
      authService.isAuthenticated("customer")
    ) {
      return session;
    }

    if (session.status === "unavailable") {
      profileError.value = user.value
        ? "Showing cached profile details; the backend could not verify them. Your session has been preserved."
        : "Your profile is unavailable until the backend can verify your session.";
      return session;
    }

    if (session.status === "forbidden") {
      profileError.value =
        "The backend denied profile access. Your stored session was not cleared.";
      return session;
    }

    router.replace({ name: "Login", query: { redirect: "/account" } });
    return session;
  } catch (error) {
    profileError.value =
      error?.message || "Unable to verify your customer profile.";
    return null;
  } finally {
    profileLoading.value = false;
  }
};

/* STYLE STORIES */
const myStories = ref([]);
const storiesLoading = ref(false);
const storyModalOpen = ref(false);
const selectedProduct = ref(null);
const selectedOrder = ref(null);
const storySuccess = ref(false);
const storyError = ref("");
const selectedMediaFile = ref(null);
const uploadingMedia = ref(false);
const mediaError = ref("");
const submittingStory = ref(false);
const imageInput = ref(null);
const videoInput = ref(null);

const storyForm = ref({
  productId: null,
  rating: 0,
  story: "",
  occasion: "",
  mediaUrl: "",
  mediaType: "",
});

/* FETCH STORIES */
const fetchMyStories = () => {
  if (storiesRequest) return storiesRequest;

  storiesLoading.value = true;
  storiesError.value = "";
  const request = (async () => {
    try {
      myStories.value = await styleStoriesService.getMyStories();
    } catch (error) {
      storiesError.value =
        error?.message || "Unable to load your Style Stories.";
      if (error?.status === 401) {
        router.replace({ name: "Login", query: { redirect: "/account" } });
      }
    } finally {
      storiesLoading.value = false;
    }
  })();
  const trackedRequest = request.finally(() => {
    if (storiesRequest === trackedRequest) {
      storiesRequest = null;
    }
  });
  storiesRequest = trackedRequest;
  return trackedRequest;
};

/* PRODUCT HELPERS */
const getProductId = (item) => {
  return Number(
    item?.productId ?? item?.product?.id ?? item?.product?.productId ?? 0,
  );
};

const getProductName = (item) => {
  return (
    item?.product?.name ||
    item?.productName ||
    item?.name ||
    "MAAD Fashions Product"
  );
};

const getProductImage = (item) => {
  return (
    item?.product?.image ||
    item?.product?.imageUrl ||
    item?.image ||
    item?.imageUrl ||
    ""
  );
};

const getProductPrice = (item) => {
  const price = item?.price ?? item?.product?.price ?? item?.unitPrice ?? null;

  if (price === null || price === undefined || price === "") {
    return null;
  }

  const amount = Number(price);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
};

const getOrderItemName = (item) => {
  const name = item?.product?.name;
  if (typeof name === "string" && name.trim()) return name;

  const productId = Number(item?.productId ?? item?.product?.id);
  return Number.isSafeInteger(productId) && productId > 0
    ? `Product ${productId}`
    : "Product name unavailable";
};

const getOrderItemPrice = (item) => {
  const price = item?.price ?? item?.product?.price;
  if (price === null || price === undefined || price === "") return null;

  const amount = Number(price);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
};

/* CHECK STORY */
const hasStoryForProduct = (productId) => {
  if (!productId) return false;

  return myStories.value.some(
    (story) => Number(story.productId) === Number(productId),
  );
};

/* OPEN STORY MODAL */
const openStoryModal = (item, order = null) => {
  const productId = getProductId(item);

  if (!productId) {
    storyError.value =
      "Unable to identify this product. Please refresh your orders and try again.";
    return;
  }

  if (hasStoryForProduct(productId)) {
    return;
  }

  selectedProduct.value = item;
  selectedOrder.value = order;

  storyForm.value = {
    productId,
    rating: 0,
    story: "",
    occasion: "",
    mediaUrl: "",
    mediaType: "",
  };

  selectedMediaFile.value = null;
  storySuccess.value = false;
  storyError.value = "";
  mediaError.value = "";
  storyModalOpen.value = true;
  document.body.style.overflow = "hidden";
};

/* CLOSE MODAL */
const closeStoryModal = () => {
  if (submittingStory.value || uploadingMedia.value) {
    return;
  }

  storyModalOpen.value = false;
  selectedProduct.value = null;
  selectedOrder.value = null;
  selectedMediaFile.value = null;
  storySuccess.value = false;
  storyError.value = "";
  mediaError.value = "";

  storyForm.value = {
    productId: null,
    rating: 0,
    story: "",
    occasion: "",
    mediaUrl: "",
    mediaType: "",
  };

  document.body.style.overflow = "";
};

/* FILE VALIDATION */
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_VIDEO_SIZE = 50 * 1024 * 1024;

const imageTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

const videoTypes = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
];

/* IMAGE SELECT */
const handleImageSelect = async (event) => {
  const file = event.target.files?.[0];

  if (!file) return;

  mediaError.value = "";

  if (!imageTypes.includes(file.type)) {
    mediaError.value = "Please choose a JPG, PNG or WEBP image.";
    event.target.value = "";
    return;
  }

  if (file.size > MAX_IMAGE_SIZE) {
    mediaError.value = "Image must be smaller than 5 MB.";
    event.target.value = "";
    return;
  }

  selectedMediaFile.value = file;
  storyForm.value.mediaType = "IMAGE";

  await uploadMedia(file, "IMAGE");

  event.target.value = "";
};

/* VIDEO SELECT */
const handleVideoSelect = async (event) => {
  const file = event.target.files?.[0];

  if (!file) return;

  mediaError.value = "";

  if (!videoTypes.includes(file.type)) {
    mediaError.value = "Please choose an MP4, WEBM or supported video file.";
    event.target.value = "";
    return;
  }

  if (file.size > MAX_VIDEO_SIZE) {
    mediaError.value = "Video must be smaller than 50 MB.";
    event.target.value = "";
    return;
  }

  selectedMediaFile.value = file;
  storyForm.value.mediaType = "VIDEO";

  await uploadMedia(file, "VIDEO");

  event.target.value = "";
};

/* UPLOAD MEDIA */
const uploadMedia = async (file, mediaType) => {
  uploadingMedia.value = true;
  mediaError.value = "";
  storyForm.value.mediaUrl = "";

  try {
    const data = await styleStoriesService.uploadMedia(file, mediaType);
    storyForm.value.mediaUrl = data.url;
    storyForm.value.mediaType = mediaType;
  } catch (error) {
    console.error("Style Story media upload error");
    mediaError.value = error?.message || "Unable to upload your media.";
    selectedMediaFile.value = null;
    storyForm.value.mediaUrl = "";
    storyForm.value.mediaType = "";
    if (error?.status === 401) {
      router.replace({ name: "Login", query: { redirect: "/account" } });
    }
  } finally {
    uploadingMedia.value = false;
  }
};

/* REMOVE MEDIA */
const removeSelectedMedia = () => {
  selectedMediaFile.value = null;
  storyForm.value.mediaUrl = "";
  storyForm.value.mediaType = "";
  mediaError.value = "";
};

/* SUBMIT STORY */
const submitStyleStory = async () => {
  storyError.value = "";

  if (!storyForm.value.productId) {
    storyError.value =
      "Product information is missing. Please close and reopen the Style Story.";
    return;
  }

  if (!storyForm.value.rating) {
    storyError.value = "Please select a rating from 1 to 5.";
    return;
  }

  if (!storyForm.value.story.trim()) {
    storyError.value = "Please write a short Style Story.";
    return;
  }

  if (storyForm.value.story.trim().length < 5) {
    storyError.value = "Please write a little more about your experience.";
    return;
  }

  if (uploadingMedia.value) {
    storyError.value = "Please wait until your media finishes uploading.";
    return;
  }

  submittingStory.value = true;

  try {
    const payload = {
      productId: Number(storyForm.value.productId),
      rating: Number(storyForm.value.rating),
      story: storyForm.value.story.trim(),
      occasion: storyForm.value.occasion.trim() || undefined,
      mediaUrl: storyForm.value.mediaUrl || undefined,
      mediaType: storyForm.value.mediaType || undefined,
    };

    const data = await styleStoriesService.createStory(payload);

    /* UPDATE STORIES */
    if (data && data.id) {
      myStories.value.unshift(data);
    } else {
      await fetchMyStories();
    }

    storySuccess.value = true;
  } catch (error) {
    console.error("Style Story submit error");
    storyError.value = error?.message || "Unable to submit your Style Story.";
    if (error?.status === 401) {
      router.replace({ name: "Login", query: { redirect: "/account" } });
    }
  } finally {
    submittingStory.value = false;
  }
};

/* ORDERS */
const fetchMyOrders = () => {
  if (ordersRequest) return ordersRequest;

  ordersLoading.value = true;
  ordersError.value = "";
  const request = (async () => {
    try {
      orders.value = await ordersService.getMyOrders();
      await fetchMyStories();
    } catch (error) {
      console.error("Orders error");
      ordersError.value = error?.message || "Unable to load your orders.";
      if (error?.status === 401) {
        router.replace({
          name: "Login",
          query: { redirect: router.currentRoute.value.fullPath },
        });
      }
    } finally {
      ordersLoading.value = false;
    }
  })();
  const trackedRequest = request.finally(() => {
    if (ordersRequest === trackedRequest) {
      ordersRequest = null;
    }
  });
  ordersRequest = trackedRequest;
  return trackedRequest;
};

const fetchMyCustomOrders = () => {
  if (customOrdersRequest) return customOrdersRequest;

  customOrdersLoading.value = true;
  customOrdersError.value = "";
  const request = (async () => {
    try {
      customOrders.value = await customOrdersService.getMyCustomOrders();
    } catch (error) {
      console.error("Custom order history error");
      customOrdersError.value =
        error?.message || "Unable to load your custom orders.";
      if (error?.status === 401) {
        router.replace({ name: "Login", query: { redirect: "/account" } });
      }
    } finally {
      customOrdersLoading.value = false;
    }
  })();
  const trackedRequest = request.finally(() => {
    if (customOrdersRequest === trackedRequest) {
      customOrdersRequest = null;
    }
  });
  customOrdersRequest = trackedRequest;
  return trackedRequest;
};

/* FORMATTING */
const formatDate = (date) => {
  if (!date) return "";

  const parsedDate = new Date(date);
  if (Number.isNaN(parsedDate.getTime())) return "";

  return parsedDate.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatAmount = (amount) => {
  if (amount === null || amount === undefined || amount === "") return "—";
  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount)) return "—";

  return parsedAmount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const formatFileSize = (bytes) => {
  if (!bytes) return "0 KB";

  const mb = bytes / (1024 * 1024);

  if (mb >= 1) {
    return `${mb.toFixed(2)} MB`;
  }

  return `${Math.ceil(bytes / 1024)} KB`;
};

const formatStatus = (status) => {
  if (!status) return "Unknown";

  return status
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const statusClass = (status) => {
  switch (status) {
    case "DELIVERED":
      return "bg-green-100 text-green-700";
    case "CANCELLED":
      return "bg-red-100 text-red-700";
    case "SHIPPED":
      return "bg-blue-100 text-blue-700";
    case "PROCESSING":
      return "bg-yellow-100 text-yellow-700";
    case "CONFIRMED":
      return "bg-purple-100 text-purple-700";
    case "PENDING":
      return "bg-orange-100 text-orange-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
};

/* NAVIGATION */
const changeSection = (section) => {
  activeSection.value = section;

  if (section === "orders") {
    fetchMyOrders();
  } else if (section === "custom") {
    fetchMyCustomOrders();
  }
};

watch(
  () => props.initialSection,
  (section) => changeSection(section),
);

const menuClass = (section) => {
  return [
    "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition sm:gap-3 sm:px-4 sm:py-3 sm:text-sm",
    activeSection.value === section
      ? "bg-[#ad3d5b] text-white shadow-md shadow-[#ad3d5b]/20"
      : "text-[#302525] hover:bg-[#fff0f2]",
  ];
};

/* LOGOUT */
const logout = () => {
  authService.logout("customer");
  router.push("/");
};

/* INITIAL LOAD */
onMounted(async () => {
  const session = await refreshProfile();

  if (
    session?.status === "authenticated" &&
    authService.isAuthenticated("customer")
  ) {
    fetchMyOrders();
  }
});
</script>
