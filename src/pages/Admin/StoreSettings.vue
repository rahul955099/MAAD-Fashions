<template>
  <AdminLayout title="Store settings" :breadcrumbs="['Super Admin', 'Store settings']">
    <AdminState :loading="loading" :error="loadError" :retry="load">
      <form v-if="original" class="grid gap-4 pb-24 lg:grid-cols-3" novalidate @submit.prevent="askSave">
        <div class="grid gap-4 lg:col-span-2">
          <!-- Orders and store status first: the switches that matter most. -->
          <section class="panel" aria-labelledby="status-heading">
            <h3 id="status-heading" class="panel-title">Orders and store status</h3>
            <label class="switch-row">
              <span>
                <span class="block font-semibold">Accept new orders</span>
                <span class="block text-[10px] text-[#806d6d]">When off, checkout is refused by the server and customers see the message below.</span>
              </span>
              <input v-model="form.acceptingOrders" type="checkbox" class="toggle" />
            </label>
            <label v-if="!form.acceptingOrders" class="mt-2 grid gap-1">
              <span class="label">Message shown while orders are paused</span>
              <input v-model="form.ordersPausedMessage" type="text" maxlength="300" :placeholder="defaultPausedMessage" class="field-box" />
            </label>
            <label class="switch-row mt-3">
              <span>
                <span class="block font-semibold">Temporarily closed</span>
                <span class="block text-[10px] text-[#806d6d]">Shows a closed notice on the storefront. Use "Accept new orders" to stop checkout.</span>
              </span>
              <input v-model="form.temporarilyClosed" type="checkbox" class="toggle" />
            </label>
            <label v-if="form.temporarilyClosed" class="mt-2 grid gap-1">
              <span class="label">Closed notice</span>
              <input v-model="form.closureMessage" type="text" maxlength="300" placeholder="e.g. Closed for Sankranti, back on 16 January" class="field-box" />
            </label>
          </section>

          <section class="panel" aria-labelledby="profile-heading">
            <h3 id="profile-heading" class="panel-title">Store profile</h3>
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="grid gap-1"><span class="label">Store name</span><input v-model="form.storeName" type="text" maxlength="100" class="field-box" /></label>
              <div class="grid gap-1">
                <span class="label">Logo</span>
                <div class="flex flex-wrap items-center gap-2">
                  <img v-if="form.logoUrl" :src="form.logoUrl" alt="Store logo" class="h-10 w-10 rounded-lg border border-[#ead9d8] object-contain" />
                  <label class="btn-outline cursor-pointer">
                    {{ uploading ? "Uploading…" : form.logoUrl ? "Replace" : "Upload" }}
                    <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :disabled="uploading" @change="uploadLogo" />
                  </label>
                  <button v-if="form.logoUrl" type="button" class="btn-outline" @click="form.logoUrl = ''">Remove</button>
                </div>
              </div>
              <label class="grid gap-1 sm:col-span-2"><span class="label">Description</span><textarea v-model="form.storeDescription" rows="3" maxlength="1000" class="field-box"></textarea></label>
            </div>
          </section>

          <section class="panel" aria-labelledby="contact-heading">
            <h3 id="contact-heading" class="panel-title">Contact and address</h3>
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="grid gap-1"><span class="label">Contact email</span><input v-model="form.contactEmail" type="email" maxlength="254" autocomplete="off" class="field-box" /></label>
              <label class="grid gap-1"><span class="label">Contact phone</span><input v-model="form.contactPhone" type="tel" maxlength="20" placeholder="+91 …" class="field-box" /></label>
              <label class="grid gap-1 sm:col-span-2"><span class="label">Address line 1</span><input v-model="form.addressLine1" type="text" maxlength="200" class="field-box" /></label>
              <label class="grid gap-1 sm:col-span-2"><span class="label">Address line 2</span><input v-model="form.addressLine2" type="text" maxlength="200" class="field-box" /></label>
              <label class="grid gap-1"><span class="label">City</span><input v-model="form.city" type="text" maxlength="80" class="field-box" /></label>
              <label class="grid gap-1"><span class="label">State</span><input v-model="form.state" type="text" maxlength="80" class="field-box" /></label>
              <label class="grid gap-1"><span class="label">PIN code</span><input v-model="form.pinCode" type="text" inputmode="numeric" maxlength="6" class="field-box" /></label>
              <label class="grid gap-1"><span class="label">Country</span><input v-model="form.country" type="text" maxlength="80" class="field-box" /></label>
            </div>
          </section>

          <section class="panel" aria-labelledby="hours-heading">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 id="hours-heading" class="panel-title mb-0">Business hours <span class="font-normal text-[#9a8588]">(India time)</span></h3>
              <label class="flex items-center gap-2 text-xs">
                <input v-model="form.businessHoursEnabled" type="checkbox" class="h-4 w-4 accent-[#9b4056]" />
                Show business hours
              </label>
            </div>
            <div v-if="form.businessHoursEnabled" class="mt-3 grid gap-2">
              <div v-for="day in WEEK_DAYS" :key="day" class="grid grid-cols-[3rem_1fr] items-center gap-2 text-xs sm:grid-cols-[4rem_7rem_1fr]">
                <span class="font-semibold">{{ dayNames[day] }}</span>
                <label class="flex items-center gap-1.5">
                  <input v-model="form.businessHours[day].closed" type="checkbox" class="h-4 w-4 accent-[#9b4056]" />
                  Closed
                </label>
                <div v-if="!form.businessHours[day].closed" class="col-span-2 flex items-center gap-1.5 sm:col-span-1">
                  <input v-model="form.businessHours[day].open" type="time" :aria-label="`${dayNames[day]} opens`" class="field-box py-1.5" />
                  <span>to</span>
                  <input v-model="form.businessHours[day].close" type="time" :aria-label="`${dayNames[day]} closes`" class="field-box py-1.5" />
                </div>
              </div>
            </div>
            <p v-else class="mt-2 text-[11px] text-[#806d6d]">No business hours are shown.</p>
          </section>
        </div>

        <aside class="grid content-start gap-4">
          <section class="panel" aria-labelledby="policy-heading">
            <h3 id="policy-heading" class="panel-title">Store policies</h3>
            <dl class="grid gap-2 text-xs">
              <div><dt class="label">Payment</dt><dd>Cash on Delivery only. {{ policies.onlinePayments }}</dd></div>
              <div><dt class="label">Delivery charge</dt><dd>{{ policies.deliveryCharge?.configured ? "Configured" : "Not configured." }} {{ policies.deliveryCharge?.note }}</dd></div>
              <div><dt class="label">Customer cancellation</dt><dd>Allowed while the order is {{ (policies.customerCancellableStatuses ?? []).map((s) => humanizeCode(s).toLowerCase()).join(" or ") }}.</dd></div>
              <div><dt class="label">Low-stock alert</dt><dd>Default {{ policies.defaultLowStockThreshold }} units; set per product in Inventory.</dd></div>
              <div><dt class="label">Time zone</dt><dd>{{ policies.timezone }}</dd></div>
            </dl>
            <p class="mt-2 text-[10px] text-[#9a8588]">These rules are fixed in the system and cannot be changed here.</p>
          </section>
          <section class="panel text-[11px] text-[#806d6d]">
            Last changed {{ original.updatedAt ? formatDateTime(original.updatedAt) : "never" }}<span v-if="original.updatedBy"> by {{ original.updatedBy.name }}</span>.
            Every change is recorded in the Activity log.
          </section>
        </aside>

        <!-- Sticky save bar -->
        <div class="fixed inset-x-0 bottom-0 z-20 border-t border-[#ead9d8] bg-white/95 px-4 py-3 backdrop-blur lg:left-64">
          <div class="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p class="text-xs" :class="formError ? 'text-red-700' : notice ? 'text-emerald-700' : 'text-[#806d6d]'" role="status">
              {{ formError || notice || (dirty ? "You have unsaved changes." : "No unsaved changes.") }}
            </p>
            <div class="flex gap-2">
              <button type="button" class="btn-outline flex-1 sm:flex-none" :disabled="!dirty || saving" @click="discard">Discard</button>
              <button type="submit" class="btn-primary flex-1 sm:flex-none" :disabled="!dirty || saving || uploading">{{ saving ? "Saving…" : "Save settings" }}</button>
            </div>
          </div>
        </div>
      </form>
    </AdminState>

    <AdminConfirm
      :open="confirmPause"
      title="Stop accepting orders?"
      message="Customers will not be able to place new orders until you turn this back on. Existing orders are not affected."
      confirm-label="Pause orders"
      danger
      :busy="saving"
      @confirm="save"
      @cancel="confirmPause = false"
    />
  </AdminLayout>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import AdminConfirm from "../../components/admin/AdminConfirm.vue";
