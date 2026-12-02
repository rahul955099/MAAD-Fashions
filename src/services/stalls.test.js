import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createApiClient } from "./api.js";
import { createStallsService } from "./stalls.js";

const activeStall = {
  id: 12,
  date: "Saturday, 12 December",
  fullDate: "Saturday, 12 December 2026",
  time: "10:00 AM - 6:00 PM",
  location: "Hyderabad",
  isActive: true,
};

function serviceForResponse(body) {
  const apiClient = createApiClient({
    baseUrl: "http://localhost:3000",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => body,
    }),
  });

  return createStallsService({ apiClient });
}

describe("active stall service", () => {
  it("treats an empty successful response as no active stall", async () => {
    assert.equal(await serviceForResponse("").getActiveStall(), null);
  });

  it("returns a valid active stall", async () => {
    assert.deepEqual(
      await serviceForResponse(JSON.stringify(activeStall)).getActiveStall(),
      activeStall,
    );
  });

  it("rejects malformed JSON and unexpected response shapes", async () => {
    await assert.rejects(
      serviceForResponse("{invalid json").getActiveStall(),
      /invalid stall/,
    );
    await assert.rejects(
      serviceForResponse(JSON.stringify({ id: 12 })).getActiveStall(),
      /invalid stall/,
    );
  });
});
