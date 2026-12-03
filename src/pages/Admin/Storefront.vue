<template>
  <AdminLayout title="Storefront content" :breadcrumbs="['Content', 'Storefront']">
    <p class="mb-2 text-xs text-[#806d6d]">
      Manage the homepage carousel, large collection banners and exhibition stalls.
    </p>
    <nav class="mb-2 flex flex-wrap gap-2 text-[11px]" aria-label="Storefront sections">
      <button type="button" class="rounded-full border border-[#ead9d8] bg-white px-3 py-1.5 font-semibold text-[#9b4056]" @click="scrollToSection('stall-management')">Stalls</button>
      <button type="button" class="rounded-full border border-[#ead9d8] bg-white px-3 py-1.5 font-semibold text-[#9b4056]" @click="scrollToSection('carousel-management')">Carousel</button>
      <button type="button" class="rounded-full border border-[#ead9d8] bg-white px-3 py-1.5 font-semibold text-[#9b4056]" @click="scrollToSection('large-collection-management')">Large collections</button>
    </nav>
        <!-- STALL MANAGEMENT -->
        <section
          id="stall-management"
          class="mt-8 scroll-mt-24 rounded-2xl border border-[#ead9d8] bg-white p-6"
        >
          <div
            class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
          >
            <div>
              <p class="text-[10px] font-bold tracking-[0.3em] text-[#9b4056]">
                STALL MANAGEMENT
              </p>

              <h3 class="mt-2 font-serif text-2xl font-semibold">
                Weekly Stall
              </h3>

              <p class="mt-1 text-sm text-[#806d6d]">
                Manage the stall displayed on your website.
              </p>
            </div>

            <button
              type="button"
              @click="openNewStall"
              class="rounded-full bg-[#9b4056] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#84354a]"
            >
              + Add Stall
            </button>
          </div>

          <!-- STALL ERROR -->
          <div
            v-if="stallError"
            class="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600"
          >
            <div class="flex items-center justify-between gap-3">
              <span>{{ stallError }}</span>

              <button type="button" @click="stallError = ''" class="text-lg">
                ×
              </button>
            </div>
          </div>

          <!-- STALL FORM -->
          <div
            v-if="showStallForm"
            class="mt-6 rounded-2xl border border-[#ead9d8] bg-[#fffaf8] p-5"
          >
            <div class="flex items-center justify-between">
              <div>
                <h4 class="font-semibold">
                  {{ stallForm.id ? "Edit Stall" : "Add Stall" }}
                </h4>

                <p class="mt-1 text-xs text-[#806d6d]">
                  This information will appear on the storefront.
                </p>
              </div>

              <button
                type="button"
                @click="closeStallForm"
                class="flex h-8 w-8 items-center justify-center rounded-full bg-white text-lg text-[#806d6d] hover:bg-[#f8e6ea]"
              >
                ×
              </button>
            </div>

            <form
              class="mt-5 grid gap-4 sm:grid-cols-2"
              @submit.prevent="saveStall"
            >
              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Day
                </label>

                <input
                  v-model="stallForm.date"
                  type="text"
                  placeholder="SATURDAY"
                  required
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Full Date
                </label>

                <input
                  v-model="stallForm.fullDate"
                  type="text"
                  placeholder="20 September 2026"
                  required
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Time
                </label>

                <input
                  v-model="stallForm.time"
                  type="text"
                  placeholder="10:00 AM – 6:00 PM"
                  required
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Location
                </label>

                <input
                  v-model="stallForm.location"
                  type="text"
                  placeholder="Kukatpally, Hyderabad"
                  required
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <label
                class="flex cursor-pointer items-center gap-3 sm:col-span-2"
              >
                <input
                  v-model="stallForm.isActive"
                  type="checkbox"
                  class="h-4 w-4 accent-[#9b4056]"
                />

                <span class="text-sm font-medium text-[#65575a]">
                  Show this stall on the website
                </span>
              </label>

              <div class="flex gap-3 sm:col-span-2">
                <button
                  type="submit"
                  :disabled="stallSaving"
                  class="rounded-full bg-[#9b4056] px-6 py-3 text-xs font-semibold text-white transition hover:bg-[#84354a] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {{
                    stallSaving
                      ? "Saving..."
                      : stallForm.id
                        ? "Update Stall"
                        : "Create Stall"
                  }}
                </button>

                <button
                  type="button"
                  @click="closeStallForm"
                  class="rounded-full border border-[#ead9d8] bg-white px-6 py-3 text-xs font-semibold text-[#65575a] hover:bg-[#fff4f5]"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>

          <!-- STALL LOADING -->
          <div
            v-if="stallLoading"
            class="mt-6 rounded-xl bg-[#fffaf8] p-6 text-center text-sm text-[#806d6d]"
          >
            Loading stalls...
          </div>

          <!-- NO STALL -->
          <div
            v-else-if="stalls.length === 0"
            class="mt-6 rounded-2xl border border-dashed border-[#ead9d8] p-8 text-center"
          >
            <div class="text-3xl">◷</div>

            <p class="mt-3 text-sm font-semibold">No stalls planned</p>

            <p class="mt-1 text-xs text-[#806d6d]">
              Add a stall when you have a weekly event planned.
            </p>
          </div>

          <!-- STALL LIST -->
          <div v-else class="mt-6 space-y-3">
            <div
              v-for="stall in stalls"
              :key="stall.id"
              class="flex flex-col gap-4 rounded-2xl border border-[#ead9d8] p-5 transition hover:border-[#d8a9b4] hover:bg-[#fffaf8] md:flex-row md:items-center md:justify-between"
            >
              <div class="flex items-center gap-4">
                <div
                  class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#f7e5e9] text-xl text-[#9b4056]"
                >
                  ◷
                </div>

                <div>
                  <div class="flex flex-wrap items-center gap-2">
                    <h4 class="font-semibold">
                      {{ stall.date }}
                    </h4>

                    <span
                      v-if="stall.isActive"
                      class="rounded-full bg-green-50 px-2.5 py-1 text-[10px] font-semibold text-green-700"
                    >
                      Active
                    </span>

                    <span
                      v-else
                      class="rounded-full bg-gray-100 px-2.5 py-1 text-[10px] font-semibold text-gray-600"
                    >
                      Hidden
                    </span>
                  </div>

                  <p class="mt-1 text-sm text-[#806d6d]">
                    {{ stall.fullDate }} · {{ stall.time }}
                  </p>

                  <p class="mt-1 text-xs text-[#9a8588]">
                    {{ stall.location }}
                  </p>
                </div>
              </div>

              <div class="flex flex-wrap gap-2">
                <button
                  type="button"
                  @click="toggleStall(stall)"
                  class="rounded-full border border-[#ead9d8] bg-white px-4 py-2 text-xs font-semibold text-[#65575a] hover:border-[#b83259] hover:text-[#9b4056]"
                >
                  {{ stall.isActive ? "Hide" : "Show" }}
                </button>

                <button
                  type="button"
                  @click="editStall(stall)"
                  class="rounded-full border border-[#ead9d8] bg-white px-4 py-2 text-xs font-semibold text-[#65575a] hover:border-[#b83259] hover:text-[#9b4056]"
                >
                  Edit
                </button>

                <button
                  type="button"
                  @click="deleteStall(stall.id)"
                  class="rounded-full border border-red-100 bg-red-50 px-4 py-2 text-xs font-semibold text-red-600 hover:bg-red-100"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- CAROUSEL MANAGEMENT -->
        <section
          id="carousel-management"
          class="mt-8 scroll-mt-24 rounded-2xl border border-[#ead9d8] bg-white p-6"
        >
          <div
            class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
          >
            <div>
              <p class="text-[10px] font-bold tracking-[0.3em] text-[#9b4056]">
                HOMEPAGE CAROUSEL
              </p>

              <h3 class="mt-2 font-serif text-2xl font-semibold">
                Carousel Images
              </h3>

              <p class="mt-1 text-sm text-[#806d6d]">
                Upload and manage the images shown in the homepage carousel.
              </p>
            </div>

            <button
              type="button"
              @click="openNewCarousel"
              class="rounded-full bg-[#9b4056] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#84354a]"
            >
              + Add Image
            </button>
          </div>

          <div
            v-if="carouselError"
            class="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600"
          >
            <div class="flex items-center justify-between gap-3">
              <span>{{ carouselError }}</span>

              <button type="button" @click="carouselError = ''" class="text-lg">
                ×
              </button>
            </div>
          </div>

          <div
            v-if="showCarouselForm"
            class="mt-6 rounded-2xl border border-[#ead9d8] bg-[#fffaf8] p-5"
          >
            <div class="flex items-center justify-between">
              <div>
                <h4 class="font-semibold">
                  {{
                    carouselForm.id
                      ? "Edit Carousel Image"
                      : "Add Carousel Image"
                  }}
                </h4>

                <p class="mt-1 text-xs text-[#806d6d]">
                  Upload an image directly to Cloudinary.
                </p>
              </div>

              <button
                type="button"
                @click="closeCarouselForm"
                class="flex h-8 w-8 items-center justify-center rounded-full bg-white text-lg text-[#806d6d] hover:bg-[#f8e6ea]"
              >
                ×
              </button>
            </div>

            <form
              class="mt-5 grid gap-4 sm:grid-cols-2"
              @submit.prevent="saveCarouselImage"
            >
              <div class="sm:col-span-2">
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Carousel Image
                </label>

                <div
                  class="relative rounded-2xl border-2 border-dashed border-[#ead9d8] bg-white p-5 text-center transition hover:border-[#b83259]"
                >
                  <input
                    ref="carouselFileInput"
                    type="file"
                    accept="image/*"
                    class="hidden"
                    @change="handleCarouselFile"
                  />

                  <button
                    type="button"
                    @click="openCarouselFilePicker"
                    class="mx-auto flex w-full flex-col items-center"
                  >
                    <div
                      class="flex h-14 w-14 items-center justify-center rounded-full bg-[#fff0f3] text-2xl text-[#9b4056]"
                    >
                      ↑
                    </div>

                    <p class="mt-3 text-sm font-semibold text-[#302525]">
                      {{
                        selectedCarouselFile
                          ? selectedCarouselFile.name
                          : carouselForm.id
                            ? "Choose a new image"
                            : "Choose carousel image"
                      }}
                    </p>

                    <p class="mt-1 text-xs text-[#806d6d]">
                      JPG, JPEG, PNG, WEBP • Maximum 5 MB
                    </p>
                  </button>
                </div>
              </div>

              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Alt Text
                </label>

                <input
                  v-model="carouselForm.altText"
                  type="text"
                  placeholder="MAAD Fashions collection"
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Display Order
                </label>

                <input
                  v-model.number="carouselForm.sortOrder"
                  type="number"
                  min="0"
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <label
                class="flex cursor-pointer items-center gap-3 sm:col-span-2"
              >
                <input
                  v-model="carouselForm.isActive"
                  type="checkbox"
                  class="h-4 w-4 accent-[#9b4056]"
                />

                <span class="text-sm font-medium text-[#65575a]">
                  Show this image on the homepage
                </span>
              </label>

              <div
                v-if="carouselUploadPreview || carouselForm.url"
                class="overflow-hidden rounded-2xl border border-[#ead9d8] bg-white sm:col-span-2"
              >
                <img
                  :src="carouselUploadPreview || carouselForm.url"
                  :alt="carouselForm.altText || 'Carousel preview'"
                  class="h-52 w-full object-cover"
                  @error="carouselPreviewError = true"
                  @load="carouselPreviewError = false"
                />

                <p
                  v-if="carouselPreviewError"
                  class="border-t border-[#ead9d8] px-4 py-3 text-xs text-red-500"
                >
                  Image preview could not be loaded.
                </p>
              </div>

              <div class="flex gap-3 sm:col-span-2">
                <button
                  type="submit"
                  :disabled="carouselSaving || carouselUploading"
                  class="rounded-full bg-[#9b4056] px-6 py-3 text-xs font-semibold text-white transition hover:bg-[#84354a] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {{
                    carouselUploading
                      ? "Uploading..."
                      : carouselSaving
                        ? "Saving..."
                        : carouselForm.id
                          ? "Update Image"
                          : "Upload Image"
                  }}
                </button>

                <button
                  type="button"
                  @click="closeCarouselForm"
                  class="rounded-full border border-[#ead9d8] bg-white px-6 py-3 text-xs font-semibold text-[#65575a] hover:bg-[#fff4f5]"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>

          <div
            v-if="carouselLoading"
            class="mt-6 rounded-xl bg-[#fffaf8] p-6 text-center text-sm text-[#806d6d]"
          >
            Loading carousel images...
          </div>

          <div
            v-else-if="carouselImages.length === 0"
            class="mt-6 rounded-2xl border border-dashed border-[#ead9d8] p-8 text-center"
          >
            <div class="text-3xl">▧</div>

            <p class="mt-3 text-sm font-semibold">No carousel images</p>

            <p class="mt-1 text-xs text-[#806d6d]">
              Add images to display them on the homepage.
            </p>
          </div>

          <div v-else class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <div
              v-for="image in carouselImages"
              :key="image.id"
              class="overflow-hidden rounded-2xl border border-[#ead9d8] bg-white transition hover:-translate-y-1 hover:shadow-md"
            >
              <div class="relative">
                <img
                  :src="image.url"
                  :alt="image.altText || 'Carousel image'"
                  class="h-44 w-full object-cover"
                />

                <span
                  class="absolute left-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-semibold"
                  :class="
                    image.isActive
                      ? 'bg-green-50 text-green-700'
                      : 'bg-white/90 text-gray-600'
                  "
                >
                  {{ image.isActive ? "Active" : "Hidden" }}
                </span>

                <span
                  class="absolute right-3 top-3 flex h-7 min-w-7 items-center justify-center rounded-full bg-[#302525]/80 px-2 text-[10px] font-bold text-white"
                >
                  #{{ image.sortOrder }}
                </span>
              </div>

              <div class="p-4">
                <p class="truncate text-xs text-[#806d6d]">
                  {{ image.altText || "No alt text" }}
                </p>

                <div class="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    @click="toggleCarouselImage(image)"
                    class="rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-[11px] font-semibold text-[#65575a] hover:border-[#b83259] hover:text-[#9b4056]"
                  >
                    {{ image.isActive ? "Hide" : "Show" }}
                  </button>

                  <button
                    type="button"
                    @click="editCarouselImage(image)"
                    class="rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-[11px] font-semibold text-[#65575a] hover:border-[#b83259] hover:text-[#9b4056]"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    @click="deleteCarouselImage(image.id)"
                    class="rounded-full border border-red-100 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-600 hover:bg-red-100"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- LARGE COLLECTION MANAGEMENT -->
        <section
          id="large-collection-management"
          class="mt-8 scroll-mt-24 rounded-2xl border border-[#ead9d8] bg-white p-6"
        >
          <div
            class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
          >
            <div>
              <p class="text-[10px] font-bold tracking-[0.3em] text-[#9b4056]">
                HOMEPAGE EDITORIAL
              </p>

              <h3 class="mt-2 font-serif text-2xl font-semibold">
                Large Collection Images
              </h3>

              <p class="mt-1 text-sm text-[#806d6d]">
                Manage the large editorial images and content shown on the
                homepage.
              </p>
            </div>

            <button
              type="button"
              @click="openNewLargeCollection"
              class="rounded-full bg-[#9b4056] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#84354a]"
            >
              + Add Image
            </button>
          </div>

          <!-- ERROR -->
          <div
            v-if="largeCollectionError"
            class="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600"
          >
            <div class="flex items-center justify-between gap-3">
              <span>{{ largeCollectionError }}</span>

              <button
                type="button"
                @click="largeCollectionError = ''"
                class="text-lg"
              >
                ×
              </button>
            </div>
          </div>

          <!-- FORM -->
          <div
            v-if="showLargeCollectionForm"
            class="mt-6 rounded-2xl border border-[#ead9d8] bg-[#fffaf8] p-5"
          >
            <div class="flex items-center justify-between">
              <div>
                <h4 class="font-semibold">
                  {{
                    largeCollectionForm.id
                      ? "Edit Large Collection"
                      : "Add Large Collection"
                  }}
                </h4>

                <p class="mt-1 text-xs text-[#806d6d]">
                  Add the image and editorial text for the homepage.
                </p>
              </div>

              <button
                type="button"
                @click="closeLargeCollectionForm"
                class="flex h-8 w-8 items-center justify-center rounded-full bg-white text-lg text-[#806d6d] hover:bg-[#f8e6ea]"
              >
                ×
              </button>
            </div>

            <form
              class="mt-5 grid gap-4 sm:grid-cols-2"
              @submit.prevent="saveLargeCollectionImage"
            >
              <!-- IMAGE -->
              <div class="sm:col-span-2">
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Large Image
                </label>

                <div
                  class="relative rounded-2xl border-2 border-dashed border-[#ead9d8] bg-white p-5 text-center transition hover:border-[#b83259]"
                >
                  <input
                    ref="largeCollectionFileInput"
                    type="file"
                    accept="image/*"
                    class="hidden"
                    @change="handleLargeCollectionFile"
                  />

                  <button
                    type="button"
                    @click="openLargeCollectionFilePicker"
                    class="mx-auto flex w-full flex-col items-center"
                  >
                    <div
                      class="flex h-14 w-14 items-center justify-center rounded-full bg-[#fff0f3] text-2xl text-[#9b4056]"
                    >
                      ↑
                    </div>

                    <p class="mt-3 text-sm font-semibold text-[#302525]">
                      {{
                        selectedLargeCollectionFile
                          ? selectedLargeCollectionFile.name
                          : largeCollectionForm.id
                            ? "Choose a new image"
                            : "Choose large collection image"
                      }}
                    </p>

                    <p class="mt-1 text-xs text-[#806d6d]">
                      JPG, JPEG, PNG, WEBP • Maximum 5 MB
                    </p>
                  </button>
                </div>
              </div>

              <!-- EYEBROW -->
              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Eyebrow
                </label>

                <input
                  v-model="largeCollectionForm.eyebrow"
                  type="text"
                  placeholder="NEW COLLECTION"
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <!-- TITLE -->
              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Title
                </label>

                <input
                  v-model="largeCollectionForm.title"
                  type="text"
                  placeholder="The Festive Edit"
                  required
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <!-- SUBTITLE -->
              <div class="sm:col-span-2">
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Subtitle
                </label>

                <textarea
                  v-model="largeCollectionForm.subtitle"
                  rows="3"
                  placeholder="A celebration of timeless silhouettes..."
                  class="w-full resize-none rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                ></textarea>
              </div>

              <!-- ALT TEXT -->
              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Alt Text
                </label>

                <input
                  v-model="largeCollectionForm.altText"
                  type="text"
                  placeholder="MAAD Fashions collection"
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <!-- LINK -->
              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Link
                </label>

                <input
                  v-model="largeCollectionForm.link"
                  type="text"
                  placeholder="/dresses"
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <!-- DISPLAY ORDER -->
              <div>
                <label
                  class="mb-1.5 block text-xs font-semibold text-[#65575a]"
                >
                  Display Order
                </label>

                <input
                  v-model.number="largeCollectionForm.sortOrder"
                  type="number"
                  min="0"
                  class="w-full rounded-xl border border-[#ead9d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b83259]"
                />
              </div>

              <!-- ACTIVE -->
              <label
                class="flex cursor-pointer items-center gap-3 sm:col-span-2"
              >
                <input
                  v-model="largeCollectionForm.isActive"
                  type="checkbox"
                  class="h-4 w-4 accent-[#9b4056]"
                />

                <span class="text-sm font-medium text-[#65575a]">
                  Show this image on the homepage
                </span>
              </label>

              <!-- PREVIEW -->
              <div
                v-if="largeCollectionUploadPreview || largeCollectionForm.url"
                class="overflow-hidden rounded-2xl border border-[#ead9d8] bg-white sm:col-span-2"
              >
                <img
                  :src="largeCollectionUploadPreview || largeCollectionForm.url"
                  :alt="
                    largeCollectionForm.altText || 'Large collection preview'
                  "
                  class="h-64 w-full object-cover"
                  @error="largeCollectionPreviewError = true"
                  @load="largeCollectionPreviewError = false"
                />

                <p
                  v-if="largeCollectionPreviewError"
                  class="border-t border-[#ead9d8] px-4 py-3 text-xs text-red-500"
                >
                  Image preview could not be loaded.
                </p>
              </div>

              <!-- BUTTONS -->
              <div class="flex gap-3 sm:col-span-2">
                <button
                  type="submit"
                  :disabled="largeCollectionSaving || largeCollectionUploading"
                  class="rounded-full bg-[#9b4056] px-6 py-3 text-xs font-semibold text-white transition hover:bg-[#84354a] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {{
                    largeCollectionUploading
                      ? "Uploading..."
                      : largeCollectionSaving
                        ? "Saving..."
                        : largeCollectionForm.id
                          ? "Update Image"
                          : "Upload Image"
                  }}
                </button>

                <button
                  type="button"
                  @click="closeLargeCollectionForm"
                  class="rounded-full border border-[#ead9d8] bg-white px-6 py-3 text-xs font-semibold text-[#65575a] hover:bg-[#fff4f5]"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>

          <!-- LOADING -->
          <div
            v-if="largeCollectionLoading"
            class="mt-6 rounded-xl bg-[#fffaf8] p-6 text-center text-sm text-[#806d6d]"
          >
            Loading large collection images...
          </div>

          <!-- EMPTY -->
          <div
            v-else-if="largeCollectionImages.length === 0"
            class="mt-6 rounded-2xl border border-dashed border-[#ead9d8] p-8 text-center"
          >
            <div class="text-3xl">▤</div>

            <p class="mt-3 text-sm font-semibold">No large collection images</p>

            <p class="mt-1 text-xs text-[#806d6d]">
              Add images to display the editorial section on the homepage.
            </p>
          </div>

          <!-- LIST -->
          <div v-else class="mt-6 grid gap-4 sm:grid-cols-2">
            <div
              v-for="image in largeCollectionImages"
              :key="image.id"
              class="overflow-hidden rounded-2xl border border-[#ead9d8] bg-white transition hover:-translate-y-1 hover:shadow-md"
            >
              <div class="relative">
                <img
                  :src="image.url"
                  :alt="
                    image.altText || image.title || 'Large collection image'
                  "
                  class="h-56 w-full object-cover"
                />

                <span
                  class="absolute left-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-semibold"
                  :class="
                    image.isActive
                      ? 'bg-green-50 text-green-700'
                      : 'bg-white/90 text-gray-600'
                  "
                >
                  {{ image.isActive ? "Active" : "Hidden" }}
                </span>

                <span
                  class="absolute right-3 top-3 flex h-7 min-w-7 items-center justify-center rounded-full bg-[#302525]/80 px-2 text-[10px] font-bold text-white"
                >
                  #{{ image.sortOrder }}
                </span>
              </div>

              <div class="p-4">
                <p
                  v-if="image.eyebrow"
                  class="text-[10px] font-bold tracking-[0.2em] text-[#9b4056]"
                >
                  {{ image.eyebrow }}
                </p>

                <h4 class="mt-2 font-serif text-xl font-semibold">
                  {{ image.title }}
                </h4>

                <p
                  v-if="image.subtitle"
                  class="mt-2 line-clamp-2 text-xs leading-5 text-[#806d6d]"
                >
                  {{ image.subtitle }}
                </p>

                <div class="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    @click="toggleLargeCollectionImage(image)"
                    class="rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-[11px] font-semibold text-[#65575a] hover:border-[#b83259] hover:text-[#9b4056]"
                  >
                    {{ image.isActive ? "Hide" : "Show" }}
                  </button>

                  <button
                    type="button"
                    @click="editLargeCollectionImage(image)"
                    class="rounded-full border border-[#ead9d8] bg-white px-3 py-2 text-[11px] font-semibold text-[#65575a] hover:border-[#b83259] hover:text-[#9b4056]"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    @click="deleteLargeCollectionImage(image.id)"
                    class="rounded-full border border-red-100 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-600 hover:bg-red-100"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
  </AdminLayout>
