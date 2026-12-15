// Customer account features: saved addresses, password change and the
// e-mailed password reset. Every request goes to the real API; the backend
// enforces ownership and validation again.
import { api } from "./api.js";
import { authService } from "./auth.js";
import { getVerifiedAuthOptions } from "./authRequestOptions.js";

export const MAX_ADDRESSES = 10;
const PHONE_PATTERN = /^(?:\+91[ -]?|0)?[6-9]\d{9}$/;
const PIN_PATTERN = /^[1-9]\d{5}$/;
const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;
const RESET_TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

/**
 * Phone and PIN checks shared by saved addresses and checkout (the API
 * applies the same rules). Returns { phone, pincode } messages, "" when valid
 * or empty (required-field checks are done by the form).
 */
export function deliveryContactErrors({ phone, pincode } = {}) {
  const p = text(phone);
  const pin = text(pincode);
  return {
    phone: p && !PHONE_PATTERN.test(p) ? "Enter a valid 10-digit mobile number." : "",
    pincode: pin && !PIN_PATTERN.test(pin) ? "Enter a valid 6-digit PIN code." : "",
  };
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

/** Validates an address form; returns the payload the API accepts. */
export function buildAddressPayload(form, { partial = false } = {}) {
  const payload = {
    label: text(form?.label) || null,
    fullName: text(form?.fullName),
    phone: text(form?.phone),
    address: text(form?.address),
    city: text(form?.city),
    state: text(form?.state),
    postalCode: text(form?.postalCode),
  };

  const required = [
    ["fullName", "Full name", 100],
    ["address", "Address", 300],
    ["city", "City", 100],
    ["state", "State", 100],
  ];
  for (const [key, label, max] of required) {
    if (!payload[key] || payload[key].length > max) {
      throw new Error(`${label} is required (up to ${max} characters).`);
    }
  }
  if (payload.label && payload.label.length > 30) {
    throw new Error("Label must be 30 characters or fewer.");
  }
  if (!PHONE_PATTERN.test(payload.phone)) {
    throw new Error("Enter a valid 10-digit mobile number.");
  }
  if (!PIN_PATTERN.test(payload.postalCode)) {
    throw new Error("Enter a valid 6-digit PIN code.");
  }
  if (!partial && form?.isDefault === true) payload.isDefault = true;
  return payload;
}

/** Staff passwords (the Super Admin claim): at least 10 characters. */
export function validateStaffPassword(password, confirm) {
  if (typeof password !== "string" || password.length < 10 || password.length > 72) {
    return "Password must be 10 to 72 characters.";
  }
  return validateNewPassword(password, confirm);
}

export function validateNewPassword(password, confirm) {
  if (typeof password !== "string" || password.length < 8 || password.length > 72) {
    return "Password must be 8 to 72 characters.";
  }
  if (!PASSWORD_PATTERN.test(password)) {
    return "Password must include uppercase, lowercase and a number.";
  }
  if (confirm !== undefined && password !== confirm) {
    return "The two passwords do not match.";
  }
  return "";
}

/** Reads the one-time token from a reset link (`#token=...`). */
export function readResetToken(hash) {
  const match = /(?:^#|&)token=([^&]+)/.exec(String(hash ?? ""));
  const token = match ? decodeURIComponent(match[1]) : "";
  return RESET_TOKEN_PATTERN.test(token) ? token : "";
}

export function createAccountService({
  apiClient = api,
  authentication = authService,
} = {}) {
  const auth = () => getVerifiedAuthOptions("customer", authentication);

  async function listAddresses() {
    const list = await apiClient.get("/account/addresses", await auth());
    if (!Array.isArray(list)) {
      throw new TypeError("The addresses endpoint did not return a list.");
    }
    return list;
  }

  async function createAddress(form) {
    return apiClient.post("/account/addresses", buildAddressPayload(form), await auth());
  }

  async function updateAddress(id, form) {
    const payload = buildAddressPayload(form, { partial: true });
    return apiClient.patch(`/account/addresses/${Number(id)}`, payload, await auth());
  }

  async function makeDefault(id) {
    return apiClient.patch(
      `/account/addresses/${Number(id)}`,
      { isDefault: true },
      await auth(),
    );
  }

  async function removeAddress(id) {
    return apiClient.delete(`/account/addresses/${Number(id)}`, await auth());
  }

  async function changePassword(currentPassword, newPassword) {
    const error = validateNewPassword(newPassword);
    if (error) throw new Error(error);
    const result = await apiClient.post(
      "/auth/change-password",
      { currentPassword, newPassword },
      await auth(),
    );
    // Other sessions end; keep this one signed in with the new token.
    if (result?.accessToken) {
      authentication.replaceToken("customer", result.accessToken);
    }
    return result;
  }

  async function requestPasswordReset(email) {
    const normalized = text(email).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new Error("Enter a valid email address.");
    }
    return apiClient.post("/auth/forgot-password", { email: normalized });
  }

  async function resetPassword(token, newPassword) {
    if (!RESET_TOKEN_PATTERN.test(String(token))) {
      throw new Error("This reset link is invalid. Please request a new one.");
    }
    const error = validateNewPassword(newPassword);
    if (error) throw new Error(error);
    return apiClient.post("/auth/reset-password", { token, newPassword });
  }

  /** Whether the server has an open Super Admin claim for this account. */
  async function superAdminClaimStatus() {
    const status = await apiClient.get("/auth/super-admin-setup/claim", await auth());
    if (!status || typeof status.open !== "boolean") {
      throw new TypeError("The claim status endpoint did not return a valid answer.");
    }
    return status;
  }

  /**
   * Turns this signed-in customer account into the Super Admin account. The
   * server ends every session of the account, so this one is cleared too and
   * the owner signs in again on the admin panel with the new password.
   */
  async function claimSuperAdmin({
    currentPassword,
    newPassword,
    confirmation,
    confirmAccountConversion,
  } = {}) {
    if (typeof currentPassword !== "string" || !currentPassword) {
      throw new Error("Enter your current password.");
    }
    const error = validateStaffPassword(newPassword, confirmation);
    if (error) throw new Error(error);
    if (newPassword === currentPassword) {
      throw new Error("Choose a new password that is different from your current password.");
    }
    if (confirmAccountConversion !== true) {
      throw new Error(
        "Tick the box to confirm that this account becomes the Super Admin account.",
      );
    }
    const result = await apiClient.post(
      "/auth/super-admin-setup/claim",
      { currentPassword, newPassword, confirmAccountConversion: true },
      await auth(),
    );
    authentication.logout("customer");
    return result;
  }

  return {
    listAddresses,
    createAddress,
    updateAddress,
    makeDefault,
    removeAddress,
    changePassword,
    requestPasswordReset,
    resetPassword,
    superAdminClaimStatus,
    claimSuperAdmin,
  };
}

export const accountService = createAccountService();
