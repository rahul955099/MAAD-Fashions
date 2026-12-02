import { api } from "./api.js";
import { authService } from "./auth.js";
import { getVerifiedAuthOptions } from "./authRequestOptions.js";

const PHONE_PATTERN = /^(\+?[0-9][0-9 -]{5,18})?$/;

/**
 * Validates profile changes. Only name and phone can be edited; email,
 * password and role are never sent from this form.
 */
export function buildProfileUpdate(form) {
  const name = typeof form?.name === "string" ? form.name.trim() : "";
  const phone = typeof form?.phone === "string" ? form.phone.trim() : "";

  if (!name || name.length > 100) {
    throw new Error("Name must be between 1 and 100 characters.");
  }
  if (phone.length > 20 || !PHONE_PATTERN.test(phone)) {
    throw new Error("Enter a valid phone number, or leave it empty.");
  }

  return { name, phone };
}

export function createProfileService({
  apiClient = api,
  authentication = authService,
} = {}) {
  let pendingUpdate = null;

  function updateProfile(form) {
    const payload = buildProfileUpdate(form);
    if (pendingUpdate) {
      return pendingUpdate;
    }

    const request = Promise.resolve().then(async () => {
      const user = await apiClient.patch(
        "/auth/me",
        payload,
        await getVerifiedAuthOptions("customer", authentication),
      );
      if (!user || typeof user !== "object" || !Number.isSafeInteger(user.id)) {
        throw new TypeError("The profile update was not confirmed.");
      }
      // Refresh the cached session so the navbar and checkout see the change.
      await authentication.restoreSession("customer", { force: true });
      return user;
    });

    const tracked = request.finally(() => {
      if (pendingUpdate === tracked) pendingUpdate = null;
    });
    pendingUpdate = tracked;
    return tracked;
  }

  return { updateProfile };
}

export const profileService = createProfileService();