</template>

<script setup>
import AdminLayout from "../../components/admin/AdminLayout.vue";
import { onMounted, ref } from "vue";
import { authService } from "../../services/auth.js";
import { adminPortalService } from "../../services/adminPortal.js";
import { API_BASE_URL } from "../../services/api.js";

/* API */
const API_URL = API_BASE_URL;

/* UI STATE */

/* ADMIN */

/* STATS */

/* ORDER SUMMARY */

/* RECENT ORDERS */

/* STALL MANAGEMENT */
const stalls = ref([]);
const stallLoading = ref(false);
const stallSaving = ref(false);
const stallError = ref("");
const showStallForm = ref(false);

const emptyStallForm = () => ({
  id: null,
  date: "",
  fullDate: "",
  time: "",
  location: "",
  isActive: true,
});

const stallForm = ref(emptyStallForm());

/* CAROUSEL MANAGEMENT */
const carouselImages = ref([]);
const carouselLoading = ref(false);
const carouselSaving = ref(false);
const carouselUploading = ref(false);
const carouselError = ref("");
const showCarouselForm = ref(false);
const carouselPreviewError = ref(false);
const selectedCarouselFile = ref(null);
const carouselFileInput = ref(null);
const carouselUploadPreview = ref("");

const emptyCarouselForm = () => ({
  id: null,
  url: "",
  altText: "",
  sortOrder: 0,
  isActive: true,
});

