<template>
  <AdminLayout title="Categories" :breadcrumbs="['Store', 'Categories']">
    <p class="mb-3 rounded-xl border border-[#ead9d8] bg-white px-3 py-2 text-[11px] leading-5 text-[#65575a]">
      These are the store's four product categories. You can change how each one is shown (display name, Telugu name,
      description, image, order) and hide it from the storefront. The category name stored on products and the page
      address cannot change, so existing products and links keep working. Hiding a category keeps its products and their
      own pages; it only removes the category from the menu, home page and footer.
    </p>

    <form class="mb-3 grid gap-2 rounded-2xl border border-[#ead9d8] bg-white p-3 sm:grid-cols-4" @submit.prevent="apply(1)">
      <input v-model.trim="filters.search" type="search" maxlength="100" placeholder="Search categories" aria-label="Search categories" class="field sm:col-span-2" />
      <select v-model="filters.status" aria-label="Status" class="field">
        <option value="all">Shown and hidden</option>
        <option value="active">Shown on storefront</option>
        <option value="inactive">Hidden</option>
      </select>
      <select v-model="filters.sort" aria-label="Sort" class="field">
        <option value="order">Display order</option>
        <option value="name">Name</option>
        <option value="products">Most products</option>
      </select>
      <div class="flex gap-2 sm:col-span-4 sm:justify-end">
        <button type="submit" class="btn-primary flex-1 sm:flex-none">Apply</button>
        <button type="button" class="btn-outline" @click="reset">Reset</button>
      </div>
    </form>

    <AdminState :loading="loading" :error="error" :retry="() => apply(page.page)" :empty="!page.items.length" empty-text="No categories match these filters.">
      <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Categories">
        <li v-for="c in page.items" :key="c.id" class="flex flex-col overflow-hidden rounded-2xl border border-[#ead9d8] bg-white shadow-sm">
          <div class="relative aspect-[16/9] bg-[#f7efef]">
            <img v-if="c.imageUrl" :src="c.imageUrl" :alt="c.displayName" class="h-full w-full object-cover" loading="lazy" />
            <span v-else class="absolute inset-0 flex items-center justify-center text-[10px] text-[#9a8588]">No image</span>
            <span class="badge absolute left-2 top-2" :class="c.isActive ? 'bg-emerald-50 text-emerald-800' : 'bg-gray-100 text-gray-700'">
              {{ c.isActive ? "Shown" : "Hidden" }}
            </span>
          </div>
          <div class="flex flex-1 flex-col p-3 text-xs">
            <p class="text-sm font-semibold">{{ c.displayName }}</p>
            <p v-if="c.teluguName" class="text-[#65575a]" lang="te">{{ c.teluguName }}</p>
            <p class="mt-1 text-[10px] text-[#9a8588]">Stored as "{{ c.name }}" · /{{ c.slug }} · order {{ c.displayOrder }}</p>
            <p class="mt-1 line-clamp-2 text-[#806d6d]">{{ c.description || "No description" }}</p>
            <p class="mt-2 text-[11px]">
              <strong>{{ c.productCount }}</strong> products
              <span class="text-[#9a8588]">({{ c.activeProductCount }} active)</span>
            </p>
            <div class="mt-auto grid grid-cols-2 gap-2 pt-3">
              <button type="button" class="btn-primary" @click="openEdit(c)">Edit</button>
              <button type="button" class="btn-outline" @click="askToggle(c)">{{ c.isActive ? "Hide" : "Show" }}</button>
            </div>
          </div>
        </li>
      </ul>
      <AdminPagination :page="page.page" :total-pages="page.totalPages" :total="page.total" :disabled="loading" @change="apply" />
    </AdminState>
    <p v-if="notice" class="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800" role="status">{{ notice }}</p>

    <AdminModal :open="Boolean(editing)" :title="editing ? `Edit ${editing.displayName}` : 'Edit category'" wide @close="closeEdit">
      <form v-if="editing" class="grid gap-3 text-xs sm:grid-cols-2" @submit.prevent="save">
        <p class="rounded-lg bg-[#fffaf8] px-3 py-2 sm:col-span-2">
          Stored name <strong>{{ editing.name }}</strong> and page address <strong>/{{ editing.slug }}</strong> are fixed.
        </p>
        <label class="grid gap-1">
          <span class="font-semibold">Display name</span>
          <input v-model="form.displayName" type="text" maxlength="60" required class="field-box" />
        </label>
        <label class="grid gap-1">
          <span class="font-semibold">Telugu name <span class="font-normal text-[#9a8588]">(optional)</span></span>
          <input v-model="form.teluguName" type="text" maxlength="60" lang="te" placeholder="తెలుగు పేరు" class="field-box" />
        </label>
        <label class="grid gap-1 sm:col-span-2">
          <span class="font-semibold">Description <span class="font-normal text-[#9a8588]">(optional)</span></span>
          <textarea v-model="form.description" rows="3" maxlength="500" class="field-box"></textarea>
        </label>
        <div class="grid gap-1 sm:col-span-2">
          <span class="font-semibold">Image <span class="font-normal text-[#9a8588]">(optional)</span></span>
          <div class="flex flex-wrap items-center gap-3">
            <img v-if="form.imageUrl" :src="form.imageUrl" alt="" class="h-16 w-28 rounded-lg object-cover" />
            <label class="btn-outline cursor-pointer">
              {{ uploading ? "Uploading…" : form.imageUrl ? "Replace image" : "Upload image" }}
              <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :disabled="uploading" @change="upload" />
            </label>
            <button v-if="form.imageUrl" type="button" class="btn-outline" @click="form.imageUrl = ''; form.imagePublicId = ''">Remove</button>
          </div>
        </div>
        <label class="grid gap-1">
          <span class="font-semibold">Display order</span>
          <input v-model="form.displayOrder" type="number" min="0" max="999" step="1" required class="field-box" />
        </label>
        <label class="flex items-center gap-2 self-end py-2">
          <input v-model="form.isActive" type="checkbox" class="h-4 w-4 accent-[#9b4056]" />
          <span class="font-semibold">Show on storefront</span>
        </label>
        <p v-if="!form.isActive && editing.isActive" class="rounded-lg bg-amber-50 px-3 py-2 text-amber-800 sm:col-span-2">
          Saving will hide this category from the menu, home page and footer. Its {{ editing.productCount }} products stay in the database.
        </p>
        <p v-if="formError" class="rounded-lg bg-red-50 px-3 py-2 text-red-700 sm:col-span-2" role="alert">{{ formError }}</p>
        <div class="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn-outline" :disabled="saving" @click="closeEdit">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="saving || uploading">{{ saving ? "Saving…" : "Save changes" }}</button>
        </div>
      </form>
    </AdminModal>

    <AdminConfirm
      :open="Boolean(toggling)"
      :title="toggling?.isActive ? 'Hide category?' : 'Show category?'"
      :message="toggling ? (toggling.isActive
        ? `${toggling.displayName} will disappear from the menu, home page and footer. Its ${toggling.productCount} products are kept and their own pages still open.`
        : `${toggling.displayName} will appear on the storefront again.`) : ''"
      :confirm-label="toggling?.isActive ? 'Hide' : 'Show'"
      :danger="Boolean(toggling?.isActive)"
      :busy="saving"
      :error="toggleError"
      @confirm="confirmToggle"
      @cancel="toggling = null"
    />
  </AdminLayout>
