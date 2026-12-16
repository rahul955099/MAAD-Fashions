import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TRANSFER_CONFIRMATION,
  buildInvitePayload,
  buildTransferPayload,
  createAdminTeamService,
  loadTeamPage,
  readSetupToken,
  validateNewPassword,
} from "./adminTeam.js";

function fakePortal(responses = []) {
  const calls = [];
  return {
    calls,
    request: async (method, path, body) => {
      calls.push({ method, path, body });
      return responses.shift();
    },
  };
}

describe("admin team service", () => {
  it("reads only well-formed setup tokens from the URL fragment", () => {
    const token = "A".repeat(43);
    assert.equal(readSetupToken(`#token=${token}`), token);
    assert.equal(readSetupToken("#token=short"), "");
    assert.equal(readSetupToken(""), "");
  });

  it("validates new passwords like the backend", () => {
    assert.match(validateNewPassword("short"), /at least 10/);
    assert.match(validateNewPassword("alllowercase1"), /uppercase/);
    assert.match(validateNewPassword("GoodPassw0rd", "Different1A"), /do not match/);
    assert.equal(validateNewPassword("GoodPassw0rd", "GoodPassw0rd"), "");
  });

  it("invites with name and e-mail only (every invitee becomes an admin)", () => {
    assert.deepEqual(
      buildInvitePayload({
        name: "  Asha ",
        email: " Asha@Example.COM ",
        role: "ORDER_MANAGER",
        permissions: ["reports.view"],
      }),
      { name: "Asha", email: "asha@example.com" },
    );
    assert.throws(() => buildInvitePayload({ name: "A", email: "bad" }), /valid email/);
    assert.throws(() => buildInvitePayload({ name: "", email: "a@b.co" }), /name/);
  });

  it("builds a transfer request only with a password and the exact phrase", () => {
    assert.deepEqual(
      buildTransferPayload({ newOwnerId: "7", currentPassword: "Secret-1", confirmation: " TRANSFER OWNERSHIP " }),
      { newOwnerId: 7, currentPassword: "Secret-1", confirmation: TRANSFER_CONFIRMATION },
    );
    assert.throws(() => buildTransferPayload({ newOwnerId: 7, currentPassword: "", confirmation: TRANSFER_CONFIRMATION }), /password/);
    assert.throws(() => buildTransferPayload({ newOwnerId: 7, currentPassword: "x", confirmation: "transfer" }), /TRANSFER OWNERSHIP/);
    assert.throws(() => buildTransferPayload({ newOwnerId: 0, currentPassword: "x", confirmation: TRANSFER_CONFIRMATION }), /positive integer/);
  });

  it("sends the transfer to the owner-only endpoint and requires a confirmed result", async () => {
    const portal = fakePortal([{ success: true, newOwnerId: 7 }, { ok: true }]);
    const service = createAdminTeamService({ portal });
    const input = { newOwnerId: 7, currentPassword: "Secret-1", confirmation: TRANSFER_CONFIRMATION };
    await service.transferOwnership(input);
    assert.deepEqual(portal.calls[0], {
      method: "POST",
      path: "/admin/team/transfer-ownership",
      body: { newOwnerId: 7, currentPassword: "Secret-1", confirmation: TRANSFER_CONFIRMATION },
    });
    await assert.rejects(service.transferOwnership(input), /not confirmed/);
    // Invalid input never reaches the server.
    await assert.rejects(service.transferOwnership({ ...input, confirmation: "no" }));
    assert.equal(portal.calls.length, 2);
  });

  it("calls the real team and audit endpoints", async () => {
    const page = { items: [], page: 1, limit: 20, total: 0, totalPages: 0 };
    const portal = fakePortal([{ id: 4 }, { success: true }, page, page]);
    const service = createAdminTeamService({ portal });

    await service.setActive(4, false);
    await service.removeAccess(4);
    await service.listAuditLogs({ page: 1, action: "INVITATION_CREATED" });
    await service.listLoginHistory({ page: 2, success: "false" });

    assert.deepEqual(
      portal.calls.map((c) => `${c.method} ${c.path}`),
      [
        "POST /admin/team/4/suspend",
        "DELETE /admin/team/4",
        "GET /admin/audit-logs?page=1&limit=20&action=INVITATION_CREATED",
        "GET /admin/login-history?page=2&limit=20&success=false",
      ],
    );
    await assert.rejects(service.setActive("x", true), /positive integer/);
    await assert.rejects(service.getOverview(12), /Unsupported/);
  });

  it("uses the invitation endpoints and checks their responses", async () => {
    const emailed = { invitation: { id: 9, email: "a@b.co" }, emailSent: true, expiresAt: "x" };
    const notEmailed = {
      invitation: { id: 9, email: "a@b.co" },
      emailSent: false,
      setupUrl: "https://maadfashions.com/admin/accept-invitation#token=x",
      expiresAt: "x",
    };
    const portal = fakePortal([emailed, notEmailed, [], notEmailed, { id: 9, status: "REVOKED" }]);
    const service = createAdminTeamService({ portal });

    assert.equal((await service.invite({ name: "A", email: "a@b.co", role: "ADMIN" })).emailSent, true);
    assert.equal(
      (await service.invite({ name: "A", email: "a@b.co", role: "ADMIN" })).setupUrl,
      notEmailed.setupUrl,
    );
    await service.listInvitations();
    await service.resendInvitation(9);
    await service.revokeInvitation(9);
    assert.deepEqual(
      portal.calls.map((c) => `${c.method} ${c.path}`),
      [
        "POST /admin/team/invite",
        "POST /admin/team/invite",
        "GET /admin/team/invitations",
        "POST /admin/team/invitations/9/resend",
        "POST /admin/team/invitations/9/revoke",
      ],
    );
    await assert.rejects(service.revokeInvitation("abc"), /positive integer/);
  });

  it("accepts an invitation that needs e-mail delivery without a copy link", async () => {
    const response = {
      invitation: { id: 4, email: "customer@b.co" },
      emailSent: false,
      requiresEmailDelivery: true,
      expiresAt: "x",
    };
    const service = createAdminTeamService({ portal: fakePortal([response, response]) });
    const created = await service.invite({ name: "A", email: "customer@b.co", role: "ADMIN" });
    assert.equal(created.requiresEmailDelivery, true);
    assert.equal(created.setupUrl, undefined);
    assert.equal((await service.resendInvitation(4)).requiresEmailDelivery, true);
  });

  it("rejects unconfirmed invitation responses", async () => {
    for (const response of [
      { emailSent: true },
      { invitation: { id: 1 } },
      { invitation: { id: 1 }, emailSent: false },
      // Both a copy link and "requires e-mail" is contradictory.
      {
        invitation: { id: 1 },
        emailSent: false,
        requiresEmailDelivery: true,
        setupUrl: "https://maadfashions.com/admin/accept-invitation#token=x",
      },
    ]) {
      const service = createAdminTeamService({ portal: fakePortal([response]) });
      await assert.rejects(
        service.invite({ name: "A", email: "a@b.co", role: "ADMIN" }),
        TypeError,
      );
    }
  });

  it("previews and accepts invitations through the public endpoints only", async () => {
    const calls = [];
    const apiClient = {
      post: async (path, body) => {
        calls.push({ path, body });
        return { ok: true };
      },
    };
    const portal = fakePortal();
    const service = createAdminTeamService({ apiClient, portal });
    const token = "B".repeat(43);

    await service.previewInvitation(token);
    await service.acceptInvitation(token, "GoodPassw0rd");
    assert.deepEqual(calls, [
      { path: "/auth/invitation/preview", body: { token } },
      { path: "/auth/invitation/accept", body: { token, password: "GoodPassw0rd" } },
    ]);
    assert.equal(portal.calls.length, 0);

    await assert.rejects(service.previewInvitation("short"), /invalid/);
    await assert.rejects(service.acceptInvitation("x".repeat(43) + "!", "GoodPassw0rd"), /invalid/);
    assert.equal(calls.length, 2);
  });

  it("previews and completes a Super Admin setup publicly, token in the body only", async () => {
    const calls = [];
    const portal = fakePortal();
    const service = createAdminTeamService({
      apiClient: {
        post: async (path, body) => {
          calls.push({ path, body });
          return path.endsWith("/preview")
            ? { email: "owner@example.com", expiresAt: "2026-12-13T10:00:00.000Z", existingAccount: false }
            : { message: "ok" };
        },
      },
      portal,
    });
    const token = "C".repeat(43);

    const preview = await service.previewSuperAdminSetup(token);
    assert.equal(preview.email, "owner@example.com");
    await service.completeSuperAdminSetup(token, "GoodPassw0rd");
    await service.completeSuperAdminSetup(token, "GoodPassw0rd", { confirmAccountConversion: true });
    // Anything but a literal true never sends the conversion flag.
    await service.completeSuperAdminSetup(token, "GoodPassw0rd", { confirmAccountConversion: "yes" });
    assert.deepEqual(calls, [
      { path: "/auth/super-admin-setup/preview", body: { token } },
      { path: "/auth/super-admin-setup/complete", body: { token, password: "GoodPassw0rd" } },
      {
        path: "/auth/super-admin-setup/complete",
        body: { token, password: "GoodPassw0rd", confirmAccountConversion: true },
      },
      { path: "/auth/super-admin-setup/complete", body: { token, password: "GoodPassw0rd" } },
    ]);
    assert.equal(portal.calls.length, 0);

    await assert.rejects(service.previewSuperAdminSetup("short"), /invalid/);
    await assert.rejects(service.completeSuperAdminSetup("short", "GoodPassw0rd"), /invalid/);
    assert.equal(calls.length, 4);
  });

  it("rejects a Super Admin setup preview without an e-mail", async () => {
    const service = createAdminTeamService({
      apiClient: { post: async () => ({}) },
      portal: fakePortal(),
    });
    await assert.rejects(service.previewSuperAdminSetup("D".repeat(43)), /valid record/);
  });

  it("declines an invitation by POSTing only the token, publicly", async () => {
    const calls = [];
    const portal = { calls: [] };
    const service = createAdminTeamService({
      apiClient: { post: async (path, body) => (calls.push({ path, body }), { declined: true }) },
      portal: { request: async (...args) => portal.calls.push(args) },
    });
    const token = "C".repeat(43);
    assert.deepEqual(await service.declineInvitation(token), { declined: true });
    assert.deepEqual(calls, [{ path: "/auth/invitation/decline", body: { token } }]);
    await assert.rejects(service.declineInvitation("short"), /invalid/);
    assert.equal(calls.length, 1);
    assert.equal(portal.calls.length, 0);
  });
});