const carouselForm = ref(emptyCarouselForm());

/* LARGE COLLECTION MANAGEMENT */
const largeCollectionImages = ref([]);
const largeCollectionLoading = ref(false);
const largeCollectionSaving = ref(false);
const largeCollectionUploading = ref(false);
const largeCollectionError = ref("");
const showLargeCollectionForm = ref(false);
const largeCollectionPreviewError = ref(false);
const selectedLargeCollectionFile = ref(null);
const largeCollectionFileInput = ref(null);
const largeCollectionUploadPreview = ref("");

const emptyLargeCollectionForm = () => ({
  id: null,
  url: "",
  eyebrow: "",
  title: "",
  subtitle: "",
  altText: "",
  link: "",
  sortOrder: 0,
  isActive: true,
});

const largeCollectionForm = ref(emptyLargeCollectionForm());

/* TOKEN */
const getToken = () => {
  return authService.getToken("admin");
};

/* ADMIN NAME */

/* ADMIN INITIAL */

/* SALES FORMAT */

/* FETCH JSON */
const fetchJson = async (url, options = {}) => {
  let path = String(url);
  try {
    const resolved = new URL(url, "http://maad.local");
    path = `${resolved.pathname}${resolved.search}`;
  } catch {
    path = String(url);
  }
  const method = String(options.method || "GET").toUpperCase();
  let body;
  if (options.body !== undefined) {
    if (typeof options.body === "string") {
      try {
        body = JSON.parse(options.body);
      } catch {
        body = options.body;
      }
    } else {
      body = options.body;
    }
  }
  return adminPortalService.request(method, path, body);
};

