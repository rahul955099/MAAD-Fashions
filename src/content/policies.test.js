import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  POLICIES,
  SECTION_STATUS,
  findPolicy,
  hasPendingSections,
} from "./policies.js";

const allText = (policy) =>
  [policy.title, policy.intro, ...policy.sections.flatMap((s) => [s.heading, ...s.body, ...(s.items ?? [])])].join("\n");

describe("customer policies", () => {
  it("has the four required policies with unique slugs, paths and route names", () => {
    assert.deepEqual(
      POLICIES.map((policy) => policy.path),
      ["/shipping-policy", "/returns-policy", "/privacy-policy", "/terms-and-conditions"],
    );
    for (const key of ["slug", "path", "routeName", "title", "linkLabel"]) {
      const values = POLICIES.map((policy) => policy[key]);
      assert.equal(new Set(values).size, values.length, key);
      assert.ok(values.every((value) => typeof value === "string" && value.trim()));
    }
    assert.equal(findPolicy("privacy-policy").title, "Privacy Policy");
    assert.equal(findPolicy("nope"), null);
  });

  it("marks every section as confirmed or pending, with content", () => {
    const statuses = new Set(Object.values(SECTION_STATUS));
    for (const policy of POLICIES) {
      const ids = policy.sections.map((section) => section.id);
      assert.equal(new Set(ids).size, ids.length, `${policy.slug} section ids`);
      for (const section of policy.sections) {
        assert.ok(statuses.has(section.status), `${policy.slug}/${section.id}`);
        assert.ok(section.heading.trim());
        assert.ok(section.body.length > 0 && section.body.every((p) => p.trim()));
      }
    }
  });

  it("leaves unconfirmed business policies pending instead of inventing them", () => {
    const pending = (slug, id) =>
      findPolicy(slug).sections.find((section) => section.id === id)?.status;
    assert.equal(pending("shipping-policy", "delivery-areas-and-timelines"), "pending");
    assert.equal(pending("shipping-policy", "shipping-charges"), "pending");
    assert.equal(pending("returns-policy", "returns"), "pending");
    assert.equal(pending("returns-policy", "refunds"), "pending");
    assert.equal(pending("returns-policy", "exchanges"), "pending");
    assert.equal(pending("privacy-policy", "retention-and-deletion"), "pending");
    assert.equal(pending("terms-and-conditions", "liability-and-law"), "pending");
    assert.ok(POLICIES.every(hasPendingSections));
  });

  it("makes no delivery-time, return-window, fee, refund or contact-detail promises", () => {
    for (const policy of POLICIES) {
      const text = allText(policy);
      assert.doesNotMatch(text, /\d+\s*(working\s+|business\s+)?(day|days|hour|hours|week|weeks)\b/i, policy.slug);
      assert.doesNotMatch(text, /₹\s*\d|rs\.?\s*\d|\bfree (shipping|delivery|returns?)\b/i, policy.slug);
      assert.doesNotMatch(text, /\bguarantee|money.back|full refund|within \d/i, policy.slug);
      assert.doesNotMatch(text, /\+?91[\s-]?\d{5}|\b\d{10}\b|@\w+\.\w+/, policy.slug);
      assert.doesNotMatch(text, /\b(pvt|private limited|llp|gstin?)\b/i, policy.slug);
      assert.doesNotMatch(text, /online payment(s)? (is|are) (available|accepted)|upi payment/i, policy.slug);
    }
  });

  it("states the verified facts: COD only and cancellation while Pending or Confirmed", () => {
    const shipping = allText(findPolicy("shipping-policy"));
    assert.match(shipping, /cash on delivery/i);
    assert.match(shipping, /Online payment is not available/);
    assert.match(allText(findPolicy("returns-policy")), /Pending or Confirmed/);
    assert.match(allText(findPolicy("privacy-policy")), /does not ask for or store card/);
  });
});

describe("registration terms", () => {
  it("links the terms and privacy policy the customer agrees to", () => {
    const login = readFileSync(new URL("../pages/Login.vue", import.meta.url), "utf8");
    const paths = POLICIES.map((policy) => policy.path);
    for (const path of ["/terms-and-conditions", "/privacy-policy"]) {
      assert.ok(paths.includes(path), `${path} is a policy page`);
      assert.match(login, new RegExp(`href="${path}"[^>]*target="_blank"`));
    }
  });
});
