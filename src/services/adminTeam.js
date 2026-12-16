// Owner (Super Admin) / admin-team API client. All authorization is enforced
// by the backend; these helpers only validate input and response shapes.
import { api } from "./api.js";
import { authService } from "./auth.js";
import { adminPortalService } from "./adminPortal.js";
import { buildPageQuery, parsePageResponse } from "./pagination.js";

const SETUP_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SUPER_ADMIN_LINK_INVALID =
  "This Super Admin setup link is invalid. Run the setup command again to get a new link.";
export const OVERVIEW_RANGES = [7, 30, 90, 365];

function positiveId(id, name) {
  const value = Number(id);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new TypeError(`${name} id must be a positive integer.`);
  }
  return value;
}

function assertRecord(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${name} did not return a valid record.`);
  }
  return value;
}

function assertArray(value, name) {
  if (!Array.isArray(value)) {
    throw new TypeError(`${name} did not return a valid list.`);
  }
  return value;
}

/** Password rules shared with the backend DTOs (setup: 10+ characters). */
export function validateNewPassword(password, confirmation, minLength = 10) {
  if (typeof password !== "string" || password.length < minLength) {
    return `Use at least ${minLength} characters.`;
  }
  if (password.length > 72) {
    return "Use 72 characters or fewer.";
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    return "Include an uppercase letter, a lowercase letter and a number.";
  }
  if (confirmation !== undefined && password !== confirmation) {
    return "The passwords do not match.";
  }
  return "";
}

/** Reads the one-time token from `#token=...` (never sent to servers). */
export function readSetupToken(hash) {
  const params = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  const token = params.get("token") ?? "";
  return SETUP_TOKEN_PATTERN.test(token) ? token : "";
}

function assertInvitationResult(value) {
  const result = assertRecord(value, "Invitation");
  assertRecord(result.invitation, "Invitation");
  if (typeof result.emailSent !== "boolean") {
    throw new TypeError("The invitation was not confirmed.");
  }
  if (!result.emailSent) {
    // An existing account can only accept through a delivered e-mail, so the
    // backend gives no copy link for it; never accept both at once.
    const needsEmail = result.requiresEmailDelivery === true;
    const hasLink = typeof result.setupUrl === "string";
    if (needsEmail === hasLink) {
      throw new TypeError("The invitation link is missing.");
    }
  }
  return result;
}

const failureMessage = (reason, fallback) =>
  (reason && (reason.serverMessage || reason.message)) || fallback;

/**
 * Loads the Team page data independently: members are required, invitations
 * are optional. An invitation failure never hides the members.
 */
export async function loadTeamPage(service) {
  const [members, invitations] = await Promise.allSettled([
    service.listMembers(),
    service.listInvitations(),
  ]);
  return {
    members: members.status === "fulfilled" ? members.value : [],
    error:
      members.status === "rejected"
        ? failureMessage(members.reason, "Could not load the team.")
        : "",
    invitations:
      invitations.status === "fulfilled"
        ? invitations.value.filter((i) => INVITATION_STATUSES.includes(i?.status))
        : [],
    invitationsError:
      invitations.status === "rejected"
        ? failureMessage(invitations.reason, "Could not load the invitations.")
        : "",
  };
}

export const INVITATION_STATUSES = ["PENDING", "ACCEPTED", "EXPIRED", "REVOKED", "DECLINED"];

/** Every invited person becomes an ADMIN; there is nothing else to choose. */
export function buildInvitePayload(form) {
  const name = String(form?.name ?? "").trim();
  const email = String(form?.email ?? "").trim().toLowerCase();
  if (!name || name.length > 100) {
    throw new Error("Enter the administrator's name (up to 100 characters).");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("Enter a valid email address.");
  }
  return { name, email };
}

/** Phrase the owner types to confirm an ownership transfer (server-checked). */
export const TRANSFER_CONFIRMATION = "TRANSFER OWNERSHIP";

export function buildTransferPayload({ newOwnerId, currentPassword, confirmation }) {
  const id = positiveId(newOwnerId, "New owner");
  if (typeof currentPassword !== "string" || !currentPassword) {
    throw new Error("Enter your current password.");
  }
  if (currentPassword.length > 72) {
    throw new Error("Your password is at most 72 characters.");
  }
  if (String(confirmation ?? "").trim() !== TRANSFER_CONFIRMATION) {
    throw new Error(`Type ${TRANSFER_CONFIRMATION} to confirm.`);
  }
  return { newOwnerId: id, currentPassword, confirmation: TRANSFER_CONFIRMATION };
}

export function createAdminTeamService({
  apiClient = api,
  portal = adminPortalService,
} = {}) {
  const request = (method, path, body) => portal.request(method, path, body);

  return {
    async getOverview(days = 30) {
      if (!OVERVIEW_RANGES.includes(Number(days))) {
        throw new RangeError("Unsupported date range.");
      }
      return assertRecord(
        await request("GET", `/admin/overview?days=${Number(days)}`),
        "Admin overview",
      );
    },

    async listMembers() {
      return assertArray(await request("GET", "/admin/team"), "Admin team");
    },

    /**
     * Creates an invitation. No account exists (and an existing customer
     * account is unchanged) until the invitee accepts. When e-mail could not
     * be sent the response carries a one-time `setupUrl` for the owner.
     */
    async invite(form) {
      return assertInvitationResult(
        await request("POST", "/admin/team/invite", buildInvitePayload(form)),
      );
    },

    async listInvitations() {
      return assertArray(await request("GET", "/admin/team/invitations"), "Invitations");
    },

    async resendInvitation(id) {
      return assertInvitationResult(
        await request("POST", `/admin/team/invitations/${positiveId(id, "Invitation")}/resend`),
      );
    },

    async revokeInvitation(id) {
      return assertRecord(
        await request("POST", `/admin/team/invitations/${positiveId(id, "Invitation")}/revoke`),
        "Invitation",
      );
    },

    /** Public: what an invitation link is for (email, role, expiry). */
    async previewInvitation(token) {
      if (!SETUP_TOKEN_PATTERN.test(token)) {
        throw new Error("This invitation link is invalid. Ask the store owner for a new one.");
      }
      return assertRecord(
        await apiClient.post("/auth/invitation/preview", { token }),
        "Invitation",
      );
    },

    /** Public: accepts the invitation and sets the password. */
    async acceptInvitation(token, password) {
      if (!SETUP_TOKEN_PATTERN.test(token)) {
        throw new Error("This invitation link is invalid. Ask the store owner for a new one.");
      }
      return apiClient.post("/auth/invitation/accept", { token, password });
    },

    /** Public: the invitee turns the invitation down. No account changes. */
    async declineInvitation(token) {
      if (!SETUP_TOKEN_PATTERN.test(token)) {
        throw new Error("This invitation link is invalid. Ask the store owner for a new one.");
      }
      return apiClient.post("/auth/invitation/decline", { token });
    },

    /** Public: what a Super Admin setup link is for (owner e-mail, expiry). */
    async previewSuperAdminSetup(token) {
      if (!SETUP_TOKEN_PATTERN.test(token)) {
        throw new Error(SUPER_ADMIN_LINK_INVALID);
      }
      const preview = assertRecord(
        await apiClient.post("/auth/super-admin-setup/preview", { token }),
        "Super Admin setup",
      );
      if (typeof preview.email !== "string") {
        throw new TypeError("Super Admin setup did not return a valid record.");
      }
      return preview;
    },

    /**
     * Public: completes the Super Admin setup with the chosen password.
     * `confirmAccountConversion` is sent only when the owner ticked the box
     * agreeing that an existing customer account becomes the Super Admin.
     */
    async completeSuperAdminSetup(token, password, { confirmAccountConversion = false } = {}) {
      if (!SETUP_TOKEN_PATTERN.test(token)) {
        throw new Error(SUPER_ADMIN_LINK_INVALID);
      }
      const body = { token, password };
      if (confirmAccountConversion === true) body.confirmAccountConversion = true;
      return apiClient.post("/auth/super-admin-setup/complete", body);
    },

    /** New one-time setup link for a member whose account setup is pending. */
    async reinvite(id) {
      return assertRecord(
        await request("POST", `/admin/team/${positiveId(id, "Team member")}/reinvite`),
        "Invitation",
      );
    },

    async setActive(id, active) {
      const action = active ? "reactivate" : "suspend";
      return assertRecord(
        await request("POST", `/admin/team/${positiveId(id, "Team member")}/${action}`),
        "Team member",
      );
    },

    async removeAccess(id) {
      return assertRecord(
        await request("DELETE", `/admin/team/${positiveId(id, "Team member")}`),
        "Team member",
      );
    },

    /**
     * Hands the owner role to an existing administrator. The server checks
     * the password again and signs both accounts out everywhere.
     */
    async transferOwnership(input) {
      const result = assertRecord(
        await request("POST", "/admin/team/transfer-ownership", buildTransferPayload(input)),
        "Ownership transfer",
      );
      if (result.success !== true) {
        throw new TypeError("The ownership transfer was not confirmed.");
      }
      return result;
    },

    async listAuditLogs(filters = {}) {
      return parsePageResponse(
        await request("GET", `/admin/audit-logs${buildPageQuery(filters)}`),
        "Activity logs",
      );
    },

    async auditFilters() {
      return assertRecord(
        await request("GET", "/admin/audit-logs/filters"),
        "Activity log filters",
      );
    },

    async listLoginHistory(filters = {}) {
      return parsePageResponse(
        await request("GET", `/admin/login-history${buildPageQuery(filters)}`),
        "Login history",
      );
    },

    async changePassword(currentPassword, newPassword) {
      const result = await request("POST", "/auth/change-password", {
        currentPassword,
        newPassword,
      });
      // Other sessions end; keep this one signed in with the new token.
      if (result?.accessToken) authService.replaceToken("admin", result.accessToken);
      return result;
    },

    /** Public: first-time password for an invited member or the Super Admin. */
    async completeSetup(token, password) {
      if (!SETUP_TOKEN_PATTERN.test(token)) {
        throw new Error("This setup link is invalid. Ask for a new one.");
      }
      return apiClient.post("/auth/complete-setup", { token, password });
    },

    async refreshProfile() {
      return authService.restoreSession("admin", { force: true });
    },
  };
}

export const adminTeamService = createAdminTeamService();