/* SCROLL TO SECTION */
const scrollToSection = (id) => {
  setTimeout(() => {
    document.getElementById(id)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, 100);
};

/* FETCH DASHBOARD */

/* FETCH RECENT ORDERS */

/* FETCH STALLS */
const fetchStalls = async () => {
  stallLoading.value = true;
  stallError.value = "";

  try {
    stalls.value = await adminPortalService.listStalls();
  } catch (error) {
    console.error("Stalls error");

    stallError.value = error?.message || "Unable to load stalls.";
  } finally {
    stallLoading.value = false;
  }
};

/* OPEN NEW STALL */
const openNewStall = () => {
  stallError.value = "";
  stallForm.value = emptyStallForm();
  showStallForm.value = true;

  scrollToSection("stall-management");
};

/* CLOSE STALL FORM */
const closeStallForm = () => {
  showStallForm.value = false;
  stallError.value = "";
  stallForm.value = emptyStallForm();
};

/* EDIT STALL */
const editStall = (stall) => {
  stallError.value = "";

  stallForm.value = {
    id: stall.id,
    date: stall.date || "",
    fullDate: stall.fullDate || "",
    time: stall.time || "",
    location: stall.location || "",
    isActive: Boolean(stall.isActive),
  };

  showStallForm.value = true;

  scrollToSection("stall-management");
};

/* SAVE STALL */
const saveStall = async () => {
  stallSaving.value = true;
  stallError.value = "";

  try {
    const payload = {
      date: stallForm.value.date.trim(),
      fullDate: stallForm.value.fullDate.trim(),
      time: stallForm.value.time.trim(),
      location: stallForm.value.location.trim(),
      isActive: Boolean(stallForm.value.isActive),
    };

    if (
      !payload.date ||
      !payload.fullDate ||
      !payload.time ||
      !payload.location
    ) {
      throw new Error("Date, full date, time and location are required.");
    }

    if (stallForm.value.id) {
      await fetchJson(`${API_URL}/stalls/${stallForm.value.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    } else {
      await fetchJson(`${API_URL}/stalls`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }

    closeStallForm();
    await fetchStalls();
  } catch (error) {
    console.error("Save stall error");

    stallError.value = error?.message || "Unable to save stall.";
  } finally {
    stallSaving.value = false;
  }
};

/* TOGGLE STALL */
const toggleStall = async (stall) => {
  stallError.value = "";

  try {
    await fetchJson(`${API_URL}/stalls/${stall.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        isActive: !stall.isActive,
      }),
    });

    await fetchStalls();
  } catch (error) {
    console.error("Toggle stall error");

    stallError.value = error?.message || "Unable to update stall.";
  }
};