</template>

<script setup>
import { onMounted, reactive, ref } from "vue";
import AdminLayout from "../../components/admin/AdminLayout.vue";
import AdminState from "../../components/admin/AdminState.vue";
import AdminModal from "../../components/admin/AdminModal.vue";
import AdminConfirm from "../../components/admin/AdminConfirm.vue";
import AdminPagination from "../../components/admin/AdminPagination.vue";
import { ApiError } from "../../services/api.js";
import { adminProductsService } from "../../services/adminProducts.js";
import { buildCategoryPayload, storeOpsService } from "../../services/storeOps.js";

const emptyFilters = () => ({ search: "", status: "all", sort: "order" });
const filters = reactive(emptyFilters());
const page = reactive({ items: [], page: 1, totalPages: 0, total: 0 });
const loading = ref(false);
const error = ref("");
const notice = ref("");

const editing = ref(null);
const form = reactive({});
const formError = ref("");
const saving = ref(false);
const uploading = ref(false);
const toggling = ref(null);
const toggleError = ref("");

const message = (err, fallback) => (err instanceof ApiError ? err.serverMessage : err?.message || fallback);

async function apply(pageNumber = 1) {
  loading.value = true;
  error.value = "";
  try {
    Object.assign(page, await storeOpsService.listCategories({ ...filters, page: pageNumber, limit: 20 }));
  } catch (err) {
    error.value = message(err, "Could not load categories.");
  } finally {
    loading.value = false;
  }
}