import { ApiError } from "../../services/api.js";
import { adminProductsService } from "../../services/adminProducts.js";
import { WEEK_DAYS, buildSettingsPayload, storeOpsService } from "../../services/storeOps.js";
import { formatDateTime, humanizeCode } from "../../admin/format.js";

const dayNames = { MON: "Mon", TUE: "Tue", WED: "Wed", THU: "Thu", FRI: "Fri", SAT: "Sat", SUN: "Sun" };
const defaultPausedMessage = "We are not accepting new orders right now. Please check back soon.";

const original = ref(null);
const policies = ref({});
const form = reactive({});
const loading = ref(false);
const loadError = ref("");
const saving = ref(false);
const uploading = ref(false);
const formError = ref("");
const notice = ref("");
const confirmPause = ref(false);

const message = (err, fallback) => (err instanceof ApiError ? err.serverMessage : err?.message || fallback);

function defaultWeek() {
  return Object.fromEntries(
    WEEK_DAYS.map((day) => [day, { closed: day === "SUN", open: "10:00", close: "20:00" }]),
  );
}

function fill(settings) {
  const hours = settings.businessHours?.days;
  Object.assign(form, {
    storeName: settings.storeName ?? "",
    storeDescription: settings.storeDescription ?? "",
    logoUrl: settings.logoUrl ?? "",
    contactEmail: settings.contactEmail ?? "",
    contactPhone: settings.contactPhone ?? "",
    addressLine1: settings.addressLine1 ?? "",
    addressLine2: settings.addressLine2 ?? "",
    city: settings.city ?? "",
    state: settings.state ?? "",
    pinCode: settings.pinCode ?? "",
    country: settings.country ?? "",
    temporarilyClosed: settings.temporarilyClosed,
    closureMessage: settings.closureMessage ?? "",
    acceptingOrders: settings.acceptingOrders,
    ordersPausedMessage: settings.ordersPausedMessage ?? "",
    businessHoursEnabled: Boolean(hours),
    businessHours: hours
      ? Object.fromEntries(
          WEEK_DAYS.map((day) => [day, { closed: hours[day].closed, open: hours[day].open ?? "10:00", close: hours[day].close ?? "20:00" }]),
        )
      : defaultWeek(),
  });
}