/* DELETE STALL */
const deleteStall = async (id) => {
  if (!window.confirm("Delete this stall?")) {
    return;
  }

  stallError.value = "";

  try {
    await fetchJson(`${API_URL}/stalls/${id}`, {
      method: "DELETE",
    });

    await fetchStalls();
  } catch (error) {
    console.error("Delete stall error");

    stallError.value = error?.message || "Unable to delete stall.";
  }
};

/* FETCH CAROUSEL */
const fetchCarouselImages = async () => {
  carouselLoading.value = true;
  carouselError.value = "";

  try {
    carouselImages.value = await adminPortalService.listCarousel();
  } catch (error) {
    console.error("Carousel error");

    carouselError.value = error?.message || "Unable to load carousel images.";
  } finally {
    carouselLoading.value = false;
  }
};

/* OPEN CAROUSEL FILE PICKER */
const openCarouselFilePicker = () => {
  carouselFileInput.value?.click();
};

/* HANDLE CAROUSEL FILE */
const handleCarouselFile = (event) => {
  const file = event.target.files?.[0];

  if (!file) {
    return;
  }

  carouselError.value = "";
  carouselPreviewError.value = false;

  if (!file.type.startsWith("image/")) {
    carouselError.value = "Only image files are allowed.";
    event.target.value = "";
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    carouselError.value = "Image size must be less than 5 MB.";
    event.target.value = "";
    return;
  }

  selectedCarouselFile.value = file;

  if (carouselUploadPreview.value) {
    URL.revokeObjectURL(carouselUploadPreview.value);
  }

  carouselUploadPreview.value = URL.createObjectURL(file);
};