function reset() {
  Object.assign(filters, emptyFilters());
  apply(1);
}

function openEdit(category) {
  editing.value = category;
  Object.assign(form, {
    displayName: category.displayName,
    teluguName: category.teluguName ?? "",
    description: category.description ?? "",
    imageUrl: category.imageUrl ?? "",
    imagePublicId: category.imagePublicId ?? "",
    displayOrder: category.displayOrder,
    isActive: category.isActive,
  });
  formError.value = "";
  notice.value = "";
}

function closeEdit() {
  if (!saving.value) editing.value = null;
}

async function upload(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  formError.value = "";
  uploading.value = true;
  try {
    const result = await adminProductsService.uploadProductImage(file);
    form.imageUrl = result.url;
    form.imagePublicId = result.publicId ?? "";
  } catch (err) {
    formError.value = message(err, "Could not upload the image.");
  } finally {
    uploading.value = false;
  }
}

async function save() {
  formError.value = "";
  let body;
  try {
    body = buildCategoryPayload(form, editing.value);
  } catch (err) {
    formError.value = err.message;
    return;
  }
  if (!Object.keys(body).length) {
    editing.value = null;
    return;
  }
  saving.value = true;
  try {
    const updated = await storeOpsService.updateCategory(editing.value.id, body);
    notice.value = `${updated.displayName} saved.`;
    saving.value = false;
    editing.value = null;
    await apply(page.page);
  } catch (err) {
    formError.value = message(err, "Could not save the category.");
  } finally {
    saving.value = false;
  }
}

function askToggle(category) {
  toggling.value = category;
  toggleError.value = "";
  notice.value = "";
}

async function confirmToggle() {
  saving.value = true;
  toggleError.value = "";
  try {
    const updated = await storeOpsService.updateCategory(toggling.value.id, { isActive: !toggling.value.isActive });
    notice.value = `${updated.displayName} is now ${updated.isActive ? "shown on" : "hidden from"} the storefront.`;
    toggling.value = null;
    await apply(page.page);
  } catch (err) {
    toggleError.value = message(err, "Could not change the category.");
  } finally {
    saving.value = false;
  }
}

onMounted(() => apply(1));
</script>

<style scoped>
@reference "../../index.css";
.field {
  @apply min-w-0 rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-xs outline-none focus:border-[#9b4056];
}
.field-box {
  @apply w-full rounded-xl border border-[#ead9d8] bg-[#fffaf8] px-3 py-2.5 text-sm outline-none focus:border-[#9b4056];
}
.btn-primary {
  @apply rounded-full bg-[#9b4056] px-4 py-2 text-center text-xs font-semibold text-white hover:bg-[#84354a] disabled:opacity-50;
}
.btn-outline {
  @apply rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-center text-xs font-semibold text-[#65575a] hover:text-[#9b4056] disabled:opacity-50;
}
.badge {
  @apply inline-block rounded-full px-2 py-0.5 text-[10px] font-bold;
}
</style>
