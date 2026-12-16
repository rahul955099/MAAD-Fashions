// Switching between the storefront and the admin workspace without signing
// in again: each side remembers the last page it showed (this browser tab
// only), so "Admin panel" and "View storefront" return to where you were.
// Only remembers navigation paths; access is still checked on every route
// and by the API.

const STOREFRONT_KEY = "maadLastStorefrontPath";
const ADMIN_KEY = "maadLastAdminPath";

function storage(options) {
  if (Object.prototype.hasOwnProperty.call(options, "storage")) return options.storage;
  return typeof window === "undefined" ? null : window.sessionStorage;
}

function isLocalPath(value) {
  return (
    typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("\\") &&
    value.length <= 500
  );
}

function isStorefrontPath(value) {
  return (
    isLocalPath(value) &&
    !(value === "/admin" || value.startsWith("/admin/") || value.startsWith("/admin?")) &&
    !value.startsWith("/login")
  );
}

function isAdminWorkspacePath(value) {
  return (
    isLocalPath(value) &&
    value.startsWith("/admin/") &&
    !value.startsWith("/admin/forbidden") &&
    // Public one-time pages are not part of the signed-in workspace.
    !/^\/admin\/(setup-account|accept-invitation|super-admin-setup)/.test(value)
  );
}

function read(key, valid, fallback, options) {
  try {
    const value = storage(options)?.getItem(key);
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value, valid, options) {
  if (!valid(value)) return false;
  try {
    storage(options)?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function rememberStorefrontPath(path, options = {}) {
  return write(STOREFRONT_KEY, path, isStorefrontPath, options);
}

export function lastStorefrontPath(options = {}) {
  return read(STOREFRONT_KEY, isStorefrontPath, "/", options);
}

export function rememberAdminPath(path, options = {}) {
  return write(ADMIN_KEY, path, isAdminWorkspacePath, options);
}

/** Last admin page, or /admin (which sends staff to their first allowed page). */
export function lastAdminPath(options = {}) {
  return read(ADMIN_KEY, isAdminWorkspacePath, "/admin", options);
}