/* OPEN NEW CAROUSEL */
const openNewCarousel = () => {
  carouselError.value = "";
  carouselPreviewError.value = false;
  selectedCarouselFile.value = null;

  if (carouselUploadPreview.value) {
    URL.revokeObjectURL(carouselUploadPreview.value);
  }

  carouselUploadPreview.value = "";
  carouselForm.value = emptyCarouselForm();

  if (carouselFileInput.value) {
    carouselFileInput.value.value = "";
  }

  showCarouselForm.value = true;

  scrollToSection("carousel-management");
};

/* CLOSE CAROUSEL FORM */
const closeCarouselForm = () => {
  showCarouselForm.value = false;
  carouselError.value = "";
  carouselPreviewError.value = false;
  selectedCarouselFile.value = null;

  if (carouselUploadPreview.value) {
    URL.revokeObjectURL(carouselUploadPreview.value);
  }

  carouselUploadPreview.value = "";

  if (carouselFileInput.value) {
    carouselFileInput.value.value = "";
  }

  carouselForm.value = emptyCarouselForm();
};

/* EDIT CAROUSEL */
const editCarouselImage = (image) => {
  carouselError.value = "";
  carouselPreviewError.value = false;
  selectedCarouselFile.value = null;

  if (carouselUploadPreview.value) {
    URL.revokeObjectURL(carouselUploadPreview.value);
  }

  carouselUploadPreview.value = "";

  if (carouselFileInput.value) {
    carouselFileInput.value.value = "";
  }

  carouselForm.value = {
    id: image.id,
    url: image.url || "",
    altText: image.altText || "",
    sortOrder: Number(image.sortOrder ?? 0),
    isActive: Boolean(image.isActive),
  };

  showCarouselForm.value = true;

  scrollToSection("carousel-management");
};