async function load() {
  loading.value = true;
  loadError.value = "";
  try {
    const result = await storeOpsService.getSettings();
    original.value = result.settings;
    policies.value = result.policies;
    fill(result.settings);
  } catch (err) {
    loadError.value = message(err, "Could not load store settings.");
  } finally {
    loading.value = false;
  }
}

const changes = computed(() => {
  if (!original.value) return { body: {} };
  try {
    return { body: buildSettingsPayload(form, original.value) };
  } catch (err) {
    return { body: null, error: err.message };
  }
});
const dirty = computed(() => changes.value.body === null || Object.keys(changes.value.body).length > 0);

function discard() {
  fill(original.value);
  formError.value = "";
  notice.value = "";
}

async function uploadLogo(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  formError.value = "";
  uploading.value = true;
  try {
    form.logoUrl = (await adminProductsService.uploadProductImage(file)).url;
  } catch (err) {
    formError.value = message(err, "Could not upload the logo.");
  } finally {
    uploading.value = false;
  }
}

function askSave() {
  formError.value = "";
  notice.value = "";
  if (changes.value.error) {
    formError.value = changes.value.error;
    return;
  }
  if (changes.value.body?.acceptingOrders === false) {
    confirmPause.value = true;
    return;
  }
  save();
}

async function save() {
  const body = changes.value.body;
  if (!body || !Object.keys(body).length) return;
  saving.value = true;
  try {
    const result = await storeOpsService.updateSettings(body);
    original.value = result.settings;
    fill(result.settings);
    notice.value = "Settings saved.";
    confirmPause.value = false;
  } catch (err) {
    formError.value = message(err, "Could not save the settings.");
    confirmPause.value = false;
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
@reference "../../index.css";
.panel {
  @apply rounded-2xl border border-[#ead9d8] bg-white p-4 shadow-sm;
}
.panel-title {
  @apply mb-3 text-sm font-semibold;
}
.label {
  @apply text-[10px] font-semibold uppercase tracking-wider text-[#9a8588];
}
.field-box {
  @apply w-full min-w-0 rounded-xl border border-[#ead9d8] bg-[#fffaf8] px-3 py-2.5 text-sm outline-none focus:border-[#9b4056];
}
.switch-row {
  @apply flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#ead9d8] p-3 text-xs;
}
.toggle {
  @apply h-5 w-5 shrink-0 accent-[#9b4056];
}
.btn-primary {
  @apply rounded-full bg-[#9b4056] px-4 py-2 text-xs font-semibold text-white hover:bg-[#84354a] disabled:opacity-50;
}
.btn-outline {
  @apply rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-center text-xs font-semibold text-[#65575a] hover:text-[#9b4056] disabled:opacity-50;
}
</style>
