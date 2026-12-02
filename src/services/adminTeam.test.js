import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildInvitePayload,
  createAdminTeamService,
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

  it("normalizes invitations", () => {
    assert.deepEqual(
      buildInvitePayload({
        name: "  Asha ",
        email: " Asha@Example.COM ",
        role: "ORDER_MANAGER",
        permissions: ["reports.view", "reports.view"],
      }),
      {
        name: "Asha",
        email: "asha@example.com",
        role: "ORDER_MANAGER",
        permissions: ["reports.view"],
      },
    );
    assert.throws(() => buildInvitePayload({ name: "A", email: "bad", role: "X" }), /valid email/);
  });

  it("calls the real team and audit endpoints", async () => {
    const page = { items: [], page: 1, limit: 20, total: 0, totalPages: 0 };
    const portal = fakePortal([{ id: 4 }, { success: true }, page, page]);
    const service = createAdminTeamService({ portal });

    await service.setActive(4, false);
    await service.removeAccess(4);
    await service.listAuditLogs({ page: 1, action: "TEAM_MEMBER_INVITED" });
    await service.listLoginHistory({ page: 2, success: "false" });

    assert.deepEqual(
      portal.calls.map((c) => `${c.method} ${c.path}`),
      [
        "POST /admin/team/4/suspend",
        "DELETE /admin/team/4",
        "GET /admin/audit-logs?page=1&limit=20&action=TEAM_MEMBER_INVITED",
        "GET /admin/login-history?page=2&limit=20&success=false",
      ],
    );
    await assert.rejects(service.setActive("x", true), /positive integer/);
    await assert.rejects(service.getOverview(12), /Unsupported/);
  });
});