describe("Team page loading", () => {
  const member = { id: 1, name: "Owner", role: "SUPER_ADMIN" };
  const service = (overrides = {}) => ({
    listMembers: async () => [member],
    listInvitations: async () => [
      { id: 1, status: "PENDING" },
      { id: 2, status: "UNKNOWN" },
    ],
    ...overrides,
  });

  it("loads members and invitations together", async () => {
    const page = await loadTeamPage(service());
    assert.deepEqual(page.members, [member]);
    assert.equal("meta" in page, false);
    assert.deepEqual(page.invitations, [{ id: 1, status: "PENDING" }]);
    assert.equal(page.error, "");
    assert.equal(page.invitationsError, "");
  });

  it("keeps the members list working when invitations fail to load", async () => {
    const page = await loadTeamPage(
      service({
        listInvitations: async () => {
          throw Object.assign(new Error("boom"), { serverMessage: "Invitations are unavailable." });
        },
      }),
    );
    assert.deepEqual(page.members, [member]);
    assert.equal(page.error, "");
    assert.deepEqual(page.invitations, []);
    assert.equal(page.invitationsError, "Invitations are unavailable.");
  });

  it("reports a members failure as a page error without throwing", async () => {
    const page = await loadTeamPage(
      service({
        listMembers: async () => {
          throw new Error("Members down");
        },
      }),
    );
    assert.equal(page.error, "Members down");
    assert.deepEqual(page.members, []);
    assert.equal(page.invitations.length, 1);
    assert.equal(page.invitationsError, "");
  });

  it("uses a clear fallback message when the failure has none", async () => {
    const page = await loadTeamPage(
      service({
        listInvitations: () => Promise.reject(undefined),
      }),
    );
    assert.equal(page.invitationsError, "Could not load the invitations.");
  });
});