/* SAVE CAROUSEL */
const saveCarouselImage = async () => {
  carouselSaving.value = true;
  carouselError.value = "";

  try {
    const token = getToken();

    if (!token) {
      throw new Error("Admin login required.");
    }

    if (carouselForm.value.id) {
      const payload = {
        url: carouselForm.value.url.trim(),
        altText: carouselForm.value.altText.trim() || null,
        sortOrder: Number(carouselForm.value.sortOrder ?? 0),
        isActive: Boolean(carouselForm.value.isActive),
      };

      if (!payload.url) {
        throw new Error("Image URL is required.");
      }

      await fetchJson(`${API_URL}/carousel/${carouselForm.value.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });

      closeCarouselForm();
      await fetchCarouselImages();
      return;
    }

    if (!selectedCarouselFile.value) {
      throw new Error("Please select a carousel image.");
    }

    carouselUploading.value = true;

    await adminPortalService.uploadCarousel(
      selectedCarouselFile.value,
      carouselForm.value,
    );

    closeCarouselForm();
    await fetchCarouselImages();
  } catch (error) {
    console.error("Save carousel error");

    carouselError.value = error?.message || "Unable to save carousel image.";
  } finally {
    carouselSaving.value = false;
    carouselUploading.value = false;
  }
};

/* TOGGLE CAROUSEL */
const toggleCarouselImage = async (image) => {
  carouselError.value = "";

  try {
    await fetchJson(`${API_URL}/carousel/${image.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        isActive: !image.isActive,
      }),
    });

    await fetchCarouselImages();
  } catch (error) {
    console.error("Toggle carousel error");

    carouselError.value = error?.message || "Unable to update carousel image.";
  }
};

/* DELETE CAROUSEL */
const deleteCarouselImage = async (id) => {
  if (!window.confirm("Delete this carousel image?")) {
    return;
  }

  carouselError.value = "";

  try {
    await fetchJson(`${API_URL}/carousel/${id}`, {
      method: "DELETE",
    });

    await fetchCarouselImages();
  } catch (error) {
    console.error("Delete carousel error");

    carouselError.value = error?.message || "Unable to delete carousel image.";
  }
};

/* FETCH LARGE COLLECTION */
const fetchLargeCollectionImages = async () => {
  largeCollectionLoading.value = true;
  largeCollectionError.value = "";

  try {
    largeCollectionImages.value =
      await adminPortalService.listLargeCollections();
  } catch (error) {
    console.error("Large collection error");

    largeCollectionError.value =
      error?.message || "Unable to load large collection images.";
  } finally {
    largeCollectionLoading.value = false;
  }
};

/* OPEN LARGE COLLECTION FILE PICKER */
const openLargeCollectionFilePicker = () => {
  largeCollectionFileInput.value?.click();
};

/* HANDLE LARGE COLLECTION FILE */
const handleLargeCollectionFile = (event) => {
  const file = event.target.files?.[0];

  if (!file) {
    return;
  }

  largeCollectionError.value = "";
  largeCollectionPreviewError.value = false;

  if (!file.type.startsWith("image/")) {
    largeCollectionError.value = "Only image files are allowed.";
    event.target.value = "";
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    largeCollectionError.value = "Image size must be less than 5 MB.";
    event.target.value = "";
    return;
  }

  selectedLargeCollectionFile.value = file;

  if (largeCollectionUploadPreview.value) {
    URL.revokeObjectURL(largeCollectionUploadPreview.value);
  }

  largeCollectionUploadPreview.value = URL.createObjectURL(file);
};

/* OPEN NEW LARGE COLLECTION */
const openNewLargeCollection = () => {
  largeCollectionError.value = "";
  largeCollectionPreviewError.value = false;
  selectedLargeCollectionFile.value = null;

  if (largeCollectionUploadPreview.value) {
    URL.revokeObjectURL(largeCollectionUploadPreview.value);
  }

  largeCollectionUploadPreview.value = "";
  largeCollectionForm.value = emptyLargeCollectionForm();

  if (largeCollectionFileInput.value) {
    largeCollectionFileInput.value.value = "";
  }

  showLargeCollectionForm.value = true;

  scrollToSection("large-collection-management");
};

/* CLOSE LARGE COLLECTION FORM */
const closeLargeCollectionForm = () => {
  showLargeCollectionForm.value = false;
  largeCollectionError.value = "";
  largeCollectionPreviewError.value = false;
  selectedLargeCollectionFile.value = null;

  if (largeCollectionUploadPreview.value) {
    URL.revokeObjectURL(largeCollectionUploadPreview.value);
  }

  largeCollectionUploadPreview.value = "";

  if (largeCollectionFileInput.value) {
    largeCollectionFileInput.value.value = "";
  }

  largeCollectionForm.value = emptyLargeCollectionForm();
};

/* EDIT LARGE COLLECTION */
const editLargeCollectionImage = (image) => {
  largeCollectionError.value = "";
  largeCollectionPreviewError.value = false;
  selectedLargeCollectionFile.value = null;

  if (largeCollectionUploadPreview.value) {
    URL.revokeObjectURL(largeCollectionUploadPreview.value);
  }

  largeCollectionUploadPreview.value = "";

  if (largeCollectionFileInput.value) {
    largeCollectionFileInput.value.value = "";
  }

  largeCollectionForm.value = {
    id: image.id,
    url: image.url || "",
    eyebrow: image.eyebrow || "",
    title: image.title || "",
    subtitle: image.subtitle || "",
    altText: image.altText || "",
    link: image.link || "",
    sortOrder: Number(image.sortOrder ?? 0),
    isActive: Boolean(image.isActive),
  };

  showLargeCollectionForm.value = true;

  scrollToSection("large-collection-management");
};

/* SAVE LARGE COLLECTION */
const saveLargeCollectionImage = async () => {
  largeCollectionSaving.value = true;
  largeCollectionError.value = "";

  try {
    const token = getToken();

    if (!token) {
      throw new Error("Admin login required.");
    }

    if (!largeCollectionForm.value.title.trim()) {
      throw new Error("Title is required.");
    }

    if (largeCollectionForm.value.id) {
      const payload = {
        url: largeCollectionForm.value.url.trim(),
        eyebrow: largeCollectionForm.value.eyebrow.trim() || null,
        title: largeCollectionForm.value.title.trim(),
        subtitle: largeCollectionForm.value.subtitle.trim() || null,
        altText: largeCollectionForm.value.altText.trim() || null,
        link: largeCollectionForm.value.link.trim() || null,
        sortOrder: Number(largeCollectionForm.value.sortOrder ?? 0),
        isActive: Boolean(largeCollectionForm.value.isActive),
      };

      if (!payload.url) {
        throw new Error("Image URL is required.");
      }

      await fetchJson(
        `${API_URL}/large-collections/${largeCollectionForm.value.id}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
      );

      closeLargeCollectionForm();
      await fetchLargeCollectionImages();
      return;
    }

    if (!selectedLargeCollectionFile.value) {
      throw new Error("Please select a large collection image.");
    }

    largeCollectionUploading.value = true;

    await adminPortalService.uploadLargeCollection(
      selectedLargeCollectionFile.value,
      largeCollectionForm.value,
    );

    closeLargeCollectionForm();
    await fetchLargeCollectionImages();
  } catch (error) {
    console.error("Save large collection error");

    largeCollectionError.value =
      error?.message || "Unable to save large collection image.";
  } finally {
    largeCollectionSaving.value = false;
    largeCollectionUploading.value = false;
  }
};

/* TOGGLE LARGE COLLECTION */
const toggleLargeCollectionImage = async (image) => {
  largeCollectionError.value = "";

  try {
    await fetchJson(`${API_URL}/large-collections/${image.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        isActive: !image.isActive,
      }),
    });

    await fetchLargeCollectionImages();
  } catch (error) {
    console.error("Toggle large collection error");

    largeCollectionError.value =
      error?.message || "Unable to update large collection image.";
  }
};

/* DELETE LARGE COLLECTION */
const deleteLargeCollectionImage = async (id) => {
  if (!window.confirm("Delete this large collection image?")) {
    return;
  }

  largeCollectionError.value = "";

  try {
    await fetchJson(`${API_URL}/large-collections/${id}`, {
      method: "DELETE",
    });

    await fetchLargeCollectionImages();
  } catch (error) {
    console.error("Delete large collection error");

    largeCollectionError.value =
      error?.message || "Unable to delete large collection image.";
  }
};

/* REFRESH */
const refreshDashboard = async () => {
  await Promise.all([
    fetchStalls(),
    fetchCarouselImages(),
    fetchLargeCollectionImages(),
  ]);
};

/* CUSTOMER INITIAL */

/* AMOUNT FORMAT */

/* ORDER STATUS TEXT */

/* ORDER STATUS STYLE */

/* FIRST PRODUCT IN ORDER */

/* CUSTOMER NAME */

/* ORDER LINK */

/* LOGOUT */

/* PAGE LOAD */
// The route guard has already verified the admin session and permission.
onMounted(refreshDashboard);
</script>
